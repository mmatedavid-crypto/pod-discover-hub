-- Publication-day D1 editions. Stored observations are never recalculated or overwritten.
-- Access follows the existing owner-test/public-approval gate; the archive stays private.
CREATE TABLE public.trendradar_daily_editions (
  publication_day date NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  content_hash text NOT NULL,
  payload jsonb NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (publication_day, revision)
);
REVOKE ALL ON public.trendradar_daily_editions FROM public, anon, authenticated;
GRANT SELECT, INSERT ON public.trendradar_daily_editions TO service_role;
ALTER TABLE public.trendradar_daily_editions ENABLE ROW LEVEL SECURITY;
CREATE POLICY trendradar_daily_editions_service ON public.trendradar_daily_editions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS trendradar_video_inventory_daily_idx
  ON public.trendradar_video_inventory (published_at, youtube_video_id)
  WHERE verify_state = 'verified';

CREATE OR REPLACE FUNCTION public.trendradar_daily_compute_v1(p_day date, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
WITH bounds AS (
  SELECT p_day::timestamp AT TIME ZONE 'Europe/Budapest' AS start_at,
         (p_day + 1)::timestamp AT TIME ZONE 'Europe/Budapest' AS end_at
), eligible AS MATERIALIZED (
  SELECT e.youtube_video_id, e.podcast_id, e.episode_id, e.youtube_channel_id,
    e.podcast_title, p.slug AS podcast_slug, e.episode_title, ep.slug AS episode_slug,
    e.published_at, 'rss'::text AS source_type,
    'https://www.youtube.com/watch?v=' || e.youtube_video_id AS source_url
  FROM public.trendradar_milestone_eligible_v1 e
  JOIN public.podcasts p ON p.id = e.podcast_id
  JOIN public.episodes ep ON ep.id = e.episode_id
  CROSS JOIN bounds b WHERE e.published_at >= b.start_at AND e.published_at < b.end_at
  UNION ALL
  SELECT e.youtube_video_id, e.podcast_id, NULL::uuid, e.youtube_channel_id,
    e.podcast_title, e.podcast_slug, e.episode_title, NULL::text,
    e.published_at, 'youtube'::text, e.source_url
  FROM public.trendradar_verified_video_episodes_v1 e CROSS JOIN bounds b
  WHERE e.published_at >= b.start_at AND e.published_at < b.end_at
), measured AS MATERIALIZED (
  SELECT e.*, sample.view_count, sample.observed_at,
    extract(epoch FROM sample.observed_at - e.published_at)::integer AS measurement_age_seconds
  FROM eligible e
  LEFT JOIN LATERAL (
    SELECT s.view_count, s.observed_at FROM (
      SELECT m.view_count, m.observed_at, 0 AS priority
      FROM public.trendradar_milestones m
      WHERE m.youtube_video_id = e.youtube_video_id AND m.milestone_hours = 24
        AND m.status = 'valid' AND m.view_count >= 0
        AND m.episode_id = e.episode_id AND m.podcast_id = e.podcast_id
        AND m.youtube_channel_id = e.youtube_channel_id AND m.published_at = e.published_at
        AND m.observed_at >= e.published_at + interval '24 hours'
        AND m.observed_at <= e.published_at + interval '24 hours' + public.trendradar_milestone_grace_v1()
      UNION ALL
      SELECT o.view_count, o.observed_at, 1 AS priority
      FROM public.trendradar_video_observations o
      JOIN public.trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id
      WHERE o.youtube_video_id = e.youtube_video_id AND o.milestone_hours = 24
        AND o.status = 'valid' AND o.view_count >= 0 AND o.published_at = e.published_at
        AND i.published_at = e.published_at AND i.youtube_channel_id = e.youtube_channel_id
        AND i.verify_state = 'verified' AND i.privacy_status = 'public'
        AND o.observed_at >= e.published_at + interval '24 hours'
        AND o.observed_at <= e.published_at + interval '24 hours' + public.trendradar_milestone_grace_v1()
        -- A conflicting stored episode milestone is authoritative until explicitly reviewed.
        AND NOT EXISTS (SELECT 1 FROM public.trendradar_milestones m
          WHERE m.youtube_video_id = e.youtube_video_id AND m.milestone_hours = 24 AND m.status = 'valid')
    ) s ORDER BY s.priority, s.observed_at LIMIT 1
  ) sample ON true
), ranking AS (
  SELECT row_number() OVER (ORDER BY view_count DESC, observed_at, youtube_video_id) AS rank,
    youtube_video_id, podcast_title, podcast_slug, episode_title, episode_slug,
    published_at, view_count, observed_at, measurement_age_seconds, source_type, source_url
  FROM measured WHERE view_count IS NOT NULL
), pending AS (
  SELECT count(*) AS n FROM public.trendradar_video_inventory i CROSS JOIN bounds b
  LEFT JOIN public.trendradar_video_reviews r ON r.youtube_video_id = i.youtube_video_id
  WHERE i.verify_state = 'verified' AND i.privacy_status = 'public'
    AND i.published_at >= b.start_at AND i.published_at < b.end_at
    AND COALESCE(r.status, 'pending') <> 'rejected'
    AND NOT EXISTS (SELECT 1 FROM eligible e WHERE e.youtube_video_id = i.youtube_video_id)
)
SELECT jsonb_build_object(
  'publication_day', p_day, 'timezone', 'Europe/Budapest', 'method', 'publication_day_d1_v1',
  'finalizes_at', b.end_at + interval '24 hours' + public.trendradar_milestone_grace_v1(),
  'measurement_window_closed', p_now >= b.end_at + interval '24 hours' + public.trendradar_milestone_grace_v1(),
  'eligible_count', (SELECT count(*) FROM measured),
  'measured_count', (SELECT count(*) FROM measured WHERE view_count IS NOT NULL),
  'waiting_count', (SELECT count(*) FROM measured WHERE view_count IS NULL
    AND p_now <= published_at + interval '24 hours' + public.trendradar_milestone_grace_v1()),
  'missed_count', (SELECT count(*) FROM measured WHERE view_count IS NULL
    AND p_now > published_at + interval '24 hours' + public.trendradar_milestone_grace_v1()),
  'pending_classification_count', (SELECT n FROM pending),
  'rows', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY rank)
    FROM (SELECT * FROM ranking ORDER BY rank LIMIT 100) r), '[]'::jsonb)
) FROM bounds b;
$$;
REVOKE ALL ON FUNCTION public.trendradar_daily_compute_v1(date,timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_daily_compute_v1(date,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.trendradar_daily_refresh_v1(p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_payload jsonb; v_hash text; v_previous public.trendradar_daily_editions%ROWTYPE;
        v_revision integer; v_saved timestamptz;
BEGIN
  IF p_day IS NULL OR p_day > (now() AT TIME ZONE 'Europe/Budapest')::date THEN
    RAISE EXCEPTION 'invalid_publication_day' USING ERRCODE = '22023';
  END IF;
  -- The lock is day-scoped and held only while computing/persisting this small edition.
  PERFORM pg_advisory_xact_lock(hashtext('trendradar_daily'), p_day - date '2000-01-01');
  v_payload := public.trendradar_daily_compute_v1(p_day);
  v_hash := md5(v_payload::text);
  SELECT * INTO v_previous FROM public.trendradar_daily_editions
    WHERE publication_day = p_day ORDER BY revision DESC LIMIT 1;
  IF v_previous.content_hash = v_hash THEN
    v_revision := v_previous.revision; v_saved := v_previous.saved_at;
  ELSIF (v_payload->>'eligible_count')::integer > 0
      OR (v_payload->>'pending_classification_count')::integer > 0 OR v_previous.revision IS NOT NULL THEN
    v_revision := COALESCE(v_previous.revision, 0) + 1; v_saved := clock_timestamp();
    INSERT INTO public.trendradar_daily_editions(publication_day, revision, content_hash, payload, saved_at)
      VALUES (p_day, v_revision, v_hash, v_payload, v_saved);
  ELSE
    v_revision := 0; v_saved := NULL;
  END IF;
  RETURN v_payload || jsonb_build_object('revision', v_revision, 'edition_saved_at', v_saved,
    'previous_editions', COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.revision DESC) FROM (
      SELECT revision, saved_at, (payload->>'measured_count')::integer AS measured_count
      FROM public.trendradar_daily_editions WHERE publication_day = p_day AND revision < v_revision
      ORDER BY revision DESC LIMIT 10
    ) h), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.trendradar_daily_refresh_v1(date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_daily_refresh_v1(date) TO service_role;

CREATE OR REPLACE FUNCTION public.trendradar_daily_top_v1(p_day date, p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_payload jsonb;
BEGIN
  IF NOT public.trendradar_can_rank_v1() THEN RAISE EXCEPTION 'trendradar_not_authorized' USING ERRCODE = '42501'; END IF;
  v_payload := public.trendradar_daily_refresh_v1(p_day);
  RETURN jsonb_set(v_payload, '{rows}', COALESCE((SELECT jsonb_agg(r.value ORDER BY r.ordinality)
    FROM jsonb_array_elements(v_payload->'rows') WITH ORDINALITY r(value, ordinality)
    WHERE r.ordinality <= least(greatest(COALESCE(p_limit,10),1),100)), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.trendradar_daily_top_v1(date,integer) FROM public;
GRANT EXECUTE ON FUNCTION public.trendradar_daily_top_v1(date,integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trendradar_schedule_health_admin_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.trendradar_review_allowed_v1() THEN RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501'; END IF;
  RETURN public.trendradar_schedule_health_v1();
END;
$$;
REVOKE ALL ON FUNCTION public.trendradar_schedule_health_admin_v1() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.trendradar_schedule_health_admin_v1() TO authenticated, service_role;

-- Archive fresh editions independently of the measurement workers, including the final
-- day-window close. Older dates are also revised on an authorized read after a late match.
CREATE OR REPLACE FUNCTION public.trendradar_daily_archive_tick_v1()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_day date; v_count integer := 0;
BEGIN
  FOR v_day IN SELECT ((now() AT TIME ZONE 'Europe/Budapest')::date - n)
    FROM generate_series(0,3) n LOOP
    PERFORM public.trendradar_daily_refresh_v1(v_day); v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.trendradar_daily_archive_tick_v1() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_daily_archive_tick_v1() TO service_role;

SELECT cron.schedule('trendradar-daily-editions', '3-59/10 * * * *',
  'SELECT public.trendradar_daily_archive_tick_v1()');
COMMENT ON TABLE public.trendradar_daily_editions IS
  'Append-only D1 publication-day editions. Revision changes include late validated attribution; underlying count and observed_at are immutable.';

DO $private_maintenance$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_codex') THEN
    EXECUTE 'REVOKE ALL ON public.trendradar_daily_editions FROM readonly_codex';
    EXECUTE 'REVOKE ALL ON FUNCTION public.trendradar_daily_compute_v1(date,timestamptz), public.trendradar_daily_refresh_v1(date), public.trendradar_daily_archive_tick_v1() FROM readonly_codex';
  END IF;
END $private_maintenance$;

-- "Today" in the Hungarian product follows Budapest, including DST, not the UTC
-- daily storage key. Do not rewrite any historical snapshot to change its calendar.
CREATE OR REPLACE FUNCTION public.trendradar_coverage_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH e AS (
    SELECT l.youtube_video_id, l.podcast_id FROM episode_youtube_links l JOIN podcasts p ON p.id=l.podcast_id
    WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL AND p.language ILIKE 'hu%'
  ), s AS (SELECT * FROM trendradar_youtube_view_snapshots), st AS (SELECT value FROM app_settings WHERE key='trendradar_collector_state'),
  ap AS (SELECT value FROM app_settings WHERE key='trendradar_analytics_approval'),
  b AS (SELECT (now() AT TIME ZONE 'Europe/Budapest')::date AS today)
  SELECT jsonb_build_object(
    'eligible_links', (SELECT count(*) FROM e),
    'eligible_videos', (SELECT count(DISTINCT youtube_video_id) FROM e),
    'eligible_podcasts', (SELECT count(DISTINCT podcast_id) FROM e),
    'hu_podcasts_total', (SELECT count(*) FROM podcasts WHERE language ILIKE 'hu%'),
    'snapshot_rows', (SELECT count(*) FROM s),
    'videos_observed_today', (SELECT count(DISTINCT youtube_video_id) FROM s
      WHERE observed_at >= b.today::timestamp AT TIME ZONE 'Europe/Budapest'
        AND observed_at < (b.today+1)::timestamp AT TIME ZONE 'Europe/Budapest'),
    'videos_observed_7d', (SELECT count(DISTINCT youtube_video_id) FROM s
      WHERE observed_at >= (b.today-6)::timestamp AT TIME ZONE 'Europe/Budapest'),
    'podcasts_with_data', (SELECT count(DISTINCT podcast_id) FROM s),
    'first_observed_on', (SELECT min((observed_at AT TIME ZONE 'Europe/Budapest')::date) FROM s),
    'last_observed_at', (SELECT max(observed_at) FROM s),
    'history_days', (SELECT count(DISTINCT (observed_at AT TIME ZONE 'Europe/Budapest')::date) FROM s),
    'last_run_at', (SELECT value->>'last_run_at' FROM st),
    'last_complete_cycle', (SELECT value->>'last_complete_cycle' FROM st),
    'pending_today', (SELECT value->'pending_today' FROM st),
    'last_run_had_error', (SELECT COALESCE(value->>'last_error','') <> '' FROM st),
    'approved', (SELECT COALESCE((value->>'approved')::boolean,false) FROM ap),
    'retention_days', public.trendradar_retention_days_v1(),
    'discovery', public.trendradar_discovery_metrics_v1()
  ) FROM b;
$$;
