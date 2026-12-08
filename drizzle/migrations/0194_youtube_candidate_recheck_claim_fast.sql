-- The previous single-statement form let the planner (row estimate 1 for the due shows) re-run the
-- whole per-podcast aggregation of podcast_youtube_candidates once per due podcast (~1,036 loops, ~26 s),
-- which hit the 8 s statement timeout on every scout run. Each step is now evaluated exactly once.
CREATE OR REPLACE FUNCTION public.claim_youtube_candidate_recheck_podcasts(p_limit integer, p_lease_minutes integer DEFAULT 30)
 RETURNS TABLE(id uuid, title text, rss_url text, website_url text, spotify_publisher text, attempts integer, candidates jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  WITH due AS MATERIALIZED (
    SELECT p.id, p.title, p.rss_url, p.website_url, p.spotify_publisher, p.shadow_rank_tier,
      COALESCE(s.attempts, 0) AS attempts,
      (s.podcast_id IS NULL OR s.last_checked_at IS NULL) AS never_checked
    FROM podcasts p
    LEFT JOIN podcast_youtube_candidate_recheck_state s ON s.podcast_id = p.id
    WHERE p.language_decision = 'accept_hungarian'
      AND p.youtube_channel_id IS NULL
      AND p.youtube_pairing_status IS DISTINCT FROM 'paired'
      AND p.rss_url IS NOT NULL
      AND (s.podcast_id IS NULL OR (
        (s.claimed_until IS NULL OR s.claimed_until <= now())
        AND (s.last_checked_at IS NULL OR (s.next_check_at IS NOT NULL AND s.next_check_at <= now()))))
  ), cand AS MATERIALIZED (
    SELECT c.podcast_id,
      max(c.match_score) FILTER (WHERE c.status = 'candidate' AND c.validated_by IS NULL
        AND COALESCE(c.confidence, '') NOT ILIKE 'manual%' AND COALESCE(c.found_by, '') NOT ILIKE 'manual%'
        AND c.youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$') AS best,
      count(*) FILTER (WHERE c.status = 'candidate' AND c.validated_by IS NULL
        AND COALESCE(c.confidence, '') NOT ILIKE 'manual%' AND COALESCE(c.found_by, '') NOT ILIKE 'manual%'
        AND c.youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$') AS open_n,
      bool_or(c.status = 'confirmed') AS has_confirmed
    FROM podcast_youtube_candidates c
    GROUP BY c.podcast_id
  ), picked AS MATERIALIZED (
    SELECT due.id, due.title, due.rss_url, due.website_url, due.spotify_publisher, due.attempts
    FROM due JOIN cand ON cand.podcast_id = due.id
    WHERE cand.open_n > 0 AND NOT cand.has_confirmed
    ORDER BY due.never_checked DESC,
      CASE due.shadow_rank_tier WHEN 'S' THEN 0 WHEN 'A' THEN 1 WHEN 'B' THEN 2 WHEN 'C' THEN 3 WHEN 'D' THEN 5 WHEN 'E' THEN 6 ELSE 4 END,
      cand.best DESC NULLS LAST, due.id
    LIMIT LEAST(GREATEST(p_limit, 1), 12)
  ), ins AS (
    INSERT INTO podcast_youtube_candidate_recheck_state AS st (podcast_id, claimed_until)
    SELECT picked.id, now() + make_interval(mins => LEAST(GREATEST(p_lease_minutes, 5), 240)) FROM picked
    ON CONFLICT (podcast_id) DO UPDATE SET claimed_until = EXCLUDED.claimed_until
      WHERE st.claimed_until IS NULL OR st.claimed_until <= now()
    RETURNING st.podcast_id
  )
  -- every open suggestion of a claimed show is returned; only the claimed batch is aggregated
  SELECT picked.id, picked.title, picked.rss_url, picked.website_url, picked.spotify_publisher, picked.attempts,
    (SELECT jsonb_agg(jsonb_build_object('youtube_channel_id', c.youtube_channel_id, 'match_score', c.match_score)
        ORDER BY c.match_score DESC NULLS LAST, c.youtube_channel_id)
     FROM podcast_youtube_candidates c
     WHERE c.podcast_id = picked.id AND c.status = 'candidate' AND c.validated_by IS NULL
       AND COALESCE(c.confidence, '') NOT ILIKE 'manual%' AND COALESCE(c.found_by, '') NOT ILIKE 'manual%'
       AND c.youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$')
  FROM picked JOIN ins ON ins.podcast_id = picked.id;
END $function$;

REVOKE ALL ON FUNCTION public.claim_youtube_candidate_recheck_podcasts(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_youtube_candidate_recheck_podcasts(integer, integer) TO service_role;