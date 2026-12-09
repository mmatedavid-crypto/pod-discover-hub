
DO $m$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.apply_episode_summary_repair_v1(uuid,uuid,text,text,text)'::regprocedure);
  n := replace(d,
    $a$  IF public.episode_ingest_excluded_v1(to_jsonb(e)) THEN RETURN 'skip_excluded'; END IF;$a$,
    $b$  IF public.episode_ingest_excluded_v1(to_jsonb(e)) THEN RETURN 'skip_excluded'; END IF;
  -- Transcript-based summaries are out of scope for a clean-text summary repair.
  IF e.ai_summary_source = 'transcript' OR EXISTS (SELECT 1 FROM public.episode_transcripts t WHERE t.episode_id = p_episode_id) THEN
    RETURN 'skip_transcript_based';
  END IF;$b$);
  IF n = d THEN RAISE EXCEPTION 'apply patch did not match'; END IF;
  EXECUTE n;
  d := pg_get_functiondef('public.enqueue_ai_summary_repair_v1(integer)'::regprocedure);
  n := replace(d,
    $a$      AND NOT EXISTS (SELECT 1 FROM public.episode_transcripts t WHERE t.episode_id = e.id)$a$,
    $b$      AND NOT EXISTS (SELECT 1 FROM public.episode_transcripts t WHERE t.episode_id = e.id)
      AND e.ai_summary_source IS DISTINCT FROM 'transcript'$b$);
  IF n = d THEN RAISE EXCEPTION 'enqueue patch did not match'; END IF;
  EXECUTE n;
END $m$;

REVOKE ALL ON FUNCTION public.utf16_length_v1(text) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.js_normalize_ws_v1(text) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.seo_legacy_trim_280_v2(text) FROM PUBLIC, anon, authenticated, readonly_codex;
GRANT EXECUTE ON FUNCTION public.utf16_length_v1(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.js_normalize_ws_v1(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.seo_legacy_trim_280_v2(text) TO service_role;
REVOKE ALL ON FUNCTION public.apply_episode_summary_repair_v1(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.enqueue_ai_summary_repair_v1(integer) FROM PUBLIC, anon, authenticated, readonly_codex;
GRANT EXECUTE ON FUNCTION public.apply_episode_summary_repair_v1(uuid, uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_ai_summary_repair_v1(integer) TO service_role;
