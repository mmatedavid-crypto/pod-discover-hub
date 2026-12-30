-- Prerender may use this limited list only when the normal anonymous RPC agrees in full.
-- Do not switch PodcastDetail, paginated archives or the public year listing.
SET LOCAL lock_timeout='2s';
CREATE FUNCTION public.get_podcast_archive_years_pilot_v1(p_podcast_id uuid)
RETURNS TABLE(year integer, episode_count bigint, latest_published_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp SET lock_timeout='100ms'
AS $pilot$
BEGIN
  IF p_podcast_id IS NULL OR now() >= timestamptz '2026-12-31 17:45:16+00'
    OR NOT EXISTS (SELECT FROM public.app_settings a
      WHERE a.key='archive_years_pilot' AND a.value->'enabled'='true'::jsonb)
    OR podiverzum_design.recent_catalog_ready_v1() IS NOT TRUE THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH scoped AS MATERIALIZED (
    SELECT p.id,p.slug
    FROM public.podcasts p
    JOIN podiverzum_design.shows s ON s.id=p.id AND s.slug=p.slug
    JOIN podiverzum_design.catalog c ON c.id=p.id AND c.kind='show'
    WHERE p.id=p_podcast_id AND p.language_decision='accept_hungarian'
      AND p.rss_status IS DISTINCT FROM 'inactive'
      AND s.language_state='accept_hungarian' AND s.status IS DISTINCT FROM 'inactive'
      AND c.retired_at IS NULL AND c.visibility='private' AND c.indexable IS FALSE
      AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
        WHERE m.alias_podcast_id=p.id AND m.status='active')
      AND NOT EXISTS (SELECT FROM public.episode_ingest_exclusions h WHERE h.podcast_id=p.id)
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.scope_key=p.id::text
        OR (x.key_kind='rss_url_key' AND x.match_key IN (p.rss_url_norm,p.rss_url)))
      AND EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.item_id=p.id
        AND r.route_type='canonical' AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p.slug)
  ), years AS MATERIALIZED (
    SELECT extract(year FROM e.published_at AT TIME ZONE 'UTC')::integer AS yr,
      count(*) AS n,max(e.published_at) AS latest,
      bool_and(EXISTS (SELECT FROM podiverzum_design.routes r
        WHERE r.path='/podcast/'||s.slug||'/'||e.slug AND r.item_id=e.id
          AND r.route_type='canonical' AND r.until_at IS NULL AND r.status_code=200)) AS routed
    FROM scoped s JOIN podiverzum_design.episodes e ON e.show_id=s.id
    WHERE e.is_placeholder IS NOT TRUE AND e.published_at<=now()
      AND e.published_at>=timestamptz '2000-01-01 00:00+00'
      AND e.published_at<timestamptz '2101-01-01 00:00+00'
      AND NOT EXISTS (SELECT FROM podiverzum_design.routes r
        WHERE r.path='/podcast/'||s.slug||'/'||e.slug AND r.from_item=e.id
          AND r.route_type='redirect' AND r.until_at IS NULL)
      AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
        WHERE m.alias_episode_id=e.id AND m.status='active' AND m.alias_podcast_id=m.canonical_podcast_id)
    GROUP BY 1 HAVING count(*)>=3
  )
  SELECT y.yr,y.n,y.latest FROM years y
  WHERE NOT EXISTS (SELECT FROM years z WHERE z.routed IS NOT TRUE)
  ORDER BY y.yr DESC;
END;
$pilot$;

REVOKE ALL ON FUNCTION public.get_podcast_archive_years_pilot_v1(uuid)
  FROM PUBLIC, anon, authenticated, readonly_codex, sandbox_exec;
GRANT EXECUTE ON FUNCTION public.get_podcast_archive_years_pilot_v1(uuid) TO service_role;
