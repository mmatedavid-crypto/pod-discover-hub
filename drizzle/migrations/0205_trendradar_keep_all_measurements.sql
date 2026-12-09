-- Owner decision 2026-12-09: TrendRadar measurements are kept; nothing is deleted by age.
-- Deletion happens only if app_settings.trendradar_retention_policy = {"delete_after_days": N} is set explicitly.
-- The ranking approval flag (trendradar_analytics_approval.approved) is untouched and no longer drives retention.
CREATE OR REPLACE FUNCTION public.trendradar_retention_days_v1() RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT CASE WHEN jsonb_typeof(value->'delete_after_days') = 'number'
      THEN LEAST(GREATEST((value->>'delete_after_days')::int, 30), 36500) END
    FROM app_settings WHERE key = 'trendradar_retention_policy'), 36500);
$$;
REVOKE ALL ON FUNCTION public.trendradar_retention_days_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_retention_days_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.trendradar_coverage_v1()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH e AS (
    SELECT l.youtube_video_id, l.podcast_id FROM episode_youtube_links l JOIN podcasts p ON p.id=l.podcast_id
    WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL AND p.language ILIKE 'hu%'
  ), s AS (SELECT * FROM trendradar_youtube_view_snapshots), st AS (SELECT value FROM app_settings WHERE key='trendradar_collector_state'),
  ap AS (SELECT value FROM app_settings WHERE key='trendradar_analytics_approval')
  SELECT jsonb_build_object(
    'eligible_links', (SELECT count(*) FROM e),
    'eligible_videos', (SELECT count(DISTINCT youtube_video_id) FROM e),
    'eligible_podcasts', (SELECT count(DISTINCT podcast_id) FROM e),
    'hu_podcasts_total', (SELECT count(*) FROM podcasts WHERE language ILIKE 'hu%'),
    'snapshot_rows', (SELECT count(*) FROM s),
    'videos_observed_today', (SELECT count(*) FROM s WHERE observed_on=(now() AT TIME ZONE 'UTC')::date),
    'videos_observed_7d', (SELECT count(DISTINCT youtube_video_id) FROM s WHERE observed_on >= (now() AT TIME ZONE 'UTC')::date - 6),
    'podcasts_with_data', (SELECT count(DISTINCT podcast_id) FROM s),
    'first_observed_on', (SELECT min(observed_on) FROM s),
    'last_observed_at', (SELECT max(observed_at) FROM s),
    'history_days', (SELECT count(DISTINCT observed_on) FROM s),
    'last_run_at', (SELECT value->>'last_run_at' FROM st),
    'last_complete_cycle', (SELECT value->>'last_complete_cycle' FROM st),
    'pending_today', (SELECT value->'pending_today' FROM st),
    'last_run_had_error', (SELECT COALESCE(value->>'last_error','') <> '' FROM st),
    'approved', (SELECT COALESCE((value->>'approved')::boolean,false) FROM ap),
    'retention_days', public.trendradar_retention_days_v1()
  );
$function$;