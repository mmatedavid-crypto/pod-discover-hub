
-- JavaScript-exact helpers: String.length / slice count UTF-16 code units, and JS \s is a fixed class.
CREATE OR REPLACE FUNCTION public.utf16_length_v1(p text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT (2 * length(p) - length(regexp_replace(p, '[\U00010000-\U0010FFFF]', '', 'g')))::integer
$$;

CREATE OR REPLACE FUNCTION public.js_normalize_ws_v1(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT btrim(regexp_replace(coalesce(p, ''), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g'), ' ')
$$;

-- Exact equivalent of the retired runner trim(s, 280) (see legacyTrim280 in _shared/summary-text.ts).
-- NULL when the original would have produced an unpaired surrogate (never storable): no proof.
CREATE OR REPLACE FUNCTION public.seo_legacy_trim_280_v2(p text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE v text := public.js_normalize_ws_v1(p); k integer := 280; cut text; u integer; split boolean; pos integer; base text;
BEGIN
  IF public.utf16_length_v1(v) <= 280 THEN RETURN v; END IF;
  LOOP
    cut := left(v, k); u := public.utf16_length_v1(cut);
    EXIT WHEN u <= 280;
    k := k - 1;
  END LOOP;
  split := (u = 279);  -- the 280th unit is the first half of a pair
  pos := position(' ' in reverse(cut));
  IF pos > 0 AND public.utf16_length_v1(left(cut, k - pos)) > 168 THEN
    base := left(cut, k - pos);
  ELSIF split THEN
    RETURN NULL;
  ELSE
    base := cut;
  END IF;
  RETURN regexp_replace(base, '[,;:\-–— ]+$', '') || '…';
END $$;

CREATE TABLE public.episode_ai_summary_restore_failures (
  episode_id uuid PRIMARY KEY,
  job_id uuid,
  sqlstate text,
  error text,
  transient boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 1,
  first_failed_at timestamptz NOT NULL DEFAULT now(),
  last_failed_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution text
);
GRANT ALL ON public.episode_ai_summary_restore_failures TO service_role;
ALTER TABLE public.episode_ai_summary_restore_failures ENABLE ROW LEVEL SECURITY;
CREATE INDEX episode_ai_summary_restore_failures_open_idx ON public.episode_ai_summary_restore_failures (last_failed_at) WHERE resolved_at IS NULL;

-- Lock order everywhere: clean text (share) -> derivation state -> episode.
CREATE OR REPLACE FUNCTION public.ai_summary_replace_preserving_v1(p_episode_id uuid, p_expected text, p_new text, p_used_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.episodes; s public.episode_derivation_state; v_has boolean; v text;
BEGIN
  PERFORM 1 FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id FOR SHARE;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  SELECT * INTO e FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_episode_missing'; END IF;
  IF e.ai_summary IS DISTINCT FROM p_expected THEN RETURN 'skip_summary_changed'; END IF;
  v := public.apply_episode_seo_result_v1(p_episode_id, p_used_hash, 'summary_restore',
    jsonb_build_object('seo_title', e.seo_title, 'seo_description', e.seo_description,
                       'ai_summary', p_new, 'ai_summary_source', e.ai_summary_source));
  IF v NOT IN ('applied_current', 'untracked', 'applied_older_version') THEN
    RAISE EXCEPTION 'summary_restore_unexpected_apply %', v;
  END IF;
  UPDATE public.episodes SET ai_enriched_at = e.ai_enriched_at WHERE id = p_episode_id;
  IF v_has THEN
    UPDATE public.episode_derivation_state SET seo_status = s.seo_status, seo_hash = s.seo_hash, seo_at = s.seo_at,
      seo_block_reason = s.seo_block_reason, updated_at = s.updated_at WHERE episode_id = p_episode_id;
  ELSIF EXISTS (SELECT 1 FROM public.episode_derivation_state WHERE episode_id = p_episode_id) THEN
    RAISE EXCEPTION 'summary_restore_unexpected_state_row';
  END IF;
  PERFORM 1 FROM public.episodes WHERE id = p_episode_id AND ai_summary = p_new
    AND seo_title IS NOT DISTINCT FROM e.seo_title AND seo_description IS NOT DISTINCT FROM e.seo_description
    AND ai_summary_source IS NOT DISTINCT FROM e.ai_summary_source;
  IF NOT FOUND THEN RAISE EXCEPTION 'summary_restore_verify_failed'; END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.restore_truncated_ai_summary_v1(p_episode_id uuid, p_job_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.episodes; v_res jsonb; v_full text; s public.episode_derivation_state; v_has boolean;
  v_live text; v_jhash text; v_tier text; v_used text; v text;
BEGIN
  SELECT public.clean_text_content_hash(c.cleaned_text) INTO v_live FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id FOR SHARE;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  SELECT * INTO e FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_episode_missing'; END IF;
  IF e.ai_summary IS NULL OR right(e.ai_summary, 1) <> '…' THEN RETURN 'skip_not_truncated'; END IF;
  IF EXISTS (SELECT 1 FROM public.episode_ai_summary_restore_backup b WHERE b.episode_id = p_episode_id AND b.undone_at IS NULL) THEN
    RETURN 'skip_already_restored';
  END IF;
  IF public.episode_ingest_excluded_v1(to_jsonb(e)) THEN RETURN 'skip_excluded'; END IF;
  SELECT j.result INTO v_res FROM public.ai_enrichment_jobs j
   WHERE j.id = p_job_id AND j.target_type = 'episode' AND j.target_id = p_episode_id AND j.kind = 'seo_episode' AND j.status = 'done';
  IF NOT FOUND THEN RETURN 'skip_job_invalid'; END IF;
  v_full := public.js_normalize_ws_v1(v_res->'parsed'->>'ai_summary');
  IF public.utf16_length_v1(v_full) <= 280 OR public.seo_legacy_trim_280_v2(v_full) IS DISTINCT FROM e.ai_summary THEN
    RETURN 'skip_original_mismatch';
  END IF;
  IF NOT public.is_hungarianish_public_ai_text(v_full) THEN RETURN 'skip_language_guard'; END IF;
  v_jhash := v_res->'input_provenance'->>'clean_hash';
  IF v_jhash IS NOT NULL AND v_jhash IS DISTINCT FROM v_live THEN RETURN 'skip_source_changed'; END IF;
  IF v_has AND s.seo_status IN ('blocked', 'not_applicable') THEN RETURN 'skip_protected_state'; END IF;
  IF v_has AND s.seo_status = 'queued' THEN RETURN 'skip_regeneration_queued'; END IF;
  IF v_has AND s.seo_status = 'current' THEN
    IF s.seo_hash IS NULL OR s.seo_hash IS DISTINCT FROM v_live THEN RETURN 'skip_state_ambiguous'; END IF;
    v_used := s.seo_hash;
    v_tier := CASE WHEN v_jhash IS NOT NULL THEN 'hash_verified' ELSE 'state_current' END;
  ELSE
    v_used := NULL;
    v_tier := 'exact_output_legacy';
  END IF;
  INSERT INTO public.episode_ai_summary_restore_backup AS b (episode_id, job_id, tier, before_summary, after_summary, before_state)
  VALUES (p_episode_id, p_job_id, v_tier, e.ai_summary, v_full,
    jsonb_build_object('seo_title', e.seo_title, 'seo_description', e.seo_description, 'ai_summary_source', e.ai_summary_source,
      'ai_enriched_at', e.ai_enriched_at, 'seo_status', s.seo_status, 'seo_hash', s.seo_hash, 'live_hash', v_live))
  ON CONFLICT (episode_id) DO UPDATE SET job_id = excluded.job_id, tier = excluded.tier, before_summary = excluded.before_summary,
    after_summary = excluded.after_summary, before_state = excluded.before_state, apply_result = NULL, restored_at = now(), undone_at = NULL;
  v := public.ai_summary_replace_preserving_v1(p_episode_id, e.ai_summary, v_full, v_used);
  IF v LIKE 'skip%' THEN RAISE EXCEPTION 'summary_restore_cas_lost %', v; END IF;
  UPDATE public.episode_ai_summary_restore_backup SET apply_result = v WHERE episode_id = p_episode_id;
  RETURN 'restored_' || v_tier;
END $$;

CREATE OR REPLACE FUNCTION public.undo_ai_summary_restore_v1(p_episode_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b public.episode_ai_summary_restore_backup; s public.episode_derivation_state; v_has boolean; v text; v_used text; v_live text;
BEGIN
  SELECT public.clean_text_content_hash(c.cleaned_text) INTO v_live FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id FOR SHARE;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  PERFORM 1 FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  SELECT * INTO b FROM public.episode_ai_summary_restore_backup WHERE episode_id = p_episode_id AND undone_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_no_restore'; END IF;
  v_used := CASE WHEN v_has AND s.seo_status = 'current' AND s.seo_hash = v_live THEN s.seo_hash END;
  IF v_has AND s.seo_status IN ('current', 'blocked', 'not_applicable') AND v_used IS NULL THEN RETURN 'skip_state_changed'; END IF;
  v := public.ai_summary_replace_preserving_v1(p_episode_id, b.after_summary, b.before_summary, v_used);
  IF v LIKE 'skip%' THEN RETURN v; END IF;
  UPDATE public.episode_ai_summary_restore_backup SET undone_at = now() WHERE episode_id = p_episode_id;
  RETURN 'undone';
END $$;

-- Narrow regeneration write: only the summary, only over the expected shortened text,
-- only for the exact clean-text version that went into the prompt; protected states untouched.
CREATE OR REPLACE FUNCTION public.apply_episode_summary_repair_v1(p_episode_id uuid, p_job_id uuid, p_used_hash text, p_expected text, p_new text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.episodes; s public.episode_derivation_state; v_has boolean; v_live text; v_used text; v text;
  v_new text := public.js_normalize_ws_v1(p_new);
BEGIN
  SELECT public.clean_text_content_hash(c.cleaned_text) INTO v_live FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id FOR SHARE;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  SELECT * INTO e FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_episode_missing'; END IF;
  IF p_expected IS NULL OR e.ai_summary IS DISTINCT FROM p_expected THEN RETURN 'skip_summary_changed'; END IF;
  IF right(p_expected, 1) <> '…' THEN RETURN 'skip_not_truncated'; END IF;
  IF p_used_hash IS NULL OR v_live IS NULL OR p_used_hash <> v_live THEN RETURN 'skip_source_changed'; END IF;
  IF public.episode_ingest_excluded_v1(to_jsonb(e)) THEN RETURN 'skip_excluded'; END IF;
  IF v_has AND s.seo_status NOT IN ('current', 'awaiting_initial') THEN RETURN 'skip_protected_state'; END IF;
  IF v_has AND s.seo_status = 'current' THEN
    IF s.seo_hash IS DISTINCT FROM v_live THEN RETURN 'skip_state_ambiguous'; END IF;
    v_used := s.seo_hash;
  END IF;
  IF v_new = '' OR right(v_new, 1) = '…' OR public.utf16_length_v1(v_new) <= public.utf16_length_v1(p_expected) THEN RETURN 'skip_new_not_better'; END IF;
  IF NOT public.is_hungarianish_public_ai_text(v_new) THEN RETURN 'skip_language_guard'; END IF;
  IF EXISTS (SELECT 1 FROM public.episode_ai_summary_restore_backup b WHERE b.episode_id = p_episode_id AND b.undone_at IS NULL) THEN
    RETURN 'skip_already_restored';
  END IF;
  INSERT INTO public.episode_ai_summary_restore_backup AS b (episode_id, job_id, tier, before_summary, after_summary, before_state)
  VALUES (p_episode_id, p_job_id, 'regenerated', e.ai_summary, v_new,
    jsonb_build_object('seo_title', e.seo_title, 'seo_description', e.seo_description, 'ai_summary_source', e.ai_summary_source,
      'ai_enriched_at', e.ai_enriched_at, 'seo_status', s.seo_status, 'seo_hash', s.seo_hash, 'live_hash', v_live, 'used_hash', p_used_hash))
  ON CONFLICT (episode_id) DO UPDATE SET job_id = excluded.job_id, tier = excluded.tier, before_summary = excluded.before_summary,
    after_summary = excluded.after_summary, before_state = excluded.before_state, apply_result = NULL, restored_at = now(), undone_at = NULL;
  v := public.ai_summary_replace_preserving_v1(p_episode_id, e.ai_summary, v_new, v_used);
  IF v LIKE 'skip%' THEN RAISE EXCEPTION 'summary_repair_cas_lost %', v; END IF;
  UPDATE public.episode_ai_summary_restore_backup SET apply_result = v WHERE episode_id = p_episode_id;
  RETURN 'regenerated';
END $$;

-- Queue one bounded repair job per shortened summary that has no restorable original.
CREATE OR REPLACE FUNCTION public.enqueue_ai_summary_repair_v1(p_limit integer DEFAULT 50)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  WITH cand AS (
    SELECT e.id, e.ai_summary
    FROM public.episodes e
    JOIN public.episode_clean_text c ON c.episode_id = e.id
    LEFT JOIN public.episode_derivation_state d ON d.episode_id = e.id
    WHERE e.ai_summary IS NOT NULL AND right(e.ai_summary, 1) = '…' AND length(e.ai_summary) <= 281
      AND public.utf16_length_v1(e.ai_summary) BETWEEN 170 AND 281
      AND c.cleaner_method LIKE 'deterministic_v4%' AND length(btrim(coalesce(c.cleaned_text, ''))) >= 80
      AND (d.episode_id IS NULL OR d.seo_status = 'awaiting_initial'
           OR (d.seo_status = 'current' AND d.seo_hash = public.clean_text_content_hash(c.cleaned_text)))
      AND NOT public.episode_ingest_excluded_v1(to_jsonb(e))
      AND NOT EXISTS (SELECT 1 FROM public.episode_ai_summary_restore_backup b WHERE b.episode_id = e.id AND b.undone_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM public.episode_ai_summary_restore_failures f WHERE f.episode_id = e.id AND f.resolved_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM public.episode_transcripts t WHERE t.episode_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.kind = 'seo_episode' AND j.target_type = 'episode' AND j.target_id = e.id
                        AND (j.input_hash = 'summary_repair:' || md5(e.ai_summary)
                          OR (j.status = 'done' AND public.seo_legacy_trim_280_v2(j.result->'parsed'->>'ai_summary') = e.ai_summary
                              AND public.is_hungarianish_public_ai_text(public.js_normalize_ws_v1(j.result->'parsed'->>'ai_summary')))))
    ORDER BY e.published_at DESC NULLS LAST
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
  ), ins AS (
    INSERT INTO public.ai_enrichment_jobs (kind, target_type, target_id, priority, input_hash, status, result)
    SELECT 'seo_episode', 'episode', id, 60, 'summary_repair:' || md5(ai_summary), 'pending',
           jsonb_build_object('summary_repair', jsonb_build_object('expected_summary', ai_summary))
    FROM cand
    ON CONFLICT (kind, target_type, target_id, input_hash) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO n FROM ins;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.restore_truncated_ai_summaries_batch_v1(p_limit integer DEFAULT 800)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE st jsonb; cur uuid; r record; res text; counts jsonb; n integer := 0; v_last uuid; v_err text; v_state text;
  v_transient boolean; v_retried integer := 0; v_open integer; v_retryable integer; v_done boolean;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('ai_summary_restore_drain')) THEN RETURN jsonb_build_object('skipped', 'locked'); END IF;
  SELECT value INTO st FROM public.app_settings WHERE key = 'ai_summary_restore_progress';
  st := coalesce(st, '{}'::jsonb);
  IF coalesce((st->>'paused')::boolean, false) THEN RETURN jsonb_build_object('skipped', 'paused'); END IF;
  -- A blocked row fails fast (recorded, retried) instead of holding the whole batch.
  PERFORM set_config('lock_timeout', '4s', true);
  cur := coalesce((st->>'cursor')::uuid, '00000000-0000-0000-0000-000000000000'::uuid);
  counts := coalesce(st->'counts', '{}'::jsonb);
  FOR r IN
    -- Earlier failures first (bounded attempts), then the cursor scan.
    (SELECT f.episode_id AS id, true AS is_retry FROM public.episode_ai_summary_restore_failures f
      WHERE f.resolved_at IS NULL AND f.attempts < 6 ORDER BY f.last_failed_at LIMIT 200)
    UNION ALL
    (SELECT e.id, false FROM public.episodes e
      WHERE e.id > cur AND e.ai_summary IS NOT NULL AND right(e.ai_summary, 1) = '…' AND length(e.ai_summary) <= 281
      ORDER BY e.id LIMIT least(greatest(coalesce(p_limit, 800), 1), 3000))
  LOOP
    IF r.is_retry THEN v_retried := v_retried + 1; ELSE n := n + 1; v_last := r.id; END IF;
    v_err := NULL;
    BEGIN
      SELECT jj.id INTO r.job_id FROM (SELECT NULL::uuid) x(job_id) LEFT JOIN LATERAL (
        SELECT j.id FROM public.ai_enrichment_jobs j, public.episodes e
        WHERE e.id = r.id AND j.target_type = 'episode' AND j.target_id = e.id AND j.kind = 'seo_episode' AND j.status = 'done'
          AND j.result->'parsed'->>'ai_summary' IS NOT NULL
          AND public.seo_legacy_trim_280_v2(j.result->'parsed'->>'ai_summary') = e.ai_summary
          AND public.utf16_length_v1(public.js_normalize_ws_v1(j.result->'parsed'->>'ai_summary')) > 280
        ORDER BY public.is_hungarianish_public_ai_text(public.js_normalize_ws_v1(j.result->'parsed'->>'ai_summary')) DESC, j.completed_at DESC NULLS LAST LIMIT 1) jj ON true;
    EXCEPTION WHEN undefined_column OR undefined_object THEN RAISE; END;
    IF r.job_id IS NULL THEN
      res := CASE WHEN r.is_retry THEN 'retry_no_longer_eligible' ELSE 'skip_no_matching_original' END;
    ELSE
      BEGIN
        res := public.restore_truncated_ai_summary_v1(r.id, r.job_id);
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
        v_err := left(SQLERRM, 300);
        v_transient := v_state IN ('40P01', '40001', '55P03', '57014');
        res := CASE WHEN v_transient THEN 'failed_transient' ELSE 'failed_other' END;
        INSERT INTO public.episode_ai_summary_restore_failures AS f (episode_id, job_id, sqlstate, error, transient)
        VALUES (r.id, r.job_id, v_state, v_err, v_transient)
        ON CONFLICT (episode_id) DO UPDATE SET job_id = excluded.job_id, sqlstate = excluded.sqlstate, error = excluded.error,
          transient = excluded.transient, attempts = f.attempts + 1, last_failed_at = now(), resolved_at = NULL, resolution = NULL;
      END;
    END IF;
    IF v_err IS NULL THEN
      UPDATE public.episode_ai_summary_restore_failures SET resolved_at = now(), resolution = res
       WHERE episode_id = r.id AND resolved_at IS NULL;
    END IF;
    counts := jsonb_set(counts, ARRAY[res], to_jsonb(coalesce((counts->>res)::integer, 0) + 1));
    IF v_err IS NOT NULL THEN st := st || jsonb_build_object('last_error', v_err, 'last_error_episode', r.id); END IF;
  END LOOP;
  SELECT count(*), count(*) FILTER (WHERE attempts < 6) INTO v_open, v_retryable
    FROM public.episode_ai_summary_restore_failures WHERE resolved_at IS NULL;
  -- Finished only when the scan is exhausted AND nothing failed remains unresolved.
  v_done := (n = 0 AND v_open = 0);
  st := st || jsonb_build_object('cursor', coalesce(v_last, cur), 'counts', counts, 'runs', coalesce((st->>'runs')::integer, 0) + 1,
    'done', v_done, 'scan_exhausted', n = 0, 'unresolved_failures', v_open, 'retryable_failures', v_retryable, 'updated_at', now());
  INSERT INTO public.app_settings(key, value, updated_at) VALUES ('ai_summary_restore_progress', st, now())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  IF n = 0 AND v_retryable = 0 THEN
    BEGIN PERFORM cron.unschedule('ai-summary-restore-drain'); EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;
  RETURN jsonb_build_object('processed', n, 'retried', v_retried, 'done', v_done, 'scan_exhausted', n = 0,
    'unresolved_failures', v_open, 'counts', counts);
END $$;

-- Read-only reconciliation of the whole repair.
CREATE OR REPLACE FUNCTION public.ai_summary_restore_reconcile_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH res AS MATERIALIZED (
    SELECT e.id, e.ai_summary, d.seo_status,
      EXISTS (SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.kind = 'seo_episode' AND j.target_type = 'episode' AND j.target_id = e.id AND j.status = 'done'
                AND public.seo_legacy_trim_280_v2(j.result->'parsed'->>'ai_summary') = e.ai_summary
                AND public.utf16_length_v1(public.js_normalize_ws_v1(j.result->'parsed'->>'ai_summary')) > 280) AS has_original,
      EXISTS (SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.kind = 'seo_episode' AND j.target_type = 'episode' AND j.target_id = e.id
                AND j.input_hash = 'summary_repair:' || md5(e.ai_summary) AND j.status IN ('pending', 'processing')) AS repair_open
    FROM public.episodes e LEFT JOIN public.episode_derivation_state d ON d.episode_id = e.id
    WHERE e.ai_summary IS NOT NULL AND right(e.ai_summary, 1) = '…' AND length(e.ai_summary) <= 281
  )
  SELECT jsonb_build_object(
    'backed_up', (SELECT jsonb_object_agg(k, n) FROM (SELECT tier || CASE WHEN undone_at IS NULL THEN '' ELSE ':undone' END k, count(*) n
                    FROM public.episode_ai_summary_restore_backup GROUP BY 1) x),
    'backed_up_not_applied', (SELECT count(*) FROM public.episode_ai_summary_restore_backup b JOIN public.episodes e ON e.id = b.episode_id
                    WHERE b.undone_at IS NULL AND e.ai_summary = b.before_summary),
    'restored_proof_mismatch_utf16', (SELECT count(*) FROM public.episode_ai_summary_restore_backup b
                    WHERE b.tier <> 'regenerated' AND public.seo_legacy_trim_280_v2(b.after_summary) IS DISTINCT FROM b.before_summary),
    'ellipsis_ending_total', (SELECT count(*) FROM res),
    'still_restorable', (SELECT count(*) FROM res WHERE has_original AND coalesce(seo_status, '') NOT IN ('blocked', 'not_applicable', 'queued')),
    'protected_state', (SELECT count(*) FROM res WHERE seo_status IN ('blocked', 'not_applicable')),
    'repair_jobs_open', (SELECT count(*) FROM res WHERE repair_open),
    'unresolved_failures', (SELECT count(*) FROM public.episode_ai_summary_restore_failures WHERE resolved_at IS NULL),
    'failures_total', (SELECT count(*) FROM public.episode_ai_summary_restore_failures),
    'repair_jobs', (SELECT jsonb_object_agg(k, n) FROM (SELECT status || coalesce(':' || last_error, '') k, count(*) n FROM public.ai_enrichment_jobs
                    WHERE kind = 'seo_episode' AND input_hash LIKE 'summary_repair:%' GROUP BY 1) x))
$$;

REVOKE ALL ON FUNCTION public.apply_episode_summary_repair_v1(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.enqueue_ai_summary_repair_v1(integer) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.ai_summary_restore_reconcile_v1() FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.ai_summary_replace_preserving_v1(uuid, text, text, text) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.restore_truncated_ai_summary_v1(uuid, uuid) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.undo_ai_summary_restore_v1(uuid) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.restore_truncated_ai_summaries_batch_v1(integer) FROM PUBLIC, anon, authenticated, readonly_codex;
GRANT EXECUTE ON FUNCTION public.apply_episode_summary_repair_v1(uuid, uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_ai_summary_repair_v1(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_summary_restore_reconcile_v1() TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_summary_replace_preserving_v1(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_truncated_ai_summary_v1(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.undo_ai_summary_restore_v1(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_truncated_ai_summaries_batch_v1(integer) TO service_role;
