-- Exclude rejected foreign parent podcasts at future work admission only.
-- Exact live definitions as of 2026-12-27; CREATE OR REPLACE preserves existing ACLs.
-- No data migration, requeue, job settlement, provider actions, or reservation changes.
-- Generic queue retains prior treatment of undecided existing parents; rejected and
-- missing episode/show parents are never newly claimed. Existing in-flight work is untouched.
-- Backfill and person escalation require current accepted Hungarian source.
CREATE OR REPLACE FUNCTION public.claim_ai_jobs(_limit integer DEFAULT 50, _lock_seconds integer DEFAULT 120)
 RETURNS SETOF ai_enrichment_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.ai_enrichment_jobs j
     SET status = 'processing',
         locked_until = now() + make_interval(secs => _lock_seconds),
         started_at = now(),
         attempts = attempts + 1
   WHERE j.id IN (
     SELECT id FROM public.ai_enrichment_jobs
      WHERE ((status = 'pending' AND (locked_until IS NULL OR locked_until < now()))
         OR (status = 'processing' AND locked_until < now()))
      AND CASE target_type
        WHEN 'episode' THEN EXISTS (SELECT 1 FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE e.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        WHEN 'podcast' THEN EXISTS (SELECT 1 FROM public.podcasts p WHERE p.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        ELSE true
      END
      ORDER BY priority DESC, created_at ASC
      LIMIT _limit
      FOR UPDATE SKIP LOCKED
   )
   RETURNING *;
END
$function$;

CREATE OR REPLACE FUNCTION public.claim_ai_jobs_by_kind(_kind text, _limit integer, _lock_seconds integer DEFAULT 300)
 RETURNS SETOF ai_enrichment_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.ai_enrichment_jobs j
     SET status = 'processing',
         locked_until = now() + make_interval(secs => _lock_seconds),
         started_at = now(),
         attempts = attempts + 1
   WHERE j.id IN (
     SELECT id FROM public.ai_enrichment_jobs
      WHERE kind = _kind
        AND ((status = 'pending')
          OR (status = 'processing' AND locked_until < now()))
      AND CASE target_type
        WHEN 'episode' THEN EXISTS (SELECT 1 FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id WHERE e.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        WHEN 'podcast' THEN EXISTS (SELECT 1 FROM public.podcasts p WHERE p.id=public.ai_enrichment_jobs.target_id AND coalesce(p.language_decision,'') NOT IN ('reject_foreign','confirmed_foreign','reject_non_hungarian'))
        ELSE true
      END
      ORDER BY priority DESC, created_at ASC
      LIMIT _limit
      FOR UPDATE SKIP LOCKED
   )
   RETURNING *;
END $function$;

CREATE OR REPLACE FUNCTION public.existing_rss_backfill_candidate_v1(e episodes, c episode_clean_text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT (c).cleaner_method='deterministic_v4' AND (c).quality_status IS NULL
 AND (e).ai_summary_source='description' AND ((c).source_type IS NULL OR (c).source_type='rss')
 AND octet_length(coalesce((e).description,''))<=12000 AND octet_length(coalesce((c).cleaned_text,''))<=12000
 AND btrim(coalesce((e).description,''))<>'' AND length(btrim(coalesce((c).cleaned_text,'')))>=40
 AND (c).source_hash IN(encode(sha256(convert_to('deterministic_v4::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'),
                      encode(sha256(convert_to('deterministic_v4::rss::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'))
 AND NOT coalesce((e).is_prefetch_placeholder,false)
 AND EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=(e).podcast_id AND p.language_decision='accept_hungarian')
 AND coalesce((e).entity_extraction_evidence->>'source','')<>'editorial_literary_author_v1'
 AND coalesce((e).clean_text_status,'') NOT IN('pending','error')
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=(e).id AND q.resolved_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_repair_backups b WHERE b.episode_id=(e).id AND b.rolled_back_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM existing_rss_quality_revalidation_log l WHERE l.episode_id=(e).id AND l.rolled_back_at IS NULL)
$function$;

CREATE OR REPLACE FUNCTION public.claim_person_openai_escalation_pairs(_job uuid, _limit integer)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '60s'
AS $function$
DECLARE ctrl jsonb; r record; src jsonb; hash text; got integer;
BEGIN
  SELECT value INTO ctrl FROM app_settings WHERE key = 'person_relevance_openai_batch_controls';
  IF COALESCE((ctrl->>'enabled')::boolean, false) IS NOT TRUE OR COALESCE((ctrl->>'escalation_enabled')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'escalation_disabled'; END IF;
  IF EXISTS (SELECT 1 FROM app_settings WHERE key = 'background_jobs'
    AND (value->>'enabled' = 'false' OR value->>'incident_mode' = 'true')) THEN RAISE EXCEPTION 'background_jobs_paused'; END IF;
  IF NOT EXISTS (SELECT 1 FROM person_relevance_batch_jobs WHERE id = _job AND status = 'claimed' AND tier = 'escalation') THEN
    RAISE EXCEPTION 'job_not_claimable'; END IF;
  FOR r IN
    WITH latest AS (
      SELECT DISTINCT ON (i.person_id, i.episode_id) i.id, i.person_id, i.episode_id, i.identity_risk,
        i.decision, i.final_status, i.created_at
      FROM person_relevance_batch_items i
      WHERE i.tier = 'primary' AND i.status = 'applied'
      ORDER BY i.person_id, i.episode_id, i.applied_at DESC NULLS LAST, i.created_at DESC
    ), cand AS (
      SELECT l.*, CASE WHEN l.decision->>'ai_suggested_status' = 'rejected'
          AND l.decision->>'identity_match' IN ('different_person_same_name','substring_false_positive') THEN 2 ELSE 1 END AS prio
      FROM latest l WHERE l.final_status = 'needs_review'
    )
    SELECT c.* FROM cand c
    WHERE NOT (c.identity_risk AND c.prio = 1)
      AND NOT EXISTS (SELECT 1 FROM person_relevance_batch_items e WHERE e.tier = 'escalation'
        AND e.person_id = c.person_id AND e.episode_id = c.episode_id AND e.status <> 'released')
      AND EXISTS (SELECT 1 FROM person_episode_mentions m JOIN public.episodes ep ON ep.id=m.episode_id
        JOIN public.podcasts p ON p.id=ep.podcast_id
        WHERE m.person_id = c.person_id AND m.episode_id = c.episode_id
        AND m.relevance_status = 'needs_review' AND m.validation_source = 'person_openai_batch_v1'
        AND p.language_decision = 'accept_hungarian')
      AND NOT EXISTS (SELECT 1 FROM person_episode_mentions x WHERE x.person_id = c.person_id AND x.episode_id = c.episode_id
        AND (x.relevance_status IN ('accepted','rejected','in_progress') OR COALESCE(x.validation_source,'') ~* 'manual|chatgpt|external_review'))
      -- Both reviews must read the same episode text.
      AND NOT EXISTS (SELECT 1 FROM episode_clean_text t WHERE t.episode_id = c.episode_id
        AND t.cleaner_method LIKE 'deterministic_v4%' AND COALESCE(t.updated_at, t.created_at) > c.created_at)
      AND NOT EXISTS (SELECT 1 FROM person_relevance_work w WHERE w.person_id = c.person_id AND w.episode_id = c.episode_id AND w.lease_until > now())
    ORDER BY c.prio, c.id
    LIMIT LEAST(GREATEST(COALESCE(_limit, 1), 1), 2000)
  LOOP
    IF EXISTS (SELECT 1 FROM public.person_host_rule_resolutions hr JOIN public.person_host_rules h ON h.id=hr.rule_id WHERE hr.person_id=r.person_id AND hr.episode_id=r.episode_id AND h.active) THEN CONTINUE; END IF;
    src := public.person_judge_source(r.person_id, r.episode_id);
    IF src IS NULL THEN CONTINUE; END IF;
    hash := md5(src::text);
    INSERT INTO person_relevance_work(person_id, episode_id, claim_token, lease_until, source_hash)
    VALUES (r.person_id, r.episode_id, _job, now() + interval '26 hours', hash)
    ON CONFLICT (person_id, episode_id) DO UPDATE SET claim_token = EXCLUDED.claim_token,
      lease_until = EXCLUDED.lease_until, source_hash = EXCLUDED.source_hash, updated_at = now()
    WHERE person_relevance_work.lease_until < now();
    GET DIAGNOSTICS got = ROW_COUNT;
    IF got = 1 THEN
      RETURN NEXT jsonb_build_object('person_id', r.person_id, 'episode_id', r.episode_id, 'source_hash', hash,
        'identity_risk', r.identity_risk, 'input', src, 'prior_item_id', r.id);
    END IF;
  END LOOP;
END;
$function$;
