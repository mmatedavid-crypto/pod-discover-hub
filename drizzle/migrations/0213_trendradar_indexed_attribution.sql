-- Parameterize the existing eligible-link view per candidate BEFORE its DISTINCT ON;
-- the semi-join after the view scanned all confirmed episodes and intermittently timed out under load.
-- Keep identical eligibility and deterministic ordering. Freshness uses the actual target age.
CREATE OR REPLACE FUNCTION public.trendradar_video_obs_promote_v1(p_limit int DEFAULT 500) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; m trendradar_milestones%ROWTYPE; g interval := trendradar_milestone_grace_v1(); v_due timestamptz; v_mid bigint; v_snap int;
  n_prom int := 0; n_same int := 0; n_conf int := 0; n_win int := 0;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM trendradar_video_observations WHERE status='valid' AND (promotion_state IS NULL OR promotion_state='window_mismatch'))
    OR NOT pg_try_advisory_xact_lock(hashtext('trendradar_video_obs_promote_v1')) THEN
      RETURN jsonb_build_object('promoted',0,'already_same',0,'conflict',0,'window_mismatch',0);
  END IF;
  FOR c IN
    WITH candidates AS MATERIALIZED (SELECT DISTINCT youtube_video_id FROM trendradar_video_observations
      WHERE status='valid' AND (promotion_state IS NULL OR promotion_state='window_mismatch') ORDER BY youtube_video_id LIMIT LEAST(GREATEST(p_limit,1),2000)),
    e AS MATERIALIZED (SELECT v.* FROM candidates c CROSS JOIN LATERAL
      (SELECT * FROM trendradar_milestone_eligible_v1 v WHERE v.youtube_video_id=c.youtube_video_id OFFSET 0) v)
    SELECT o.id, o.youtube_video_id, o.milestone_hours, o.view_count, o.observed_at, o.provenance, o.published_at AS obs_published_at,
           e.episode_id, e.podcast_id, e.link_id, e.youtube_channel_id, e.published_at AS link_published_at, i.clock_source
      FROM trendradar_video_observations o
      JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id AND i.verify_state = 'verified'
      JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id AND w.active
      JOIN e ON e.youtube_video_id = o.youtube_video_id AND e.youtube_channel_id = i.youtube_channel_id
     WHERE o.status = 'valid'
       AND (o.promotion_state IS NULL OR (o.promotion_state = 'window_mismatch' AND o.promoted_link_published_at IS DISTINCT FROM e.published_at))
     ORDER BY o.observed_at, o.id LIMIT LEAST(GREATEST(p_limit, 1), 2000) FOR UPDATE OF o SKIP LOCKED
  LOOP
    v_due := c.link_published_at + make_interval(hours => c.milestone_hours);
    IF c.obs_published_at IS DISTINCT FROM c.link_published_at OR c.observed_at < v_due OR c.observed_at > v_due + g THEN
      -- the link's publication clock puts this observation outside the checkpoint window: not attached
      UPDATE trendradar_video_observations SET promotion_state = 'window_mismatch', promoted_at = now(), promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
      INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, view_count, observed_at, detail)
      VALUES (c.youtube_video_id, c.milestone_hours, 'window_mismatch', c.episode_id, c.podcast_id, c.link_id, c.view_count, c.observed_at,
              jsonb_build_object('video_clock', c.obs_published_at, 'clock_source', c.clock_source, 'link_clock', c.link_published_at));
      n_win := n_win + 1; CONTINUE;
    END IF;
    SELECT * INTO m FROM trendradar_milestones WHERE youtube_video_id = c.youtube_video_id AND milestone_hours = c.milestone_hours FOR UPDATE;
    IF FOUND AND m.status IN ('valid', 'expired') THEN
      IF m.status = 'valid' AND m.view_count = c.view_count AND m.observed_at = c.observed_at THEN
        UPDATE trendradar_video_observations SET promotion_state = 'already_same', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
        INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at)
        VALUES (c.youtube_video_id, c.milestone_hours, 'already_same', m.episode_id, m.podcast_id, c.link_id, m.id, c.view_count, c.observed_at);
        n_same := n_same + 1;
      ELSE
        UPDATE trendradar_video_observations SET promotion_state = 'conflict', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
        INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
        VALUES (c.youtube_video_id, c.milestone_hours, 'conflict', m.episode_id, m.podcast_id, c.link_id, m.id, c.view_count, c.observed_at,
                jsonb_build_object('kept_status', m.status, 'kept_view_count', m.view_count, 'kept_observed_at', m.observed_at, 'kept_provenance', m.provenance));
        n_conf := n_conf + 1;
      END IF;
      CONTINUE;
    END IF;
    IF FOUND THEN
      UPDATE trendradar_milestones SET episode_id=c.episode_id,podcast_id=c.podcast_id,youtube_channel_id=c.youtube_channel_id,published_at = c.link_published_at, due_at = v_due, status = 'valid', view_count = c.view_count, observed_at = c.observed_at,
             provenance = 'video_first_v1+' || COALESCE(c.provenance, 'unknown'), last_reason = NULL, claimed_until = NULL, updated_at = now()
       WHERE id = m.id RETURNING id INTO v_mid;
    ELSE
      INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at, status, view_count, observed_at, provenance)
      VALUES (c.youtube_video_id, c.milestone_hours, c.episode_id, c.podcast_id, c.youtube_channel_id, c.link_published_at, v_due, 'valid', c.view_count, c.observed_at,
              'video_first_v1+' || COALESCE(c.provenance, 'unknown')) ON CONFLICT (youtube_video_id,milestone_hours) DO NOTHING RETURNING id INTO v_mid;
      IF v_mid IS NULL THEN CONTINUE; END IF;
    END IF;
    -- the daily table the public "latest raw count" reads: added only when that day has no row yet
    INSERT INTO trendradar_youtube_view_snapshots (youtube_video_id, episode_id, podcast_id, observed_on, observed_at, view_count)
    VALUES (c.youtube_video_id, c.episode_id, c.podcast_id, (c.observed_at AT TIME ZONE 'UTC')::date, c.observed_at, c.view_count)
    ON CONFLICT (youtube_video_id, observed_on) DO NOTHING;
    GET DIAGNOSTICS v_snap = ROW_COUNT;
    UPDATE trendradar_video_observations SET promotion_state = 'promoted', promoted_at = now(), promoted_milestone_id = v_mid, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
    UPDATE trendradar_video_inventory SET attributed_episode_id = c.episode_id, attributed_podcast_id = c.podcast_id, attributed_link_id = c.link_id, attributed_at = now(), updated_at = now()
     WHERE youtube_video_id = c.youtube_video_id AND attributed_episode_id IS NULL;
    INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
    VALUES (c.youtube_video_id, c.milestone_hours, 'promoted', c.episode_id, c.podcast_id, c.link_id, v_mid, c.view_count, c.observed_at,
            jsonb_build_object('provenance', c.provenance, 'daily_snapshot_added', v_snap = 1, 'replaced_status', CASE WHEN m.id IS NOT NULL THEN m.status END));
    n_prom := n_prom + 1;
  END LOOP;
  RETURN jsonb_build_object('promoted', n_prom, 'already_same', n_same, 'conflict', n_conf, 'window_mismatch', n_win);
END $$;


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
    'feed_fresh_channels', (SELECT count(*) FROM w WHERE feed_last_success_at > now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240))),
    'feed_overdue_channels', (SELECT count(*) FROM w WHERE feed_last_success_at IS NULL OR feed_last_success_at <= now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240))),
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

