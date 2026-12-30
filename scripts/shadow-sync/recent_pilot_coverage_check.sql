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
)
SELECT now() checked_at,counts.*,permissions.*,podiverzum_design.recent_catalog_ready_v1() fresh,
  (SELECT relrowsecurity FROM pg_class WHERE oid='podiverzum_design.recent_episode_search_v1'::regclass) rls,
  (SELECT count(*) FROM pg_trigger WHERE tgfoid='podiverzum_design.sync_recent_episode_v1()'::regprocedure
    AND tgenabled IN ('O','A') AND NOT tgisinternal) triggers,
  (SELECT md5(pg_get_functiondef('public.search_episodes_recent_v1(text,vector,timestamptz,integer,text,numeric)'::regprocedure))
    ='f589be552d7f917c82468ec15ebef239') baseline_supported
FROM counts CROSS JOIN permissions;
