-- Managed migration pending. Exact reviewed fixture only; no automatic writes.
-- The generic person_role_label_anchor_v1 remains unchanged. This separate reviewed
-- proof is scoped to one canonical identity, two publisher-specific interview rows.
CREATE OR REPLACE FUNCTION public.award_reviewed_guest_manifest_v1()
RETURNS TABLE(person_id uuid,episode_id uuid,source_hash text,mention_hash text,disposition_hash text,identity_hash text,anchor_id uuid,anchor_source_hash text,anchor_mention_hash text,anchor_disposition_hash text,proof jsonb)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$
 VALUES
 ('2c3c1f96-4f83-4027-84f2-ed8b34437f08'::uuid,'00f274fe-893c-4067-a55e-e1231aaabd9e'::uuid,'bdaff87bf6077ad1be988e1b653404c969c4ebde2fdbd77a4a8a3806f4ba344c','0c86cba417fb2d26a7f91c706324937d8655c93b78924fac98bb55adfb1d88b1','f47a958543a367e6c281cc5c6fdaac070d71eedd69aa3b251e498b7f631e746e','069a75fc7b89b37bb0fad3a8e2e3dc5635e4b3563bf861cac952f069ef423cb2','bddbccd1-c647-401d-a9c2-ef7f926efa19'::uuid,'cfc76307264d07e7421b8b4d616bc7253a9dabe8863f1937e0ea54003ffb0ec7','842587bdde50651502680cb043ec5ffe97028abe72b5715ad5242d7d5e9a78e4','fe6d5574d8a91c67dc77588deca25b80d1f20e1ff06085255c3dc2b61fff0edd', $proof${"rule":"award-reviewed-guest-pair-v1","reviewer":"external_review:podiverzum_award_source_verification","reviewed_on":"2026-12-27","identity":"Kun Bálint, Carson Coma (billentyű, ének)","identity_sources":["https://supermanagement.hu/carson-coma/","https://mupa.hu/program/vilagzene-jazz-konnyuzene/a-kordbarsony-dzsesszklub-bemutatja-carson-coma-ensemble-2022-12-19_20-00-bbnh"],"anchor_source":"https://www.klubradio.hu/archivum/basszus-2023-augusztus-22-kedd-2000-35201","episode_publisher":"https://www.youtube.com/watch?v=tufiUw2Q8aQ","source_quote":"Kun Bálint és Gaál Péter ült be Juhász Bálint mellé a Hajnali Kör stúdiójába","context_quote":"beszélgetésre a Carson Coma két tagjával","role_reason":"A Park FM kiadói leírása név szerint azonosítja Kun Bálintot a Carson Coma két stúdióvendégének egyikeként."}$proof$::jsonb),
 ('2c3c1f96-4f83-4027-84f2-ed8b34437f08'::uuid,'8741a44b-f727-4822-8c72-9ff0a44fa23c'::uuid,'658fc7fdb7b4d3ba7d3f1f2a8e521702efd1fa4e716ae25a68fffe18f3ea70bd','4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945','74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b','069a75fc7b89b37bb0fad3a8e2e3dc5635e4b3563bf861cac952f069ef423cb2','bddbccd1-c647-401d-a9c2-ef7f926efa19'::uuid,'cfc76307264d07e7421b8b4d616bc7253a9dabe8863f1937e0ea54003ffb0ec7','842587bdde50651502680cb043ec5ffe97028abe72b5715ad5242d7d5e9a78e4','fe6d5574d8a91c67dc77588deca25b80d1f20e1ff06085255c3dc2b61fff0edd', $proof${"rule":"award-reviewed-guest-pair-v1","reviewer":"external_review:podiverzum_award_source_verification","reviewed_on":"2026-12-27","identity":"Kun Bálint, Carson Coma (billentyű, ének)","identity_sources":["https://supermanagement.hu/carson-coma/","https://mupa.hu/program/vilagzene-jazz-konnyuzene/a-kordbarsony-dzsesszklub-bemutatja-carson-coma-ensemble-2022-12-19_20-00-bbnh"],"anchor_source":"https://www.klubradio.hu/archivum/basszus-2023-augusztus-22-kedd-2000-35201","episode_publisher":"https://telex.hu/after/2024/07/08/szelektor-2024-after","source_quote":"Csinszkával, Vereczkey Ákossal (Electronic Beats) és Kun Bálinttal (Carson Coma).","context_quote":"Az After+ legújabb adásában a Szelektor tehetségkutató céljáról és a magyar könnyűzene helyzetéről beszélgettünk","role_reason":"A Telex After+ kiadói leírása név szerint a beszélgetés résztvevőjeként és a Carson Coma tagjaként azonosítja Kun Bálintot."}$proof$::jsonb);
$fn$;
CREATE OR REPLACE FUNCTION public.award_reviewed_guest_pair_state_v1(_person uuid,_episode uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'UTC'
AS $fn$
 SELECT jsonb_build_object('identity_hash', (SELECT encode(sha256(convert_to((jsonb_build_array(p.id,p.name,p.normalized_name,p.slug,p.disambiguation_context,p.disambiguation_label,p.identity_status,p.identity_ambiguous,p.duplicate_candidate,p.needs_human_review_identity,p.ai_duplicate_of_person_id,p.ai_review_status,p.ai_recommended_action,p.activation_status,p.is_public,p.is_indexable,p.is_browsable_in_people_hub,p.manual_approved,p.astra_verdict,p.canonical_identity_key,p.wikidata_id,p.date_of_birth,p.date_of_death,p.is_historical))::text,'UTF8')),'hex') FROM people p WHERE p.id=_person),
 'source_hash',(SELECT encode(sha256(convert_to((jsonb_build_array(e.id,e.podcast_id,e.title,e.description,e.episode_url,e.published_at,pod.language_decision,pod.is_hungarian))::text,'UTF8')),'hex') FROM episodes e JOIN podcasts pod ON pod.id=e.podcast_id WHERE e.id=_episode),
 'mentions',COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM person_episode_mentions m WHERE m.person_id=_person AND m.episode_id=_episode),'[]'::jsonb),
 'disposition',COALESCE((SELECT to_jsonb(d) FROM person_pair_dispositions d WHERE d.person_id=_person AND d.episode_id=_episode),'null'::jsonb))
$fn$;
CREATE OR REPLACE FUNCTION public.award_reviewed_guest_json_hash_v1(v jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $fn$ SELECT encode(sha256(convert_to(v::text,'UTF8')),'hex') $fn$;
-- Only scoped counts derived from canonical public links, preserving identity metadata.
CREATE OR REPLACE FUNCTION public.award_reviewed_guest_refresh_counts_v1(_person uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
 UPDATE people p SET gated_episode_count=x.n,gated_podcast_count=x.pod,episode_count=x.n,podcast_count=x.pod,
 participant_count=x.participants,guest_count=x.guests,host_count=x.hosts,subject_count=x.subjects,mention_count=x.mentions,latest_episode_at=x.latest
 FROM (SELECT count(*)::int n,count(DISTINCT podcast_id)::int pod,max(published_at) latest,
 count(*) FILTER(WHERE page_role='participant')::int participants,
 count(*) FILTER(WHERE page_role='participant' AND mention_type='guest')::int guests,
 count(*) FILTER(WHERE page_role='participant' AND mention_type='host')::int hosts,
 count(*) FILTER(WHERE page_role='subject')::int subjects,count(*) FILTER(WHERE page_role='mention')::int mentions
 FROM person_public_episode_links_v1 WHERE person_id=_person) x WHERE p.id=_person AND EXISTS(SELECT 1 FROM public.award_reviewed_guest_manifest_v1() f WHERE f.person_id=_person)
$fn$;
CREATE OR REPLACE FUNCTION public.award_reviewed_guest_pair_v1(_episode uuid,_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'UTC'
AS $fn$
DECLARE f record; st jsonb; ast jsonb; after_st jsonb; b text; mid uuid; n integer; aid bigint; ep episodes%ROWTYPE; ev jsonb; ver constant text:='award-reviewed-guest-pair-v1';
BEGIN
 SELECT * INTO f FROM public.award_reviewed_guest_manifest_v1() m WHERE m.episode_id=_episode;
 IF NOT FOUND THEN RETURN jsonb_build_object('outcome','not_in_manifest'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext('person_pair:'||f.person_id::text||':'||_episode::text));
 -- Lock parent rows as well: serializes profile, feed and FK-backed new mention writes.
 BEGIN
  PERFORM 1 FROM people WHERE id=f.person_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM episodes WHERE id IN(_episode,f.anchor_id) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_episode_mentions WHERE person_id=f.person_id AND episode_id IN(_episode,f.anchor_id) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_pair_dispositions WHERE person_id=f.person_id AND episode_id IN(_episode,f.anchor_id) ORDER BY episode_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_relevance_work WHERE person_id=f.person_id AND episode_id IN(_episode,f.anchor_id) ORDER BY episode_id FOR UPDATE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN RETURN jsonb_build_object('outcome','busy_retry'); END;
 IF EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id=f.person_id AND w.episode_id IN(_episode,f.anchor_id) AND w.lease_until>now()) THEN RETURN jsonb_build_object('outcome','live_lease'); END IF;
 IF public.person_canonical_identity_id_v1(f.person_id) IS DISTINCT FROM f.person_id THEN RETURN jsonb_build_object('outcome','canonical_changed'); END IF;
 st:=public.award_reviewed_guest_pair_state_v1(f.person_id,_episode);
 ast:=public.award_reviewed_guest_pair_state_v1(f.person_id,f.anchor_id);
 IF st->>'identity_hash' IS DISTINCT FROM f.identity_hash THEN RETURN jsonb_build_object('outcome','identity_changed'); END IF;
 IF st->>'source_hash' IS DISTINCT FROM f.source_hash THEN RETURN jsonb_build_object('outcome','source_changed'); END IF;
 IF ast->>'source_hash' IS DISTINCT FROM f.anchor_source_hash OR public.award_reviewed_guest_json_hash_v1(ast->'mentions') IS DISTINCT FROM f.anchor_mention_hash OR public.award_reviewed_guest_json_hash_v1(ast->'disposition') IS DISTINCT FROM f.anchor_disposition_hash
 OR NOT EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id=f.person_id AND v.episode_id=f.anchor_id AND v.verified AND v.page_role='participant' AND v.mention_type='guest' AND public.person_link_trusted_v1(v.person_id,v.validation_source)) THEN RETURN jsonb_build_object('outcome','anchor_changed'); END IF;
 b:=public.person_role_label_block_v1(f.person_id,_episode);
 IF b IS NOT NULL THEN RETURN jsonb_build_object('outcome','blocked','reason',b); END IF;
 IF public.award_reviewed_guest_json_hash_v1(st->'mentions') IS DISTINCT FROM f.mention_hash OR public.award_reviewed_guest_json_hash_v1(st->'disposition') IS DISTINCT FROM f.disposition_hash THEN RETURN jsonb_build_object('outcome','pair_changed'); END IF;
 IF NOT EXISTS(SELECT 1 FROM people p WHERE p.id=f.person_id AND p.is_public AND p.is_indexable AND p.is_browsable_in_people_hub AND p.activation_status='active') THEN RETURN jsonb_build_object('outcome','person_not_public'); END IF;
 SELECT * INTO ep FROM episodes WHERE id=_episode;
 IF position(f.proof->>'source_quote' IN ep.description)=0 OR position(f.proof->>'context_quote' IN ep.description)=0
 OR NOT EXISTS(SELECT 1 FROM episode_cards c WHERE c.episode_id=ep.id AND c.podcast_id=ep.podcast_id) THEN RETURN jsonb_build_object('outcome','source_quote_or_card_missing'); END IF;
 IF EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id=f.person_id AND v.episode_id=_episode) THEN RETURN jsonb_build_object('outcome','already_public'); END IF;
 IF NOT COALESCE(_apply,false) THEN RETURN jsonb_build_object('outcome','ready','episode_id',_episode,'existing_mentions',jsonb_array_length(st->'mentions'),'source_hash',f.source_hash,'proof',f.proof); END IF;
 ev:=f.proof||jsonb_build_object('source_hash',f.source_hash,'canonical_person_id',f.person_id,'anchor_episode_id',f.anchor_id,'verified_at',now());
 IF jsonb_array_length(st->'mentions')=1 THEN
   UPDATE person_episode_mentions m SET mention_type='guest',role_type='participant',relevance_status='accepted',validation_source='external_review_award_guest_v1',
   confidence=1,final_relevance_score=1,role_confidence=1,evidence=f.proof->>'source_quote',source='external_review_award_guest_v1',
   source_evidence=m.source_evidence||jsonb_build_object(ver,ev),role_reason=f.proof->>'role_reason'
   WHERE m.id=(st->'mentions'->0->>'id')::uuid AND m.relevance_status='needs_review' AND m.mention_type='mentioned' AND m.role_type='mention'
   RETURNING m.id INTO mid;
   IF NOT FOUND THEN RAISE EXCEPTION 'exact existing mention changed'; END IF;
 ELSIF jsonb_array_length(st->'mentions')=0 THEN
   INSERT INTO person_episode_mentions(person_id,episode_id,podcast_id,mention_type,role_type,relevance_status,validation_source,confidence,final_relevance_score,role_confidence,evidence,source,source_evidence,role_reason)
   VALUES(f.person_id,_episode,ep.podcast_id,'guest','participant','accepted','external_review_award_guest_v1',1,1,1,f.proof->>'source_quote','external_review_award_guest_v1',jsonb_build_object(ver,ev),f.proof->>'role_reason') RETURNING id INTO mid;
   IF mid IS NULL THEN RAISE EXCEPTION 'insert suppressed'; END IF;
 ELSE RAISE EXCEPTION 'multiple mentions not allowed'; END IF;
 IF st->'disposition'='null'::jsonb THEN
   INSERT INTO person_pair_dispositions(person_id,episode_id,disposition,reason_code,source_fingerprint,policy_version,decided_by,detail,reopen_on_source_change)
   VALUES(f.person_id,_episode,'decided_accepted','accepted_link',f.source_hash,ver,'external_review:award_guest_pair_v1',jsonb_build_object(ver,ev),false);
 ELSE
   UPDATE person_pair_dispositions d SET disposition='decided_accepted',reason_code='accepted_link',source_fingerprint=f.source_hash,policy_version=ver,decided_by='external_review:award_guest_pair_v1',
   detail=d.detail||jsonb_build_object(ver,ev),reopen_on_source_change=false,updated_at=now()
   WHERE d.person_id=f.person_id AND d.episode_id=_episode AND d.disposition='evidence_pending';
   IF NOT FOUND THEN RAISE EXCEPTION 'exact disposition changed'; END IF;
 END IF;
 after_st:=public.award_reviewed_guest_pair_state_v1(f.person_id,_episode);
 IF jsonb_array_length(after_st->'mentions')<>1 OR after_st->'mentions'->0->>'id' IS DISTINCT FROM mid::text
 OR after_st->'mentions'->0->>'mention_type' IS DISTINCT FROM 'guest' OR after_st->'mentions'->0->>'validation_source' IS DISTINCT FROM 'external_review_award_guest_v1'
 OR after_st->'disposition'->>'disposition' IS DISTINCT FROM 'decided_accepted' 
 OR NOT EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id=f.person_id AND v.episode_id=_episode AND v.verified AND v.page_role='participant' AND v.mention_type='guest' AND public.person_link_trusted_v1(v.person_id,v.validation_source)) THEN RAISE EXCEPTION 'canonical public verification failed'; END IF;
 INSERT INTO person_pair_lane_audit(lane,action,person_id,episode_id,mention_id,rule_version,before_state,after_state,evidence)
 VALUES('award_reviewed_guest','accept',f.person_id,_episode,mid,ver,st,after_st,ev) RETURNING id INTO aid;
 PERFORM public.award_reviewed_guest_refresh_counts_v1(f.person_id);
 RETURN jsonb_build_object('outcome','applied','audit_id',aid,'episode_id',_episode);
END $fn$;
CREATE OR REPLACE FUNCTION public.undo_award_reviewed_guest_pair_v1(_audit_id bigint,_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'UTC'
AS $fn$
DECLARE a person_pair_lane_audit%ROWTYPE; f record; st jsonb; prior_m person_episode_mentions%ROWTYPE; prior_d person_pair_dispositions%ROWTYPE; saved text; n integer;
BEGIN
 SELECT * INTO a FROM person_pair_lane_audit WHERE id=_audit_id AND lane='award_reviewed_guest' AND action='accept' AND rule_version='award-reviewed-guest-pair-v1' AND undone_at IS NULL;
 IF NOT FOUND THEN RETURN jsonb_build_object('outcome','not_active'); END IF;
 SELECT * INTO f FROM public.award_reviewed_guest_manifest_v1() m WHERE m.person_id=a.person_id AND m.episode_id=a.episode_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('outcome','not_in_manifest'); END IF;
 IF a.before_state->>'identity_hash' IS DISTINCT FROM f.identity_hash OR a.before_state->>'source_hash' IS DISTINCT FROM f.source_hash
 OR public.award_reviewed_guest_json_hash_v1(a.before_state->'mentions') IS DISTINCT FROM f.mention_hash
 OR public.award_reviewed_guest_json_hash_v1(a.before_state->'disposition') IS DISTINCT FROM f.disposition_hash THEN RETURN jsonb_build_object('outcome','audit_manifest_mismatch'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext('person_pair:'||a.person_id::text||':'||a.episode_id::text));
 BEGIN
  PERFORM 1 FROM people WHERE id=a.person_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM episodes WHERE id IN(a.episode_id,f.anchor_id) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_episode_mentions WHERE person_id=a.person_id AND episode_id IN(a.episode_id,f.anchor_id) ORDER BY id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_pair_dispositions WHERE person_id=a.person_id AND episode_id IN(a.episode_id,f.anchor_id) ORDER BY episode_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_relevance_work WHERE person_id=a.person_id AND episode_id IN(a.episode_id,f.anchor_id) ORDER BY episode_id FOR UPDATE NOWAIT;
  PERFORM 1 FROM person_pair_lane_audit WHERE id=_audit_id FOR UPDATE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN RETURN jsonb_build_object('outcome','busy_retry'); END;
 IF EXISTS(SELECT 1 FROM person_relevance_work w WHERE w.person_id=a.person_id AND w.episode_id IN(a.episode_id,f.anchor_id) AND w.lease_until>now()) THEN RETURN jsonb_build_object('outcome','live_lease'); END IF;
 IF public.person_canonical_identity_id_v1(a.person_id) IS DISTINCT FROM a.person_id THEN RETURN jsonb_build_object('outcome','canonical_changed'); END IF;
 st:=public.award_reviewed_guest_pair_state_v1(a.person_id,a.episode_id);
 IF st IS DISTINCT FROM a.after_state THEN RETURN jsonb_build_object('outcome','after_state_changed'); END IF;
 IF NOT COALESCE(_apply,false) THEN RETURN jsonb_build_object('outcome','ready_undo','audit_id',_audit_id); END IF;
 -- Existing narrowly scoped reviewed-person undo switch, only after full audited after-state CAS.
 saved:=current_setting('podiverzum.reviewed_person_undo',true);
 PERFORM set_config('podiverzum.reviewed_person_undo','on',true);
 IF jsonb_array_length(a.before_state->'mentions')=0 THEN
  DELETE FROM person_episode_mentions WHERE id=a.mention_id AND person_id=a.person_id AND episode_id=a.episode_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'inserted row missing'; END IF;
 ELSE
  SELECT * INTO prior_m FROM jsonb_populate_record(NULL::person_episode_mentions,a.before_state->'mentions'->0);
  UPDATE person_episode_mentions SET mention_type=prior_m.mention_type,role_type=prior_m.role_type,relevance_status=prior_m.relevance_status,validation_source=prior_m.validation_source,
  confidence=prior_m.confidence,final_relevance_score=prior_m.final_relevance_score,role_confidence=prior_m.role_confidence,evidence=prior_m.evidence,source=prior_m.source,
  source_evidence=prior_m.source_evidence,role_reason=prior_m.role_reason WHERE id=a.mention_id AND person_id=a.person_id AND episode_id=a.episode_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'old mention missing'; END IF;
 END IF;
 IF a.before_state->'disposition'='null'::jsonb THEN
  DELETE FROM person_pair_dispositions WHERE person_id=a.person_id AND episode_id=a.episode_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'inserted disposition missing'; END IF;
 ELSE
  SELECT * INTO prior_d FROM jsonb_populate_record(NULL::person_pair_dispositions,a.before_state->'disposition');
  UPDATE person_pair_dispositions SET disposition=prior_d.disposition,reason_code=prior_d.reason_code,source_fingerprint=prior_d.source_fingerprint,policy_version=prior_d.policy_version,decided_by=prior_d.decided_by,
  detail=prior_d.detail,reopen_on_source_change=prior_d.reopen_on_source_change,updated_at=prior_d.updated_at WHERE person_id=a.person_id AND episode_id=a.episode_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'old disposition missing'; END IF;
 END IF;
 PERFORM set_config('podiverzum.reviewed_person_undo',COALESCE(saved,''),true);
 IF public.award_reviewed_guest_pair_state_v1(a.person_id,a.episode_id) IS DISTINCT FROM a.before_state THEN RAISE EXCEPTION 'exact rollback failed'; END IF;
 UPDATE person_pair_lane_audit SET undone_at=now(),undone_by='external_review:award_guest_pair_v1' WHERE id=_audit_id AND undone_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'audit changed'; END IF;
 PERFORM public.award_reviewed_guest_refresh_counts_v1(a.person_id);
 RETURN jsonb_build_object('outcome','undone','audit_id',_audit_id);
END $fn$;
REVOKE ALL ON FUNCTION public.award_reviewed_guest_manifest_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_reviewed_guest_manifest_v1() TO service_role;
REVOKE ALL ON FUNCTION public.award_reviewed_guest_pair_state_v1(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_reviewed_guest_pair_state_v1(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.award_reviewed_guest_json_hash_v1(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_reviewed_guest_json_hash_v1(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.award_reviewed_guest_refresh_counts_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_reviewed_guest_refresh_counts_v1(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.award_reviewed_guest_pair_v1(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_reviewed_guest_pair_v1(uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.undo_award_reviewed_guest_pair_v1(bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.undo_award_reviewed_guest_pair_v1(bigint,boolean) TO service_role;
