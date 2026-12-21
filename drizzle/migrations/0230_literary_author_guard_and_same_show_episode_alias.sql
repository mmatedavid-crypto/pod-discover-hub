-- Literary author guard + same-show duplicate episode aliases.
-- Additive only: no table/column change, no data written. Rollback: DROP the two triggers below and
-- re-create resolve_podcast_redirect_v1 / the two archive functions from migration 0183.

-- 1) Hand-corrected literary episodes ------------------------------------------------------
-- A row the owner corrected carries entity_extraction_evidence.source = 'editorial_literary_author_v1'
-- together with the publisher title/GUID it was corrected against. While those still match the row,
-- the correction is "locked": pipeline writers cannot rewrite its summary, SEO text or person lists.
-- A changed title/GUID (source change) releases the lock so the episode can be reviewed again.
CREATE OR REPLACE FUNCTION public.episode_editorial_author_locked_v1(p_evidence jsonb, p_title text, p_guid text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $fn$
  SELECT coalesce(p_evidence->>'source', '') = 'editorial_literary_author_v1'
     AND (NOT (p_evidence ? 'source_title')
          OR normalize(btrim(coalesce(p_evidence->>'source_title', '')), NFC) = normalize(btrim(coalesce(p_title, '')), NFC))
     AND (NOT (p_evidence ? 'source_guid')
          OR coalesce(p_evidence->>'source_guid', '') = coalesce(p_guid, ''));
$fn$;

CREATE OR REPLACE FUNCTION public.protect_editorial_author_episode_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  -- Judged on the row as it will be stored: a feed update that changes title/GUID releases the lock.
  IF NOT public.episode_editorial_author_locked_v1(OLD.entity_extraction_evidence, NEW.title, NEW.guid) THEN
    RETURN NEW;
  END IF;
  -- Editorial writers: an explicit opt-in, a re-stamped editorial evidence object, or a direct
  -- database session (no API request context). Every pipeline writer arrives through the API.
  IF current_setting('podiverzum.editorial_author_write', true) = 'on' THEN RETURN NEW; END IF;
  IF coalesce(NEW.entity_extraction_evidence->>'source', '') = 'editorial_literary_author_v1'
     AND NEW.entity_extraction_evidence IS DISTINCT FROM OLD.entity_extraction_evidence THEN
    RETURN NEW;
  END IF;
  IF nullif(current_setting('request.jwt.claims', true), '') IS NULL
     AND nullif(current_setting('request.jwt.claim.role', true), '') IS NULL THEN
    RETURN NEW;
  END IF;
  NEW.ai_summary := OLD.ai_summary;
  NEW.ai_summary_source := OLD.ai_summary_source;
  NEW.seo_title := OLD.seo_title;
  NEW.seo_description := OLD.seo_description;
  NEW.people := OLD.people;
  NEW.mentioned := OLD.mentioned;
  NEW.entity_extraction_evidence := OLD.entity_extraction_evidence;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS a_protect_editorial_author_episode ON public.episodes;
CREATE TRIGGER a_protect_editorial_author_episode
  BEFORE UPDATE ON public.episodes
  FOR EACH ROW
  WHEN (OLD.entity_extraction_evidence->>'source' = 'editorial_literary_author_v1')
  EXECUTE FUNCTION public.protect_editorial_author_episode_v1();

-- A pair the owner settled as "author of the work" gets no second, machine-made role row
-- (guest / host / speaker / mention). Reviewed rows are not affected.
CREATE OR REPLACE FUNCTION public.guard_editorial_author_mention_insert_v1()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  IF current_setting('podiverzum.editorial_author_write', true) = 'on' THEN RETURN NEW; END IF;
  IF coalesce(NEW.validation_source, '') ~* '^(manual|human|chatgpt|external_review)' THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM public.person_episode_mentions m
    WHERE m.person_id = NEW.person_id AND m.episode_id = NEW.episode_id
      AND m.validation_source = 'chatgpt_editorial_author_v1'
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS zzy_guard_editorial_author_mention_insert ON public.person_episode_mentions;
CREATE TRIGGER zzy_guard_editorial_author_mention_insert
  BEFORE INSERT ON public.person_episode_mentions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_editorial_author_mention_insert_v1();

REVOKE ALL ON FUNCTION public.protect_editorial_author_episode_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_editorial_author_mention_insert_v1() FROM PUBLIC, anon, authenticated;

-- 2) Same-show duplicate episode aliases ---------------------------------------------------
-- resolve_podcast_redirect_v1 used to return at once when the show itself is not an alias.
-- It now also resolves an ACTIVE episode alias inside the same show (one hop, never to itself,
-- never to an episode that is itself an active alias). The cross-show logic is unchanged.
CREATE OR REPLACE FUNCTION public.resolve_podcast_redirect_v1(p_podcast_slug text, p_episode_slug text DEFAULT NULL::text, p_year integer DEFAULT NULL::integer, p_page integer DEFAULT NULL::integer)
 RETURNS TABLE(redirect_path text, reason text, canonical_podcast_id uuid, canonical_podcast_slug text, canonical_episode_id uuid, canonical_episode_slug text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_map public.podcast_canonical_mappings%ROWTYPE;
  v_ep_map public.episode_canonical_mappings%ROWTYPE;
  v_reassigned record;
  v_same record;
BEGIN
  SELECT * INTO v_map
  FROM public.podcast_canonical_mappings
  WHERE alias_slug = p_podcast_slug
    AND status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    -- Same-show duplicate: /podcast/:show/:aliasEpisodeSlug -> /podcast/:show/:keptEpisodeSlug
    IF p_year IS NULL AND p_episode_slug IS NOT NULL AND btrim(p_episode_slug) <> '' THEN
      SELECT p.id AS podcast_id, p.slug AS podcast_slug, ce.id AS episode_id, ce.slug AS episode_slug
      INTO v_same
      FROM public.podcasts p
      JOIN public.episode_canonical_mappings m
        ON m.alias_podcast_id = p.id AND m.canonical_podcast_id = p.id AND m.status = 'active'
      JOIN public.episodes ae ON ae.id = m.alias_episode_id AND ae.podcast_id = p.id
      JOIN public.episodes ce ON ce.id = m.canonical_episode_id AND ce.podcast_id = p.id
      WHERE p.slug = p_podcast_slug
        AND (m.alias_episode_slug = p_episode_slug OR ae.slug = p_episode_slug)
        AND ce.slug IS NOT NULL
        AND ce.slug <> p_episode_slug
        AND NOT EXISTS (
          SELECT 1 FROM public.episode_canonical_mappings m2
          WHERE m2.alias_episode_id = ce.id AND m2.status = 'active'
        )
      ORDER BY (ae.slug = p_episode_slug) DESC, m.alias_episode_id
      LIMIT 1;

      IF FOUND THEN
        redirect_path := '/podcast/' || v_same.podcast_slug || '/' || v_same.episode_slug;
        reason := 'same_show_duplicate_episode_alias';
        canonical_podcast_id := v_same.podcast_id;
        canonical_podcast_slug := v_same.podcast_slug;
        canonical_episode_id := v_same.episode_id;
        canonical_episode_slug := v_same.episode_slug;
        RETURN NEXT;
      END IF;
    END IF;
    RETURN;
  END IF;

  -- Annual archive redirect: /podcast/:alias/epizodok/:year(/oldal/:page)
  IF p_year IS NOT NULL THEN
    IF p_page IS NOT NULL AND p_page > 1 THEN
      redirect_path := '/podcast/' || v_map.canonical_slug || '/epizodok/' || p_year || '/oldal/' || p_page;
    ELSE
      redirect_path := '/podcast/' || v_map.canonical_slug || '/epizodok/' || p_year;
    END IF;
    reason := 'duplicate_show_archive_alias';
    canonical_podcast_id := v_map.canonical_podcast_id;
    canonical_podcast_slug := v_map.canonical_slug;
    canonical_episode_id := NULL;
    canonical_episode_slug := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  -- Episode redirect: /podcast/:alias/:episodeSlug
  IF p_episode_slug IS NOT NULL AND btrim(p_episode_slug) <> '' THEN
    SELECT * INTO v_ep_map
    FROM public.episode_canonical_mappings
    WHERE alias_podcast_id = v_map.alias_podcast_id
      AND alias_episode_slug = p_episode_slug
      AND status = 'active'
    LIMIT 1;

    IF FOUND THEN
      redirect_path := '/podcast/' || v_ep_map.canonical_podcast_slug || '/' || v_ep_map.canonical_episode_slug;
      reason := 'duplicate_episode_alias';
      canonical_podcast_id := v_ep_map.canonical_podcast_id;
      canonical_podcast_slug := v_ep_map.canonical_podcast_slug;
      canonical_episode_id := v_ep_map.canonical_episode_id;
      canonical_episode_slug := v_ep_map.canonical_episode_slug;
      RETURN NEXT;
      RETURN;
    END IF;

    -- Explicitly audited reassigned unique episode (same ID moved onto canonical show)
    SELECT r.episode_id, r.to_podcast_id, r.to_podcast_slug, COALESCE(e.slug, r.episode_slug) AS cur_slug
    INTO v_reassigned
    FROM public.episode_podcast_reassignments r
    JOIN public.episodes e ON e.id = r.episode_id
    WHERE r.from_podcast_id = v_map.alias_podcast_id
      AND r.episode_slug = p_episode_slug
      AND r.status = 'active'
    LIMIT 1;

    IF FOUND THEN
      redirect_path := '/podcast/' || v_reassigned.to_podcast_slug || '/' || v_reassigned.cur_slug;
      reason := 'reassigned_unique_episode';
      canonical_podcast_id := v_reassigned.to_podcast_id;
      canonical_podcast_slug := v_reassigned.to_podcast_slug;
      canonical_episode_id := v_reassigned.episode_id;
      canonical_episode_slug := v_reassigned.cur_slug;
      RETURN NEXT;
      RETURN;
    END IF;

    -- Fallback: exact same slug already exists directly on canonical podcast
    SELECT e.id INTO canonical_episode_id
    FROM public.episodes e
    WHERE e.podcast_id = v_map.canonical_podcast_id
      AND e.slug = p_episode_slug
    LIMIT 1;

    IF canonical_episode_id IS NOT NULL THEN
      redirect_path := '/podcast/' || v_map.canonical_slug || '/' || p_episode_slug;
      reason := 'duplicate_show_episode_same_slug';
      canonical_podcast_id := v_map.canonical_podcast_id;
      canonical_podcast_slug := v_map.canonical_slug;
      canonical_episode_slug := p_episode_slug;
      RETURN NEXT;
      RETURN;
    END IF;

    -- Unmatched episode slug: never alias to home or show root; return empty -> 404
    RETURN;
  END IF;

  -- Show root redirect: /podcast/:alias -> /podcast/:canonical
  redirect_path := '/podcast/' || v_map.canonical_slug;
  reason := 'duplicate_show_alias';
  canonical_podcast_id := v_map.canonical_podcast_id;
  canonical_podcast_slug := v_map.canonical_slug;
  canonical_episode_id := NULL;
  canonical_episode_slug := NULL;
  RETURN NEXT;
END;
$function$;

-- Archive pages and year counts leave out active same-show aliases (the kept episode stays).
CREATE OR REPLACE FUNCTION public.get_podcast_archive_years_v1(p_podcast_id uuid, p_min_episodes integer DEFAULT 3)
 RETURNS TABLE(year integer, episode_count bigint, latest_published_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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

CREATE OR REPLACE FUNCTION public.get_podcast_year_archive_page_v1(p_podcast_slug text, p_year integer, p_page integer DEFAULT 1, p_page_size integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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
  FROM public.get_podcast_archive_years_v1(v_pod.id, 3) y;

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
