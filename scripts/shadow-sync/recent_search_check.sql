-- Database-only recent search rehearsal. Fixed holdout, pre-existing cached vectors.
-- Run separate read-only batches with OFFSET 0, 6, 12, ... up to available.
-- Use one query per batch for 90 days. No query text or IDs leave PostgreSQL.
WITH policy AS MATERIALIZED (
  SELECT now()-interval '7 days' since,
    (SELECT count(*) FROM podiverzum_design.embeddings WHERE task='episode_search' AND usable) activated_vectors,
    md5(pg_get_functiondef('public.search_episodes_recent_v1(text,vector,timestamptz,integer,text,numeric)'::regprocedure))
      ='f589be552d7f917c82468ec15ebef239' supported,
    coalesce((SELECT state='completed' AND finished_at BETWEEN now()-interval '20 minutes' AND now()
      AND (summary->>'review')::int=0 AND (summary->>'at_limit')::boolean IS FALSE
      FROM podiverzum_design.runs WHERE run_type='shadow_catalog_v4' ORDER BY started_at DESC LIMIT 1),false) fresh
), holdout AS MATERIALIZED (
  SELECT i.id qid,i.query,c.embedding AS emb
  FROM public.search_quality_items i JOIN public.search_query_cache c ON c.q_norm=lower(trim(i.query))
  WHERE i.run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND i.kind='search'
    AND i.split='holdout' AND i.status='done' AND c.embedding IS NOT NULL
), queries AS MATERIALIZED (
  SELECT qid,query,emb,emb::halfvec(768) half_emb,websearch_to_tsquery('simple',public.unaccent(query)) tsq
  FROM holdout WHERE (SELECT supported FROM policy) ORDER BY qid OFFSET 0 LIMIT 6
), actual AS MATERIALIZED (
  SELECT q.qid,a.ordinality pos,a.episode_id id,a.score,a.lex_rank,a.sem_rank
  FROM queries q CROSS JOIN LATERAL public.search_episodes_recent_v1(
    q.query,q.emb,(SELECT since FROM policy),60,'hu',0.45) WITH ORDINALITY a
), catalog AS MATERIALIZED (
  SELECT e.id,u.lexemes,b.embedding emb,
    (u.active OR vu.active) enabled
  FROM podiverzum_design.episodes e JOIN podiverzum_design.shows p ON p.id=e.show_id
  LEFT JOIN podiverzum_design.search_units u ON u.id=md5('search_units:episodes:'||e.id)::uuid
    AND u.item_id=e.id AND u.unit_type='episode_lexical' AND u.recipe='episodes.search_tsv'
  LEFT JOIN podiverzum_design.search_units vu ON vu.id=md5('search_units:episode_embeddings:'||e.id)::uuid
    AND vu.item_id=e.id AND vu.unit_type='episode_embedding' AND vu.part_no=0
  LEFT JOIN podiverzum_design.episode_vectors_v1 b ON b.unit_id=vu.id AND b.input_hash=vu.input_hash
    AND b.episode_id=e.id AND b.embedding_id=md5('episode_embeddings:'||e.id)::uuid
  WHERE e.published_at BETWEEN (SELECT since FROM policy) AND now()+interval '1 day'
    AND p.language ILIKE 'hu%' AND (p.featured OR p.status IS NULL OR p.status NOT IN ('failed','inactive'))
), lexical AS (
  SELECT q.qid,d.id,row_number() OVER (PARTITION BY q.qid ORDER BY ts_rank_cd(d.lexemes,q.tsq) DESC,d.id) rk
  FROM queries q JOIN catalog d ON d.lexemes @@ q.tsq
), semantic AS (
  SELECT q.qid,a.id,row_number() OVER (PARTITION BY q.qid ORDER BY a.distance,a.id) rk
  FROM queries q CROSS JOIN LATERAL (
    SELECT d.id,d.emb <=> q.half_emb distance FROM catalog d WHERE d.emb IS NOT NULL
    ORDER BY distance,d.id LIMIT 200
  ) a
), fused AS (
  SELECT qid,id,coalesce(l.rk,0)::int lex_rank,coalesce(s.rk,0)::int sem_rank,
    0.45*coalesce(1.0/(60+l.rk),0)+0.55*coalesce(1.0/(60+s.rk),0) score
  FROM (SELECT * FROM lexical WHERE rk<=200) l FULL JOIN (SELECT * FROM semantic WHERE rk<=200) s USING(qid,id)
), ranked AS (
  SELECT *,row_number() OVER (PARTITION BY qid ORDER BY score DESC,id) pos FROM fused
), matched AS MATERIALIZED (
  SELECT qid,pos,a.id original,r.id shadow,a.id IS DISTINCT FROM r.id moved,
    a.score IS DISTINCT FROM r.score score_drift,
    (a.lex_rank,a.sem_rank) IS DISTINCT FROM (r.lex_rank,r.sem_rank) rank_drift
  FROM actual a FULL JOIN (SELECT * FROM ranked WHERE pos<=60) r USING(qid,pos)
), per_query AS (
  SELECT q.qid,count(m.original) live_results,count(m.shadow) copied_results,
    count(*) FILTER(WHERE moved) moves,count(*) FILTER(WHERE pos<=10 AND moved) top_moves,
    count(*) FILTER(WHERE score_drift) score_drift,count(*) FILTER(WHERE rank_drift) rank_drift
  FROM queries q LEFT JOIN matched m USING(qid) GROUP BY q.qid
)
SELECT now() checked_at,(SELECT supported FROM policy) supported,(SELECT fresh FROM policy) fresh,
  (SELECT count(*) FROM holdout) available,(SELECT count(*) FROM catalog) private_pool,
  (SELECT activated_vectors FROM policy) activated_vectors,
  (SELECT count(*) FROM catalog WHERE enabled) activated,count(*) queries,
  count(*) FILTER(WHERE live_results>0) nonempty,sum(live_results) live_results,sum(copied_results) copied_results,
  sum(moves) position_drift,sum(top_moves) top10_drift,sum(score_drift) score_drift,sum(rank_drift) rank_drift,
  count(*) FILTER(WHERE NOT (SELECT fresh FROM policy) OR live_results=0 OR moves+score_drift+rank_drift<>0
    OR (SELECT activated_vectors FROM policy)>0 OR EXISTS (SELECT FROM catalog WHERE enabled)) keep_original
FROM per_query;
