SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '7s';
-- Reusable bounded source-reviewed text batch. No data change on install.
-- The operator stages a private exact manifest; its digest, approval, and scope must match a short-lived control.
CREATE TABLE wave2_audit_private.reviewed_text_log (
 manifest_sha text NOT NULL, episode_id uuid NOT NULL, field_name text NOT NULL CHECK(field_name IN ('seo_title','seo_description')),
 batch_count integer NOT NULL CHECK(batch_count BETWEEN 1 AND 500), source_fingerprint text NOT NULL,
 result_sha text NOT NULL, clean_hash text NOT NULL, before_fields jsonb NOT NULL, after_fields jsonb NOT NULL,
 after_fingerprint text NOT NULL, before_derivation jsonb, original_ai_enriched_at timestamptz,
 approval_ref text NOT NULL, reviewer_ref text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(),
 rolled_back_at timestamptz, rollback_ref text, PRIMARY KEY(manifest_sha,episode_id)
);
CREATE UNIQUE INDEX wave2_reviewed_text_one_active_episode ON wave2_audit_private.reviewed_text_log(episode_id) WHERE rolled_back_at IS NULL;
ALTER TABLE wave2_audit_private.reviewed_text_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wave2_audit_private.reviewed_text_log FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT SELECT,INSERT,UPDATE ON wave2_audit_private.reviewed_text_log TO service_role;

CREATE FUNCTION public.wave2_reviewed_text_digest_v1(p_manifest jsonb) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(p_manifest::text,'UTF8')),'hex')
$$;
REVOKE ALL ON FUNCTION public.wave2_reviewed_text_digest_v1(jsonb) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_reviewed_text_digest_v1(jsonb) TO service_role;

CREATE FUNCTION public.wave2_apply_reviewed_text_v1(p_manifest jsonb,p_approval text,p_dry_run boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE m record;i rss_wave2_items;e episodes;c jsonb;ctl jsonb;digest text;n int;total int;tally int:=0;h text;
 expected jsonb;next_fields jsonb;w jsonb;after_input jsonb;d_before jsonb;
BEGIN
 IF p_dry_run IS NULL OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid_manifest'; END IF;
 total:=jsonb_array_length(p_manifest);
 IF total NOT BETWEEN 1 AND 500 OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_manifest) v WHERE jsonb_typeof(v) IS DISTINCT FROM 'object') THEN RAISE EXCEPTION 'manifest_bounds'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_manifest) v WHERE NOT (v ?& ARRAY['id','podcast_id','field_name','fingerprint','result_sha','clean_hash','old_fields_sha','replacement']) OR (SELECT count(*) FROM jsonb_object_keys(v))<>8) THEN RAISE EXCEPTION 'manifest_keys'; END IF;
 IF (SELECT count(DISTINCT (v->>'id')::uuid) FROM jsonb_array_elements(p_manifest) v)<>total THEN RAISE EXCEPTION 'duplicate_target'; END IF;
 digest:=public.wave2_reviewed_text_digest_v1(p_manifest);
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_reviewed_text_controls' FOR SHARE;
 IF NOT p_dry_run AND (ctl->>'enabled' IS DISTINCT FROM 'true' OR ctl->>'scope' IS DISTINCT FROM 'wave2_reviewed_text_v1'
 OR nullif(btrim(p_approval),'') IS NULL OR ctl->>'approval_ref' IS DISTINCT FROM p_approval
 OR nullif(btrim(ctl->>'reviewer_ref'),'') IS NULL OR ctl->>'manifest_sha' IS DISTINCT FROM digest
 OR (ctl->>'batch_count')::integer IS DISTINCT FROM total
 OR coalesce((ctl->>'expires_at')::timestamptz,'-infinity')<=now()
 OR coalesce((ctl->>'expires_at')::timestamptz,'infinity')>now()+interval '15 minutes') THEN RAISE EXCEPTION 'apply_not_authorized'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('wave2_reviewed_text_v1'));
 IF (SELECT count(*) FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=digest)=total THEN
  RETURN jsonb_build_object('outcome','already_processed','count',total,'manifest_sha',digest); END IF;
 IF EXISTS(SELECT 1 FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=digest) THEN RAISE EXCEPTION 'partial_history'; END IF;
 FOR m IN SELECT * FROM jsonb_to_recordset(p_manifest) AS x(id uuid,podcast_id uuid,field_name text,fingerprint text,result_sha text,clean_hash text,old_fields_sha text,replacement text) ORDER BY id LOOP
  IF m.field_name IS NULL OR m.field_name NOT IN('seo_title','seo_description') OR m.fingerprint IS NULL OR m.result_sha IS NULL OR m.clean_hash IS NULL OR m.old_fields_sha IS NULL OR nullif(btrim(m.replacement),'') IS NULL THEN RAISE EXCEPTION 'manifest_item_invalid'; END IF;
  IF NOT lock_legacy_editorial_extension_v1(m.id) THEN RAISE EXCEPTION 'missing_source:%',m.id; END IF;
  SELECT * INTO i FROM rss_wave2_items WHERE target_id=m.id AND lane='episode' FOR SHARE;
  IF NOT FOUND OR i.status IS DISTINCT FROM 'proposed' OR i.fingerprint IS DISTINCT FROM m.fingerprint OR i.snapshot IS DISTINCT FROM rss_wave2_input_v1('episode',m.id)
   OR encode(sha256(convert_to(i.result::text,'UTF8')),'hex') IS DISTINCT FROM m.result_sha
   OR NOT EXISTS(SELECT 1 FROM rss_wave2_jobs j WHERE j.id=i.job_id AND j.status='ingested') THEN RAISE EXCEPTION 'source_or_proposal_changed:%',m.id; END IF;
  SELECT * INTO e FROM episodes WHERE id=m.id;
  SELECT clean_text_content_hash(cleaned_text) INTO h FROM episode_clean_text WHERE episode_id=m.id;
  SELECT to_jsonb(d) INTO d_before FROM episode_derivation_state d WHERE d.episode_id=m.id;
  IF e.podcast_id IS DISTINCT FROM m.podcast_id OR e.ai_summary_source IS DISTINCT FROM 'description' OR h IS DISTINCT FROM m.clean_hash OR h IS NULL
   OR episode_ingest_excluded_v1(to_jsonb(e)) OR coalesce(e.entity_extraction_evidence->>'source','') ~* '(manual|human|editorial|literary|external_review)'
   OR NOT EXISTS(SELECT 1 FROM podcasts p WHERE p.id=e.podcast_id AND p.language_decision='accept_hungarian' AND p.rss_status='active')
   OR (coalesce(e.audio_url,'')='' AND coalesce(e.youtube_video_id,'')='')
   OR (d_before IS NOT NULL AND coalesce(d_before->>'seo_status','') NOT IN ('current','awaiting_initial','stale'))
   OR (d_before->>'seo_status'='current' AND d_before->>'seo_hash' IS DISTINCT FROM h)
   OR EXISTS(SELECT 1 FROM episode_article_candidates WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=m.id AND status NOT IN('done','failed'))
   OR EXISTS(SELECT 1 FROM episode_ai_summary_restore_backup WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM wave2_audit_private.title_bulk_log WHERE episode_id=m.id)
   OR EXISTS(SELECT 1 FROM wave2_audit_private.reviewed_text_log WHERE episode_id=m.id AND rolled_back_at IS NULL)
   THEN RAISE EXCEPTION 'protected_or_concurrent_work:%',m.id; END IF;
  expected:=jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source);
  IF encode(sha256(convert_to(expected::text,'UTF8')),'hex') IS DISTINCT FROM m.old_fields_sha THEN RAISE EXCEPTION 'old_fields_changed:%',m.id; END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'=m.field_name;
  IF n<>1 THEN RAISE EXCEPTION 'ambiguous_field:%',m.id; END IF;
  SELECT x INTO c FROM jsonb_array_elements(i.result->'corrections') x WHERE x->>'field'=m.field_name;
  IF c->>'action' IS DISTINCT FROM 'replace' OR c->>'old_value' IS DISTINCT FROM expected->>m.field_name
   OR c->>'replacement' IS DISTINCT FROM m.replacement OR m.replacement IS NOT DISTINCT FROM expected->>m.field_name
   OR c->>'evidence_field' IS NULL OR c->>'evidence_field' NOT IN('title','description') OR nullif(btrim(c->>'evidence'),'') IS NULL
   OR coalesce(position(c->>'evidence' IN (i.snapshot->'source'->>(c->>'evidence_field'))),0)=0 OR is_hungarianish_public_ai_text(m.replacement) IS DISTINCT FROM true
   OR (m.field_name='seo_title' AND (m.replacement IS DISTINCT FROM e.title OR m.replacement IS DISTINCT FROM i.snapshot->'source'->>'title'))
   OR (m.field_name='seo_description' AND (length(m.replacement) NOT BETWEEN 80 AND 165 OR NOT (coalesce(e.seo_description,'') LIKE '%…' OR coalesce(e.seo_description,'') LIKE '%...')))
   THEN RAISE EXCEPTION 'field_or_evidence_changed:%',m.id; END IF;
  next_fields:=jsonb_set(expected,ARRAY[m.field_name],to_jsonb(m.replacement),false);
  IF NOT p_dry_run THEN
   w:=legacy_editorial_write_fields_preserving_state_v1(m.id,m.clean_hash,expected,next_fields);
   IF w->>'outcome' IS DISTINCT FROM 'field_local_preserved' THEN RAISE EXCEPTION 'apply_failed:%',m.id; END IF;
   after_input:=rss_wave2_input_v1('episode',m.id);
   IF after_input IS NULL OR after_input->'source' IS DISTINCT FROM i.snapshot->'source'
    OR after_input->'current'->>m.field_name IS DISTINCT FROM m.replacement OR after_input->>'fingerprint' IS NULL OR after_input->>'fingerprint'=i.fingerprint THEN RAISE EXCEPTION 'apply_readback:%',m.id; END IF;
   INSERT INTO wave2_audit_private.reviewed_text_log(manifest_sha,episode_id,field_name,batch_count,source_fingerprint,result_sha,clean_hash,before_fields,after_fields,after_fingerprint,before_derivation,original_ai_enriched_at,approval_ref,reviewer_ref)
   VALUES(digest,m.id,m.field_name,total,i.fingerprint,m.result_sha,m.clean_hash,expected,next_fields,after_input->>'fingerprint',d_before,e.ai_enriched_at,p_approval,ctl->>'reviewer_ref');
  END IF;
  tally:=tally+1;
 END LOOP;
 IF tally<>total THEN RAISE EXCEPTION 'wrong_manifest_count'; END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN p_dry_run THEN 'eligible_no_write' ELSE 'applied_atomic' END,'count',tally,'manifest_sha',digest);
END $$;
REVOKE ALL ON FUNCTION public.wave2_apply_reviewed_text_v1(jsonb,text,boolean) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_apply_reviewed_text_v1(jsonb,text,boolean) TO service_role;

CREATE FUNCTION public.wave2_rollback_reviewed_text_v1(p_manifest_sha text,p_rollback_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE b wave2_audit_private.reviewed_text_log;e episodes;live jsonb;d_current jsonb;w jsonb;total int;tally int:=0;
BEGIN
 IF nullif(btrim(p_rollback_ref),'') IS NULL OR p_manifest_sha IS NULL THEN RAISE EXCEPTION 'rollback_ref_required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('wave2_reviewed_text_v1'));
 SELECT min(batch_count) INTO total FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=p_manifest_sha;
 IF total IS NULL OR (SELECT count(*) FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=p_manifest_sha AND batch_count=total)<>total THEN RAISE EXCEPTION 'no_complete_batch'; END IF;
 IF (SELECT count(*) FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=p_manifest_sha AND rolled_back_at IS NOT NULL)=total THEN RETURN jsonb_build_object('outcome','already_rolled_back','count',total); END IF;
 IF (SELECT count(*) FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=p_manifest_sha AND rolled_back_at IS NULL)<>total THEN RAISE EXCEPTION 'partial_rollback_history'; END IF;
 FOR b IN SELECT * FROM wave2_audit_private.reviewed_text_log WHERE manifest_sha=p_manifest_sha AND rolled_back_at IS NULL ORDER BY episode_id FOR UPDATE LOOP
  IF NOT lock_legacy_editorial_extension_v1(b.episode_id) THEN RAISE EXCEPTION 'missing_source:%',b.episode_id; END IF;
  SELECT * INTO e FROM episodes WHERE id=b.episode_id;
  SELECT to_jsonb(d) INTO d_current FROM episode_derivation_state d WHERE d.episode_id=b.episode_id;
  live:=rss_wave2_input_v1('episode',b.episode_id);
  IF live IS NULL OR live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint
   OR jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source) IS DISTINCT FROM b.after_fields
   OR d_current IS DISTINCT FROM b.before_derivation OR e.ai_enriched_at IS DISTINCT FROM b.original_ai_enriched_at
   OR EXISTS(SELECT 1 FROM episode_article_candidates WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=b.episode_id AND status NOT IN('done','failed'))
   OR EXISTS(SELECT 1 FROM episode_ai_summary_restore_backup WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM wave2_audit_private.field_canary_log WHERE episode_id=b.episode_id)
   OR EXISTS(SELECT 1 FROM wave2_audit_private.title_bulk_log WHERE episode_id=b.episode_id)
   THEN RAISE EXCEPTION 'later_edit_or_source_preserved:%',b.episode_id; END IF;
  w:=legacy_editorial_write_fields_preserving_state_v1(b.episode_id,b.clean_hash,b.after_fields,b.before_fields);
  IF w->>'outcome' IS DISTINCT FROM 'field_local_preserved' OR rss_wave2_input_v1('episode',b.episode_id)->>'fingerprint' IS DISTINCT FROM b.source_fingerprint
   THEN RAISE EXCEPTION 'rollback_readback_failed:%',b.episode_id; END IF;
  UPDATE wave2_audit_private.reviewed_text_log SET rolled_back_at=now(),rollback_ref=p_rollback_ref WHERE manifest_sha=p_manifest_sha AND episode_id=b.episode_id;
  tally:=tally+1;
 END LOOP;
 IF tally<>total THEN RAISE EXCEPTION 'wrong_rollback_count'; END IF;
 RETURN jsonb_build_object('outcome','rolled_back_atomic','count',tally);
END $$;
REVOKE ALL ON FUNCTION public.wave2_rollback_reviewed_text_v1(text,text) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_rollback_reviewed_text_v1(text,text) TO service_role;
