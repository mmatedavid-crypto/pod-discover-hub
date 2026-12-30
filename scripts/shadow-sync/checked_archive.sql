-- Managed migration source. Run atomically. Preserve both public signatures and their ACLs.
-- Pin the deployed originals before keeping independent, owner-only rollback readers.
SET LOCAL lock_timeout='2s';
DO $check$
BEGIN
  IF (SELECT count(*) FROM pg_proc p JOIN (VALUES
      ('public.get_podcast_archive_years_v1(uuid,integer)'::regprocedure,'4ec1944f572cd406b925744e6a52fa15'),
      ('public.get_podcast_year_archive_page_v1(text,integer,integer,integer)'::regprocedure,'61fa15f73091b2f0ffce1cb335fabda5')
    ) AS expected(fn,digest) ON p.oid=expected.fn
    WHERE md5(pg_get_functiondef(p.oid))=expected.digest AND p.proowner=current_user::regrole
      AND p.prosecdef AND p.provolatile='s')<>2 THEN
    RAISE EXCEPTION 'Unexpected archive baseline or owner';
  END IF;
  IF EXISTS (SELECT FROM public.app_settings WHERE key='archive_years_pilot' AND value ? 'checked_archive') THEN
    RAISE EXCEPTION 'Archive switch already set';
  END IF;
END;
$check$;

CREATE FUNCTION podiverzum_design.archive_years_legacy_v1(p_podcast_id uuid, p_min_episodes integer DEFAULT 3)
 RETURNS TABLE(year integer, episode_count bigint, latest_published_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path=pg_catalog,pg_temp
AS $function$
  SELECT
    EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC')::int AS year,
    COUNT(*)::bigint AS episode_count,
    MAX(e.published_at) AS latest_published_at
  FROM public.episodes e
  WHERE e.podcast_id = p_podcast_id
    AND e.published_at IS NOT NULL
    AND e.published_at <= now()
    AND e.is_prefetch_placeholder IS NOT TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_canonical_mappings am
      WHERE am.alias_episode_id = e.id AND am.status = 'active'
        AND am.alias_podcast_id = am.canonical_podcast_id
    )
    AND EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC') BETWEEN 2000 AND 2100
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
  GROUP BY EXTRACT(YEAR FROM e.published_at AT TIME ZONE 'UTC')::int
  HAVING COUNT(*) >= GREATEST(1, COALESCE(p_min_episodes, 3))
  ORDER BY year DESC;
$function$;
REVOKE ALL ON FUNCTION podiverzum_design.archive_years_legacy_v1(uuid,integer)
  FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec;

CREATE FUNCTION podiverzum_design.archive_page_legacy_v1(p_podcast_slug text, p_year integer, p_page integer DEFAULT 1, p_page_size integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
 SET search_path=pg_catalog,pg_temp
AS $function$
DECLARE
  v_pod record;
  v_page_size int := GREATEST(1, LEAST(COALESCE(p_page_size, 100), 100));
  v_page int := COALESCE(p_page, 1);
  v_from timestamptz;
  v_to timestamptz;
  v_total bigint := 0;
  v_total_pages int := 0;
  v_offset int := 0;
  v_episodes jsonb := '[]'::jsonb;
  v_years jsonb := '[]'::jsonb;
BEGIN
  IF p_year IS NULL OR p_year < 2000 OR p_year > 2100 THEN
    RETURN jsonb_build_object('found', false, 'reason', 'invalid_year');
  END IF;
  IF v_page < 1 THEN
    RETURN jsonb_build_object('found', false, 'reason', 'invalid_page');
  END IF;

  SELECT
    p.id, p.slug, p.title, p.display_title, p.description, p.summary,
    p.image_url, p.category, p.language, p.language_decision, p.rss_status
  INTO v_pod
  FROM public.podcasts p
  WHERE p.slug = p_podcast_slug
    AND p.language_decision = 'accept_hungarian'
    AND COALESCE(p.rss_status, '') <> 'inactive'
    AND NOT EXISTS (
      SELECT 1 FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id = p.id AND m.status = 'active'
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false, 'reason', 'podcast_not_found');
  END IF;

  v_from := make_timestamptz(p_year, 1, 1, 0, 0, 0, 'UTC');
  v_to := make_timestamptz(p_year + 1, 1, 1, 0, 0, 0, 'UTC');

  SELECT COUNT(*)::bigint INTO v_total
  FROM public.episodes e
  WHERE e.podcast_id = v_pod.id
    AND e.published_at >= v_from
    AND e.published_at < v_to
    AND e.published_at <= now()
    AND e.is_prefetch_placeholder IS NOT TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_canonical_mappings am
      WHERE am.alias_episode_id = e.id AND am.status = 'active'
        AND am.alias_podcast_id = am.canonical_podcast_id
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
    );

  IF v_total < 3 THEN
    RETURN jsonb_build_object('found', false, 'reason', 'below_min_episodes', 'total_count', v_total);
  END IF;

  v_total_pages := CEIL(v_total::numeric / v_page_size::numeric)::int;
  IF v_page > v_total_pages THEN
    RETURN jsonb_build_object(
      'found', false,
      'reason', 'page_out_of_range',
      'total_count', v_total,
      'total_pages', v_total_pages
    );
  END IF;

  v_offset := (v_page - 1) * v_page_size;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_episodes
  FROM (
    SELECT
      e.id,
      e.title,
      e.display_title,
      e.slug,
      e.published_at,
      e.summary,
      e.description,
      e.ai_summary,
      ec.card_summary,
      e.audio_url,
      e.audio_health_status,
      e.audio_manual_override,
      e.image_url,
      e.episode_url,
      e.spotify_url,
      e.apple_url,
      e.youtube_url
    FROM public.episodes e
    LEFT JOIN public.episode_cards ec ON ec.episode_id = e.id
    WHERE e.podcast_id = v_pod.id
      AND e.published_at >= v_from
      AND e.published_at < v_to
      AND e.published_at <= now()
      AND e.is_prefetch_placeholder IS NOT TRUE
      AND NOT EXISTS (
        SELECT 1 FROM public.episode_canonical_mappings am
        WHERE am.alias_episode_id = e.id AND am.status = 'active'
          AND am.alias_podcast_id = am.canonical_podcast_id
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
    ORDER BY e.published_at DESC, e.id DESC
    LIMIT v_page_size OFFSET v_offset
  ) t;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'year', y.year,
    'episode_count', y.episode_count
  ) ORDER BY y.year DESC), '[]'::jsonb)
  INTO v_years
  FROM podiverzum_design.archive_years_legacy_v1(v_pod.id, 3) y;

  RETURN jsonb_build_object(
    'found', true,
    'podcast', jsonb_build_object(
      'id', v_pod.id,
      'slug', v_pod.slug,
      'title', v_pod.title,
      'display_title', v_pod.display_title,
      'description', v_pod.description,
      'summary', v_pod.summary,
      'image_url', v_pod.image_url,
      'category', v_pod.category,
      'language', v_pod.language
    ),
    'year', p_year,
    'page', v_page,
    'page_size', v_page_size,
    'total_count', v_total,
    'total_pages', v_total_pages,
    'episodes', v_episodes,
    'years', v_years,
    'available_years', v_years
  );
END;
$function$;
REVOKE ALL ON FUNCTION podiverzum_design.archive_page_legacy_v1(text,integer,integer,integer)
  FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec;

-- Use one snapshot for the public eligibility check, ID/date comparison and private grouping.
-- Empty, stale or partial inventories never authorize an archive.
CREATE FUNCTION podiverzum_design.archive_inventory_v1(p_id uuid)
RETURNS TABLE(yr integer,n bigint,latest timestamptz,ids uuid[])
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp SET lock_timeout='150ms'
AS $inventory$
BEGIN
  IF p_id IS NULL OR podiverzum_design.recent_catalog_ready_v1() IS NOT TRUE THEN RETURN; END IF;
  IF NOT EXISTS (
    SELECT FROM public.podcasts p
    JOIN podiverzum_design.shows s ON s.id=p.id AND s.slug=p.slug
    JOIN podiverzum_design.catalog c ON c.id=p.id AND c.kind='show'
    WHERE p.id=p_id AND p.language_decision='accept_hungarian'
      AND p.rss_status IS DISTINCT FROM 'inactive'
      AND s.language_state='accept_hungarian' AND s.status IS DISTINCT FROM 'inactive'
      AND c.retired_at IS NULL AND c.visibility='private' AND c.indexable IS FALSE
      AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
        WHERE m.alias_podcast_id=p.id AND m.status='active')
      AND NOT EXISTS (SELECT FROM public.episode_ingest_exclusions h WHERE h.podcast_id=p.id)
      AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m WHERE m.alias_podcast_id=p.id
        AND m.status='active' AND m.alias_podcast_id=m.canonical_podcast_id)
      AND NOT EXISTS (SELECT FROM public.episodes ph WHERE ph.podcast_id=p.id AND ph.is_prefetch_placeholder=true)
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.scope_key=p.id::text
        OR (x.key_kind='rss_url_key' AND x.match_key IN (p.rss_url_norm,p.rss_url)))
      AND EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.item_id=p.id
        AND r.route_type='canonical' AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p.slug)
  ) THEN RETURN; END IF;
  -- The partial placeholder check above keeps this live scan index-only when possible.
  -- Recheck aliases by episode ID as well, even if an old mapping names a different show.
  RETURN QUERY
  WITH live AS MATERIALIZED (
    SELECT e.id,e.published_at FROM public.episodes e
    WHERE e.podcast_id=p_id AND e.published_at<=now()
      AND e.published_at>=timestamptz '2000-01-01 00:00+00'
      AND e.published_at<timestamptz '2101-01-01 00:00+00'
      AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
        WHERE m.alias_episode_id=e.id AND m.status='active' AND m.alias_podcast_id=m.canonical_podcast_id)
  ), candidate AS MATERIALIZED (
    SELECT d.id,d.published_at FROM podiverzum_design.episodes d
    WHERE d.show_id=p_id AND d.is_placeholder IS NOT TRUE AND d.published_at<=now()
      AND d.published_at>=timestamptz '2000-01-01 00:00+00'
      AND d.published_at<timestamptz '2101-01-01 00:00+00'
  )
  SELECT extract(year FROM d.published_at AT TIME ZONE 'UTC')::int,count(*),max(d.published_at),
    array_agg(d.id ORDER BY d.published_at DESC,d.id DESC)
  FROM candidate d
  WHERE NOT EXISTS (SELECT FROM live l FULL JOIN candidate x USING(id,published_at)
                    WHERE l.id IS NULL OR x.id IS NULL)
  GROUP BY 1 ORDER BY 1 DESC;
END;
$inventory$;
REVOKE ALL ON FUNCTION podiverzum_design.archive_inventory_v1(uuid)
  FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec;

-- Default annual pages only. Private order, year totals, titles, slugs and dates.
-- Public fields not yet migrated (including media and card text) remain authoritative.
CREATE FUNCTION podiverzum_design.archive_page_candidate_v1(
  p_podcast_slug text,p_year integer,p_page integer,p_page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp SET lock_timeout='150ms'
AS $page$
DECLARE
  v_pod record;
  v_ids uuid[];
  v_years jsonb;
  v_total bigint;
  v_total_pages integer;
  v_offset integer;
  v_episodes jsonb;
  v_unique integer;
BEGIN
  IF p_podcast_slug IS NULL OR p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100
    OR p_page IS NULL OR p_page<1 OR p_page_size IS DISTINCT FROM 100 THEN RETURN NULL; END IF;
  SELECT p.id,p.slug,p.title,p.display_title,p.description,p.summary,p.image_url,p.category,p.language
  INTO v_pod FROM public.podcasts p
  WHERE p.slug=p_podcast_slug AND p.language_decision='accept_hungarian'
    AND p.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id=p.id AND m.status='active') LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  WITH inventory AS MATERIALIZED (
    SELECT * FROM podiverzum_design.archive_inventory_v1(v_pod.id) WHERE n>=3
  )
  SELECT a.ids,a.n,(SELECT jsonb_agg(jsonb_build_object('year',y.yr,'episode_count',y.n)
    ORDER BY y.yr DESC) FROM inventory y)
  INTO v_ids,v_total,v_years FROM inventory a WHERE a.yr=p_year;
  IF NOT FOUND OR cardinality(v_ids) IS DISTINCT FROM v_total THEN RETURN NULL; END IF;
  v_total_pages:=ceil(v_total::numeric/100)::integer;
  IF p_page>v_total_pages THEN RETURN NULL; END IF;
  v_offset:=(p_page-1)*100;
  SELECT jsonb_agg(to_jsonb(t)-'position_no' ORDER BY t.position_no),count(DISTINCT t.id)::integer
    INTO v_episodes,v_unique
  FROM (
    SELECT k.position_no,d.id,d.title,e.display_title,d.slug,d.published_at,
      e.summary,e.description,e.ai_summary,ec.card_summary,e.audio_url,e.audio_health_status,
      e.audio_manual_override,e.image_url,e.episode_url,e.spotify_url,e.apple_url,e.youtube_url
    FROM unnest(v_ids[v_offset+1:v_offset+100]) WITH ORDINALITY AS k(id,position_no)
    JOIN podiverzum_design.episodes d ON d.id=k.id AND d.show_id=v_pod.id
    JOIN public.episodes e ON e.id=d.id AND e.podcast_id=v_pod.id
      AND e.slug=d.slug AND e.published_at=d.published_at AND e.title IS NOT DISTINCT FROM d.title
      AND e.is_prefetch_placeholder IS NOT TRUE AND e.published_at<=now()
    JOIN podiverzum_design.routes r ON r.item_id=d.id AND r.route_type='canonical'
      AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||v_pod.slug||'/'||d.slug
    LEFT JOIN public.episode_cards ec ON ec.episode_id=e.id
  ) t;
  IF v_unique<>least(100,v_total-v_offset) OR jsonb_array_length(v_episodes) IS DISTINCT FROM v_unique
    THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('found',true,'podcast',to_jsonb(v_pod),'year',p_year,
    'page',p_page,'page_size',100,'total_count',v_total,'total_pages',v_total_pages,
    'episodes',v_episodes,'years',v_years,'available_years',v_years);
END;
$page$;
REVOKE ALL ON FUNCTION podiverzum_design.archive_page_candidate_v1(text,integer,integer,integer)
  FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec;

-- In-place wrappers keep their existing owner, signature, defaults and permissions.
-- The old pilot settings do not turn either new path on.
CREATE OR REPLACE FUNCTION public.get_podcast_archive_years_v1(p_podcast_id uuid,p_min_episodes integer DEFAULT 3)
RETURNS TABLE(year integer,episode_count bigint,latest_published_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $years$
BEGIN
  BEGIN
    IF p_min_episodes=3 AND EXISTS (SELECT FROM public.app_settings a WHERE a.key='archive_years_pilot'
      AND a.value IN ('{"enabled":false,"checked_archive":"years"}'::jsonb,
                      '{"enabled":false,"checked_archive":"both"}'::jsonb)) THEN
      RETURN QUERY SELECT i.yr,i.n,i.latest FROM podiverzum_design.archive_inventory_v1(p_podcast_id) i
        WHERE i.n>=3 ORDER BY i.yr DESC;
      IF FOUND THEN RETURN; END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE LOG 'archive years using original after SQLSTATE %',SQLSTATE;
  END;
  RETURN QUERY SELECT y.year,y.episode_count,y.latest_published_at
    FROM podiverzum_design.archive_years_legacy_v1(p_podcast_id,p_min_episodes) y ORDER BY y.year DESC;
END;
$years$;

CREATE OR REPLACE FUNCTION public.get_podcast_year_archive_page_v1(
  p_podcast_slug text,p_year integer,p_page integer DEFAULT 1,p_page_size integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $public_page$
DECLARE
  v_answer jsonb;
BEGIN
  BEGIN
    IF p_page_size=100 AND EXISTS (SELECT FROM public.app_settings a WHERE a.key='archive_years_pilot'
      AND a.value='{"enabled":false,"checked_archive":"both"}'::jsonb) THEN
      v_answer:=podiverzum_design.archive_page_candidate_v1(p_podcast_slug,p_year,p_page,p_page_size);
      IF v_answer IS NOT NULL THEN RETURN v_answer; END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE LOG 'archive page using original after SQLSTATE %',SQLSTATE;
  END;
  RETURN podiverzum_design.archive_page_legacy_v1(p_podcast_slug,p_year,p_page,p_page_size);
END;
$public_page$;
