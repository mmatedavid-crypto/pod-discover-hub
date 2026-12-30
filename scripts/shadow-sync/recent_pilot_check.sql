-- One cached query in the same snapshot. A skipped probe cannot prove a stale response.
WITH signatures AS (
  SELECT md5(pg_get_functiondef('public.search_episodes_recent_v1(text,vector,timestamptz,integer,text,numeric)'::regprocedure))
    ='f589be552d7f917c82468ec15ebef239' baseline_supported,
    md5(pg_get_functiondef('public.search_episodes_recent_pilot_v1(text,vector,timestamptz)'::regprocedure))
    ='b9dd91810ad9a6673c64157fab882855' pilot_supported
), selected AS MATERIALIZED (
  SELECT i.query q,c.embedding vec,now()-interval '90 days'-interval '4 seconds' since
  FROM public.search_quality_items i JOIN public.search_query_cache c ON c.q_norm=lower(trim(i.query))
  WHERE i.run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND i.kind='search'
    AND i.split='holdout' AND i.status='done' AND c.embedding IS NOT NULL
  ORDER BY i.id OFFSET 0 LIMIT 1
), fixtures AS MATERIALIZED (
  -- Validate after paging so invalid vectors cannot silently shift the sample.
  SELECT q,vec,since FROM selected CROSS JOIN signatures
  WHERE baseline_supported AND pilot_supported AND length(q)<=1200
    AND CASE WHEN public.vector_dims(vec)=768 THEN public.l2_norm(vec::public.halfvec(768))>0 ELSE false END
), authority AS MATERIALIZED (
  SELECT r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_v1(f.q,f.vec,f.since,60,'hu',0.45) WITH ORDINALITY r
), pilot AS MATERIALIZED (
  SELECT r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_pilot_v1(f.q,f.vec,f.since) WITH ORDINALITY r
), pairs AS (
  SELECT a.ordinality live,b.ordinality candidate,
    (a.episode_id,a.score,a.lex_rank,a.sem_rank) IS DISTINCT FROM
    (b.episode_id,b.score,b.lex_rank,b.sem_rank) diff
  FROM authority a FULL JOIN pilot b USING(ordinality)
), summary AS (
  SELECT count(live) live,count(candidate) proposed,count(*) FILTER (WHERE diff) differences,
    (SELECT count(*) FROM selected) selected_rows,(SELECT count(*) FROM fixtures) fixtures,
    podiverzum_design.recent_catalog_ready_v1() fresh,
    (SELECT count(*) FROM fixtures f CROSS JOIN LATERAL
      public.search_episodes_recent_pilot_v1(f.q,f.vec,now()-interval '7 days')) wrong_window
  FROM pairs
)
SELECT now() checked_at,signatures.*,selected_rows,fixtures,fresh,live,proposed,wrong_window,
  CASE WHEN fresh IS TRUE AND fixtures=1 AND live>0 AND proposed>0 THEN differences END AS drift,
  fresh IS TRUE AND fixtures=1 AND live=60 AND proposed=60 AND differences=0 AND wrong_window=0 AS eligible,
  fresh IS FALSE AND fixtures=1 AND live=60 AND proposed=0 AND wrong_window=0 AS stale_stopped
FROM summary CROSS JOIN signatures;
