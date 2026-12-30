-- Stress multi-term searches with one cached vector per offset.
-- The fixed lexical terms are independent of the vector. Check parity separately from relevance.
WITH policy AS MATERIALIZED (
  SELECT podiverzum_design.recent_catalog_ready_v1() fresh,
    md5(pg_get_functiondef('public.search_episodes_recent_v1(text,vector,timestamptz,integer,text,numeric)'::regprocedure))
    ='f589be552d7f917c82468ec15ebef239' baseline_supported,
    md5(pg_get_functiondef('public.search_episodes_recent_pilot_v1(text,vector,timestamptz)'::regprocedure))
    ='b9dd91810ad9a6673c64157fab882855' pilot_supported
), selected AS MATERIALIZED (
  SELECT c.embedding vec,now()-interval '2160 hours'-interval '4 seconds' since
  FROM public.search_query_cache c WHERE c.embedding IS NOT NULL AND c.q_norm IS NOT NULL
  ORDER BY md5(c.q_norm),c.q_norm OFFSET 0 LIMIT 1
), shapes(k,q) AS (
  -- Internal phrases after quoteWebSearchTerm. User quotes follow their own exact path.
  VALUES ('empty',''),
    ('single','inflacio'),
    ('phrase','"mesterséges intelligencia"'),
    ('four','"mesterséges intelligencia" OR AI OR technológia OR automatizálás'),
    ('twelve','"mentális egészség" OR szorongás OR stressz OR pszichológia OR terápia OR befektetés OR tőzsde OR pénzügy OR megtakarítás OR gazdaság OR "mesterséges intelligencia" OR AI')
), fixtures AS MATERIALIZED (
  SELECT k,q,vec,since FROM selected CROSS JOIN shapes CROSS JOIN policy
  WHERE fresh IS TRUE AND baseline_supported AND pilot_supported AND length(q)<=1200
    AND CASE WHEN public.vector_dims(vec)=768 THEN public.l2_norm(vec::public.halfvec(768))>0 ELSE false END
), authority AS MATERIALIZED (
  SELECT f.k,r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_v1(f.q,f.vec,f.since,60,'hu',0.45) WITH ORDINALITY r
), pilot AS MATERIALIZED (
  SELECT f.k,r.* FROM fixtures f CROSS JOIN LATERAL
    public.search_episodes_recent_pilot_v1(f.q,f.vec,f.since) WITH ORDINALITY r
), pairs AS (
  SELECT k,a.ordinality live,b.ordinality candidate,a.lex_rank lx,b.lex_rank px,a.sem_rank sm,b.sem_rank pm,
    a.episode_id IS DISTINCT FROM b.episode_id moved,
    a.score IS DISTINCT FROM b.score score_drift,
    (a.lex_rank,a.sem_rank) IS DISTINCT FROM (b.lex_rank,b.sem_rank) rank_drift
  FROM authority a FULL JOIN pilot b USING(k,ordinality)
), counts AS (
  SELECT f.k,count(live) live_results,count(candidate) pilot_results,
    count(*) FILTER(WHERE lx>0) live_lexical,count(*) FILTER(WHERE px>0) pilot_lexical,
    count(*) FILTER(WHERE sm>0) live_semantic,count(*) FILTER(WHERE pm>0) pilot_semantic,
    count(*) FILTER(WHERE moved) moves,count(*) FILTER(WHERE score_drift) score_changes,
    count(*) FILTER(WHERE rank_drift) rank_changes,
    count(*) FILTER(WHERE moved OR score_drift OR rank_drift) differences
  FROM fixtures f LEFT JOIN pairs USING(k) GROUP BY f.k
), report AS (
  SELECT count(*) cases,count(*) FILTER(WHERE live_results=60 AND pilot_results=60) full_pairs,
    sum(live_results) live_results,sum(pilot_results) pilot_results,sum(differences) differences,
    bool_and(CASE WHEN k='empty' THEN live_lexical=0 AND pilot_lexical=0
      AND live_semantic=60 AND pilot_semantic=60
      ELSE live_lexical>0 AND pilot_lexical>0 AND live_semantic>0 AND pilot_semantic>0 END) lanes_exercised,
    jsonb_agg(to_jsonb(c) ORDER BY k) per_case
  FROM counts c
)
SELECT now() checked_at,policy.*,(SELECT count(*) FROM selected) selected_rows,report.*,
  fresh IS TRUE AND baseline_supported AND pilot_supported AND cases=5 AND full_pairs=5
    AND lanes_exercised IS TRUE AND differences=0 AS passed
FROM policy CROSS JOIN report;
