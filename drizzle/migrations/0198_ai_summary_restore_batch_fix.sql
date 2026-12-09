
CREATE OR REPLACE FUNCTION public.restore_truncated_ai_summaries_batch_v1(p_limit integer DEFAULT 800)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE st jsonb; cur uuid; r record; res text; counts jsonb; n integer := 0; v_last uuid; v_err text; v_state text;
  v_transient boolean; v_retried integer := 0; v_open integer; v_retryable integer; v_done boolean; v_job uuid;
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
    v_err := NULL; v_job := NULL;
    SELECT j.id INTO v_job FROM public.ai_enrichment_jobs j, public.episodes e
     WHERE e.id = r.id AND j.target_type = 'episode' AND j.target_id = e.id AND j.kind = 'seo_episode' AND j.status = 'done'
       AND j.result->'parsed'->>'ai_summary' IS NOT NULL
       AND public.seo_legacy_trim_280_v2(j.result->'parsed'->>'ai_summary') = e.ai_summary
       AND public.utf16_length_v1(public.js_normalize_ws_v1(j.result->'parsed'->>'ai_summary')) > 280
     ORDER BY public.is_hungarianish_public_ai_text(public.js_normalize_ws_v1(j.result->'parsed'->>'ai_summary')) DESC, j.completed_at DESC NULLS LAST
     LIMIT 1;
    IF v_job IS NULL THEN
      res := CASE WHEN r.is_retry THEN 'retry_no_longer_eligible' ELSE 'skip_no_matching_original' END;
    ELSE
      BEGIN
        res := public.restore_truncated_ai_summary_v1(r.id, v_job);
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
        v_err := left(SQLERRM, 300);
        v_transient := v_state IN ('40P01', '40001', '55P03');
        res := CASE WHEN v_transient THEN 'failed_transient' ELSE 'failed_other' END;
        INSERT INTO public.episode_ai_summary_restore_failures AS f (episode_id, job_id, sqlstate, error, transient)
        VALUES (r.id, v_job, v_state, v_err, v_transient)
        ON CONFLICT (episode_id) DO UPDATE SET job_id = excluded.job_id, sqlstate = excluded.sqlstate, error = excluded.error,
          transient = excluded.transient, attempts = f.attempts + 1, last_failed_at = now(), resolved_at = NULL, resolution = NULL;
      END;
    END IF;
    IF v_err IS NULL THEN
      UPDATE public.episode_ai_summary_restore_failures SET resolved_at = now(), resolution = res
       WHERE episode_id = r.id AND resolved_at IS NULL;
    ELSE
      st := st || jsonb_build_object('last_error', v_err, 'last_error_episode', r.id);
    END IF;
    counts := jsonb_set(counts, ARRAY[res], to_jsonb(coalesce((counts->>res)::integer, 0) + 1));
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
REVOKE ALL ON FUNCTION public.restore_truncated_ai_summaries_batch_v1(integer) FROM PUBLIC, anon, authenticated, readonly_codex;
GRANT EXECUTE ON FUNCTION public.restore_truncated_ai_summaries_batch_v1(integer) TO service_role;
