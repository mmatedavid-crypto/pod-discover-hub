-- Managed migration only. Existing signature, security mode, ACL and visibility
-- rule unchanged. No writes to person relationships, episodes or mappings.
CREATE OR REPLACE FUNCTION public.get_person_page_episodes_v1(p_person_id uuid, p_limit integer DEFAULT 250)
 RETURNS TABLE(id uuid, title text, display_title text, slug text, image_url text, published_at timestamp with time zone, ai_summary text, audio_url text, people text[], mentioned text[], topics text[], companies text[], tickers text[], podcast_id uuid, podcast_slug text, podcast_title text, podcast_display_title text, podcast_image_url text, podcast_category text, podcast_rank numeric, podcast_rank_label text, podcast_rss_status text, podcast_featured boolean, mention_type text, role_type text, verified boolean, confidence numeric, relevance_status text, final_relevance_score numeric, total_episodes integer, total_podcasts integer, latest_episode_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '8s'
AS $function$
  WITH l_raw AS MATERIALIZED (
    SELECT * FROM public.person_public_episode_links_v1 v WHERE v.person_id = p_person_id
  ), l AS (
    -- Display-only: deduplicate only a proven same-GUID alias when this
    -- person already has an independently eligible link to the terminal canonical.
    -- Do not copy roles/confidence or invent a link; retain verified alias if
    -- the canonical link is unverified or has different verified role/type.
    -- Keep apparent duplicates with unresolved role conflicts for review.
    SELECT a.* FROM l_raw a
    WHERE NOT EXISTS (
      SELECT 1 FROM public.episode_canonical_mappings m
      JOIN l_raw c ON c.episode_id = m.canonical_episode_id AND c.person_id = a.person_id
      WHERE m.alias_episode_id = a.episode_id
        AND m.status = 'active' AND m.match_method = 'exact_guid'
        AND m.canonical_episode_id <> a.episode_id
        AND (NOT a.verified OR (c.verified
          AND c.page_role IS NOT DISTINCT FROM a.page_role
          AND c.mention_type IS NOT DISTINCT FROM a.mention_type))
        AND NOT EXISTS (
          SELECT 1 FROM public.episode_canonical_mappings chain
          WHERE chain.alias_episode_id = c.episode_id AND chain.status = 'active'
        )
    )
  ), t AS (
    SELECT count(*)::int AS n_ep, count(DISTINCT podcast_id)::int AS n_pod, max(published_at) AS latest FROM l
  ), top AS (
    SELECT * FROM l
    ORDER BY verified DESC, final_relevance_score DESC NULLS LAST, published_at DESC NULLS LAST, episode_id
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 250), 400))
  )
  SELECT e.episode_id, e.title, e.display_title, e.slug, e.image_url, e.published_at,
         e.card_summary, e.audio_url, e.people, e.mentioned, e.topics, e.companies, e.tickers,
         e.podcast_id, p.slug, p.title, p.display_title, p.image_url, p.category,
         p.podiverzum_rank, p.rank_label, p.rss_status, p.featured,
         top.mention_type, top.page_role, top.verified, top.confidence, top.relevance_status, top.final_relevance_score,
         t.n_ep, t.n_pod, t.latest
  FROM top
  JOIN public.episode_cards e ON e.episode_id = top.episode_id
  JOIN public.podcasts p ON p.id = e.podcast_id
  CROSS JOIN t
  ORDER BY top.verified DESC, top.final_relevance_score DESC NULLS LAST, e.published_at DESC NULLS LAST, e.episode_id;
$function$

