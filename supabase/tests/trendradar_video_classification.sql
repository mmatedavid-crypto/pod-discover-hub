-- Apply 0224 first. All fixture changes roll back via the final expected ALL_PASS exception.
-- Checks native review proof, caller guard, CAS, rule revocation, source drift, RSS dedup,
-- immutable observations, and reversible one-show language metadata correction.
DO $test$
DECLARE
 pod uuid; ch text; pub timestamptz:=now()-interval '24 hours 5 minutes'; ep uuid;
 v text:='tstVR_pass1'; clip text:='tstVR_shrt1'; rule_json jsonb; rule_id uuid; proof jsonb; res jsonb;
 expected boolean; before_episodes bigint; before_observation jsonb; language_audit bigint; p_updated timestamptz;
 fingerprint text; current_fingerprint text; conflict_detail text;
BEGIN
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 PERFORM set_config('request.jwt.claim.sub','',true);
 SELECT p.id,p.youtube_channel_id INTO pod,ch FROM public.podcasts p
 JOIN public.trendradar_channel_watch w ON w.youtube_channel_id=p.youtube_channel_id AND w.active
 WHERE p.language_decision='accept_hungarian' AND p.language ILIKE 'hu%' AND p.youtube_pairing_status='paired'
 AND COALESCE(p.language_evidence#>>'{manual_correction,preserve_manual_decision}','false')<>'true'
 ORDER BY p.id LIMIT 1;
 ASSERT pod IS NOT NULL,'fixture needs one unprotected watched Hungarian show';
 SELECT count(*) INTO before_episodes FROM public.episodes WHERE podcast_id=pod;
 PERFORM public.trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v',v),jsonb_build_object('v',clip)));
 UPDATE public.trendradar_video_inventory SET verify_state='verified',privacy_status='public',title='Radar Tesztműsor | Beszélgetés a jövőről',
  published_at=pub,clock_source='snippet_published_at',duration_seconds=3000,short_hint=false,video_kind='upload',live_broadcast_content='none'
 WHERE youtube_video_id IN(v,clip);
 UPDATE public.trendradar_video_inventory SET title='Radar Tesztműsor | előzetes',duration_seconds=900 WHERE youtube_video_id=clip;
 INSERT INTO public.trendradar_video_observations(youtube_video_id,milestone_hours,published_at,due_at,status,view_count,observed_at,provenance)
 VALUES(v,24,pub,pub+interval '24 hours','valid',4321,now(),'youtube_batch_get_stats_v1');
 SELECT to_jsonb(o) INTO before_observation FROM public.trendradar_video_observations o WHERE youtube_video_id=v AND milestone_hours=24;
 ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v),'channel alone is never sufficient';

 rule_json:=jsonb_build_object('podcast_id',pod,'series_title','Radar Tesztműsor','match_kind','title','title_marker','Radar Tesztműsor',
  'source_url','https://www.youtube.com/channel/'||ch,'source_quote','A kiadó a Radar Tesztműsor teljes részeit ezen a csatornán jelöli.',
  'hungarian_evidence','A kiadó magyar nyelvű beszélgetéssorozatként nevezi meg ezt a műsort.');
 res:=public.trendradar_series_rule_save_v1(rule_json,0); rule_id:=(res->>'id')::uuid;
 SELECT public.trendradar_video_fingerprint_v1(i) INTO fingerprint FROM public.trendradar_video_inventory i WHERE i.youtube_video_id=v;
 proof:=jsonb_build_object('source_url','https://www.youtube.com/watch?v='||v,
  'source_quote','A kiadó teljes, magyar nyelvű Radar Tesztműsor-epizódként nevezi meg a videót.',
  'hungarian_confirmed',true,'full_episode_confirmed',true,
  'expected_rule_revision',(res->>'revision')::integer,'expected_metadata_fingerprint',fingerprint);
 res:=public.trendradar_video_review_queue_v1('pending',100,0);
 ASSERT EXISTS(SELECT 1 FROM jsonb_array_elements(res->'rows') row
  WHERE row->>'youtube_video_id'=v AND row->>'metadata_fingerprint'=fingerprint),
  'review queue supplies the exact source fingerprint opened by the reviewer';

 expected:=false;
 BEGIN
  PERFORM public.trendradar_video_review_v1(v,'verified',0,rule_id,
   proof-'expected_rule_revision'-'expected_metadata_fingerprint','Teszteset: a megnyitott állapot bizonyítéka hiányzik.');
 EXCEPTION WHEN serialization_failure THEN
  expected:=true; GET STACKED DIAGNOSTICS conflict_detail=PG_EXCEPTION_DETAIL;
 END;
 ASSERT expected AND conflict_detail::jsonb->>'metadata_fingerprint'=fingerprint
  AND (conflict_detail::jsonb->>'review_revision')::integer=0,
  'missing source/rule snapshot is rejected and returns a fresh form state';
 ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_video_reviews WHERE youtube_video_id=v),
  'failed first snapshot validation leaves no review row';

 expected:=false;
 BEGIN
  PERFORM public.trendradar_video_review_v1(v,'verified',0,rule_id,
   jsonb_build_object('expected_rule_revision',1,'expected_metadata_fingerprint',fingerprint),
   'Teszteset: bizonyíték nélküli kísérlet.');
 EXCEPTION WHEN OTHERS THEN expected:=SQLERRM='episode_source_evidence_required'; END;
 ASSERT expected,'per-video proof required even with a series rule';
 expected:=false;
 BEGIN
  PERFORM public.trendradar_video_review_v1(clip,'verified',0,rule_id,
   proof||jsonb_build_object('expected_metadata_fingerprint',
    (SELECT public.trendradar_video_fingerprint_v1(i) FROM public.trendradar_video_inventory i WHERE i.youtube_video_id=clip),
    'source_url','https://www.youtube.com/watch?v='||clip),'Teszteset: előzetes nem teljes epizód.');
 EXCEPTION WHEN OTHERS THEN expected:=SQLERRM LIKE 'video_ineligible:%'; END;
 ASSERT expected,'trailers are not accepted as episodes';

 res:=public.trendradar_video_review_v1(v,'verified',0,rule_id,proof,'A forrás ellenőrzése alapján teljes magyar epizód.');
 ASSERT (res->>'revision')::int=1 AND EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v AND podcast_id=pod),'explicit review produces one native episode';
 ASSERT (SELECT count(*) FROM public.episodes WHERE podcast_id=pod)=before_episodes,'review never invents an RSS/audio episode';
 expected:=false;
 BEGIN
  PERFORM public.trendradar_video_review_v1(v,'rejected',0,NULL,'{}'::jsonb,'Teszteset: egy elavult döntés.');
 EXCEPTION WHEN serialization_failure THEN expected:=true; END;
 ASSERT expected AND (SELECT status='verified' AND revision=1 FROM public.trendradar_video_reviews WHERE youtube_video_id=v),'stale decision cannot overwrite later review';

 -- Reversal is a new audited decision, never deletion or alteration of an observation.
 PERFORM public.trendradar_video_review_v1(v,'pending',1,NULL,'{}'::jsonb,'Teszteset: a döntést új ellenőrzésre visszanyitjuk.');
 ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v),'reopening removes native eligibility';
 PERFORM public.trendradar_video_review_v1(v,'verified',2,rule_id,proof,'A forrás ismételt ellenőrzése alapján teljes magyar epizód.');

 -- A changed or disabled rule invalidates older decisions. Re-enabling is not silent reapproval.
 rule_json:=rule_json||jsonb_build_object('id',rule_id,'active',false);
 PERFORM public.trendradar_series_rule_save_v1(rule_json,1);
 ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v),'disabled rule removes eligibility';
 rule_json:=rule_json||'{"active":true}'::jsonb;
 PERFORM public.trendradar_series_rule_save_v1(rule_json,2);
 ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v),'rule revision requires per-video re-review';
 expected:=false;
 BEGIN
  PERFORM public.trendradar_video_review_v1(v,'verified',3,rule_id,proof,'Teszteset: a korábban megnyitott szabály alapján próbálunk menteni.');
 EXCEPTION WHEN serialization_failure THEN
  expected:=true; GET STACKED DIAGNOSTICS conflict_detail=PG_EXCEPTION_DETAIL;
 END;
 ASSERT expected AND EXISTS(SELECT 1 FROM jsonb_array_elements(conflict_detail::jsonb->'series_rules') row
  WHERE row->>'id'=rule_id::text AND (row->>'revision')::integer=3),
  'stale rule snapshot is rejected and provides its new revision';
 ASSERT (SELECT revision=3 FROM public.trendradar_video_reviews WHERE youtube_video_id=v),'stale rule cannot increment the review';
 proof:=proof||jsonb_build_object('expected_rule_revision',3);
 PERFORM public.trendradar_video_review_v1(v,'verified',3,rule_id,proof,'Az új szabályhoz tartozó forrást is külön ellenőriztük.');
 UPDATE public.trendradar_video_inventory SET title='Radar Tesztműsor | Megváltozott forráscím' WHERE youtube_video_id=v;
 ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v),'source metadata drift invalidates review';
 SELECT public.trendradar_video_fingerprint_v1(i) INTO current_fingerprint FROM public.trendradar_video_inventory i WHERE i.youtube_video_id=v;
 ASSERT current_fingerprint<>fingerprint,'fixture title change alters the source fingerprint';
 expected:=false;
 BEGIN
  PERFORM public.trendradar_video_review_v1(v,'verified',4,rule_id,proof,'Teszteset: a régi forrásállapot alapján próbálunk menteni.');
 EXCEPTION WHEN serialization_failure THEN
  expected:=true; GET STACKED DIAGNOSTICS conflict_detail=PG_EXCEPTION_DETAIL;
 END;
 ASSERT expected AND conflict_detail::jsonb->>'metadata_fingerprint'=current_fingerprint
  AND conflict_detail::jsonb->>'title'='Radar Tesztműsor | Megváltozott forráscím',
  'stale source snapshot is rejected and provides the new source state';
 ASSERT (SELECT revision=4 FROM public.trendradar_video_reviews WHERE youtube_video_id=v),'stale source cannot increment the review';
 proof:=proof||jsonb_build_object('expected_metadata_fingerprint',current_fingerprint);
 PERFORM public.trendradar_video_review_v1(v,'verified',4,rule_id,proof,'A megváltozott című, ugyanazon epizód forrása ellenőrizve.');

 -- An eventual real catalogue episode wins, avoiding native/RSS duplicates without moving facts.
 INSERT INTO public.episodes(podcast_id,title,slug,published_at,duration_seconds)
 VALUES(pod,'Radar teszt valódi RSS-epizód','radar-review-test-'||gen_random_uuid(),pub,3000) RETURNING id INTO ep;
 PERFORM public.upsert_episode_youtube_links_v1(jsonb_build_array(jsonb_build_object('episode_id',ep,'podcast_id',pod,
  'youtube_video_id',v,'youtube_channel_id',ch,'youtube_title','Radar teszt valódi RSS-epizód',
  'youtube_published_at',pub,'youtube_duration_seconds',3000,'status','confirmed','confidence','confirmed',
  'found_by','manual','validated_by','human','match_score',1)));
 ASSERT EXISTS(SELECT 1 FROM public.trendradar_milestone_eligible_v1 WHERE youtube_video_id=v)
  AND NOT EXISTS(SELECT 1 FROM public.trendradar_verified_video_episodes_v1 WHERE youtube_video_id=v),'RSS identity wins once paired';
 ASSERT (SELECT to_jsonb(o)=before_observation FROM public.trendradar_video_observations o WHERE youtube_video_id=v AND milestone_hours=24),'original time/count/provenance unchanged';

 -- Ordinary signed-in and anonymous caller claims cannot invoke review actions.
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 expected:=false;
 BEGIN PERFORM public.trendradar_video_review_queue_v1(); EXCEPTION WHEN insufficient_privilege THEN expected:=true; END;
 ASSERT expected,'non-admin signed-in caller denied';
 PERFORM set_config('request.jwt.claim.role','anon',true);
 PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
 expected:=false;
 BEGIN PERFORM public.trendradar_video_review_v1(v,'pending',5,NULL,'{}','Teszteset: névtelen kérés.'); EXCEPTION WHEN insufficient_privilege THEN expected:=true; END;
 ASSERT expected,'anonymous review denied';
 ASSERT NOT has_table_privilege('authenticated','public.trendradar_video_reviews','SELECT')
  AND NOT has_table_privilege('anon','public.trendradar_series_rules','SELECT')
  AND NOT has_table_privilege('authenticated','public.trendradar_verified_video_episodes_v1','SELECT'),'private bases and canonical view';
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='readonly_codex') THEN
  ASSERT NOT has_function_privilege('readonly_codex','public.trendradar_video_review_v1(text,text,integer,uuid,jsonb,text)','EXECUTE')
   AND NOT has_function_privilege('readonly_codex','public.trendradar_series_rule_save_v1(jsonb,integer)','EXECUTE')
   AND NOT has_function_privilege('readonly_codex','public.trendradar_resolve_language_conflict_v1(uuid,text,timestamptz,jsonb,text)','EXECUTE')
   AND NOT has_table_privilege('readonly_codex','public.trendradar_video_reviews','SELECT'),
   'read-only connector cannot invoke review maintenance or read private review bases';
 END IF;

 PERFORM set_config('request.jwt.claim.role','service_role',true);
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 -- Scoped language correction uses a CAS and a reversible protected manual decision, never a global locale rewrite.
 UPDATE public.podcasts SET language='en',updated_at=now() WHERE id=pod RETURNING updated_at INTO p_updated;
 res:=public.trendradar_resolve_language_conflict_v1(pod,'en',p_updated,
  jsonb_build_object('source_url','https://www.youtube.com/channel/'||ch,'source_quote','A kiadó magyar nyelvű beszélgetéseket közöl, őrzi a műsor eredeti magyar bemutatását.','hungarian_confirmed',true),
  'Teszteset: a kiadó forrása magyar műsort bizonyít.');
 language_audit:=(res->>'audit_id')::bigint;
 ASSERT (SELECT language='hu' AND language_evidence#>>'{manual_correction,preserve_manual_decision}'='true' FROM public.podcasts WHERE id=pod),'scoped Hungarian correction protected and audited';
 PERFORM public.trendradar_undo_language_conflict_v1(language_audit,'Teszteset: a javítást ellenőrzötten visszavonjuk.');
 ASSERT (SELECT language='en' FROM public.podcasts WHERE id=pod),'language repair reversible';
 RAISE EXCEPTION 'ALL_PASS native video review: proof, auth, review/source/rule CAS, rule/metadata invalidation, RSS dedup, immutable observations, scoped reversible language repair';
END $test$;
