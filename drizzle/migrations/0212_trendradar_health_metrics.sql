CREATE FUNCTION public.trendradar_runner_unhealthy_v1(p_runner text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH recent AS (SELECT outcome,started_at,finished_at FROM pipeline_runner_runs WHERE runner=p_runner AND started_at>now()-interval '2 days' ORDER BY started_at DESC LIMIT 2)
 SELECT COALESCE((SELECT count(*)=2 AND bool_and(outcome='error') FROM recent),false)
  OR EXISTS(SELECT 1 FROM recent WHERE outcome='running' AND started_at<now()-interval '5 minutes')
  OR COALESCE((SELECT max(started_at)<now()-interval '15 minutes' FROM recent),false);
$$;
REVOKE ALL ON FUNCTION public.trendradar_runner_unhealthy_v1(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_runner_unhealthy_v1(text) TO service_role;
CREATE OR REPLACE FUNCTION public.trendradar_discovery_metrics_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH w AS (SELECT * FROM trendradar_channel_watch WHERE active),
  d1 AS (  -- settled: the D1 window (24h + 60 min) has closed; last 7 days of publications
    SELECT i.youtube_video_id, o.status, (i.first_seen_at <= i.published_at + interval '24 hours') AS seen_in_time
      FROM trendradar_video_inventory i JOIN trendradar_channel_watch cw ON cw.youtube_channel_id = i.youtube_channel_id
      LEFT JOIN trendradar_video_observations o ON o.youtube_video_id = i.youtube_video_id AND o.milestone_hours = 24
     WHERE i.verify_state = 'verified' AND i.published_at > cw.added_at
       AND i.published_at <= now() - interval '25 hours' AND i.published_at > now() - interval '8 days 1 hour'),
  lat AS (
    SELECT extract(epoch FROM (i.first_seen_at - i.published_at)) / 60.0 AS m
      FROM trendradar_video_inventory i JOIN trendradar_channel_watch cw ON cw.youtube_channel_id = i.youtube_channel_id
     WHERE i.verify_state = 'verified' AND i.clock_source = 'snippet_published_at' AND i.published_at > cw.added_at
       AND i.published_at > now() - interval '7 days' AND i.first_seen_at >= i.published_at)
  SELECT jsonb_build_object(
    'discovery_unhealthy', public.trendradar_runner_unhealthy_v1('trendradar-discovery'),
    'collection_unhealthy', public.trendradar_runner_unhealthy_v1('trendradar-youtube-collector'),
    'watched_channels', (SELECT count(*) FROM w),
    'subscriptions_verified', (SELECT count(*) FROM w WHERE sub_status = 'verified' AND sub_lease_expires_at > now()),
    'subscriptions_requested_unverified', (SELECT count(*) FROM w WHERE sub_status = 'pending'),
    'subscriptions_failed', (SELECT count(*) FROM w WHERE sub_status IN ('failed','denied','expired')),
    'subscriptions_not_requested', (SELECT count(*) FROM w WHERE sub_status IN ('none','unsubscribed')),
    'notifications_24h_channels', (SELECT count(*) FROM w WHERE last_notification_at > now() - interval '24 hours'),
    'feed_interval_minutes', public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240),
    'feed_fresh_channels', (SELECT count(*) FROM w WHERE feed_last_success_at > now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240) + 5)),
    'feed_overdue_channels', (SELECT count(*) FROM w WHERE feed_last_success_at IS NULL OR feed_last_success_at <= now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240) + 5)),
    'feed_failing_channels', (SELECT count(*) FROM w WHERE feed_fail_count >= 2),
    'feed_oldest_success_at', (SELECT min(feed_last_success_at) FROM w),
    'videos_discovered_7d', (SELECT count(*) FROM trendradar_video_inventory WHERE first_seen_at > now() - interval '7 days' AND verify_state <> 'baseline_old'),
    'videos_waiting_identity_check', (SELECT count(*) FROM trendradar_video_inventory WHERE verify_state IN ('queued','upcoming','not_public','unavailable')),
    'videos_unmatched_30d', (SELECT count(*) FROM trendradar_video_inventory i WHERE i.verify_state = 'verified' AND i.published_at > now() - interval '30 days'
        AND NOT EXISTS (SELECT 1 FROM episode_youtube_links l WHERE l.youtube_video_id = i.youtube_video_id AND l.status = 'confirmed')),
    'video_first_measurements', (SELECT count(*) FROM trendradar_video_observations WHERE status = 'valid'),
    'video_first_measurements_unmatched', (SELECT count(*) FROM trendradar_video_observations WHERE status = 'valid' AND promotion_state IS NULL),
    'attached_to_episodes', (SELECT count(*) FROM trendradar_video_observations WHERE promotion_state IN ('promoted','already_same')),
    'd1_window_days', 7, 'd1_settling_hours', 25,
    'd1_eligible', (SELECT count(*) FROM d1),
    'd1_captured', (SELECT count(*) FROM d1 WHERE status = 'valid'),
    'd1_missed', (SELECT count(*) FROM d1 WHERE status IS DISTINCT FROM 'valid'),
    'd1_missed_discovered_late', (SELECT count(*) FROM d1 WHERE status IS DISTINCT FROM 'valid' AND NOT seen_in_time),
    'discovery_latency_videos', (SELECT count(*) FROM lat),
    'discovery_latency_median_minutes', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1) FROM lat),
    'discovery_latency_p90_minutes', (SELECT round((percentile_cont(0.9) WITHIN GROUP (ORDER BY m))::numeric, 1) FROM lat),
    'last_discovery_run_at', (SELECT max(finished_at) FROM pipeline_runner_runs WHERE runner = 'trendradar-discovery' AND outcome = 'ok' AND started_at > now() - interval '2 days'),
    'last_collection_run_at', (SELECT max(finished_at) FROM pipeline_runner_runs WHERE runner = 'trendradar-youtube-collector' AND outcome = 'ok' AND started_at > now() - interval '2 days'),
    'last_measurement_at', GREATEST((SELECT max(observed_at) FROM trendradar_video_observations WHERE status = 'valid'),
                                    (SELECT max(observed_at) FROM trendradar_milestones WHERE status = 'valid'))
  );
$$;

