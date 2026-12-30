-- Run with the database owner. The service-only endpoint must reject stale or off-window requests.
WITH fixtures AS MATERIALIZED (
  SELECT i.query q,c.embedding vec,now()-interval '90 days'-interval '4 seconds' since
  FROM public.search_quality_items i JOIN public.search_query_cache c ON c.q_norm=lower(trim(i.query))
  WHERE i.run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND i.kind='search'
    AND i.split='holdout' AND i.status='done' AND c.embedding IS NOT NULL
  ORDER BY i.id OFFSET 0 LIMIT 1
), authority AS MATERIALIZED (
  SELECT r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_v1(f.q,f.vec,f.since,60,'hu',0.45) WITH ORDINALITY r
), pilot AS MATERIALIZED (
  SELECT r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_pilot_v1(f.q,f.vec,f.since) WITH ORDINALITY r
), pairs AS (
  SELECT a.episode_id live,b.episode_id candidate,
    (a.episode_id,a.score,a.lex_rank,a.sem_rank) IS DISTINCT FROM
    (b.episode_id,b.score,b.lex_rank,b.sem_rank) diff
  FROM authority a FULL JOIN pilot b USING(ordinality)
), summary AS (
  SELECT count(live) live,count(candidate) proposed,count(*) FILTER (WHERE diff) drift,
    (SELECT count(*) FROM fixtures) fixtures,
    podiverzum_design.recent_catalog_ready_v1() fresh,
    (SELECT count(*) FROM fixtures f CROSS JOIN LATERAL
      public.search_episodes_recent_pilot_v1(f.q,f.vec,now()-interval '7 days')) wrong_window
  FROM pairs
)
SELECT now() checked_at,*,fresh AND fixtures=1 AND live=60 AND proposed=60 AND drift=0 AND wrong_window=0 eligible,
  NOT fresh AND proposed=0 AS stale_stopped FROM summary;
