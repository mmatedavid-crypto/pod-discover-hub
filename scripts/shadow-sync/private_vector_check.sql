-- Run each batch in a separate read-only transaction with a bounded statement timeout.
-- 1 = seven days including exclusions, 2 = input guards and limits.
-- 3 = optional full-history smoke test. Re-score only its returned rows.
-- Full-history output proves neither recall nor completeness. No IDs or text are returned.
WITH run AS MATERIALIZED (
  SELECT 1 AS batch,now()-interval '7 days' since
), fixture AS MATERIALIZED (
  SELECT r.*,f.emb
  FROM run r LEFT JOIN LATERAL (
    SELECT c.embedding emb
    FROM public.search_quality_items i JOIN public.search_query_cache c ON c.q_norm=lower(trim(i.query))
    WHERE i.run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND i.kind='search'
      AND i.split='holdout' AND i.status='done' AND public.vector_dims(c.embedding)=768
      AND public.l2_norm(c.embedding::public.halfvec(768))>0
    ORDER BY i.id LIMIT 1
  ) f ON true
), history AS MATERIALIZED (
  SELECT a.episode_id id,a.similarity,a.ordinality pos
  FROM (SELECT * FROM fixture WHERE batch=3) f CROSS JOIN LATERAL
    podiverzum_design.search_episode_vectors_v1(f.emb,NULL,20,NULL,NULL) WITH ORDINALITY a
), scope AS MATERIALIZED (
  SELECT e.id,e.show_id,e.published_at,e.is_placeholder
  FROM run r JOIN podiverzum_design.episodes e ON e.published_at BETWEEN r.since AND now()
  WHERE r.batch IN (1,2)
  UNION ALL
  SELECT e.id,e.show_id,e.published_at,e.is_placeholder
  FROM history h JOIN podiverzum_design.episodes e ON e.id=h.id
), corpus AS MATERIALIZED (
  -- Keep float32 reads bounded by candidate ID. Neither projection table supplies
  -- vectors for the reference calculation.
  SELECT e.id,e.show_id,b.embedding::public.halfvec(768) vec,b.id embedding_id,b.unit_id,b.input_hash
  FROM scope e JOIN podiverzum_design.shows s ON s.id=e.show_id
  CROSS JOIN LATERAL (
    SELECT z.id,z.unit_id,z.input_hash,z.embedding FROM podiverzum_design.embeddings z
    WHERE z.id=md5('episode_embeddings:'||e.id)::uuid AND z.task='episode_search'
      AND z.model='google/gemini-embedding-001' OFFSET 0
  ) b
  CROSS JOIN LATERAL (
    SELECT u.id FROM podiverzum_design.search_units u
    WHERE u.id=b.unit_id AND u.item_id=e.id AND u.input_hash=b.input_hash
      AND u.unit_type='episode_embedding' AND u.recipe='episode_embeddings' AND u.part_no=0 OFFSET 0
  ) u
  WHERE e.published_at<=now() AND NOT e.is_placeholder AND s.language_state='accept_hungarian'
    AND coalesce(s.status,'') NOT IN ('failed','inactive')
    AND public.l2_norm(b.embedding::public.halfvec(768))>0
), coverage AS (
  SELECT count(*) inspected,count(*) FILTER (WHERE v.embedding_id IS NULL OR
    (c.id,c.unit_id,c.input_hash,c.vec) IS DISTINCT FROM
    (v.episode_id,v.unit_id,v.input_hash,v.embedding)) projection_drift
  FROM corpus c LEFT JOIN LATERAL (
    SELECT * FROM podiverzum_design.episode_vectors_v1 z WHERE z.embedding_id=c.embedding_id OFFSET 0
  ) v ON true
), first_hit AS (
  SELECT c.id,c.show_id FROM corpus c CROSS JOIN fixture f WHERE f.batch=1
  ORDER BY c.vec OPERATOR(public.<=>) f.emb::public.halfvec(768),c.id LIMIT 1
), cases AS MATERIALIZED (
  SELECT f.batch,p.*,f.since FROM fixture f LEFT JOIN first_hit h ON true
  CROSS JOIN LATERAL (VALUES
    (1,'default',f.emb,NULL::int,60,NULL::uuid,NULL::uuid),
    (1,'exclude_episode',f.emb,12,12,h.id,NULL),
    (1,'exclude_show',f.emb,12,12,NULL,h.show_id),
    (2,'cap',f.emb,250,200,NULL,NULL),
    (2,'minimum',f.emb,0,1,NULL,NULL),
    (2,'null_query',NULL,NULL,0,NULL,NULL),
    (2,'zero_query',array_fill(0::real,ARRAY[768])::public.vector,60,0,NULL,NULL),
    (2,'wrong_dim','[1,2]'::public.vector,60,0,NULL,NULL),
    (2,'future',f.emb,60,0,NULL,NULL),
    (3,'history_smoke',f.emb,20,20,NULL,NULL)
  ) p(which,probe,q,k,want,skip_episode,skip_show)
  WHERE p.which=f.batch
), actual AS MATERIALIZED (
  SELECT p.probe,a.episode_id id,a.similarity,a.ordinality pos
  FROM (SELECT * FROM cases WHERE batch IN (1,2)) p
  CROSS JOIN LATERAL podiverzum_design.search_episode_vectors_v1(p.q,
    CASE WHEN p.probe='future' THEN now()+interval '1 day' ELSE p.since END,
    p.k,p.skip_episode,p.skip_show) WITH ORDINALITY a
  UNION ALL SELECT 'history_smoke',id,similarity,pos FROM history
), scored AS (
  SELECT p.probe,c.id,p.want,c.vec OPERATOR(public.<=>) f.emb::public.halfvec(768) distance
  FROM cases p JOIN fixture f USING(batch) CROSS JOIN corpus c
  WHERE p.want>0 AND c.id IS DISTINCT FROM p.skip_episode AND c.show_id IS DISTINCT FROM p.skip_show
), ranked AS (
  SELECT *,row_number() OVER (PARTITION BY probe ORDER BY distance,id) pos,
    count(*) OVER (PARTITION BY probe,distance) ties FROM scored
), pairs AS (
  SELECT probe,pos,a.id got,b.id expected,b.ties,a.id IS DISTINCT FROM b.id moved,
    a.similarity IS DISTINCT FROM (1.0-b.distance) score_diff
  FROM actual a FULL JOIN (SELECT * FROM ranked WHERE pos<=want) b USING(probe,pos)
), stats AS (
  SELECT p.probe,p.want,count(a.got) actual_n,count(DISTINCT a.got) unique_n,count(a.expected) reference_n,
    count(*) FILTER(WHERE a.moved) position_drift,count(*) FILTER(WHERE a.score_diff) score_drift,
    count(*) FILTER(WHERE a.ties>1) tied_rows,
    (p.probe<>'exclude_episode' OR p.skip_episode IS NOT NULL)
      AND (p.probe<>'exclude_show' OR p.skip_show IS NOT NULL) exclusion_ready
  FROM cases p LEFT JOIN pairs a USING(probe)
  GROUP BY p.probe,p.want,p.skip_episode,p.skip_show
)
SELECT now() checked_at,f.batch,f.emb IS NOT NULL fixture_ready,c.*,s.*,
  f.emb IS NOT NULL AND exclusion_ready AND projection_drift=0 AND actual_n=want AND reference_n=want
    AND unique_n=want AND position_drift=0 AND score_drift=0 passed
FROM stats s CROSS JOIN coverage c CROSS JOIN fixture f ORDER BY s.probe;
