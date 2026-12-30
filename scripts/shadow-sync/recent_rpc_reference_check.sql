-- Compare one small batch per read-only transaction. Set batch to 1, 2 or 3.
-- Use a six second statement timeout. A timeout or an unavailable fixture is inconclusive.
-- Frozen baseline from pg_get_functiondef before optimization, signature
-- 29ce1ebf39be974535ffa6a1c8bc3542. Only input names were qualified.
-- No query, episode ID, text, embedding or ranking result leaves PostgreSQL.
WITH run AS MATERIALIZED (
  SELECT 1 AS batch
), fixture AS MATERIALIZED (
  SELECT c.embedding AS emb
  FROM public.search_quality_items i JOIN public.search_query_cache c ON c.q_norm=lower(trim(i.query))
  WHERE i.run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND i.kind='search'
    AND i.split='holdout' AND i.status='done' AND c.embedding IS NOT NULL
  ORDER BY i.id LIMIT 1
), cases(batch,probe,q,with_vector,days,limit_n,lang,alpha_lex) AS (
  VALUES
    (1,'lexical','podcast OR magyar OR ev',false,1,60,'hu',1.0),
    -- One quiet day may have fewer than 60 results. Exercise the full default cap separately.
    (1,'hybrid_day','podcast OR magyar OR ev',true,1,NULL,'hu',NULL),
    (1,'hybrid','podcast OR magyar OR ev',true,7,NULL,'hu',NULL),
    (1,'empty',NULL,false,1,60,'hu',0.45),
    (1,'minimum','podcast OR magyar OR ev',true,1,0,NULL,0.5),
    (2,'wide','podcast OR magyar OR ev',true,7,250,'hu',0.45),
    (2,'vector_only','',true,7,60,'hu',0),
    (3,'lexical_cap','podcast OR magyar OR ev',false,7,201,'hu',1),
    (3,'score_ties','podcast OR magyar OR ev',true,1,200,NULL,1),
    (3,'no_language_matches','podcast',true,1,60,'zzzz',0.45)
), inputs AS MATERIALIZED (
  SELECT c.*,CASE WHEN with_vector THEN f.emb END q_embedding,now()-make_interval(days=>days) p_since
  FROM cases c JOIN run USING(batch) LEFT JOIN fixture f ON true
), actual AS MATERIALIZED (
  SELECT i.probe,r.ordinality pos,r.episode_id,r.score,r.lex_rank,r.sem_rank
  FROM inputs i CROSS JOIN LATERAL public.search_episodes_recent_v1(
    i.q,i.q_embedding,i.p_since,i.limit_n,i.lang,i.alpha_lex) WITH ORDINALITY r
), expected AS MATERIALIZED (
  SELECT i.probe,r.*,row_number() OVER (PARTITION BY i.probe ORDER BY r.score DESC,r.episode_id) pos,
    count(*) OVER (PARTITION BY i.probe,r.score) tied
  FROM inputs i CROSS JOIN LATERAL (
    WITH
      ts AS (SELECT websearch_to_tsquery('simple', unaccent(coalesce(i.q, ''))) AS tsq),
      recent_ids AS MATERIALIZED (
        SELECT coalesce(array_agg(e.id), ARRAY[]::uuid[]) AS ids
        FROM public.episodes e
        JOIN public.podcasts p ON p.id = e.podcast_id
        WHERE e.published_at >= GREATEST(coalesce(i.p_since, now() - interval '90 days'), now() - interval '400 days')
          AND e.published_at <= now() + interval '1 day'
          AND (i.lang IS NULL OR p.language ILIKE i.lang || '%')
          AND (p.featured OR p.rss_status IS NULL OR p.rss_status NOT IN ('failed','inactive'))
      ),
      lex AS (
        SELECT e.id, ts_rank_cd(e.search_tsv, (SELECT tsq FROM ts)) AS r
        FROM public.episodes e
        WHERE e.id = ANY ((SELECT ids FROM recent_ids)::uuid[])
          AND e.search_tsv @@ (SELECT tsq FROM ts)
        ORDER BY r DESC, e.id
        LIMIT 200
      ),
      lex_ranked AS (SELECT id, row_number() OVER (ORDER BY r DESC, id) AS rk FROM lex),
      sem AS (
        SELECT ee.episode_id AS id,
               row_number() OVER (ORDER BY ee.embedding::halfvec(768) <=> i.q_embedding::halfvec(768), ee.episode_id) AS rk
        FROM public.episode_embeddings ee
        WHERE i.q_embedding IS NOT NULL
          AND ee.episode_id = ANY ((SELECT ids FROM recent_ids)::uuid[])
        ORDER BY ee.embedding::halfvec(768) <=> i.q_embedding::halfvec(768), ee.episode_id
        LIMIT 200
      )
      SELECT coalesce(l.id, s.id) AS episode_id,
             ( coalesce(i.alpha_lex, 0.45) * (CASE WHEN l.rk IS NOT NULL THEN 1.0/(60+l.rk) ELSE 0 END)
             + (1.0 - coalesce(i.alpha_lex, 0.45)) * (CASE WHEN s.rk IS NOT NULL THEN 1.0/(60+s.rk) ELSE 0 END)
             )::numeric AS score,
             coalesce(l.rk, 0)::int AS lex_rank,
             coalesce(s.rk, 0)::int AS sem_rank
      FROM lex_ranked l
      FULL OUTER JOIN sem s ON s.id = l.id
      ORDER BY score DESC, episode_id
      LIMIT GREATEST(1, LEAST(coalesce(i.limit_n, 60), 200))
  ) r
), paired AS (
  SELECT probe,pos,a.episode_id got,b.episode_id wanted,b.tied,
    a.episode_id IS DISTINCT FROM b.episode_id moved,a.score IS DISTINCT FROM b.score score_diff,
    (a.lex_rank,a.sem_rank) IS DISTINCT FROM (b.lex_rank,b.sem_rank) rank_diff,
    b.lex_rank>0 lexical,b.sem_rank>0 semantic
  FROM actual a FULL JOIN expected b USING(probe,pos)
), stats AS (
  SELECT i.batch,i.probe,NOT i.with_vector OR i.q_embedding IS NOT NULL fixture_ready,
    count(p.got) actual_n,count(p.wanted) reference_n,
    count(*) FILTER(WHERE p.lexical) lexical_n,count(*) FILTER(WHERE p.semantic) semantic_n,
    count(*) FILTER(WHERE p.tied>1) tied_n,
    count(*) FILTER(WHERE p.moved) position_drift,count(*) FILTER(WHERE p.score_diff) score_drift,
    count(*) FILTER(WHERE p.rank_diff) rank_drift
  FROM inputs i LEFT JOIN paired p USING(probe)
  GROUP BY i.batch,i.probe,i.with_vector,(i.q_embedding IS NOT NULL)
)
SELECT now() checked_at,*,coalesce(fixture_ready AND actual_n=reference_n AND position_drift+score_drift+rank_drift=0 AND
  CASE probe WHEN 'lexical' THEN lexical_n>0 AND semantic_n=0
    WHEN 'hybrid' THEN lexical_n>0 AND semantic_n>0 AND reference_n=60
    WHEN 'hybrid_day' THEN lexical_n>0 AND semantic_n>0 AND reference_n BETWEEN 1 AND 60
    WHEN 'empty' THEN reference_n=0
    WHEN 'minimum' THEN reference_n=1
    WHEN 'wide' THEN reference_n=200 AND lexical_n>0 AND semantic_n>0
    WHEN 'vector_only' THEN semantic_n=60 AND lexical_n=0
    WHEN 'lexical_cap' THEN lexical_n=200 AND semantic_n=0
    WHEN 'score_ties' THEN tied_n>1 AND semantic_n>0
    WHEN 'no_language_matches' THEN reference_n=0
    ELSE false END,false) passed
FROM stats ORDER BY batch,probe;
