-- Operator only. One bounded batch under the catalog writer lock. No source changes.
BEGIN;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='1s';
SET LOCAL row_security=off;
WITH guard AS MATERIALIZED (
  SELECT pg_try_advisory_xact_lock(hashtextextended('podiverzum_design.refresh_catalog_v4',0)) acquired
), batch AS MATERIALIZED (
  SELECT e.id,e.show_id,e.published_at FROM podiverzum_design.episodes e
  WHERE (SELECT acquired FROM guard) AND e.published_at>=now()-interval '94 days'
    AND NOT EXISTS (SELECT FROM podiverzum_design.recent_episode_search_v1 c WHERE c.episode_id=e.id)
  ORDER BY e.published_at DESC,e.id LIMIT 1000
), written AS (
  INSERT INTO podiverzum_design.recent_episode_search_v1(episode_id,show_id,published_at,lexemes,embedding)
  SELECT e.id,e.show_id,e.published_at,u.lexemes,v.embedding FROM batch e
  LEFT JOIN podiverzum_design.search_units u ON u.id=md5('search_units:episodes:'||e.id)::uuid
    AND u.item_id=e.id AND u.unit_type='episode_lexical' AND u.recipe='episodes.search_tsv' AND NOT u.active
  LEFT JOIN podiverzum_design.episode_vectors_v1 v ON v.episode_id=e.id
  ORDER BY e.published_at DESC,e.id ON CONFLICT DO NOTHING RETURNING 1
)
SELECT (SELECT acquired FROM guard) acquired,(SELECT count(*) FROM batch) requested,count(*) inserted,
  round(extract(epoch FROM clock_timestamp()-statement_timestamp())*1000) ms FROM written;
COMMIT;
