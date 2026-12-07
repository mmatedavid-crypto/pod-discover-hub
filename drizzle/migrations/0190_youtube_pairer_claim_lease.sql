CREATE TABLE IF NOT EXISTS public.youtube_episode_pair_claims (
  podcast_id uuid PRIMARY KEY,
  claimed_until timestamptz NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.youtube_episode_pair_claims TO service_role;
ALTER TABLE public.youtube_episode_pair_claims ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_youtube_episode_pair_podcasts(p_limit int, p_tiers text[], p_cutoff timestamptz, p_claim_timeout_minutes int DEFAULT 45)
RETURNS TABLE(id uuid, title text, youtube_channel_id text, shadow_rank_tier text, language_decision text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH cand AS (
    SELECT p.id, p.title, p.youtube_channel_id, p.shadow_rank_tier, p.language_decision, p.youtube_last_episode_pair_at last_pair,
      (SELECT max(e.published_at) FROM episodes e WHERE e.podcast_id = p.id AND e.published_at <= now()) latest_ep
    FROM podcasts p
    LEFT JOIN youtube_episode_pair_claims c ON c.podcast_id = p.id AND c.claimed_until > now()
    WHERE p.youtube_pairing_status = 'paired' AND p.youtube_channel_id IS NOT NULL
      AND p.shadow_rank_tier = ANY(p_tiers) AND p.language_decision = 'accept_hungarian'
      AND c.podcast_id IS NULL
  ), due AS (
    SELECT cand.*, (latest_ep >= now() - interval '45 days' AND (last_pair IS NULL OR latest_ep > last_pair)) fresh
    FROM cand
    WHERE last_pair IS NULL OR last_pair < p_cutoff
       OR (latest_ep >= now() - interval '45 days' AND latest_ep > last_pair AND last_pair < now() - interval '6 hours')
  ), picked AS (
    SELECT d.* FROM due d
    ORDER BY d.fresh DESC, d.last_pair ASC NULLS FIRST, d.id
    LIMIT LEAST(GREATEST(p_limit,1),10)
  ), ins AS (
    INSERT INTO youtube_episode_pair_claims (podcast_id, claimed_until, claimed_at)
    SELECT picked.id, now() + make_interval(mins => LEAST(GREATEST(p_claim_timeout_minutes,5),240)), now() FROM picked
    ON CONFLICT (podcast_id) DO UPDATE SET claimed_until = EXCLUDED.claimed_until, claimed_at = now()
      WHERE youtube_episode_pair_claims.claimed_until <= now()
    RETURNING podcast_id
  )
  SELECT picked.id, picked.title, picked.youtube_channel_id, picked.shadow_rank_tier, picked.language_decision
  FROM picked JOIN ins ON ins.podcast_id = picked.id;
END $$;
REVOKE ALL ON FUNCTION public.claim_youtube_episode_pair_podcasts(int, text[], timestamptz, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_youtube_episode_pair_podcasts(int, text[], timestamptz, int) TO service_role;