-- TrendRadar close-out regressions (run through the migration tool with this file as source; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ..." — any other error names the failing check. No fixture survives.
--   A) retry after an audited clock correction with an unchanged link (original count and time kept, no endless retry)
--   B) idempotent inventory-attribution repair for provably identical "already_same" values only
DO $t$
DECLARE
  T timestamptz := now(); pod uuid; ch text; res jsonb; ep uuid; epU uuid; epV uuid; epO uuid; lnk uuid; mid bigint; r record; obs_before text; obs_after text;
  A timestamptz := now() - interval '24 hours 10 minutes';  -- the clock the private value was measured on
  B timestamptz := now() - interval '24 hours 5 minutes';   -- the confirmed link's clock (the value's time is inside both windows)
  vU text := 'tstCO_rty01'; vV text := 'tstCO_sam01'; vW text := 'tstCO_cnt01'; vX text := 'tstCO_own01'; vY text := 'tstCO_par01'; vZ text := 'tstCO_bad01';
BEGIN
  SELECT md5(string_agg(id || ':' || view_count || ':' || observed_at, ',' ORDER BY id)) INTO obs_before FROM trendradar_video_observations WHERE status = 'valid';
  SELECT p.id, p.youtube_channel_id INTO pod, ch FROM podcasts p JOIN trendradar_channel_watch w ON w.youtube_channel_id = p.youtube_channel_id AND w.active
   WHERE p.language_decision = 'accept_hungarian' AND p.language ILIKE 'hu%' AND p.youtube_pairing_status = 'paired' ORDER BY p.id LIMIT 1;
  ASSERT pod IS NOT NULL, 'fixture: a watched Hungarian show';

  PERFORM trendradar_inventory_ingest_v1(ch, 'feed', (SELECT jsonb_agg(jsonb_build_object('v', v)) FROM unnest(ARRAY[vU, vV, vW, vX, vY, vZ]) v));
  UPDATE trendradar_video_inventory SET verify_next_at = T + interval '2 days' WHERE youtube_video_id NOT LIKE 'tstCO_%';
  PERFORM count(*) FROM trendradar_verify_claim_v1(500);
  PERFORM trendradar_verify_apply_v1(jsonb_build_array(
    jsonb_build_object('v', vU, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', A),
    jsonb_build_object('v', vZ, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', A),
    jsonb_build_object('v', vV, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', B),
    jsonb_build_object('v', vW, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', B),
    jsonb_build_object('v', vX, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', B),
    jsonb_build_object('v', vY, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', B)));
  ASSERT (SELECT count(*) = 6 AND bool_and(status = 'pending') FROM trendradar_video_observations WHERE youtube_video_id LIKE 'tstCO_%' AND milestone_hours = 24), 'fixture: six open D1 checkpoints';
  -- the private values (as the collector stores them): real time T, inside the window of clock A and of clock B
  UPDATE trendradar_video_observations SET status = 'valid', view_count = CASE youtube_video_id WHEN vU THEN 4321 WHEN vZ THEN 55 ELSE 321 END, observed_at = T, provenance = 'youtube_batch_get_stats_v1'
   WHERE youtube_video_id LIKE 'tstCO_%' AND milestone_hours = 24;

  -- A) link on clock B, private value measured on clock A -------------------------------------------------------------
  FOR r IN SELECT * FROM (VALUES (vU, B), (vZ, T - interval '30 hours')) AS x(v, pub) LOOP
    INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'CO teszt ' || r.v, 'co-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO ep;
    INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
      VALUES (ep, pod, r.v, ch, 'Videó ' || r.v, r.pub, 3600, 'confirmed', T - interval '10 minutes');
  END LOOP;
  SELECT episode_id INTO epU FROM episode_youtube_links WHERE youtube_video_id = vU;
  PERFORM trendradar_video_obs_promote_v1(500);
  ASSERT (SELECT promotion_state = 'window_mismatch' AND promoted_link_published_at = B FROM trendradar_video_observations WHERE youtube_video_id = vU AND milestone_hours = 24)
     AND NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id = vU AND status = 'valid'), 'A1 first pass: clocks differ, nothing attached';
  PERFORM trendradar_video_obs_promote_v1(500);
  ASSERT (SELECT count(*) FROM trendradar_attribution_log WHERE youtube_video_id IN (vU, vZ) AND action = 'window_mismatch') = 2, 'A2 an unchanged mismatch is not retried or logged again';
  -- the video's own clock is corrected A -> B through the audited metadata path; the link is not touched
  UPDATE trendradar_video_inventory SET recheck_needed = true WHERE youtube_video_id IN (vU, vZ);
  res := trendradar_verify_apply_v1(jsonb_build_array(
    jsonb_build_object('v', vU, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', B),
    jsonb_build_object('v', vZ, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', B)));
  ASSERT (res->>'clock_revised')::int = 2, 'A3 clocks revised ' || res::text;
  ASSERT (SELECT published_at = B AND clock_revision = 1 FROM trendradar_video_inventory WHERE youtube_video_id = vU)
     AND (SELECT old_published_at = A AND new_published_at = B FROM trendradar_clock_revisions WHERE youtube_video_id = vU AND revision = 1), 'A3 the revision is audited';
  ASSERT (SELECT youtube_published_at = B FROM episode_youtube_links WHERE youtube_video_id = vU), 'A3 the link is unchanged';
  ASSERT (SELECT status = 'valid' AND view_count = 4321 AND observed_at = T AND published_at = A AND promotion_state = 'window_mismatch' FROM trendradar_video_observations WHERE youtube_video_id = vU AND milestone_hours = 24), 'A3 the stored value is untouched';
  res := trendradar_video_obs_promote_v1(500);
  ASSERT (SELECT count(*) = 1 AND bool_and(status = 'valid' AND view_count = 4321 AND observed_at = T AND episode_id = epU AND podcast_id = pod AND published_at = B
            AND provenance = 'video_first_v1+youtube_batch_get_stats_v1') FROM trendradar_milestones WHERE youtube_video_id = vU AND milestone_hours = 24), 'A4 attached with the original count and time ' || res::text;
  ASSERT (SELECT promotion_state = 'promoted' AND view_count = 4321 AND observed_at = T AND published_at = A FROM trendradar_video_observations WHERE youtube_video_id = vU AND milestone_hours = 24)
     AND (SELECT attributed_episode_id = epU FROM trendradar_video_inventory WHERE youtube_video_id = vU)
     AND (SELECT count(*) = 1 AND bool_and(view_count = 4321 AND observed_at = T) FROM trendradar_youtube_view_snapshots WHERE youtube_video_id = vU), 'A4 state, inventory and daily row carry the same fact';
  -- vZ: the video's clock is now B as well, but its link sits on another clock: still a mismatch, still not retried
  ASSERT (SELECT promotion_state = 'window_mismatch' FROM trendradar_video_observations WHERE youtube_video_id = vZ AND milestone_hours = 24)
     AND NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id = vZ AND status = 'valid'), 'A5 a still wrong clock stays unattached';
  PERFORM trendradar_video_obs_promote_v1(500);
  ASSERT (SELECT count(*) FROM trendradar_attribution_log WHERE youtube_video_id = vU AND action = 'promoted') = 1
     AND (SELECT count(*) FROM trendradar_attribution_log WHERE youtube_video_id IN (vU, vZ) AND action = 'window_mismatch') = 2
     AND (SELECT count(*) FROM trendradar_milestones WHERE youtube_video_id = vU) = 1 AND (SELECT count(*) FROM trendradar_youtube_view_snapshots WHERE youtube_video_id = vU) = 1, 'A6 third pass is a no-op';

  -- B) the state the old branch left behind: same value already in the episode ledger, inventory attribution empty ---------
  INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'CO teszt más', 'co-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO epO;
  FOR r IN SELECT * FROM (VALUES (vV, 321, false), (vW, 999, false), (vX, 321, true), (vY, 321, false)) AS x(v, n, other_owner) LOOP
    INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'CO teszt ' || r.v, 'co-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO ep;
    INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
      VALUES (ep, pod, r.v, ch, 'Videó ' || r.v, B, 3600, 'confirmed', T - interval '10 minutes');
    INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at, status, view_count, observed_at, provenance)
      VALUES (r.v, 24, CASE WHEN r.other_owner THEN epO ELSE ep END, pod, ch, B, B + interval '24 hours', 'valid', r.n, T, 'youtube_batch_get_stats_v1') RETURNING id INTO mid;
    UPDATE trendradar_video_observations SET promotion_state = 'already_same', promoted_at = T, promoted_milestone_id = mid, promoted_link_published_at = B
     WHERE youtube_video_id = r.v AND milestone_hours = 24;
  END LOOP;
  SELECT episode_id, id INTO epV, lnk FROM episode_youtube_links WHERE youtube_video_id = vV;
  UPDATE trendradar_video_inventory SET attributed_podcast_id = pod WHERE youtube_video_id = vY;  -- a partly filled row is left alone
  ASSERT (SELECT count(*) = 4 AND bool_and(attributed_episode_id IS NULL) FROM trendradar_video_inventory WHERE youtube_video_id IN (vV, vW, vX, vY)), 'B fixture: attribution missing';
  res := trendradar_backfill_same_attribution_v1();
  ASSERT (res->>'videos')::int >= 1 AND (res->>'observations')::int >= 1, 'B1 repaired ' || res::text;
  ASSERT (SELECT attributed_episode_id = epV AND attributed_podcast_id = pod AND attributed_link_id = lnk AND attributed_at IS NOT NULL FROM trendradar_video_inventory WHERE youtube_video_id = vV), 'B1 the identical value gets its inventory attribution';
  ASSERT (SELECT count(*) = 1 AND bool_and(detail->>'backfill' = 'inventory_attribution_v1' AND view_count = 321 AND observed_at = T AND episode_id = epV)
            FROM trendradar_attribution_log WHERE youtube_video_id = vV), 'B1 audited once';
  ASSERT (SELECT bool_and(attributed_episode_id IS NULL AND attributed_link_id IS NULL) FROM trendradar_video_inventory WHERE youtube_video_id IN (vW, vX, vY))
     AND NOT EXISTS (SELECT 1 FROM trendradar_attribution_log WHERE youtube_video_id IN (vW, vX, vY)), 'B2 a differing count, another owner or a partly filled row is not touched';
  ASSERT (SELECT view_count = 321 AND observed_at = T AND status = 'valid' AND episode_id = epV FROM trendradar_milestones WHERE youtube_video_id = vV)
     AND (SELECT view_count = 321 AND observed_at = T AND promotion_state = 'already_same' FROM trendradar_video_observations WHERE youtube_video_id = vV AND milestone_hours = 24)
     AND NOT EXISTS (SELECT 1 FROM trendradar_youtube_view_snapshots WHERE youtube_video_id IN (vV, vW, vX, vY)), 'B3 counts, times, checkpoints and daily rows unchanged';
  res := trendradar_backfill_same_attribution_v1();
  ASSERT (res->>'videos')::int = 0 AND (res->>'observations')::int = 0 AND (SELECT count(*) FROM trendradar_attribution_log WHERE youtube_video_id = vV) = 1, 'B4 second run is a no-op ' || res::text;

  SELECT md5(string_agg(id || ':' || view_count || ':' || observed_at, ',' ORDER BY id)) INTO obs_after FROM trendradar_video_observations WHERE status = 'valid' AND youtube_video_id NOT LIKE 'tstCO_%';
  ASSERT obs_before = obs_after, 'no real stored value or time changed';
  ASSERT NOT has_function_privilege('anon', 'public.trendradar_backfill_same_attribution_v1()', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.trendradar_backfill_same_attribution_v1()', 'EXECUTE'), 'closed to visitors';
  RAISE EXCEPTION 'ALL_PASS trendradar close-out: retry after audited clock correction (original count/time, no endless retry), identical-value attribution repair (strict, audited, idempotent)';
END $t$;
