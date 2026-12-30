-- Compare every derived field in a bounded 5-day range of the private catalog.
WITH param AS (SELECT 0 AS page),
src AS MATERIALIZED (
  SELECT e.id,e.published_at,e.show_id,lu.lexemes,v.embedding
  FROM param p JOIN podiverzum_design.episodes e
    ON e.published_at >= now()-make_interval(days=>(p.page+1)*5)
    AND e.published_at < now()-make_interval(days=>p.page*5)+CASE WHEN p.page=0 THEN interval '1 day' ELSE interval '0' END
  LEFT JOIN podiverzum_design.search_units lu ON lu.id=md5('search_units:episodes:'||e.id)::uuid
    AND lu.item_id=e.id AND lu.unit_type='episode_lexical' AND lu.recipe='episodes.search_tsv' AND NOT lu.active
  LEFT JOIN podiverzum_design.episode_vectors_v1 v ON v.episode_id=e.id
)
SELECT (SELECT page FROM param) page,count(*) expected,count(b.episode_id) projected,
  count(*) FILTER (WHERE (s.show_id,s.published_at,s.lexemes) IS DISTINCT FROM
    (b.show_id,b.published_at,b.lexemes)) metadata_drift,
  count(*) FILTER (WHERE s.embedding IS DISTINCT FROM b.embedding) vector_drift
FROM src s LEFT JOIN podiverzum_design.recent_episode_search_v1 b ON b.episode_id=s.id;
