-- Compare the private inventory with the original even after turning on the public wrapper.
WITH shows AS MATERIALIZED (
  SELECT p.id FROM public.podcasts p
  WHERE p.language_decision='accept_hungarian' AND p.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id=p.id AND m.status='active')
), probes AS MATERIALIZED (
  SELECT s.id FROM shows s ORDER BY s.id OFFSET 0 LIMIT 40
), compared AS MATERIALIZED (
  SELECT s.id,
    (SELECT jsonb_agg(jsonb_build_array(a.year,a.episode_count,a.latest_published_at) ORDER BY a.ordinality)
       FROM podiverzum_design.archive_years_legacy_v1(s.id,3) WITH ORDINALITY a) original,
    (SELECT jsonb_agg(jsonb_build_array(a.yr,a.n,a.latest) ORDER BY a.yr DESC)
       FROM podiverzum_design.archive_inventory_v1(s.id) a WHERE a.n>=3) candidate,
    (SELECT jsonb_agg(jsonb_build_array(a.year,a.episode_count,a.latest_published_at) ORDER BY a.ordinality)
       FROM public.get_podcast_archive_years_v1(s.id,3) WITH ORDINALITY a) actual
  FROM probes s
)
SELECT now() checked_at,podiverzum_design.recent_catalog_ready_v1() fresh,
  (SELECT count(*) FROM shows) available,
  (SELECT md5(string_agg(id::text,',' ORDER BY id)) FROM shows) cohort,
  count(*) shows,count(*) FILTER(WHERE original=candidate) matched,
  count(*) FILTER(WHERE original IS NULL AND candidate IS NULL) empty,
  count(*) FILTER(WHERE original IS NOT NULL AND candidate IS NULL) original_only,
  count(*) FILTER(WHERE candidate IS NOT NULL AND candidate IS DISTINCT FROM original) drift,
  count(*) FILTER(WHERE actual IS DISTINCT FROM original) output_drift,
  coalesce(sum(jsonb_array_length(original)),0) AS year_rows
FROM compared;
