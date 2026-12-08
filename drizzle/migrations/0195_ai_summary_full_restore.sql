CREATE OR REPLACE FUNCTION public.seo_legacy_trim_280_v1(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  WITH s AS (SELECT btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')) v),
  c AS (SELECT v, left(v, 280) cut, position(' ' in reverse(left(v, 280))) pos FROM s)
  SELECT CASE WHEN length(v) <= 280 THEN v
    ELSE regexp_replace(CASE WHEN pos > 0 AND 280 - pos > 168 THEN left(cut, 280 - pos) ELSE cut END, '[,;:\-–—\s]+$', '') || '…' END
  FROM c
$$;

CREATE OR REPLACE FUNCTION public.text_sentence_excerpt_v1(p text, p_max integer) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE t text := btrim(coalesce(p, '')); s text;
BEGIN
  IF length(t) <= p_max THEN RETURN t; END IF;
  s := substring(left(t, p_max + 1) from '^(.*[.!?…][”"»)]*)\s');
  IF s IS NOT NULL AND length(s) >= p_max * 0.4 THEN RETURN s; END IF;
  RETURN regexp_replace(left(t, p_max - 1), '\s+\S*$', '') || '…';
END $$;

CREATE TABLE public.episode_ai_summary_restore_backup (
  episode_id uuid PRIMARY KEY,
  job_id uuid,
  tier text NOT NULL,
  before_summary text NOT NULL,
  after_summary text NOT NULL,
  before_state jsonb,
  apply_result text,
  restored_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);
GRANT ALL ON public.episode_ai_summary_restore_backup TO service_role;
ALTER TABLE public.episode_ai_summary_restore_backup ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.ai_summary_replace_preserving_v1(p_episode_id uuid, p_expected text, p_new text, p_used_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.episodes; s public.episode_derivation_state; v_has boolean; v text;
BEGIN
  SELECT * INTO e FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_episode_missing'; END IF;
  IF e.ai_summary IS DISTINCT FROM p_expected THEN RETURN 'skip_summary_changed'; END IF;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  v := public.apply_episode_seo_result_v1(p_episode_id, p_used_hash, 'summary_restore',
    jsonb_build_object('seo_title', e.seo_title, 'seo_description', e.seo_description,
                       'ai_summary', p_new, 'ai_summary_source', e.ai_summary_source));
  IF v NOT IN ('applied_current', 'untracked', 'applied_older_version') THEN
    RAISE EXCEPTION 'summary_restore_unexpected_apply %', v;
  END IF;
  -- No new enrichment happened: keep the enrichment time and the freshness state exactly as they were.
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
  v_full := btrim(regexp_replace(coalesce(v_res->'parsed'->>'ai_summary', ''), '\s+', ' ', 'g'));
  IF length(v_full) <= 280 OR public.seo_legacy_trim_280_v1(v_full) IS DISTINCT FROM e.ai_summary THEN
    RETURN 'skip_original_mismatch';
  END IF;
  IF NOT public.is_hungarianish_public_ai_text(v_full) THEN RETURN 'skip_language_guard'; END IF;
  v_jhash := v_res->'input_provenance'->>'clean_hash';
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id FOR UPDATE;
  v_has := FOUND;
  SELECT public.clean_text_content_hash(c.cleaned_text) INTO v_live FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id;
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
DECLARE b public.episode_ai_summary_restore_backup; s public.episode_derivation_state; v text; v_used text;
BEGIN
  SELECT * INTO b FROM public.episode_ai_summary_restore_backup WHERE episode_id = p_episode_id AND undone_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'skip_no_restore'; END IF;
  SELECT * INTO s FROM public.episode_derivation_state WHERE episode_id = p_episode_id;
  v_used := CASE WHEN FOUND AND s.seo_status = 'current'
      AND s.seo_hash = (SELECT public.clean_text_content_hash(c.cleaned_text) FROM public.episode_clean_text c WHERE c.episode_id = p_episode_id)
    THEN s.seo_hash END;
  IF FOUND AND s.seo_status IN ('current', 'blocked', 'not_applicable') AND v_used IS NULL THEN RETURN 'skip_state_changed'; END IF;
  v := public.ai_summary_replace_preserving_v1(p_episode_id, b.after_summary, b.before_summary, v_used);
  IF v LIKE 'skip%' THEN RETURN v; END IF;
  UPDATE public.episode_ai_summary_restore_backup SET undone_at = now() WHERE episode_id = p_episode_id;
  RETURN 'undone';
END $$;

CREATE OR REPLACE FUNCTION public.restore_truncated_ai_summaries_batch_v1(p_limit integer DEFAULT 800)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE st jsonb; cur uuid; r record; res text; counts jsonb; n integer := 0; v_last uuid; v_err text;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('ai_summary_restore_drain')) THEN RETURN jsonb_build_object('skipped', 'locked'); END IF;
  SELECT value INTO st FROM public.app_settings WHERE key = 'ai_summary_restore_progress';
  st := coalesce(st, '{}'::jsonb);
  IF coalesce((st->>'paused')::boolean, false) THEN RETURN jsonb_build_object('skipped', 'paused'); END IF;
  cur := coalesce((st->>'cursor')::uuid, '00000000-0000-0000-0000-000000000000'::uuid);
  counts := coalesce(st->'counts', '{}'::jsonb);
  FOR r IN
    SELECT e.id, (SELECT jj.id FROM public.ai_enrichment_jobs jj
        WHERE jj.target_type = 'episode' AND jj.target_id = e.id AND jj.kind = 'seo_episode' AND jj.status = 'done'
          AND jj.result->'parsed'->>'ai_summary' IS NOT NULL
          AND length(btrim(regexp_replace(jj.result->'parsed'->>'ai_summary', '\s+', ' ', 'g'))) > 280
          AND public.seo_legacy_trim_280_v1(jj.result->'parsed'->>'ai_summary') = e.ai_summary
        ORDER BY jj.completed_at DESC NULLS LAST LIMIT 1) AS job_id
    FROM public.episodes e
    WHERE e.id > cur AND e.ai_summary IS NOT NULL AND right(e.ai_summary, 1) = '…' AND length(e.ai_summary) <= 281
    ORDER BY e.id LIMIT least(greatest(coalesce(p_limit, 800), 1), 3000)
  LOOP
    n := n + 1; v_last := r.id;
    IF r.job_id IS NULL THEN res := 'skip_no_matching_original';
    ELSE
      BEGIN
        res := public.restore_truncated_ai_summary_v1(r.id, r.job_id);
      EXCEPTION WHEN OTHERS THEN
        res := 'failed'; v_err := left(SQLERRM, 300);
      END;
    END IF;
    counts := jsonb_set(counts, ARRAY[res], to_jsonb(coalesce((counts->>res)::integer, 0) + 1));
  END LOOP;
  st := st || jsonb_build_object('cursor', coalesce(v_last, cur), 'counts', counts, 'runs', coalesce((st->>'runs')::integer, 0) + 1,
    'done', n = 0, 'updated_at', now());
  IF v_err IS NOT NULL THEN st := st || jsonb_build_object('last_error', v_err); END IF;
  INSERT INTO public.app_settings(key, value, updated_at) VALUES ('ai_summary_restore_progress', st, now())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  IF n = 0 THEN
    BEGIN PERFORM cron.unschedule('ai-summary-restore-drain'); EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;
  RETURN jsonb_build_object('processed', n, 'done', n = 0, 'counts', counts);
END $$;

REVOKE ALL ON FUNCTION public.ai_summary_replace_preserving_v1(uuid, text, text, text) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.restore_truncated_ai_summary_v1(uuid, uuid) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.undo_ai_summary_restore_v1(uuid) FROM PUBLIC, anon, authenticated, readonly_codex;
REVOKE ALL ON FUNCTION public.restore_truncated_ai_summaries_batch_v1(integer) FROM PUBLIC, anon, authenticated, readonly_codex;
GRANT EXECUTE ON FUNCTION public.ai_summary_replace_preserving_v1(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_truncated_ai_summary_v1(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.undo_ai_summary_restore_v1(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_truncated_ai_summaries_batch_v1(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.episode_cards_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_card_audio text;
BEGIN
  v_card_audio := CASE
    WHEN (NEW.audio_health_status = 'external_only' OR NEW.audio_manual_override = 'external_only')
         AND COALESCE(NEW.audio_manual_override, '') <> 'keep_internal'
      THEN NULL
    ELSE NEW.audio_url
  END;

  INSERT INTO public.episode_cards AS c (
    episode_id, podcast_id, slug, title, display_title, image_url, audio_url,
    published_at, card_summary, people, mentioned, topics, companies, tickers, updated_at
  ) VALUES (
    NEW.id, NEW.podcast_id, NEW.slug, NEW.title, NEW.display_title, NEW.image_url,
    v_card_audio, NEW.published_at,
    public.text_sentence_excerpt_v1(coalesce(NEW.ai_summary, NEW.summary, ''), 400),
    NEW.people, NEW.mentioned, NEW.topics, NEW.companies, NEW.tickers, now()
  )
  ON CONFLICT (episode_id) DO UPDATE SET
    podcast_id = excluded.podcast_id,
    slug = excluded.slug,
    title = excluded.title,
    display_title = excluded.display_title,
    image_url = excluded.image_url,
    audio_url = excluded.audio_url,
    published_at = excluded.published_at,
    card_summary = excluded.card_summary,
    people = excluded.people,
    mentioned = excluded.mentioned,
    topics = excluded.topics,
    companies = excluded.companies,
    tickers = excluded.tickers,
    updated_at = now();
  RETURN NULL;
END;
$function$;