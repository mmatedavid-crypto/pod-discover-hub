-- Validate real, in-range annual pages. Advance the offset by 40 while the
-- cohort is stable. Excluded shows stay on the original path throughout.
WITH excluded AS MATERIALIZED (
  SELECT podcast_id FROM public.episode_ingest_exclusions
  UNION
  SELECT podcast_id FROM public.episodes WHERE is_prefetch_placeholder=true
  UNION
  SELECT alias_podcast_id FROM public.episode_canonical_mappings
  WHERE status='active' AND alias_podcast_id=canonical_podcast_id
), shows AS MATERIALIZED (
  SELECT p.id,p.slug,x.podcast_id IS NOT NULL AS excluded
  FROM public.podcasts p LEFT JOIN excluded x ON x.podcast_id=p.id
  WHERE p.language_decision='accept_hungarian' AND p.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id=p.id AND m.status='active')
), years AS (
  -- Enumerate requests from the public inventory, independently of candidate availability.
  SELECT e.podcast_id,extract(year FROM e.published_at AT TIME ZONE 'UTC')::int yr,count(*)::int n
  FROM public.episodes e
  WHERE e.published_at<=now()
    AND e.published_at>=timestamptz '2000-01-01 00:00+00'
    AND e.published_at<timestamptz '2101-01-01 00:00+00'
  GROUP BY 1,2 HAVING count(*)>=3
), pages AS MATERIALIZED (
  SELECT s.id,s.slug,y.yr,y.n,g.pg
  FROM shows s JOIN years y ON y.podcast_id=s.id
  CROSS JOIN LATERAL generate_series(1,(y.n+99)/100) g(pg)
  WHERE NOT s.excluded
), probes AS MATERIALIZED (
  SELECT slug,yr,pg,least(100,n-(pg-1)*100) expected
  FROM pages ORDER BY slug COLLATE "C",id,yr DESC,pg OFFSET 0 LIMIT 40
), compared AS MATERIALIZED (
  SELECT pg,expected,
    nullif(podiverzum_design.archive_page_legacy_v1(slug,yr,pg,100)::jsonb,'null'::jsonb) original,
    nullif(podiverzum_design.archive_page_candidate_v1(slug,yr,pg,100)::jsonb,'null'::jsonb) candidate
  FROM probes
), measured AS (
  SELECT *,
    CASE WHEN jsonb_typeof(original->'episodes')='array' THEN jsonb_array_length(original->'episodes') END live_n,
    CASE WHEN jsonb_typeof(candidate->'episodes')='array' THEN jsonb_array_length(candidate->'episodes') END copy_n
  FROM compared
)
SELECT now() checked_at,podiverzum_design.recent_catalog_ready_v1() fresh,
  (SELECT count(*) FROM shows WHERE excluded) excluded_shows,
  (SELECT count(*) FROM pages) available,
  (SELECT md5(string_agg(jsonb_build_array(id,slug,yr,pg,n)::text,','
    ORDER BY slug COLLATE "C",id,yr DESC,pg)) FROM pages) cohort,
  count(*) pages,count(*) FILTER(WHERE pg>1) later_pages,
  count(*) FILTER(WHERE original IS NULL) original_nulls,
  count(*) FILTER(WHERE candidate IS NULL) candidate_nulls,
  count(*) FILTER(WHERE original=candidate) matched,
  count(*) FILTER(WHERE original<>candidate) drift,
  count(*) FILTER(WHERE original->'found' IS DISTINCT FROM 'true'::jsonb
    OR live_n IS DISTINCT FROM expected) invalid_originals,
  coalesce(sum(expected),0) expected_episodes,
  coalesce(sum(live_n),0) original_episodes,
  coalesce(sum(copy_n),0) candidate_episodes
FROM measured;
