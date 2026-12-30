-- One physical slice per transaction. Ranges only bound IO. Verify logical keys after the pass.
-- Skip active writers and keep both source rows locked until the insert finishes.
BEGIN;
SET LOCAL statement_timeout='24s';
SET LOCAL lock_timeout='1s';
SET LOCAL row_security=off;
WITH locked AS MATERIALIZED (
  SELECT b.id,b.unit_id,u.item_id,b.input_hash,b.embedding
  FROM podiverzum_design.embeddings b
  CROSS JOIN LATERAL (
    SELECT a.item_id FROM podiverzum_design.search_units a
    WHERE a.id=b.unit_id AND a.input_hash=b.input_hash AND a.unit_type='episode_embedding'
      AND a.recipe='episode_embeddings' AND a.part_no=0 AND b.id=md5('episode_embeddings:'||a.item_id)::uuid
    FOR SHARE OF a SKIP LOCKED
  ) u
  WHERE b.ctid>='(0,0)'::tid AND b.ctid<'(50,0)'::tid
    AND b.task='episode_search' AND b.model='google/gemini-embedding-001'
    AND NOT EXISTS (SELECT FROM podiverzum_design.episode_vectors_v1 v WHERE v.embedding_id=b.id)
  FOR SHARE OF b SKIP LOCKED
), inserted AS (
  INSERT INTO podiverzum_design.episode_vectors_v1(embedding_id,episode_id,unit_id,input_hash,embedding)
  SELECT id,item_id,unit_id,input_hash,embedding::public.halfvec(768) FROM locked
  ON CONFLICT DO NOTHING RETURNING 1
)
SELECT (SELECT count(*) FROM locked) locked,(SELECT count(*) FROM inserted) inserted,
  round(extract(epoch FROM clock_timestamp()-statement_timestamp())*1000) ms;
COMMIT;
