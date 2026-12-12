-- TrendRadar close-out (independent review of ffa95832)
-- 1) Attribution retry after an audited clock correction: a stored value marked window_mismatch is looked at again when the
--    confirmed link is unchanged but the video's own verified clock has been revised to the link's clock and the original
--    observation time lies in that checkpoint window. Nothing else about attribution changes.
CREATE OR REPLACE FUNCTION public.trendradar_video_obs_promote_v1(p_limit integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record; m trendradar_milestones%ROWTYPE; g interval := trendradar_milestone_grace_v1(); v_due timestamptz; v_ins int; v_snap int; same_identity boolean;
  n_prom int := 0; n_same int := 0; n_conf int := 0; n_win int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE status = 'valid' AND (promotion_state IS NULL OR promotion_state = 'window_mismatch')) THEN
    RETURN jsonb_build_object('promoted', 0, 'already_same', 0, 'conflict', 0, 'window_mismatch', 0);
  END IF;
  -- the two workers attach one after the other (short wait, never a silent skip)
  PERFORM pg_advisory_xact_lock(hashtext('trendradar_video_obs_promote_v1'));
  FOR c IN
    -- Lead from the stored, not yet attached values and look the confirmed link up per video through its index.
    -- The limit applies to attachable candidates only, oldest observation first, so unmatched videos never starve matched ones.
    SELECT o.id, o.youtube_video_id, o.milestone_hours, o.view_count, o.observed_at, o.provenance, o.published_at AS obs_published_at,
           e.episode_id, e.podcast_id, e.link_id, e.youtube_channel_id, e.published_at AS link_published_at, i.clock_source, i.published_at AS inv_published_at
      FROM trendradar_video_observations o
      JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id AND i.verify_state = 'verified'
      JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id AND w.active
      JOIN LATERAL (SELECT ev.* FROM public.trendradar_milestone_eligible_v1 ev WHERE ev.youtube_video_id = o.youtube_video_id LIMIT 1) e
        ON e.youtube_channel_id = i.youtube_channel_id
     WHERE o.status = 'valid'
       AND (o.promotion_state IS NULL
            OR (o.promotion_state = 'window_mismatch'
                AND (o.promoted_link_published_at IS DISTINCT FROM e.published_at
                     -- the link did not move, but the video's audited clock now equals it and the stored time sits in that window:
                     -- such a row passes the check below, so it is taken once and never comes back; a still wrong clock or window is not retried
                     OR (i.published_at = e.published_at
                         AND o.observed_at >= e.published_at + make_interval(hours => o.milestone_hours)
                         AND o.observed_at <= e.published_at + make_interval(hours => o.milestone_hours) + g))))
     ORDER BY o.observed_at, o.id LIMIT LEAST(GREATEST(p_limit, 1), 2000) FOR UPDATE OF o SKIP LOCKED
  LOOP
    v_due := c.link_published_at + make_interval(hours => c.milestone_hours);
    -- the link's clock must be the clock the value was measured on (or the video's audited current clock) and the time must sit in its window
    IF (c.obs_published_at IS DISTINCT FROM c.link_published_at AND c.inv_published_at IS DISTINCT FROM c.link_published_at)
       OR c.observed_at < v_due OR c.observed_at > v_due + g THEN
      UPDATE trendradar_video_observations SET promotion_state = 'window_mismatch', promoted_at = now(), promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
      INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, view_count, observed_at, detail)
      VALUES (c.youtube_video_id, c.milestone_hours, 'window_mismatch', c.episode_id, c.podcast_id, c.link_id, c.view_count, c.observed_at,
              jsonb_build_object('video_clock', c.obs_published_at, 'current_video_clock', c.inv_published_at, 'clock_source', c.clock_source, 'link_clock', c.link_published_at));
      n_win := n_win + 1; CONTINUE;
    END IF;
    -- Serialise with enrollment: make sure the row exists, then lock and re-read it. A concurrent insert of the same
    -- (video, age) is waited for by the unique index and then seen by the locked read.
    INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at)
    VALUES (c.youtube_video_id, c.milestone_hours, c.episode_id, c.podcast_id, c.youtube_channel_id, c.link_published_at, v_due)
    ON CONFLICT (youtube_video_id, milestone_hours) DO NOTHING;
    GET DIAGNOSTICS v_ins = ROW_COUNT;
    SELECT * INTO m FROM trendradar_milestones WHERE youtube_video_id = c.youtube_video_id AND milestone_hours = c.milestone_hours FOR UPDATE;
    same_identity := m.episode_id = c.episode_id AND m.podcast_id = c.podcast_id AND m.youtube_channel_id = c.youtube_channel_id;
    IF m.status IN ('valid', 'expired') THEN
      IF m.status = 'valid' AND m.view_count = c.view_count AND m.observed_at = c.observed_at AND same_identity THEN
        UPDATE trendradar_video_observations SET promotion_state = 'already_same', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
        INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at)
        VALUES (c.youtube_video_id, c.milestone_hours, 'already_same', m.episode_id, m.podcast_id, c.link_id, m.id, c.view_count, c.observed_at);
        n_same := n_same + 1;
      ELSE
        -- a captured episode value is never replaced: the disagreement (count, time or owner) is recorded
        UPDATE trendradar_video_observations SET promotion_state = 'conflict', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
        INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
        VALUES (c.youtube_video_id, c.milestone_hours, 'conflict', m.episode_id, m.podcast_id, c.link_id, m.id, c.view_count, c.observed_at,
                jsonb_build_object('kept_status', m.status, 'kept_view_count', m.view_count, 'kept_observed_at', m.observed_at, 'kept_provenance', m.provenance,
                                   'identity_differs', NOT same_identity, 'link_episode_id', c.episode_id, 'link_podcast_id', c.podcast_id, 'link_channel_id', c.youtube_channel_id));
        n_conf := n_conf + 1; CONTINUE;
      END IF;
    ELSE
      UPDATE trendradar_milestones SET episode_id = c.episode_id, podcast_id = c.podcast_id, youtube_channel_id = c.youtube_channel_id, published_at = c.link_published_at,
             due_at = v_due, status = 'valid', view_count = c.view_count, observed_at = c.observed_at,
             provenance = 'video_first_v1+' || COALESCE(c.provenance, 'unknown'), last_reason = NULL, claimed_until = NULL, updated_at = now()
       WHERE id = m.id;
      -- the daily table the public "latest raw count" reads: added only when that day has no row yet
      INSERT INTO trendradar_youtube_view_snapshots (youtube_video_id, episode_id, podcast_id, observed_on, observed_at, view_count)
      VALUES (c.youtube_video_id, c.episode_id, c.podcast_id, (c.observed_at AT TIME ZONE 'UTC')::date, c.observed_at, c.view_count)
      ON CONFLICT (youtube_video_id, observed_on) DO NOTHING;
      GET DIAGNOSTICS v_snap = ROW_COUNT;
      UPDATE trendradar_video_observations SET promotion_state = 'promoted', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
      INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
      VALUES (c.youtube_video_id, c.milestone_hours, 'promoted', c.episode_id, c.podcast_id, c.link_id, m.id, c.view_count, c.observed_at,
              jsonb_build_object('provenance', c.provenance, 'daily_snapshot_added', v_snap = 1, 'created_row', v_ins = 1,
                'replaced_status', CASE WHEN v_ins = 0 THEN m.status END,
                'previous_assignment', CASE WHEN v_ins = 0 THEN jsonb_build_object('episode_id', m.episode_id, 'podcast_id', m.podcast_id, 'youtube_channel_id', m.youtube_channel_id,
                                                                                   'published_at', m.published_at, 'changed', NOT same_identity) END));
      n_prom := n_prom + 1;
    END IF;
    -- common finalisation for every attached value (also when the episode ledger already held the same one)
    UPDATE trendradar_video_inventory SET attributed_episode_id = c.episode_id, attributed_podcast_id = c.podcast_id, attributed_link_id = c.link_id, attributed_at = now(), updated_at = now()
     WHERE youtube_video_id = c.youtube_video_id AND attributed_episode_id IS NULL;
  END LOOP;
  RETURN jsonb_build_object('promoted', n_prom, 'already_same', n_same, 'conflict', n_conf, 'window_mismatch', n_win);
END $function$;
REVOKE ALL ON FUNCTION public.trendradar_video_obs_promote_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_video_obs_promote_v1(integer) TO service_role;

-- 2) One-off, idempotent repair of the inventory attribution that the pre-0215 "already_same" branch skipped.
--    Only rows that are provably the same fact: valid episode checkpoint with the same count and time, the currently confirmed
--    link names the same episode / podcast / channel, all three publication clocks agree and the time is inside the window.
--    Fills empty attributed_* fields only; counts, times, checkpoints and daily snapshots are not touched.
CREATE OR REPLACE FUNCTION public.trendradar_backfill_same_attribution_v1()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g interval := trendradar_milestone_grace_v1(); n_obs int; n_vid int; n_left int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('trendradar_video_obs_promote_v1'));
  WITH cand AS (
    SELECT o.id AS obs_id, o.youtube_video_id, o.milestone_hours, o.view_count, o.observed_at, m.id AS milestone_id, e.episode_id, e.podcast_id, e.link_id
      FROM trendradar_video_observations o
      JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id AND i.verify_state = 'verified'
       AND i.attributed_episode_id IS NULL AND i.attributed_podcast_id IS NULL AND i.attributed_link_id IS NULL
      JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id AND w.active
      JOIN trendradar_milestones m ON m.id = o.promoted_milestone_id AND m.youtube_video_id = o.youtube_video_id AND m.milestone_hours = o.milestone_hours
       AND m.status = 'valid' AND m.view_count = o.view_count AND m.observed_at = o.observed_at
      JOIN LATERAL (SELECT ev.* FROM public.trendradar_milestone_eligible_v1 ev WHERE ev.youtube_video_id = o.youtube_video_id LIMIT 1) e
        ON e.youtube_channel_id = i.youtube_channel_id
     WHERE o.status = 'valid' AND o.promotion_state = 'already_same'
       AND e.episode_id = m.episode_id AND e.podcast_id = m.podcast_id AND e.youtube_channel_id = m.youtube_channel_id
       AND m.published_at = i.published_at AND i.published_at = e.published_at
       AND o.observed_at >= e.published_at + make_interval(hours => o.milestone_hours)
       AND o.observed_at <= e.published_at + make_interval(hours => o.milestone_hours) + g
       AND NOT EXISTS (SELECT 1 FROM public.trendradar_milestone_eligible_v1 x WHERE x.youtube_video_id = o.youtube_video_id AND x.episode_id <> e.episode_id)
  ), upd AS (
    UPDATE trendradar_video_inventory i
       SET attributed_episode_id = c.episode_id, attributed_podcast_id = c.podcast_id, attributed_link_id = c.link_id, attributed_at = now(), updated_at = now()
      FROM (SELECT DISTINCT ON (youtube_video_id) youtube_video_id, episode_id, podcast_id, link_id FROM cand ORDER BY youtube_video_id, observed_at, obs_id) c
     WHERE i.youtube_video_id = c.youtube_video_id
       AND i.attributed_episode_id IS NULL AND i.attributed_podcast_id IS NULL AND i.attributed_link_id IS NULL
    RETURNING i.youtube_video_id
  ), lg AS (
    INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
    SELECT c.youtube_video_id, c.milestone_hours, 'already_same', c.episode_id, c.podcast_id, c.link_id, c.milestone_id, c.view_count, c.observed_at,
           jsonb_build_object('backfill', 'inventory_attribution_v1', 'filled', 'attributed_episode_id, attributed_podcast_id, attributed_link_id',
                              'reason', 'the earlier already_same branch skipped the inventory finalisation')
      FROM cand c JOIN upd u ON u.youtube_video_id = c.youtube_video_id
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM lg), (SELECT count(*) FROM upd) INTO n_obs, n_vid;
  SELECT count(*) INTO n_left FROM trendradar_video_observations o JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id
   WHERE o.status = 'valid' AND o.promotion_state = 'already_same' AND i.attributed_episode_id IS NULL;
  RETURN jsonb_build_object('observations', n_obs, 'videos', n_vid, 'already_same_still_unattributed', n_left);
END $function$;
REVOKE ALL ON FUNCTION public.trendradar_backfill_same_attribution_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_backfill_same_attribution_v1() TO service_role;

