-- Managed migration pending. No automatic apply. Exact two identities only.
-- Only normalize the two exact, equally ranked existing public projections of
-- one canonical Filmszerész episode. This is snapshot-only, not an output policy.
-- Both underlying full mention rows remain in the exact CAS.
CREATE OR REPLACE FUNCTION public.award_csernus_identity_link_projection_v1(v jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$
 SELECT CASE WHEN v IN (
 $tie${"confidence":1,"episode_id":"edf65f0d-f092-4394-9406-7d851d04521b","final_relevance_score":0.9,"mention_type":"mentioned","page_role":"mention","person_id":"d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be","podcast_id":"f9ef2832-0820-46a8-b4bf-472fa286f398","published_at":"2021-09-02T18:00:00+00:00","relevance_status":"accepted","validation_source":"ai","verified":true}$tie$::jsonb,
 $tie${"confidence":1,"episode_id":"edf65f0d-f092-4394-9406-7d851d04521b","final_relevance_score":0.9,"mention_type":"subject","page_role":"mention","person_id":"d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be","podcast_id":"f9ef2832-0820-46a8-b4bf-472fa286f398","published_at":"2021-09-02T18:00:00+00:00","relevance_status":"accepted","validation_source":"ai","verified":true}$tie$::jsonb
 ) THEN v||jsonb_build_object('mention_type','scope_tie_mentioned_or_subject') ELSE v END
$fn$;
CREATE OR REPLACE FUNCTION public.award_csernus_identity_state_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'UTC'
AS $fn$ SELECT jsonb_build_object(
'people',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM people t WHERE t.id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'mentions',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM person_episode_mentions t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'dispositions',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.person_id,t.episode_id) FROM person_pair_dispositions t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'aliases',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM person_aliases t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'maps',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM person_podcast_map t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'work',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.person_id,t.episode_id) FROM person_relevance_work t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'jobs',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM person_ai_review_jobs t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'topic_clusters',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM topic_clusters t WHERE t.redirect_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'links',COALESCE((SELECT jsonb_agg(public.award_csernus_identity_link_projection_v1(to_jsonb(t)) ORDER BY t.person_id,t.episode_id) FROM person_public_episode_links_v1 t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'merge_rules',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.source_person_id) FROM person_identity_merge_rules t WHERE t.source_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be') OR t.canonical_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'variant_rules',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM person_name_variant_rules t WHERE t.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'[]'::jsonb),
'variant_forms',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.rule_id,t.normalized_form) FROM person_name_variant_forms t WHERE t.rule_id IN(SELECT id FROM person_name_variant_rules WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'))),'[]'::jsonb),
'other_refs',jsonb_build_object('daily_trends',(SELECT count(*) FROM daily_trends WHERE resolved_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'editorial_seed',(SELECT count(*) FROM editorial_people_seed WHERE matched_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'sources',(SELECT count(*) FROM person_external_sources WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'faqs',(SELECT count(*) FROM person_faqs WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'host_rules',(SELECT count(*) FROM person_host_rules WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be') OR canonical_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'host_resolutions',(SELECT count(*) FROM person_host_rule_resolutions WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be') OR canonical_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'separation',(SELECT count(*) FROM person_identity_separation_rules WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be') OR other_person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'nonperson',(SELECT count(*) FROM person_nonperson_rules_v1 WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'show_credits',(SELECT count(*) FROM person_show_credits WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be')),'pair_audits',(SELECT count(*) FROM person_pair_lane_audit WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'))),
'episode_sources',COALESCE((SELECT jsonb_agg(jsonb_build_array(e.id,e.podcast_id,e.title,e.description,e.episode_url,e.published_at) ORDER BY e.id) FROM episodes e WHERE e.id IN(SELECT m.episode_id FROM person_episode_mentions m WHERE m.person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'))),'[]'::jsonb)) $fn$;
CREATE OR REPLACE FUNCTION public.award_csernus_identity_hash_v1(v jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$ SELECT encode(sha256(convert_to(v::text,'UTF8')),'hex') $fn$;
-- Ignore only ordinary updated_at change caused by restoring source profile row.
CREATE OR REPLACE FUNCTION public.award_csernus_identity_semantic_v1(v jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$ SELECT jsonb_set(v,'{people}',COALESCE((SELECT jsonb_agg(x-'updated_at' ORDER BY x->>'id') FROM jsonb_array_elements(v->'people') x),'[]'::jsonb)) $fn$;
CREATE OR REPLACE FUNCTION public.award_csernus_identity_rekey_v1(v jsonb,k text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$ SELECT COALESCE(jsonb_agg(x ORDER BY CASE WHEN k IN('links','dispositions') THEN x->>'person_id' ELSE x->>'id' END,CASE WHEN k IN('links','dispositions') THEN x->>'episode_id' END),'[]'::jsonb)
 FROM (SELECT CASE WHEN x->>'person_id'='4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4' THEN x||jsonb_build_object('person_id','d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be') ELSE x END x FROM jsonb_array_elements(v) x) q $fn$;
CREATE OR REPLACE FUNCTION public.award_csernus_identity_lock_v1()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('award-csernus-identity-merge-v1'));
 BEGIN
 PERFORM 1 FROM people WHERE id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM 1 FROM person_episode_mentions WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM 1 FROM person_pair_dispositions WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY person_id,episode_id FOR UPDATE NOWAIT;
 PERFORM 1 FROM person_aliases WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM 1 FROM person_podcast_map WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM 1 FROM person_relevance_work WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY person_id,episode_id FOR UPDATE NOWAIT;
 PERFORM 1 FROM person_ai_review_jobs WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid) ORDER BY id FOR UPDATE NOWAIT;
 PERFORM 1 FROM episodes WHERE id IN(SELECT episode_id FROM person_episode_mentions WHERE person_id IN('4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'::uuid,'d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'::uuid)) ORDER BY id FOR UPDATE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN RETURN false; END;
 RETURN true;
END $fn$;
CREATE OR REPLACE FUNCTION public.award_csernus_identity_apply_v1(_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'UTC'
AS $fn$
DECLARE old_s jsonb; new_s jsonb; run_id uuid; rule_id uuid; k text; n int; src_people jsonb; dst_people jsonb;
 ver constant text:='award-csernus-identity-merge-v1'; src constant uuid:='4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'; dst constant uuid:='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be';
 proof constant text:='Official publisher identity cross-reference: Jaffa https://jaffa.hu/csernus-imre-oroszlanok-es-farkasok credits Csernus Imre, Dr.; contemporaneous Partizán publisher episode https://rss.com/podcasts/partizan-podcast/1957384 identifies Csernus Imre psychiatrist and links that exact book; Jaffa https://jaffa.hu/csernus-a-magyar credits the same author under Dr. Existing named guest proofs preserved; role categorization independent.';
BEGIN
 IF NOT public.award_csernus_identity_lock_v1() THEN RETURN jsonb_build_object('outcome','busy'); END IF;
 IF EXISTS(SELECT 1 FROM person_identity_repair_runs r WHERE r.version=ver AND r.completed_at IS NOT NULL AND COALESCE(r.summary->>'undone_at','')='') THEN RETURN jsonb_build_object('outcome','already_applied'); END IF;
 IF EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id IN(src,dst) AND w.lease_until>now()) OR EXISTS(SELECT 1 FROM person_ai_review_jobs j WHERE j.person_id IN(src,dst) AND j.status IS DISTINCT FROM 'completed') THEN RETURN jsonb_build_object('outcome','active_work'); END IF;
 IF EXISTS(SELECT 1 FROM people p WHERE p.id NOT IN(src,dst) AND p.normalized_name IN('csernus imre','dr. csernus imre','dr csernus imre') AND p.identity_status IS DISTINCT FROM 'merged_into') OR
 EXISTS(SELECT 1 FROM person_name_variant_forms f JOIN person_name_variant_rules r ON r.id=f.rule_id WHERE r.active AND f.normalized_form IN('csernus imre','dr. csernus imre','dr csernus imre')) THEN RETURN jsonb_build_object('outcome','name_conflict'); END IF;
 IF public.person_canonical_identity_id_v1(src) IS DISTINCT FROM src OR public.person_canonical_identity_id_v1(dst) IS DISTINCT FROM dst THEN RETURN jsonb_build_object('outcome','canonical_changed'); END IF;
 old_s:=public.award_csernus_identity_state_v1();
 IF public.award_csernus_identity_hash_v1(old_s) IS DISTINCT FROM '3cbbe657cc4b57894311fde504f7848557a53194155160a924a3a8d6d5bee735' THEN RETURN jsonb_build_object('outcome','exact_scope_changed','current_hash',public.award_csernus_identity_hash_v1(old_s)); END IF;
 IF EXISTS(SELECT 1 FROM person_episode_mentions a JOIN person_episode_mentions b ON a.episode_id=b.episode_id WHERE a.person_id=src AND b.person_id=dst)
 OR EXISTS(SELECT 1 FROM person_pair_dispositions a JOIN person_pair_dispositions b ON a.episode_id=b.episode_id WHERE a.person_id=src AND b.person_id=dst)
 OR EXISTS(SELECT 1 FROM person_podcast_map a JOIN person_podcast_map b ON a.podcast_id=b.podcast_id AND a.role=b.role WHERE a.person_id=src AND b.person_id=dst)
 OR EXISTS(SELECT 1 FROM person_aliases a JOIN person_aliases b ON a.normalized_alias=b.normalized_alias WHERE a.person_id=src AND b.person_id=dst) THEN RETURN jsonb_build_object('outcome','collision'); END IF;
 IF NOT EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id=src AND v.episode_id='0a1a2d24-6e5b-411d-9058-68e6214a98e8' AND v.verified AND v.page_role='participant' AND v.mention_type='guest' AND public.person_link_trusted_v1(v.person_id,v.validation_source)) OR
 NOT EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id=dst AND v.episode_id='0e87b966-7264-4a93-a292-8ae3440c13a9' AND v.verified AND v.page_role='participant' AND v.mention_type='guest' AND public.person_link_trusted_v1(v.person_id,v.validation_source)) THEN RETURN jsonb_build_object('outcome','anchor_changed'); END IF;
 IF NOT COALESCE(_apply,false) THEN RETURN jsonb_build_object('outcome','ready','source',src,'canonical',dst,'public_links',jsonb_array_length(old_s->'links'),'scope_hash','3cbbe657cc4b57894311fde504f7848557a53194155160a924a3a8d6d5bee735'); END IF;
 INSERT INTO person_identity_repair_runs(version) VALUES(ver) RETURNING id INTO run_id;
 INSERT INTO person_identity_repair_backup(run_id,table_name,row_data) VALUES(run_id,'award_csernus_scope_before',old_s-'episode_sources');
 -- Move only conflict-free source rows, retaining IDs, all role/status/evidence, and other columns exactly.
 UPDATE person_episode_mentions SET person_id=dst WHERE person_id=src;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>4 THEN RAISE EXCEPTION 'expected exactly four mention rows'; END IF;
 UPDATE person_pair_dispositions SET person_id=dst WHERE person_id=src;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'expected exactly three dispositions'; END IF;
 UPDATE person_aliases SET person_id=dst WHERE person_id=src;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'expected exactly one alias'; END IF;
 UPDATE person_podcast_map SET person_id=dst WHERE person_id=src;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'expected exactly three maps'; END IF;
 INSERT INTO person_identity_merge_rules(source_person_id,canonical_person_id,evidence,version,run_id) VALUES(src,dst,proof,ver,run_id);
 INSERT INTO person_name_variant_rules(person_id,base_name,scope,evidence,run_id) VALUES(dst,'Csernus Imre','global',proof,run_id) RETURNING id INTO rule_id;
 INSERT INTO person_name_variant_forms(rule_id,normalized_form) VALUES(rule_id,public.person_text_fold_v1('Dr. Csernus Imre')),(rule_id,public.person_text_fold_v1('Dr Csernus Imre'));
 UPDATE people SET identity_status='merged_into',ai_duplicate_of_person_id=dst,is_public=false,is_indexable=false,is_browsable_in_people_hub=false,activation_status='inactive',ai_recommended_action='hide',duplicate_candidate=false,needs_human_review_identity=false WHERE id=src;
 new_s:=public.award_csernus_identity_state_v1();
 FOREACH k IN ARRAY ARRAY['mentions','dispositions','aliases','maps','links'] LOOP
  IF new_s->k IS DISTINCT FROM public.award_csernus_identity_rekey_v1(old_s->k,k) THEN RAISE EXCEPTION 'relationship changed beyond rekey: %',k; END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['work','jobs','topic_clusters','other_refs','episode_sources'] LOOP
  IF new_s->k IS DISTINCT FROM old_s->k THEN RAISE EXCEPTION 'unrelated data changed: %',k; END IF;
 END LOOP;
 SELECT x INTO src_people FROM jsonb_array_elements(new_s->'people') x WHERE x->>'id'=src::text;
 SELECT x INTO dst_people FROM jsonb_array_elements(new_s->'people') x WHERE x->>'id'=dst::text;
 IF dst_people IS DISTINCT FROM (SELECT x FROM jsonb_array_elements(old_s->'people') x WHERE x->>'id'=dst::text)
 OR src_people-ARRAY['identity_status','ai_duplicate_of_person_id','is_public','is_indexable','is_browsable_in_people_hub','activation_status','ai_recommended_action','duplicate_candidate','needs_human_review_identity','updated_at'] IS DISTINCT FROM ((SELECT x FROM jsonb_array_elements(old_s->'people') x WHERE x->>'id'=src::text)-ARRAY['identity_status','ai_duplicate_of_person_id','is_public','is_indexable','is_browsable_in_people_hub','activation_status','ai_recommended_action','duplicate_candidate','needs_human_review_identity','updated_at']) THEN RAISE EXCEPTION 'profile changed beyond scoped redirect fields'; END IF;
 IF public.resolve_person_redirect_v1('dr-csernus-imre') IS DISTINCT FROM 'csernus-imre' OR
 public.person_canonical_identity_id_v1(src) IS DISTINCT FROM dst OR
 NOT EXISTS(SELECT 1 FROM public.resolve_person_name_variant_v1('Dr. Csernus Imre',NULL) r WHERE r.person_id=dst) OR
 NOT EXISTS(SELECT 1 FROM public.resolve_person_name_variant_v1('Dr Csernus Imre',NULL) r WHERE r.person_id=dst) THEN RAISE EXCEPTION 'canonical redirect or name variant failed'; END IF;
 IF jsonb_array_length(new_s->'links')<>23 THEN RAISE EXCEPTION 'public link loss'; END IF;
 UPDATE person_identity_repair_runs r SET completed_at=now(),summary=jsonb_build_object('source',src,'canonical',dst,'public_links',23,'variant_rule',rule_id,'before_hash','3cbbe657cc4b57894311fde504f7848557a53194155160a924a3a8d6d5bee735','before_semantic_hash',public.award_csernus_identity_hash_v1(public.award_csernus_identity_semantic_v1(old_s)),'after_hash',public.award_csernus_identity_hash_v1(new_s)) WHERE r.id=run_id;
 RETURN jsonb_build_object('outcome','applied','run_id',run_id,'public_links',23,'cache_refresh','separate');
END $fn$;
CREATE OR REPLACE FUNCTION public.undo_award_csernus_identity_v1(_run uuid,_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'UTC'
AS $fn$
DECLARE r person_identity_repair_runs%ROWTYPE; st jsonb; before_s jsonb; person_before people%ROWTYPE; x jsonb; n int;
 src constant uuid:='4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4'; dst constant uuid:='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be'; ver constant text:='award-csernus-identity-merge-v1';
BEGIN
 IF NOT public.award_csernus_identity_lock_v1() THEN RETURN jsonb_build_object('outcome','busy'); END IF;
 SELECT * INTO r FROM person_identity_repair_runs z WHERE z.id=_run AND z.version=ver AND z.completed_at IS NOT NULL AND COALESCE(z.summary->>'undone_at','')='' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('outcome','not_active'); END IF;
 IF EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id IN(src,dst) AND w.lease_until>now()) THEN RETURN jsonb_build_object('outcome','active_work'); END IF;
 st:=public.award_csernus_identity_state_v1();
 IF public.award_csernus_identity_hash_v1(st) IS DISTINCT FROM r.summary->>'after_hash' THEN RETURN jsonb_build_object('outcome','after_state_changed'); END IF;
 IF EXISTS(SELECT 1 FROM person_identity_repair_events ev WHERE ev.created_at>r.completed_at AND (ev.source_person_id IN(src,dst) OR ev.canonical_person_id IN(src,dst))) THEN RETURN jsonb_build_object('outcome','later_identity_event'); END IF;
 SELECT row_data INTO before_s FROM person_identity_repair_backup WHERE run_id=_run AND table_name='award_csernus_scope_before';
 IF before_s IS NULL THEN RAISE EXCEPTION 'missing source snapshot'; END IF;
 IF NOT COALESCE(_apply,false) THEN RETURN jsonb_build_object('outcome','ready_undo','run_id',_run); END IF;
 -- Remove exact own rules before restoring source IDs so existing canonicalization triggers cannot re-route the rollback.
 DELETE FROM person_name_variant_forms WHERE rule_id=(r.summary->>'variant_rule')::uuid;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>2 THEN RAISE EXCEPTION 'variant forms changed'; END IF;
 DELETE FROM person_name_variant_rules WHERE id=(r.summary->>'variant_rule')::uuid AND run_id=_run AND person_id=dst;
 IF NOT FOUND THEN RAISE EXCEPTION 'variant rule changed'; END IF;
 DELETE FROM person_identity_merge_rules WHERE source_person_id=src AND canonical_person_id=dst AND run_id=_run AND version=ver;
 IF NOT FOUND THEN RAISE EXCEPTION 'merge rule changed'; END IF;
 FOR x IN SELECT * FROM jsonb_array_elements(before_s->'mentions') WHERE value->>'person_id'=src::text LOOP
  UPDATE person_episode_mentions SET person_id=src WHERE id=(x->>'id')::uuid AND person_id=dst; IF NOT FOUND THEN RAISE EXCEPTION 'mention changed'; END IF;
 END LOOP;
 FOR x IN SELECT * FROM jsonb_array_elements(before_s->'dispositions') WHERE value->>'person_id'=src::text LOOP
  UPDATE person_pair_dispositions SET person_id=src WHERE person_id=dst AND episode_id=(x->>'episode_id')::uuid; IF NOT FOUND THEN RAISE EXCEPTION 'disposition changed'; END IF;
 END LOOP;
 FOR x IN SELECT * FROM jsonb_array_elements(before_s->'aliases') WHERE value->>'person_id'=src::text LOOP
  UPDATE person_aliases SET person_id=src WHERE id=(x->>'id')::uuid AND person_id=dst; IF NOT FOUND THEN RAISE EXCEPTION 'alias changed'; END IF;
 END LOOP;
 FOR x IN SELECT * FROM jsonb_array_elements(before_s->'maps') WHERE value->>'person_id'=src::text LOOP
  UPDATE person_podcast_map SET person_id=src WHERE id=(x->>'id')::uuid AND person_id=dst; IF NOT FOUND THEN RAISE EXCEPTION 'map changed'; END IF;
 END LOOP;
 SELECT * INTO person_before FROM jsonb_populate_record(NULL::people,(SELECT q.value FROM jsonb_array_elements(before_s->'people') q(value) WHERE q.value->>'id'=src::text));
 UPDATE people SET identity_status=person_before.identity_status,ai_duplicate_of_person_id=person_before.ai_duplicate_of_person_id,is_public=person_before.is_public,is_indexable=person_before.is_indexable,is_browsable_in_people_hub=person_before.is_browsable_in_people_hub,activation_status=person_before.activation_status,ai_recommended_action=person_before.ai_recommended_action,duplicate_candidate=person_before.duplicate_candidate,needs_human_review_identity=person_before.needs_human_review_identity WHERE id=src;
 IF public.award_csernus_identity_hash_v1(public.award_csernus_identity_semantic_v1(public.award_csernus_identity_state_v1())) IS DISTINCT FROM r.summary->>'before_semantic_hash' THEN RAISE EXCEPTION 'exact semantic rollback failed'; END IF;
 UPDATE person_identity_repair_runs SET summary=summary||jsonb_build_object('undone_at',now(),'undo_note','Only ordinary source people updated_at changed; no cache refresh') WHERE id=_run;
 RETURN jsonb_build_object('outcome','undone','run_id',_run);
END $fn$;
REVOKE ALL ON FUNCTION public.award_csernus_identity_state_v1() FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_state_v1() TO service_role;
REVOKE ALL ON FUNCTION public.award_csernus_identity_hash_v1(jsonb) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_hash_v1(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.award_csernus_identity_semantic_v1(jsonb) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_semantic_v1(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.award_csernus_identity_rekey_v1(jsonb,text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_rekey_v1(jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION public.award_csernus_identity_lock_v1() FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_lock_v1() TO service_role;
REVOKE ALL ON FUNCTION public.award_csernus_identity_apply_v1(boolean) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_apply_v1(boolean) TO service_role;
REVOKE ALL ON FUNCTION public.undo_award_csernus_identity_v1(uuid,boolean) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.undo_award_csernus_identity_v1(uuid,boolean) TO service_role;

REVOKE ALL ON FUNCTION public.award_csernus_identity_link_projection_v1(jsonb) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.award_csernus_identity_link_projection_v1(jsonb) TO service_role;
