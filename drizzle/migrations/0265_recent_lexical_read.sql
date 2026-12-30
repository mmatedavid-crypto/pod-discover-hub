-- Read narrow lexical rows after warming the recent window. Preserve both source fallbacks.
SET LOCAL lock_timeout='2s';
CREATE OR REPLACE FUNCTION public.search_episodes_recent_v1(q text, q_embedding vector DEFAULT NULL::vector, p_since timestamp with time zone DEFAULT (now() - '90 days'::interval), limit_n integer DEFAULT 60, lang text DEFAULT 'hu'::text, alpha_lex numeric DEFAULT 0.45)
 RETURNS TABLE(episode_id uuid, score numeric, lex_rank integer, sem_rank integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$

  WITH
  ts AS (SELECT websearch_to_tsquery('simple', unaccent(coalesce(q, ''))) AS tsq),
  candidates AS MATERIALIZED (
    SELECT e.id FROM public.podcasts p JOIN public.episodes e ON e.podcast_id=p.id
    WHERE e.published_at >= GREATEST(coalesce(p_since, now() - interval '90 days'), now() - interval '400 days')
      AND e.published_at <= now() + interval '1 day'
      AND (lang IS NULL OR p.language ILIKE lang || '%')
      AND (p.featured OR p.rss_status IS NULL OR p.rss_status NOT IN ('failed','inactive'))
  ),
  lex AS (
    SELECT d.id,ts_rank_cd(coalesce(c.lexemes,src.search_tsv),(SELECT tsq FROM ts)) AS r
    FROM candidates d
    LEFT JOIN (
      SELECT episode_id,lexemes FROM public.episode_recent_lex_v1
      WHERE published_at >= GREATEST(coalesce(p_since, now() - interval '90 days'), now() - interval '400 days')
        AND published_at <= now() + interval '1 day'
      OFFSET 0
    ) c ON c.episode_id=d.id
    -- A missing projection never hides a matching source. Preserve actual NULL lexemes.
    LEFT JOIN LATERAL (
      SELECT e.search_tsv FROM public.episodes e
      WHERE c.episode_id IS NULL AND e.id=d.id
      OFFSET 0
    ) src ON true
    WHERE numnode((SELECT tsq FROM ts))>0
      AND coalesce(c.lexemes,src.search_tsv) @@ (SELECT tsq FROM ts)
    ORDER BY r DESC,d.id
    LIMIT 200
  ),
  lex_ranked AS (SELECT id, row_number() OVER (ORDER BY r DESC, id) AS rk FROM lex),
  -- Skip the entire vector lane on lexical-only requests.
  query_vec AS MATERIALIZED (
    SELECT q_embedding::halfvec(768) AS vec WHERE q_embedding IS NOT NULL
  ),
  nearest AS (
    SELECT d.id,coalesce(c.embedding,src.embedding) <=> v.vec AS distance
    FROM query_vec v CROSS JOIN candidates d
    LEFT JOIN public.episode_recent_half_v1 c ON c.episode_id=d.id
    -- Missing projections (including late dates) always use the source in this snapshot.
    LEFT JOIN LATERAL (
      SELECT ee.embedding::halfvec(768) AS embedding
      FROM public.episode_embeddings ee
      WHERE c.episode_id IS NULL AND ee.episode_id=d.id
      OFFSET 0
    ) src ON true
    WHERE c.episode_id IS NOT NULL OR src.embedding IS NOT NULL
    ORDER BY distance,d.id
    LIMIT 200
  ),
  sem AS (
    SELECT id,row_number() OVER (ORDER BY distance,id) AS rk FROM nearest
  )
  SELECT coalesce(l.id, s.id) AS episode_id,
         ( coalesce(alpha_lex, 0.45) * (CASE WHEN l.rk IS NOT NULL THEN 1.0/(60+l.rk) ELSE 0 END)
         + (1.0 - coalesce(alpha_lex, 0.45)) * (CASE WHEN s.rk IS NOT NULL THEN 1.0/(60+s.rk) ELSE 0 END)
         )::numeric AS score,
         coalesce(l.rk, 0)::int AS lex_rank,
         coalesce(s.rk, 0)::int AS sem_rank
  FROM lex_ranked l
  FULL OUTER JOIN sem s ON s.id = l.id
  ORDER BY score DESC, episode_id
  LIMIT GREATEST(1, LEAST(coalesce(limit_n, 60), 200));
$function$;
