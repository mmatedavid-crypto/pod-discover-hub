CREATE INDEX IF NOT EXISTS idx_podcasts_rss_url_norm ON public.podcasts (rss_url_norm) WHERE rss_url_norm IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pi_feed_staging_rss_url_norm ON public.pi_feed_staging (rss_url_norm) WHERE rss_url_norm IS NOT NULL;

CREATE OR REPLACE FUNCTION public.podcast_discovery_match_known_v1(p_candidates jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  c jsonb; v_out jsonb := '[]'::jsonb;
  v_rss text; v_norm text; v_title text; v_tn text; v_pid uuid; v_how text; v_canon uuid;
  v_stg_id uuid; v_stg_decision text; v_stg_processed boolean; v_stg_reason text;
  v_blocked boolean; v_ch uuid[]; v_umb uuid; v_umb_n int; v_vids text[];
BEGIN
  IF jsonb_typeof(p_candidates) <> 'array' OR jsonb_array_length(p_candidates) > 400 THEN RAISE EXCEPTION 'bad_candidates'; END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(p_candidates) LOOP
    v_pid := NULL; v_how := NULL; v_canon := NULL; v_stg_id := NULL; v_stg_decision := NULL; v_stg_processed := NULL; v_stg_reason := NULL;
    v_blocked := false; v_ch := NULL; v_umb := NULL; v_umb_n := 0; v_norm := NULL;
    v_rss := NULLIF(btrim(c ->> 'rss_url'), ''); v_title := NULLIF(btrim(c ->> 'title'), '');
    SELECT array_agg(x) INTO v_vids FROM jsonb_array_elements_text(COALESCE(c -> 'youtube_video_ids', '[]'::jsonb)) x;
    IF v_rss IS NOT NULL THEN
      v_norm := normalize_rss_url(v_rss);
      SELECT p.id INTO v_pid FROM podcasts p WHERE p.rss_url = v_rss LIMIT 1;
      IF v_pid IS NULL AND v_norm IS NOT NULL THEN SELECT p.id INTO v_pid FROM podcasts p WHERE p.rss_url_norm = v_norm LIMIT 1; END IF;
      IF v_pid IS NOT NULL THEN v_how := 'rss'; END IF;
      IF v_pid IS NULL THEN
        SELECT h.podcast_id INTO v_pid FROM rss_url_history h JOIN podcasts p ON p.id = h.podcast_id
         WHERE h.old_url = v_rss OR h.new_url = v_rss LIMIT 1;
        IF v_pid IS NOT NULL THEN v_how := 'rss_history'; END IF;
      END IF;
      SELECT EXISTS (SELECT 1 FROM podcast_feed_blocklist b
                      WHERE lower(b.rss_url_key) IN (lower(v_rss), lower(v_norm)) OR lower(b.rss_url) IN (lower(v_rss), lower(v_norm))) INTO v_blocked;
      SELECT s.id, s.decision, s.processed, s.reject_reason INTO v_stg_id, v_stg_decision, v_stg_processed, v_stg_reason
        FROM pi_feed_staging s WHERE s.rss_url = v_rss LIMIT 1;
      IF v_stg_id IS NULL AND v_norm IS NOT NULL THEN
        SELECT s.id, s.decision, s.processed, s.reject_reason INTO v_stg_id, v_stg_decision, v_stg_processed, v_stg_reason
          FROM pi_feed_staging s WHERE s.rss_url_norm = v_norm ORDER BY s.created_at DESC LIMIT 1;
      END IF;
    END IF;
    IF v_pid IS NULL AND v_vids IS NOT NULL THEN
      SELECT l.podcast_id INTO v_pid FROM episode_youtube_links l WHERE l.youtube_video_id = ANY (v_vids) AND l.status = 'confirmed' LIMIT 1;
      IF v_pid IS NOT NULL THEN v_how := 'video'; END IF;
    END IF;
    IF v_pid IS NULL AND (c ->> 'apple_id') ~ '^\d{5,}$' THEN
      SELECT p.id INTO v_pid FROM podcasts p WHERE p.apple_url ~ ('id' || (c ->> 'apple_id') || '(\D|$)') LIMIT 1;
      IF v_pid IS NOT NULL THEN v_how := 'apple'; END IF;
    END IF;
    IF v_pid IS NULL AND NULLIF(c ->> 'spotify_id', '') IS NOT NULL THEN
      SELECT p.id INTO v_pid FROM podcasts p WHERE p.spotify_id = c ->> 'spotify_id' LIMIT 1;
      IF v_pid IS NOT NULL THEN v_how := 'spotify'; END IF;
    END IF;
    IF v_pid IS NULL AND v_title IS NOT NULL THEN
      v_tn := normalize_podcast_title(v_title);
      IF length(v_tn) >= 4 THEN
        SELECT p.id INTO v_pid
          FROM podcasts p LEFT JOIN podcast_canonical_mappings m ON m.alias_podcast_id = p.id AND m.status = 'active'
         WHERE p.normalized_title = v_tn AND (p.language IS NULL OR p.language ILIKE 'hu%')
         ORDER BY (m.alias_podcast_id IS NULL) DESC, COALESCE(p.podiverzum_rank, 0) DESC LIMIT 1;
        IF v_pid IS NOT NULL THEN v_how := 'title'; END IF;
      END IF;
    END IF;
    IF v_pid IS NOT NULL THEN
      SELECT canonical_podcast_id INTO v_canon FROM podcast_canonical_mappings WHERE alias_podcast_id = v_pid AND status = 'active' LIMIT 1;
      v_pid := COALESCE(v_canon, v_pid);
    END IF;
    IF NULLIF(c ->> 'youtube_channel_id', '') IS NOT NULL THEN
      SELECT array_agg(p.id) INTO v_ch FROM podcasts p WHERE p.youtube_channel_id = c ->> 'youtube_channel_id';
    END IF;
    IF v_pid IS NULL AND COALESCE((c ->> 'check_umbrella')::boolean, false) AND v_title IS NOT NULL AND length(v_title) BETWEEN 3 AND 80 THEN
      SELECT e.podcast_id, count(*)::int INTO v_umb, v_umb_n
        FROM episodes e
       WHERE e.published_at > now() - interval '365 days'
         AND e.title ~* ('^\s*' || regexp_replace(v_title, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '(\s+podcast)?\s*[-–—:|#]')
       GROUP BY e.podcast_id HAVING count(*) >= 2 ORDER BY count(*) DESC LIMIT 1;
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'k', c ->> 'k', 'podcast_id', v_pid, 'how', v_how, 'blocked', v_blocked,
      'staging_id', v_stg_id, 'staging_decision', v_stg_decision, 'staging_processed', v_stg_processed, 'staging_reason', v_stg_reason,
      'channel_podcast_ids', COALESCE(to_jsonb(v_ch), '[]'::jsonb), 'umbrella_podcast_id', v_umb, 'umbrella_episodes', COALESCE(v_umb_n, 0)));
  END LOOP;
  RETURN v_out;
END $fn$;
REVOKE ALL ON FUNCTION public.podcast_discovery_match_known_v1(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.podcast_discovery_match_known_v1(jsonb) TO service_role;