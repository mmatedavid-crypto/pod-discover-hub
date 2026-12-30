-- One bounded batch. Keep the source row locked until the projection is stored.
-- Skip concurrent edits. The trigger owns newer values. Only recent candidates need warming.
BEGIN;
SET LOCAL statement_timeout='22s';
SET LOCAL lock_timeout='1s';
SET LOCAL row_security=off;
WITH wanted AS MATERIALIZED (
  SELECT e.id,e.published_at
  FROM public.episodes e
  WHERE e.published_at BETWEEN now()-interval '400 days' AND now()+interval '1 day'
    AND NOT EXISTS (SELECT FROM public.episode_recent_half_v1 c WHERE c.episode_id=e.id)
    AND EXISTS (SELECT FROM public.episode_embeddings z WHERE z.episode_id=e.id)
  ORDER BY e.published_at DESC,e.id DESC LIMIT 1000
), locked AS MATERIALIZED (
  SELECT w.published_at,b.episode_id,b.embedding
  FROM wanted w JOIN public.episode_embeddings b ON b.episode_id=w.id
  FOR SHARE OF b SKIP LOCKED
), inserted AS (
  INSERT INTO public.episode_recent_half_v1(episode_id,embedding)
  SELECT episode_id,embedding::public.halfvec(768) FROM locked ORDER BY published_at DESC,episode_id DESC
  ON CONFLICT DO NOTHING RETURNING 1
)
SELECT (SELECT count(*) FROM wanted) requested,(SELECT count(*) FROM locked) locked,
  (SELECT count(*) FROM inserted) inserted,round(extract(epoch FROM clock_timestamp()-statement_timestamp())*1000) ms;
COMMIT;
