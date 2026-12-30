-- Replay cached query vectors against a 90-day window.
-- One snapshot per batch. Only aggregates leave the database. Repeat if pool membership changes.
WITH signatures AS (
  SELECT md5(pg_get_functiondef('public.search_episodes_recent_v1(text,vector,timestamptz,integer,text,numeric)'::regprocedure))
    ='f589be552d7f917c82468ec15ebef239' baseline_supported,
    (SELECT md5(prosrc)='05e74d6bfe89faf053d8119ff5395482' AND prosecdef AND provolatile='s'
      AND 'search_path=pg_catalog, pg_temp'=ANY(proconfig)
      AND has_function_privilege('service_role',oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',oid,'EXECUTE')
      AND NOT has_function_privilege('anon',oid,'EXECUTE')
      FROM pg_proc WHERE oid='public.search_episodes_recent_checked_v1(text,vector,timestamptz)'::regprocedure) checked_supported
), pool AS MATERIALIZED (
  SELECT c.q_norm,md5(c.q_norm) AS slot
  FROM public.search_query_cache c WHERE c.embedding IS NOT NULL AND c.q_norm IS NOT NULL
), selected AS MATERIALIZED (
  SELECT row_number() OVER (ORDER BY p.slot,p.q_norm) AS i,c.q_norm q,c.embedding vec,
    now()-interval '90 days'-interval '4 seconds' since
  FROM pool p JOIN public.search_query_cache c ON c.q_norm=p.q_norm
  ORDER BY p.slot,p.q_norm OFFSET 0 LIMIT 6
), fixtures AS MATERIALIZED (
  -- Validate after paging so invalid vectors cannot silently shift the sample.
  SELECT i,q,vec,since FROM selected CROSS JOIN signatures
  WHERE baseline_supported AND checked_supported AND length(q)<=1200
    AND CASE WHEN public.vector_dims(vec)=768 THEN public.l2_norm(vec::public.halfvec(768))>0 ELSE false END
), authority AS MATERIALIZED (
  SELECT f.i,r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_v1(f.q,f.vec,f.since,60,'hu',0.45) WITH ORDINALITY r
), checked AS MATERIALIZED (
  SELECT f.i,r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_checked_v1(f.q,f.vec,f.since) WITH ORDINALITY r
), pairs AS (
  SELECT i,a.ordinality live,b.ordinality candidate,
    b.result_count IS DISTINCT FROM 60 OR (a.episode_id,a.score,a.lex_rank,a.sem_rank) IS DISTINCT FROM
    (b.episode_id,b.score,b.lex_rank,b.sem_rank) diff
  FROM authority a FULL JOIN checked b USING(i,ordinality)
), counted AS (
  SELECT f.i,count(a.live) live,count(a.candidate) proposed,count(*) FILTER (WHERE a.diff) differences
  FROM fixtures f LEFT JOIN pairs a USING (i) GROUP BY f.i
), ready AS (
  SELECT podiverzum_design.recent_catalog_ready_v1() fresh,
    (SELECT count(*) FROM pool) available,
    (SELECT md5(string_agg(slot,'' ORDER BY slot)) FROM pool) cohort,
    (SELECT count(*) FROM selected) selected_rows
)
SELECT now() checked_at,signatures.*,ready.*,counts.*,
  fresh IS TRUE AND baseline_supported AND checked_supported AND fixtures=selected_rows AND fixtures>0
    AND full_pairs=fixtures AND differences=0 AS passed
FROM signatures CROSS JOIN ready CROSS JOIN LATERAL (
  SELECT count(*) fixtures, count(*) FILTER(WHERE live=60 AND proposed=60) full_pairs,
    sum(live) live_results,sum(proposed) checked_results,
    sum(differences) FILTER (WHERE fresh IS TRUE) differences
  FROM counted
) counts;
