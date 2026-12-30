-- Source for a single managed migration on Podiverzum HU. No grants to browser roles.
-- The old 90-day reader remains untouched and callable on any failure.
SET LOCAL lock_timeout='2s';
CREATE FUNCTION public.search_episodes_recent_checked_v1(q text,q_embedding public.vector,p_since timestamptz)
RETURNS TABLE(episode_id uuid,score numeric,lex_rank integer,sem_rank integer,result_count integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp SET lock_timeout='100ms'
AS $checked$
BEGIN
  IF q IS NULL OR length(q)>1200 OR p_since IS NULL
    OR p_since NOT BETWEEN now()-interval '2160 hours 60 seconds' AND now()-interval '2160 hours'+interval '60 seconds'
    OR q_embedding IS NULL OR public.vector_dims(q_embedding)<>768 THEN
    RETURN;
  END IF;
  IF podiverzum_design.recent_catalog_ready_v1() IS NOT TRUE OR public.l2_norm(q_embedding::public.halfvec(768))<=0 THEN
    RETURN;
  END IF;
  -- Authorize membership by the live catalog. Validate the private inputs in this same snapshot.
  -- A late or changed row uses both live inputs, including the original raw-source fallback.
  -- The only values leaving the function are ranks, IDs, score and a completeness check.
  RETURN QUERY
  WITH authorized AS MATERIALIZED (
    SELECT ep.id,ep.published_at,p.id AS show_id FROM public.podcasts p CROSS JOIN LATERAL (
      SELECT e.id,e.published_at FROM public.episodes e
      WHERE e.podcast_id=p.id AND e.published_at BETWEEN p_since AND now()+interval '1 day'
      ORDER BY e.published_at DESC,e.id DESC OFFSET 0
    ) ep
    WHERE p.language ILIKE 'hu%' AND (p.featured OR p.rss_status IS NULL OR p.rss_status NOT IN ('failed','inactive'))
  ), input AS MATERIALIZED (
    SELECT websearch_to_tsquery('simple',public.unaccent(q)) terms, q_embedding::public.halfvec(768) vec
  ), scored AS MATERIALIZED (
    SELECT a.id,
      CASE WHEN chosen.lexemes @@ (SELECT terms FROM input) THEN ts_rank_cd(chosen.lexemes,(SELECT terms FROM input)) END AS r,
      chosen.embedding OPERATOR(public.<=>) (SELECT vec FROM input) AS distance
    FROM authorized a
    LEFT JOIN (SELECT lx.episode_id,lx.lexemes FROM public.episode_recent_lex_v1 lx
      WHERE lx.published_at BETWEEN p_since AND now()+interval '1 day' OFFSET 0) l ON l.episode_id=a.id
    LEFT JOIN public.episode_recent_half_v1 h ON h.episode_id=a.id
    LEFT JOIN LATERAL (
      SELECT e.search_tsv FROM public.episodes e WHERE l.episode_id IS NULL AND e.id=a.id OFFSET 0
    ) raw_text ON true
    LEFT JOIN LATERAL (
      SELECT ee.embedding::public.halfvec(768) AS embedding FROM public.episode_embeddings ee
      WHERE h.episode_id IS NULL AND ee.episode_id=a.id OFFSET 0
    ) raw_vec ON true
    LEFT JOIN podiverzum_design.recent_episode_search_v1 v
      ON v.episode_id=a.id AND v.published_at=a.published_at AND v.show_id=a.show_id
    LEFT JOIN podiverzum_design.shows sh ON sh.id=v.show_id
      AND sh.language ILIKE 'hu%' AND (sh.featured OR sh.status IS NULL OR sh.status NOT IN ('failed','inactive'))
    CROSS JOIN LATERAL (
      SELECT coalesce(l.lexemes,raw_text.search_tsv) AS lexemes,coalesce(h.embedding,raw_vec.embedding) AS embedding
    ) live
    CROSS JOIN LATERAL (
      SELECT sh.id IS NOT NULL AND v.lexemes IS NOT DISTINCT FROM live.lexemes
        AND ((v.embedding IS NULL AND live.embedding IS NULL) OR
          (v.embedding OPERATOR(public.=) live.embedding) IS TRUE) AS same_inputs
      OFFSET 0
    ) checks
    CROSS JOIN LATERAL (
      SELECT CASE WHEN checks.same_inputs THEN v.lexemes ELSE live.lexemes END AS lexemes,
        CASE WHEN checks.same_inputs THEN v.embedding ELSE live.embedding END AS embedding
    ) chosen
  ), lexical AS (
    SELECT d.id,d.r FROM scored d WHERE d.r IS NOT NULL ORDER BY d.r DESC,d.id LIMIT 200
  ), nearest AS (
    SELECT d.id,d.distance FROM scored d WHERE d.distance IS NOT NULL ORDER BY d.distance,d.id LIMIT 200
  ), l AS (SELECT id,row_number() OVER (ORDER BY r DESC,id) rk FROM lexical),
  s AS (SELECT id,row_number() OVER (ORDER BY distance,id) rk FROM nearest)
  , ranked AS (
  SELECT coalesce(l.id,s.id) AS episode_id,
         (0.45*coalesce(1.0/(60+l.rk),0)+0.55*coalesce(1.0/(60+s.rk),0))::numeric AS score,
         coalesce(l.rk,0)::int AS lex_rank, coalesce(s.rk,0)::int AS sem_rank
  FROM l FULL JOIN s USING(id) ORDER BY 2 DESC,1 LIMIT 60
  )
  SELECT z.episode_id,z.score,z.lex_rank,z.sem_rank,(count(*) OVER ())::integer AS result_count
  FROM ranked z ORDER BY z.score DESC,z.episode_id;
END;
$checked$;
REVOKE ALL ON FUNCTION public.search_episodes_recent_checked_v1(text,public.vector,timestamptz)
  FROM PUBLIC,anon,authenticated,readonly_codex,sandbox_exec;
GRANT EXECUTE ON FUNCTION public.search_episodes_recent_checked_v1(text,public.vector,timestamptz) TO service_role;
