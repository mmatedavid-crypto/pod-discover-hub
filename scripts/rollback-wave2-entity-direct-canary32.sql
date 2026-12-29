-- Exact canary rollback, no provider request. Run only with explicit rollback ref.
DO $rollback$
DECLARE
 rollback_ref constant text:='REPLACE_WITH_APPROVED_ROLLBACK_REF';
 audit_key constant text:='rss_wave2_reviewed_entity_direct_canary32_v2_audit';
 v jsonb; m jsonb; eid uuid; tid uuid; aid bigint; mid uuid; rid uuid; e episodes%ROWTYPE; r episodes%ROWTYPE; pre jsonb; post jsonb; h text; n int; old_text jsonb; old_deriv jsonb; u jsonb; a record;
BEGIN
 IF rollback_ref='REPLACE_WITH_APPROVED_ROLLBACK_REF' THEN RAISE EXCEPTION 'explicit rollback ref missing'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(audit_key));
 SELECT value INTO v FROM app_settings WHERE key=audit_key FOR UPDATE;
 IF v->>'state' IS DISTINCT FROM 'applied_atomic' OR jsonb_array_length(v->'items')<>32 OR (SELECT count(DISTINCT z->>'id') FROM jsonb_array_elements(v->'items') z)<>32 OR v->>'scope' IS DISTINCT FROM 'wave2_entity_canary32_v2' THEN RAISE EXCEPTION 'invalid exact rollback audit'; END IF;
 FOR m IN SELECT value FROM jsonb_array_elements(v->'items') ORDER BY value->>'id' LOOP
  eid:=(m->>'id')::uuid; tid:=(m->>'target')::uuid; aid:=(m->>'person_audit_id')::bigint; mid:=(m->>'org_map_id')::uuid; rid:=(m->>'topic_review_id')::uuid;
  IF NOT lock_legacy_editorial_extension_v1(eid) THEN RAISE EXCEPTION 'cannot lock current source %',eid; END IF;
  SELECT * INTO e FROM episodes WHERE id=eid;
  SELECT clean_text_content_hash(cleaned_text) INTO h FROM episode_clean_text WHERE episode_id=eid;
  IF h IS DISTINCT FROM m->>'clean_hash' OR NOT EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.lane='episode' AND i.target_id=eid AND i.fingerprint=m->>'source_fingerprint' AND encode(sha256(convert_to(i.result::text,'UTF8')),'hex')=m->>'result_sha') THEN RAISE EXCEPTION 'source/proposal changed; separate review %',eid; END IF;
  old_text:=jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source,'ai_enriched_at',e.ai_enriched_at);
  SELECT to_jsonb(d) INTO old_deriv FROM episode_derivation_state d WHERE episode_id=eid;
  pre:=m->'before';post:=m->'after';
  IF m->>'lane'='person' THEN
   SELECT * INTO a FROM person_pair_lane_audit WHERE id=aid AND person_id=tid AND episode_id=eid AND lane='role_label' AND action='accept' AND undone_at IS NULL FOR UPDATE;
   IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM person_episode_mentions x WHERE x.id=a.mention_id AND x.person_id=tid AND x.episode_id=eid AND x.mention_type='guest' AND x.relevance_status='accepted' AND x.validation_source='deterministic_role_label_v1' AND x.source_evidence->'role_label_v1' IS NOT NULL)
    OR (SELECT md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) ORDER BY x.id),'')) FROM person_episode_mentions x WHERE x.episode_id=eid AND x.person_id<>tid) IS DISTINCT FROM m->>'other_person_hash'
   THEN RAISE EXCEPTION 'person pair modified since apply %',eid; END IF;
   u:=undo_person_role_label_v1(ARRAY[aid],false,rollback_ref);
   IF u->>'undone'<>'1' OR u->>'skipped_changed'<>'0' OR EXISTS(SELECT 1 FROM person_episode_mentions WHERE person_id=tid AND episode_id=eid) THEN RAISE EXCEPTION 'person undo failed %',eid; END IF;
  ELSIF m->>'lane'='organization' THEN
   IF jsonb_build_object('companies',e.companies,'organizations',e.organizations,'entity_extraction_evidence',e.entity_extraction_evidence) IS DISTINCT FROM post
    OR NOT EXISTS(SELECT 1 FROM episode_organization_map WHERE id=mid AND episode_id=eid AND organization_id=tid AND source='wave2_exact_org_v1' AND role='mentioned' AND source_evidence->>'audit_key'=audit_key AND source_evidence->>'source_fingerprint'=m->>'source_fingerprint' AND source_evidence->>'result_sha'=m->>'result_sha')
    OR (SELECT md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) ORDER BY x.id),'')) FROM episode_organization_map x WHERE x.episode_id=eid AND x.id<>mid) IS DISTINCT FROM m->>'other_org_hash'
   THEN RAISE EXCEPTION 'organization map/content modified since apply %',eid; END IF;
   DELETE FROM episode_organization_map WHERE id=mid AND episode_id=eid AND organization_id=tid AND source='wave2_exact_org_v1'; GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>1 THEN RAISE EXCEPTION 'organization undo CAS failed %',eid; END IF;
   r:=jsonb_populate_record(NULL::episodes,pre);
   UPDATE episodes SET companies=r.companies,organizations=r.organizations,entity_extraction_evidence=r.entity_extraction_evidence WHERE id=eid;
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>1 OR NOT EXISTS(SELECT 1 FROM episode_cards c WHERE c.episode_id=eid AND c.companies IS NOT DISTINCT FROM r.companies) THEN RAISE EXCEPTION 'organization undo sync failed %',eid; END IF;
  ELSIF m->>'lane'='topic' THEN
   IF jsonb_build_object('topics',e.topics) IS DISTINCT FROM post 
    OR (SELECT md5(to_jsonb(x)::text) FROM episode_topic_map x WHERE x.episode_id=eid AND x.topic_id=tid AND x.source='wave2_source_verified_v2') IS DISTINCT FROM m->>'new_topic_map_hash'
    OR (SELECT md5(to_jsonb(x)::text) FROM episode_topic_relevance_reviews x WHERE x.id=rid AND x.episode_id=eid AND x.topic_id=tid AND x.candidate_source='wave2_source_verified_v2' AND x.status='accepted' AND x.source_hash=m->>'topic_source_hash') IS DISTINCT FROM m->>'new_topic_review_hash'
    OR (SELECT md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) ORDER BY x.topic_id),'')) FROM episode_topic_map x WHERE x.episode_id=eid AND x.topic_id<>tid) IS DISTINCT FROM m->>'topic_map_hash'
    OR (SELECT md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) ORDER BY x.id),'')) FROM episode_topic_relevance_reviews x WHERE x.episode_id=eid AND x.id<>rid) IS DISTINCT FROM m->>'topic_review_hash'
   THEN RAISE EXCEPTION 'topic modified since apply %',eid; END IF;
   DELETE FROM episode_topic_relevance_reviews x WHERE x.id=rid AND x.episode_id=eid AND x.topic_id=tid AND x.candidate_source='wave2_source_verified_v2' AND md5(to_jsonb(x)::text)=m->>'new_topic_review_hash'; GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>1 THEN RAISE EXCEPTION 'topic review undo CAS failed %',eid; END IF;
   DELETE FROM episode_topic_map x WHERE x.episode_id=eid AND x.topic_id=tid AND x.source='wave2_source_verified_v2' AND md5(to_jsonb(x)::text)=m->>'new_topic_map_hash'; GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>1 THEN RAISE EXCEPTION 'canonical topic map undo CAS failed %',eid; END IF;
   r:=jsonb_populate_record(NULL::episodes,pre);
   UPDATE episodes SET topics=r.topics WHERE id=eid;
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>1 OR NOT EXISTS(SELECT 1 FROM episode_cards c WHERE c.episode_id=eid AND c.topics IS NOT DISTINCT FROM r.topics) THEN RAISE EXCEPTION 'topic undo sync failed %',eid; END IF;
  ELSE RAISE EXCEPTION 'unknown lane'; END IF;
  SELECT * INTO e FROM episodes WHERE id=eid;
  IF jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source,'ai_enriched_at',e.ai_enriched_at) IS DISTINCT FROM old_text
   OR (SELECT to_jsonb(d) FROM episode_derivation_state d WHERE episode_id=eid) IS DISTINCT FROM old_deriv THEN RAISE EXCEPTION 'unrelated text/derivation undo drift %',eid; END IF;
 END LOOP;
 UPDATE app_settings SET value=v||jsonb_build_object('state','rolled_back','rollback_ref',rollback_ref,'rolled_back_at',now()),updated_at=now() WHERE key=audit_key AND value->>'state'='applied_atomic';
 IF NOT FOUND THEN RAISE EXCEPTION 'rollback audit CAS failed'; END IF;
END $rollback$;
