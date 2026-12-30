-- One read-only snapshot. Build the reference directly from the public archive rules.
-- Match duplicate keys by occurrence so they cannot multiply counts or mask a missing URL.
WITH years AS MATERIALIZED (
  SELECT p.slug AS podcast_slug,extract(year FROM e.published_at AT TIME ZONE 'UTC')::int AS year,
    count(*) AS episode_count,((count(*)+99)/100)::int AS total_pages,
    max(greatest(coalesce(e.updated_at,e.published_at),e.published_at)) AS lastmod,p.rank_label::text AS rank_label
  FROM public.podcasts p JOIN public.episodes e ON e.podcast_id=p.id
  WHERE p.language_decision='accept_hungarian' AND p.rss_status IS DISTINCT FROM 'inactive'
    AND p.slug IS NOT NULL
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id=p.id AND m.status='active')
    AND e.published_at<=now() AND e.is_prefetch_placeholder IS NOT TRUE
    AND e.published_at>=timestamptz '2000-01-01 00:00+00'
    AND e.published_at<timestamptz '2101-01-01 00:00+00'
    AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings am
      WHERE am.alias_episode_id=e.id AND am.status='active'
        AND am.alias_podcast_id=am.canonical_podcast_id)
    AND NOT EXISTS (SELECT FROM public.episode_ingest_exclusions ex
      WHERE ex.podcast_id=e.podcast_id AND (
        (ex.guid IS NOT NULL AND e.guid=ex.guid)
        OR (ex.old_slug IS NOT NULL AND e.slug=ex.old_slug)
        OR (ex.asset_id IS NOT NULL AND (
          coalesce(e.audio_url,'') ILIKE '%'||ex.asset_id||'%'
          OR coalesce(e.episode_url,'') ILIKE '%'||ex.asset_id||'%'
          OR coalesce(e.youtube_video_id,'')=ex.asset_id))))
  GROUP BY p.id,p.slug,p.rank_label,extract(year FROM e.published_at AT TIME ZONE 'UTC')::int
  HAVING count(*)>=3
), expected AS (
  SELECT y.podcast_slug AS slug,y.year::text AS yr,
    row_number() OVER (PARTITION BY y.podcast_slug,y.year) AS occurrence,
    row_number() OVER (ORDER BY y.podcast_slug,y.year DESC) AS pos,
    to_jsonb(y)-'rank_label' AS item,y.rank_label,y.total_pages
  FROM years y
), payload AS MATERIALIZED (
  SELECT public.list_sitemap_podcast_annual_archives_json_v1(3,100) AS doc
), json_rows AS (
  SELECT j.item->>'podcast_slug' AS slug,j.item->>'year' AS yr,
    row_number() OVER (PARTITION BY j.item->>'podcast_slug',j.item->>'year' ORDER BY j.pos) AS occurrence,
    j.pos,j.item
  FROM payload p CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(p.doc->'items')='array' THEN p.doc->'items' ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS j(item,pos)
), table_rows AS (
  SELECT t.podcast_slug AS slug,t.year::text AS yr,
    row_number() OVER (PARTITION BY t.podcast_slug,t.year ORDER BY t.ordinality) AS occurrence,
    t.ordinality AS pos,jsonb_build_object('podcast_slug',t.podcast_slug,'year',t.year,
      'episode_count',t.episode_count,'total_pages',t.total_pages,'lastmod',t.lastmod) AS item,
    t.rank_label,t.total_pages
  FROM public.list_sitemap_podcast_annual_archives_v1(3,100) WITH ORDINALITY t
), counts AS (
  SELECT count(e.pos) AS expected_rows,count(j.pos) AS json_rows,count(t.pos) AS table_rows,
    count(*) FILTER (WHERE e.occurrence>1) AS expected_duplicates,
    count(*) FILTER (WHERE j.occurrence>1) AS json_duplicates,
    count(*) FILTER (WHERE t.occurrence>1) AS table_duplicates,
    coalesce(sum(e.total_pages),0) AS expected_urls,
    coalesce(sum(CASE WHEN jsonb_typeof(j.item->'total_pages')='number'
      THEN (j.item->>'total_pages')::numeric END),0) AS json_urls,
    coalesce(sum(t.total_pages),0) AS table_urls,
    count(*) FILTER (WHERE e.pos IS NOT NULL AND j.pos IS NULL) AS json_missing,
    count(*) FILTER (WHERE e.pos IS NULL AND j.pos IS NOT NULL) AS json_extra,
    count(*) FILTER (WHERE e.pos IS NOT NULL AND t.pos IS NULL) AS table_missing,
    count(*) FILTER (WHERE e.pos IS NULL AND t.pos IS NOT NULL) AS table_extra,
    count(*) FILTER (WHERE j.pos IS NOT NULL AND e.pos IS NOT NULL AND j.pos<>e.pos) AS json_order_drift,
    count(*) FILTER (WHERE t.pos IS NOT NULL AND e.pos IS NOT NULL AND t.pos<>e.pos) AS table_order_drift,
    count(*) FILTER (WHERE j.item->'episode_count' IS DISTINCT FROM e.item->'episode_count') AS json_count_drift,
    count(*) FILTER (WHERE t.item->'episode_count' IS DISTINCT FROM e.item->'episode_count') AS table_count_drift,
    count(*) FILTER (WHERE j.item->'total_pages' IS DISTINCT FROM e.item->'total_pages') AS json_page_drift,
    count(*) FILTER (WHERE t.total_pages IS DISTINCT FROM e.total_pages) AS table_page_drift,
    count(*) FILTER (WHERE j.item->'lastmod' IS DISTINCT FROM e.item->'lastmod') AS json_lastmod_drift,
    count(*) FILTER (WHERE t.item->'lastmod' IS DISTINCT FROM e.item->'lastmod') AS table_lastmod_drift,
    count(*) FILTER (WHERE t.pos IS NOT NULL AND e.pos IS NOT NULL AND t.rank_label IS DISTINCT FROM e.rank_label) AS rank_drift,
    count(*) FILTER (WHERE (j.pos,j.item) IS DISTINCT FROM (e.pos,e.item)) AS json_drift,
    count(*) FILTER (WHERE (t.pos,t.item,t.rank_label) IS DISTINCT FROM (e.pos,e.item,e.rank_label)) AS table_drift
  FROM expected e FULL JOIN json_rows j USING(slug,yr,occurrence)
    FULL JOIN table_rows t USING(slug,yr,occurrence)
), checked AS (
  SELECT c.*,CASE WHEN jsonb_typeof(p.doc)='object' AND jsonb_typeof(p.doc->'items')='array'
    THEN p.doc-'items'=jsonb_build_object('show_year_count',c.expected_rows,'total_url_count',c.expected_urls)
    ELSE false END AS header_matches
  FROM counts c CROSS JOIN payload p
)
SELECT now() AS checked_at,c.*,
  header_matches AND expected_rows>0 AND expected_rows=json_rows AND expected_rows=table_rows
    AND expected_duplicates=0 AND json_duplicates=0 AND table_duplicates=0
    AND expected_urls=json_urls AND expected_urls=table_urls
    AND json_drift=0 AND table_drift=0 AS passed
FROM checked c;
