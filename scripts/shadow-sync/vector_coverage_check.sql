-- Counts and ACLs only. Run as the owner. Never copy embeddings to the client.
WITH recent AS (
  SELECT count(*) episodes, count(b.episode_id) with_vector,
    count(*) FILTER (WHERE l.episode_id IS NULL) missing_lexical,
    count(*) FILTER (WHERE l.episode_id IS NOT NULL AND l.published_at IS DISTINCT FROM e.published_at) wrong_date,
    count(*) FILTER (WHERE b.episode_id IS NOT NULL AND h.episode_id IS NULL) missing_vector
  FROM public.episodes e
  LEFT JOIN public.episode_recent_lex_v1 l ON l.episode_id=e.id
  LEFT JOIN public.episode_embeddings b ON b.episode_id=e.id
  LEFT JOIN public.episode_recent_half_v1 h ON h.episode_id=e.id
  WHERE e.published_at BETWEEN now()-interval '400 days' AND now()+interval '1 day'
), private_counts AS (
  SELECT count(b.id) private_sources,count(v.embedding_id) private_copies,
    count(*) FILTER (WHERE v.embedding_id IS NULL) missing_private,
    count(*) FILTER (WHERE b.id IS NULL) unexpected_private,
    count(*) FILTER (WHERE b.id IS NOT NULL AND v.embedding_id IS NOT NULL AND
      (v.unit_id IS DISTINCT FROM b.unit_id OR v.input_hash IS DISTINCT FROM b.input_hash
       OR b.id<>md5('episode_embeddings:'||v.episode_id)::uuid)) source_drift,
    count(*) FILTER (WHERE b.usable) activated_vectors
  FROM (SELECT id,input_hash,unit_id,usable FROM podiverzum_design.embeddings
    WHERE task='episode_search' AND model='google/gemini-embedding-001') b
  FULL JOIN podiverzum_design.episode_vectors_v1 v ON v.embedding_id=b.id
), roles(r) AS (
  VALUES ('anon'),('authenticated'),('service_role'),('readonly_codex'),('sandbox_exec')
), tables(rel,internal) AS (
  VALUES ('public.episode_recent_lex_v1'::regclass,false),
    ('public.episode_recent_half_v1'::regclass,false),
    ('podiverzum_design.episode_vectors_v1'::regclass,true)
), checks AS (
  SELECT bool_and(c.relrowsecurity) rls,
    bool_and(NOT has_table_privilege(r,rel,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      AND NOT has_any_column_privilege(r,rel,'INSERT,UPDATE,REFERENCES')
      AND CASE WHEN internal OR r NOT IN ('service_role','readonly_codex') THEN
        NOT has_any_column_privilege(r,rel,'SELECT') ELSE has_table_privilege(r,rel,'SELECT') END
      AND NOT has_function_privilege(r,
        'podiverzum_design.search_episode_vectors_v1(vector,timestamptz,integer,uuid,uuid)','EXECUTE')
      AND NOT has_schema_privilege(r,'podiverzum_design','USAGE')) AS isolated
  FROM roles CROSS JOIN tables JOIN pg_class c ON c.oid=rel
), expected(rel,name) AS (
  VALUES ('public.episodes'::regclass,'project_episode_recent_lex_v1'),
    ('public.episode_embeddings'::regclass,'project_episode_recent_half_v1'),
    ('podiverzum_design.embeddings'::regclass,'project_episode_vectors_v1'),
    ('podiverzum_design.search_units'::regclass,'invalidate_episode_vectors_v1')
)
SELECT now() checked_at,recent.*,private_counts.*,checks.*,
  (SELECT count(*) FROM expected x WHERE NOT EXISTS (
    SELECT FROM pg_trigger t WHERE t.tgrelid=x.rel AND t.tgname=x.name
      AND NOT t.tgisinternal AND t.tgenabled IN ('O','A'))) missing_triggers
FROM recent CROSS JOIN private_counts CROSS JOIN checks;
