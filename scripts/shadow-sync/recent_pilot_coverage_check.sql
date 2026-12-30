WITH roles(r) AS (VALUES ('anon'),('authenticated'),('service_role'),('readonly_codex'),('sandbox_exec')),
permissions AS (
  SELECT bool_and(
    NOT has_schema_privilege(r,'podiverzum_design','USAGE')
    AND NOT has_any_column_privilege(r,'podiverzum_design.recent_episode_search_v1','SELECT,INSERT,UPDATE,REFERENCES')
    AND NOT has_table_privilege(r,'podiverzum_design.recent_episode_search_v1','DELETE,TRUNCATE,TRIGGER')
    AND NOT has_function_privilege(r,'podiverzum_design.sync_recent_episode_v1()','EXECUTE')
    AND NOT has_function_privilege(r,'podiverzum_design.recent_catalog_ready_v1()','EXECUTE')
    AND has_function_privilege(r,'public.search_episodes_recent_pilot_v1(text,vector,timestamptz)','EXECUTE')=(r='service_role')
  ) AS isolated FROM roles
), counts AS (
  SELECT count(*) expected,count(v.episode_id) ready,
    count(*) FILTER(WHERE v.episode_id IS NULL OR (v.published_at,v.show_id) IS DISTINCT FROM (e.published_at,e.show_id)) missing_or_changed,
    count(v.embedding) vectors,count(v.lexemes) searchable
  FROM podiverzum_design.episodes e
  LEFT JOIN podiverzum_design.recent_episode_search_v1 v ON v.episode_id=e.id
  WHERE e.published_at BETWEEN now()-interval '90 days' AND now()+interval '1 day'
), public_pool AS MATERIALIZED (
  SELECT e.id,p.id show_id,e.published_at
  FROM public.podcasts p CROSS JOIN LATERAL (
    SELECT ep.id,ep.published_at FROM public.episodes ep
    WHERE ep.podcast_id=p.id AND ep.published_at BETWEEN now()-interval '90 days' AND now()+interval '1 day'
    ORDER BY ep.published_at DESC,ep.id DESC OFFSET 0
  ) e
  WHERE p.language ILIKE 'hu%' AND (p.featured OR p.rss_status IS NULL OR p.rss_status NOT IN ('failed','inactive'))
), private_pool AS MATERIALIZED (
  -- Inspect the private side before intersecting it with authorized public IDs.
  SELECT v.episode_id id,v.show_id,v.published_at
  FROM podiverzum_design.recent_episode_search_v1 v JOIN podiverzum_design.shows s ON s.id=v.show_id
  WHERE v.published_at BETWEEN now()-interval '90 days' AND now()+interval '1 day'
    AND s.language ILIKE 'hu%' AND (s.featured OR s.status IS NULL OR s.status NOT IN ('failed','inactive'))
), pool_counts AS (
  SELECT count(a.id) public_eligible,count(b.id) private_eligible,
    count(*) FILTER (WHERE b.id IS NULL) public_only,
    count(*) FILTER (WHERE a.id IS NULL) private_only,
    count(*) FILTER (WHERE a.id IS NOT NULL AND b.id IS NOT NULL AND
      (a.show_id,a.published_at) IS DISTINCT FROM (b.show_id,b.published_at)) pool_metadata_drift
  FROM public_pool a FULL JOIN private_pool b USING(id)
), expected_triggers(rel,name) AS (
  VALUES ('podiverzum_design.episodes'::regclass,'recent_episode_metadata_v1'),
    ('podiverzum_design.search_units'::regclass,'recent_episode_terms_v1'),
    ('podiverzum_design.episode_vectors_v1'::regclass,'recent_episode_vector_v1')
)
SELECT now() checked_at,counts.*,pool_counts.*,
  public_eligible>0 AND public_only=0 AND private_only=0 AND pool_metadata_drift=0 AS pools_match,
  permissions.*,podiverzum_design.recent_catalog_ready_v1() fresh,
  (SELECT relrowsecurity FROM pg_class WHERE oid='podiverzum_design.recent_episode_search_v1'::regclass) rls,
  (SELECT count(*) FROM expected_triggers x JOIN pg_trigger t ON t.tgrelid=x.rel AND t.tgname=x.name
    WHERE t.tgfoid='podiverzum_design.sync_recent_episode_v1()'::regprocedure
    AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal) triggers,
  md5(pg_get_functiondef('public.search_episodes_recent_v1(text,vector,timestamptz,integer,text,numeric)'::regprocedure))
    ='f589be552d7f917c82468ec15ebef239' baseline_supported,
  md5(pg_get_functiondef('public.search_episodes_recent_pilot_v1(text,vector,timestamptz)'::regprocedure))
    ='b9dd91810ad9a6673c64157fab882855' pilot_supported
FROM counts CROSS JOIN pool_counts CROSS JOIN permissions;
