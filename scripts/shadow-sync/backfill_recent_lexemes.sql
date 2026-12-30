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
    AND NOT EXISTS (SELECT FROM public.episode_recent_lex_v1 c WHERE c.episode_id=e.id)
  ORDER BY e.published_at DESC,e.id DESC LIMIT 1000
), locked AS MATERIALIZED (
  SELECT b.published_at,b.id AS episode_id,b.search_tsv
  FROM wanted w JOIN public.episodes b ON b.id=w.id
  WHERE b.published_at BETWEEN now()-interval '400 days' AND now()+interval '1 day'
  FOR SHARE OF b SKIP LOCKED
), inserted AS (
  INSERT INTO public.episode_recent_lex_v1(episode_id,published_at,lexemes)
  SELECT episode_id,published_at,search_tsv FROM locked ORDER BY published_at DESC,episode_id DESC
  ON CONFLICT DO NOTHING RETURNING 1
)
SELECT (SELECT count(*) FROM wanted) requested,(SELECT count(*) FROM locked) locked,
  (SELECT count(*) FROM inserted) inserted,round(extract(epoch FROM clock_timestamp()-statement_timestamp())*1000) ms;
COMMIT;
