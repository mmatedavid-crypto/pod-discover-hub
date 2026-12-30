-- Atomic managed migration. Keep the two existing service API signatures and grants.
-- Exclude same-show redirects in both paths, just as the public archive does.
SET LOCAL lock_timeout='2s';
DO $check$
BEGIN
  IF (SELECT count(*) FROM pg_proc p JOIN (VALUES
    ('public.list_sitemap_podcast_annual_archives_json_v1(integer,integer)'::regprocedure,'5011af6cfc5ccd446df38954f64ba38d'),
    ('public.list_sitemap_podcast_annual_archives_v1(integer,integer)'::regprocedure,'3f72ffdc80ecbc4ecde6542cb26c14bf')
  ) expected(fn,digest) ON p.oid=expected.fn
    WHERE md5(pg_get_functiondef(p.oid))=expected.digest AND p.proowner=current_user::regrole
      AND p.prosecdef AND p.provolatile='s' AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))<>2 THEN
    RAISE EXCEPTION 'Unexpected annual sitemap baseline';
  END IF;
  IF EXISTS (SELECT FROM public.app_settings WHERE key='archive_sitemap_checked_v1') THEN
    RAISE EXCEPTION 'Archive sitemap switch already exists';
  END IF;
END;
$check$;

CREATE FUNCTION podiverzum_design.archive_sitemap_items_v1(p_min_episodes integer DEFAULT 3, p_page_size integer DEFAULT 100)
 RETURNS TABLE(podcast_slug text, year integer, episode_count bigint, total_pages integer, lastmod timestamp with time zone, rank_label text)
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path=pg_catalog,pg_temp
 SET lock_timeout='150ms'
AS $verified$
  WITH source AS (
  SELECT p.id AS show_id,p.slug,p.rank_label,e.id,e.published_at,e.updated_at
  FROM public.podcasts p
  JOIN public.episodes e ON e.podcast_id = p.id
  WHERE p.language_decision = 'accept_hungarian'
    AND COALESCE(p.rss_status, '') <> 'inactive'
    AND p.slug IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id = p.id AND m.status = 'active'
    )
    AND e.published_at IS NOT NULL
    AND e.published_at <= now()
    AND e.is_prefetch_placeholder IS NOT TRUE
    AND EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC') BETWEEN 2000 AND 2100
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_canonical_mappings am
      WHERE am.alias_episode_id=e.id AND am.status='active'
        AND am.alias_podcast_id=am.canonical_podcast_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_ingest_exclusions ex
      WHERE ex.podcast_id = e.podcast_id
        AND (
          (ex.guid IS NOT NULL AND e.guid = ex.guid)
          OR (ex.old_slug IS NOT NULL AND e.slug = ex.old_slug)
          OR (ex.asset_id IS NOT NULL AND (
            COALESCE(e.audio_url, '') ILIKE '%' || ex.asset_id || '%'
            OR COALESCE(e.episode_url, '') ILIKE '%' || ex.asset_id || '%'
            OR COALESCE(e.youtube_video_id, '') = ex.asset_id
          ))
        )
    )
  ), selected AS (
    SELECT s.show_id,s.slug,s.rank_label,s.id,
      coalesce(d.published_at,s.published_at) AS published_at,
      CASE WHEN d.id IS NOT NULL AND d.source_changed_at IS NOT DISTINCT FROM s.updated_at
           THEN d.source_changed_at ELSE s.updated_at END AS updated_at
    FROM source s LEFT JOIN podiverzum_design.episodes d ON d.id=s.id
      AND d.show_id=s.show_id AND d.published_at=s.published_at AND d.is_placeholder IS NOT TRUE
  )
  SELECT e.slug AS podcast_slug,
    EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC')::int AS year,
    COUNT(*)::bigint AS episode_count,
    CEIL(COUNT(*)::numeric / GREATEST(1, LEAST(COALESCE(p_page_size, 100), 100))::numeric)::int AS total_pages,
    MAX(GREATEST(COALESCE(e.updated_at, e.published_at), e.published_at)) AS lastmod,
    e.rank_label
  FROM selected e
  GROUP BY e.show_id, e.slug, e.rank_label, EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC')::int
  HAVING COUNT(*) >= GREATEST(1, COALESCE(p_min_episodes, 3))
  ORDER BY e.slug, year DESC;
$verified$;
REVOKE ALL ON FUNCTION podiverzum_design.archive_sitemap_items_v1(integer,integer)
  FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec;

CREATE OR REPLACE FUNCTION public.list_sitemap_podcast_annual_archives_v1(p_min_episodes integer DEFAULT 3, p_page_size integer DEFAULT 100)
 RETURNS TABLE(podcast_slug text, year integer, episode_count bigint, total_pages integer, lastmod timestamp with time zone, rank_label text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp
 SET statement_timeout TO '15s'
AS $items$
BEGIN
  BEGIN
    IF p_min_episodes=3 AND p_page_size=100
      AND EXISTS (SELECT FROM public.app_settings a WHERE a.key='archive_sitemap_checked_v1'
        AND a.value='{"enabled":true}'::jsonb)
      AND podiverzum_design.recent_catalog_ready_v1() IS TRUE THEN
      RETURN QUERY SELECT x.podcast_slug,x.year,x.episode_count,x.total_pages,x.lastmod,x.rank_label
        FROM podiverzum_design.archive_sitemap_items_v1(p_min_episodes,p_page_size) x
        ORDER BY x.podcast_slug,x.year DESC;
      IF FOUND THEN RETURN; END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE LOG 'annual sitemap using public rows after SQLSTATE %',SQLSTATE;
  END;
  RETURN QUERY
  SELECT
    p.slug::text AS podcast_slug,
    EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC')::int AS year,
    COUNT(*)::bigint AS episode_count,
    CEIL(COUNT(*)::numeric / GREATEST(1, LEAST(COALESCE(p_page_size, 100), 100))::numeric)::int AS total_pages,
    MAX(GREATEST(COALESCE(e.updated_at, e.published_at), e.published_at)) AS lastmod,
    p.rank_label::text
  FROM public.podcasts p
  JOIN public.episodes e ON e.podcast_id = p.id
  WHERE p.language_decision = 'accept_hungarian'
    AND COALESCE(p.rss_status, '') <> 'inactive'
    AND p.slug IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id = p.id AND m.status = 'active'
    )
    AND e.published_at IS NOT NULL
    AND e.published_at <= now()
    AND e.is_prefetch_placeholder IS NOT TRUE
    AND EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC') BETWEEN 2000 AND 2100
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_canonical_mappings am
      WHERE am.alias_episode_id=e.id AND am.status='active'
        AND am.alias_podcast_id=am.canonical_podcast_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_ingest_exclusions ex
      WHERE ex.podcast_id = e.podcast_id
        AND (
          (ex.guid IS NOT NULL AND e.guid = ex.guid)
          OR (ex.old_slug IS NOT NULL AND e.slug = ex.old_slug)
          OR (ex.asset_id IS NOT NULL AND (
            COALESCE(e.audio_url, '') ILIKE '%' || ex.asset_id || '%'
            OR COALESCE(e.episode_url, '') ILIKE '%' || ex.asset_id || '%'
            OR COALESCE(e.youtube_video_id, '') = ex.asset_id
          ))
        )
    )
  GROUP BY p.id, p.slug, p.rank_label, EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC')::int
  HAVING COUNT(*) >= GREATEST(1, COALESCE(p_min_episodes, 3))
  ORDER BY p.slug, 2 DESC;
END;
$items$;

CREATE OR REPLACE FUNCTION public.list_sitemap_podcast_annual_archives_json_v1(p_min_episodes integer DEFAULT 3, p_page_size integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp
 SET statement_timeout TO '20s'
AS $json$
  WITH agg AS MATERIALIZED (
    SELECT r.podcast_slug,r.year,r.episode_count,r.total_pages,r.lastmod
    FROM public.list_sitemap_podcast_annual_archives_v1(p_min_episodes,p_page_size) r
  )
  SELECT jsonb_build_object(
    'show_year_count', (SELECT COUNT(*)::int FROM agg),
    'total_url_count', COALESCE((SELECT SUM(total_pages)::int FROM agg), 0),
    'items', COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'podcast_slug', a.podcast_slug,
            'year', a.year,
            'episode_count', a.episode_count,
            'total_pages', a.total_pages,
            'lastmod', a.lastmod
          )
          ORDER BY a.podcast_slug ASC, a.year DESC
        )
        FROM agg a
      ),
      '[]'::jsonb
    )
  );
$json$;
