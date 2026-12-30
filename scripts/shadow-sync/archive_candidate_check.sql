-- Actual server candidate and authoritative response at threshold 3, one snapshot.
-- Ineligible, empty and stale replies keep the entire original list. Result contains counts only.
WITH policy AS MATERIALIZED (
  SELECT md5(pg_get_functiondef('public.get_podcast_archive_years_v1(uuid,integer)'::regprocedure))
    ='4ec1944f572cd406b925744e6a52fa15' supported,
    md5(pg_get_functiondef('public.get_podcast_archive_years_pilot_v1(uuid)'::regprocedure))
    ='f3eb602e91b18650a1a7d2f8cecaee2e' pilot_supported,
    EXISTS (SELECT FROM public.app_settings WHERE key='archive_years_pilot' AND value->'enabled'='true'::jsonb)
      AND now()<timestamptz '2026-12-31 17:45:16+00' AS enabled,
    podiverzum_design.recent_catalog_ready_v1()
      AND EXISTS (SELECT FROM cron.job WHERE jobname='podiverzum-shadow-catalog-v4' AND active
        AND username=current_user AND database=current_database()) fresh
), eligible AS MATERIALIZED (
  SELECT p.id,p.slug IN ('aputest-podcast','friderikusz-podcast',
    'biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval') AS priority,
    EXISTS(SELECT FROM public.episode_ingest_exclusions e WHERE e.podcast_id=p.id) AS excluded
  FROM public.podcasts p WHERE p.language_decision='accept_hungarian'
    AND p.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m WHERE m.alias_podcast_id=p.id AND m.status='active')
), probes AS MATERIALIZED (
  SELECT p.* FROM eligible p WHERE (SELECT supported AND pilot_supported FROM policy)
  ORDER BY p.priority DESC,p.excluded DESC,p.id OFFSET 0 LIMIT 40
), compared AS MATERIALIZED (
  SELECT p.id,p.excluded,
    (SELECT jsonb_agg(jsonb_build_array(a.year,a.episode_count,a.latest_published_at) ORDER BY a.ordinality)
      FROM public.get_podcast_archive_years_v1(p.id,3) WITH ORDINALITY a) original,
    (SELECT jsonb_agg(jsonb_build_array(a.year,a.episode_count,a.latest_published_at) ORDER BY a.ordinality)
      FROM public.get_podcast_archive_years_pilot_v1(p.id) WITH ORDINALITY a) candidate
  FROM probes p
), summary AS (
  SELECT count(*) shows,
    count(*) FILTER(WHERE excluded) excluded,
    count(*) FILTER(WHERE original IS NULL) empty_originals,
    count(*) FILTER(WHERE candidate IS NOT NULL AND original=candidate) matched,
    count(*) FILTER(WHERE candidate IS NULL) original_only,
    count(*) FILTER(WHERE candidate IS NULL AND original IS NOT NULL AND excluded) excluded_lists,
    count(*) FILTER(WHERE candidate IS NULL AND original IS NOT NULL AND NOT excluded) missing_lists,
    count(*) FILTER(WHERE candidate IS NULL AND original IS NULL) both_empty,
    count(*) FILTER(WHERE candidate IS NOT NULL AND original IS DISTINCT FROM candidate) drift,
    count(*) FILTER(WHERE candidate IS NOT NULL AND
      (excluded OR NOT(enabled AND fresh))) unexpected,
    coalesce(sum(jsonb_array_length(original)),0) original_years,
    coalesce(sum(jsonb_array_length(candidate)),0) candidate_years
  FROM compared CROSS JOIN policy
)
SELECT now() checked_at,policy.*,summary.*,
  (SELECT count(*) FROM eligible) available,
  (SELECT md5(string_agg(id::text||':'||excluded::text,',' ORDER BY priority DESC,excluded DESC,id)) FROM eligible) cohort
FROM policy CROSS JOIN summary;
