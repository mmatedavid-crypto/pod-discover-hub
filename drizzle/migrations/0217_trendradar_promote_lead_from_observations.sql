-- Attribution leads from stored observations; per-video indexed link lookup; limit counts attachable candidates only.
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
       AND (o.promotion_state IS NULL OR (o.promotion_state = 'window_mismatch' AND o.promoted_link_published_at IS DISTINCT FROM e.published_at))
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
