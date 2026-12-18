-- Detail repair of generic episode summaries (owner request 2026-12-18).
-- A stored summary that says little while the stored, approved source names much more is
-- regenerated once from that same source. The SEO runner writes it only after a text check
-- (supabase/functions/_shared/summary-detail-repair.ts): every name, number and role word must
-- be in the source and the new text must name more of it. Here: audited, CAS-guarded, undoable.
-- Additive only. Rollback: undo_episode_summary_detail_repair_v1(episode) per row; the lane
-- creates no work unless enqueue_ai_summary_detail_repair_v1 is called.

CREATE TABLE IF NOT EXISTS public.episode_ai_summary_detail_repairs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  job_id uuid,
  before_summary text NOT NULL,
  after_summary text NOT NULL,
  used_hash text NOT NULL,
  before_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  apply_result text,
  applied_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS episode_ai_summary_detail_repairs_active_uq
  ON public.episode_ai_summary_detail_repairs (episode_id) WHERE undone_at IS NULL;

REVOKE ALL ON public.episode_ai_summary_detail_repairs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.episode_ai_summary_detail_repairs TO service_role;
ALTER TABLE public.episode_ai_summary_detail_repairs ENABLE ROW LEVEL SECURITY;

-- Same lock order as every summary writer: clean text (share) -> derivation state -> episode.
CREATE OR REPLACE FUNCTION public.apply_episode_summary_detail_repair_v1(
  p_episode_id uuid, p_job_id uuid, p_used_hash text, p_expected text, p_new text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE e public.episodes; s public.episode_derivation_state; v_has boolean; v_live text; v_used text; v text;
  v_new text := public.js_normalize_ws_v1(p_new);
BEGIN
  SELECT public.clean_text_content_hash(c.cleaned_text) INTO v_live FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id FOR SHARE;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  SELECT * INTO e FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_episode_missing'; END IF;
  IF p_expected IS NULL OR e.ai_summary IS DISTINCT FROM p_expected THEN RETURN 'skip_summary_changed'; END IF;
  IF p_used_hash IS NULL OR v_live IS NULL OR p_used_hash <> v_live THEN RETURN 'skip_source_changed'; END IF;
  IF public.episode_ingest_excluded_v1(to_jsonb(e)) THEN RETURN 'skip_excluded'; END IF;
  IF e.ai_summary_source = 'transcript' OR EXISTS (SELECT 1 FROM public.episode_transcripts t WHERE t.episode_id = p_episode_id) THEN
    RETURN 'skip_transcript_based';
  END IF;
  IF v_has AND s.seo_status NOT IN ('current', 'awaiting_initial') THEN RETURN 'skip_protected_state'; END IF;
  IF v_has AND s.seo_status = 'current' THEN
    IF s.seo_hash IS DISTINCT FROM v_live THEN RETURN 'skip_state_ambiguous'; END IF;
    v_used := s.seo_hash;
  END IF;
  IF v_new = '' OR v_new = p_expected OR right(v_new, 1) = '…' OR length(v_new) < 200 OR length(v_new) > 1400 THEN
    RETURN 'skip_new_not_usable';
  END IF;
  IF NOT public.is_hungarianish_public_ai_text(v_new) THEN RETURN 'skip_language_guard'; END IF;
  IF EXISTS (SELECT 1 FROM public.episode_ai_summary_detail_repairs r WHERE r.episode_id = p_episode_id AND r.undone_at IS NULL) THEN
    RETURN 'skip_already_repaired';
  END IF;
  INSERT INTO public.episode_ai_summary_detail_repairs (episode_id, job_id, before_summary, after_summary, used_hash, before_state)
  VALUES (p_episode_id, p_job_id, e.ai_summary, v_new, p_used_hash,
    jsonb_build_object('seo_title', e.seo_title, 'seo_description', e.seo_description, 'ai_summary_source', e.ai_summary_source,
      'ai_enriched_at', e.ai_enriched_at, 'seo_status', s.seo_status, 'seo_hash', s.seo_hash, 'live_hash', v_live));
  v := public.ai_summary_replace_preserving_v1(p_episode_id, e.ai_summary, v_new, v_used);
  IF v LIKE 'skip%' THEN RAISE EXCEPTION 'summary_detail_repair_cas_lost %', v; END IF;
  UPDATE public.episode_ai_summary_detail_repairs SET apply_result = v WHERE episode_id = p_episode_id AND undone_at IS NULL;
  RETURN 'detail_repaired';
END $function$;

CREATE OR REPLACE FUNCTION public.undo_episode_summary_detail_repair_v1(p_episode_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r public.episode_ai_summary_detail_repairs; s public.episode_derivation_state; v_has boolean; v text; v_used text; v_live text;
BEGIN
  SELECT public.clean_text_content_hash(c.cleaned_text) INTO v_live FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id FOR SHARE;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  PERFORM 1 FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  SELECT * INTO r FROM public.episode_ai_summary_detail_repairs WHERE episode_id = p_episode_id AND undone_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_no_repair'; END IF;
  v_used := CASE WHEN v_has AND s.seo_status = 'current' AND s.seo_hash = v_live THEN s.seo_hash END;
  IF v_has AND s.seo_status IN ('current', 'blocked', 'not_applicable') AND v_used IS NULL THEN RETURN 'skip_state_changed'; END IF;
  v := public.ai_summary_replace_preserving_v1(p_episode_id, r.after_summary, r.before_summary, v_used);
  IF v LIKE 'skip%' THEN RETURN v; END IF;
  UPDATE public.episode_ai_summary_detail_repairs SET undone_at = now() WHERE id = r.id;
  RETURN 'undone';
END $function$;

-- One bounded batch of candidates: recent Hungarian episodes whose summary is short while the
-- approved (non-transcript) clean text is long, current for that text, never repaired before.
CREATE OR REPLACE FUNCTION public.enqueue_ai_summary_detail_repair_v1(p_limit integer DEFAULT 60, p_days integer DEFAULT 30)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  WITH recent AS MATERIALIZED (
    SELECT e.id, e.ai_summary, e.published_at, c.cleaned_text, d.episode_id AS d_id, d.seo_status, d.seo_hash
    FROM public.episodes e
    JOIN public.podcasts p ON p.id = e.podcast_id
    JOIN public.episode_clean_text c ON c.episode_id = e.id
    LEFT JOIN public.episode_derivation_state d ON d.episode_id = e.id
    WHERE p.language ILIKE 'hu%'
      AND e.published_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90))
      AND e.published_at <= now()
      AND e.ai_summary IS NOT NULL AND length(e.ai_summary) BETWEEN 20 AND 450 AND right(e.ai_summary, 1) <> '…'
      AND e.ai_summary_source IS DISTINCT FROM 'transcript'
      AND c.quality_status = 'valid' AND c.cleaner_method LIKE 'deterministic_v4%' AND length(c.cleaned_text) >= 1200
      AND NOT public.episode_ingest_excluded_v1(to_jsonb(e))
  ), cand AS (
    SELECT r.id, r.ai_summary
    FROM recent r
    WHERE (r.d_id IS NULL OR r.seo_status = 'awaiting_initial'
           OR (r.seo_status = 'current' AND r.seo_hash = public.clean_text_content_hash(r.cleaned_text)))
      AND NOT EXISTS (SELECT 1 FROM public.episode_transcripts t WHERE t.episode_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM public.episode_ai_summary_detail_repairs x WHERE x.episode_id = r.id AND x.undone_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM public.ai_enrichment_jobs j WHERE j.kind = 'seo_episode' AND j.target_type = 'episode'
                        AND j.target_id = r.id AND j.input_hash = 'summary_detail:' || md5(r.ai_summary))
    ORDER BY r.published_at DESC
    LIMIT least(greatest(coalesce(p_limit, 60), 1), 200)
  ), ins AS (
    INSERT INTO public.ai_enrichment_jobs (kind, target_type, target_id, priority, input_hash, status, result)
    SELECT 'seo_episode', 'episode', id, 60, 'summary_detail:' || md5(ai_summary), 'pending',
           jsonb_build_object('summary_repair', jsonb_build_object('expected_summary', ai_summary, 'mode', 'detail'))
    FROM cand
    ON CONFLICT (kind, target_type, target_id, input_hash) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO n FROM ins;
  RETURN n;
END $function$;

REVOKE ALL ON FUNCTION public.apply_episode_summary_detail_repair_v1(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.undo_episode_summary_detail_repair_v1(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_ai_summary_detail_repair_v1(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_episode_summary_detail_repair_v1(uuid, uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.undo_episode_summary_detail_repair_v1(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_ai_summary_detail_repair_v1(integer, integer) TO service_role;