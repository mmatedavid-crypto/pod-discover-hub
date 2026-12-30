-- Counts for one synthetic eligible request, not visitor telemetry.
WITH policy AS MATERIALIZED (
  SELECT md5(prosrc)='05e74d6bfe89faf053d8119ff5395482' AND prosecdef AND provolatile='s'
      AND 'search_path=pg_catalog, pg_temp'=ANY(proconfig)
      AND has_function_privilege('service_role',oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',oid,'EXECUTE')
      AND NOT has_function_privilege('anon',oid,'EXECUTE') AS supported,
    podiverzum_design.recent_catalog_ready_v1() AS fresh,
    EXISTS (SELECT FROM cron.job WHERE jobname='podiverzum-shadow-catalog-v4' AND active
      AND database=current_database() AND username=current_user) AS scheduled,
    (SELECT CASE WHEN value->'recent_pilot'='{"mode":"checked_v1","percent":100}'::jsonb THEN 100
       WHEN value->'recent_pilot'='{"mode":"checked_v1","percent":25}'::jsonb THEN 25 ELSE 0 END
       FROM public.app_settings WHERE key='search_engine') AS configured_percent
  FROM pg_proc WHERE oid='public.search_episodes_recent_checked_v1(text,vector,timestamptz)'::regprocedure
), /* authorized selection */ ,
sources AS MATERIALIZED (
  SELECT a.id,CASE WHEN checks.same_inputs IS TRUE THEN 'verified'
      WHEN v.episode_id IS NULL THEN 'absent_or_moved'
      WHEN sh.id IS NULL THEN 'show_ineligible'
      ELSE 'changed_inputs' END AS source,
    chosen.lexemes IS DISTINCT FROM live.lexemes OR
      NOT ((chosen.embedding IS NULL AND live.embedding IS NULL)
        OR (chosen.embedding OPERATOR(public.=) live.embedding) IS TRUE) AS differs
    /* checked selection */
), summary AS (
  SELECT count(*) AS eligible,count(DISTINCT id) AS unique_ids,
    count(*) FILTER(WHERE source='verified') AS verified,
    count(*) FILTER(WHERE source='absent_or_moved') AS absent_or_moved,
    count(*) FILTER(WHERE source='show_ineligible') AS show_ineligible,
    count(*) FILTER(WHERE source='changed_inputs') AS changed_inputs,
    count(*) FILTER(WHERE source<>'verified') AS fallback,
    count(*) FILTER(WHERE differs IS NOT FALSE) AS unsafe_inputs
  FROM sources
)
SELECT now() checked_at,policy.*,summary.*,
  supported AND fresh AND scheduled AND eligible=unique_ids AND verified>0 AND unsafe_inputs=0 AS usable
FROM policy CROSS JOIN summary;
