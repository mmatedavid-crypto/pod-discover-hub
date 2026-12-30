-- Score the two wide fields once. Keep only the keys and scalar scores for sorting.
-- Filter against the original catalog before ranking using the covering show/date index.
SET LOCAL lock_timeout='2s';
-- Candidate rows only. The edge must verify every position against the authoritative request.
-- No query strings, text or embeddings are returned or recorded here.
CREATE OR REPLACE FUNCTION public.search_episodes_recent_pilot_v1(q text,q_embedding public.vector,p_since timestamptz)
RETURNS TABLE(episode_id uuid,score numeric,lex_rank integer,sem_rank integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET lock_timeout='100ms'
AS $pilot$
BEGIN
  IF q IS NULL OR length(q)>1200 OR p_since IS NULL
    OR p_since NOT BETWEEN now()-interval '2160 hours 60 seconds' AND now()-interval '2160 hours'+interval '60 seconds'
    OR q_embedding IS NULL OR public.vector_dims(q_embedding)<>768 THEN
    RETURN;
  END IF;
  IF NOT podiverzum_design.recent_catalog_ready_v1() OR public.l2_norm(q_embedding::public.halfvec(768))<=0 THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH authorized AS MATERIALIZED (
    SELECT e.id FROM public.podcasts p CROSS JOIN LATERAL (
      SELECT ep.id FROM public.episodes ep
      WHERE ep.podcast_id=p.id AND ep.published_at BETWEEN p_since AND now()+interval '1 day'
      ORDER BY ep.published_at DESC,ep.id DESC OFFSET 0
    ) e
    WHERE p.language ILIKE 'hu%' AND (p.featured OR p.rss_status IS NULL OR p.rss_status NOT IN ('failed','inactive'))
  ), input AS MATERIALIZED (
    SELECT websearch_to_tsquery('simple',public.unaccent(q)) terms, q_embedding::public.halfvec(768) vec
  ), scored AS MATERIALIZED (
    SELECT v.episode_id AS id,v.show_id,
      CASE WHEN v.lexemes @@ (SELECT terms FROM input) THEN ts_rank_cd(v.lexemes,(SELECT terms FROM input)) END AS r,
      v.embedding OPERATOR(public.<=>) (SELECT vec FROM input) AS distance
    FROM podiverzum_design.recent_episode_search_v1 v
    WHERE v.published_at BETWEEN p_since AND now()+interval '1 day'
  ), pool AS MATERIALIZED (
    SELECT x.id,x.r,x.distance FROM scored x JOIN authorized a ON a.id=x.id
    JOIN podiverzum_design.shows s ON s.id=x.show_id
    WHERE s.language ILIKE 'hu%' AND (s.featured OR s.status IS NULL OR s.status NOT IN ('failed','inactive'))
  ), lexical AS (
    SELECT d.id,d.r FROM pool d WHERE d.r IS NOT NULL ORDER BY d.r DESC,d.id LIMIT 200
  ), nearest AS (
    SELECT d.id,d.distance FROM pool d WHERE d.distance IS NOT NULL ORDER BY d.distance,d.id LIMIT 200
  ), l AS (SELECT id,row_number() OVER (ORDER BY r DESC,id) rk FROM lexical),
  s AS (SELECT id,row_number() OVER (ORDER BY distance,id) rk FROM nearest)
  SELECT coalesce(l.id,s.id) AS episode_id,
         (0.45*coalesce(1.0/(60+l.rk),0)+0.55*coalesce(1.0/(60+s.rk),0))::numeric AS score,
         coalesce(l.rk,0)::int AS lex_rank, coalesce(s.rk,0)::int AS sem_rank
  FROM l FULL JOIN s USING(id) ORDER BY 2 DESC,1 LIMIT 60;
END;
$pilot$;
REVOKE ALL ON FUNCTION public.search_episodes_recent_pilot_v1(text,public.vector,timestamptz) FROM PUBLIC, anon, authenticated, service_role, sandbox_exec, readonly_codex;
GRANT EXECUTE ON FUNCTION public.search_episodes_recent_pilot_v1(text,public.vector,timestamptz) TO service_role;
