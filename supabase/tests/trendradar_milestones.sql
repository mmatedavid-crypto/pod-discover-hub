-- TrendRadar milestone ledger checks (run with supabase--run_sql; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ..." — any other error names the failing check.
DO $t$
DECLARE
  T timestamptz := now(); pod uuid; ch text; ap_before jsonb; ctl_before jsonb; cron_before text;
  eA uuid; eA2 uuid; mid bigint; res jsonb; n int; r record; i int;
  vA text := 'tst_A_24h00'; vB text := 'tst_B_25h00'; vC text := 'tst_C_late0'; vD text := 'tst_D_gone0'; vF text := 'tst_F_gone1';
  vG text := 'tst_G_late2'; vH text := 'tst_H_seed0'; vI text := 'tst_I_seedx'; vJ text := 'tst_J_old00'; vK text := 'tst_K_fut00';
  vN text := 'tst_N_inval'; vX1 text := 'tst_X_cand0'; vX2 text := 'tst_X_chan0'; vX3 text := 'tst_X_futur'; vX4 text := 'tst_X_nopub';
BEGIN
  SELECT value INTO ap_before FROM app_settings WHERE key = 'trendradar_analytics_approval';
  SELECT value INTO ctl_before FROM app_settings WHERE key = 'trendradar_collector_controls';
  SELECT string_agg(jobid || ':' || schedule || ':' || active || ':' || md5(command), ',' ORDER BY jobid) INTO cron_before FROM cron.job;
  SELECT id, youtube_channel_id INTO pod, ch FROM podcasts
   WHERE language_decision = 'accept_hungarian' AND language ILIKE 'hu%' AND youtube_channel_id IS NOT NULL ORDER BY id LIMIT 1;
  UPDATE app_settings SET value = value - 'lease_until' WHERE key = 'trendradar_collector_state';

  -- fixtures: one episode + confirmed link per test video
  CREATE TEMP TABLE tfix(v text, pub timestamptz, st text, chn text) ON COMMIT DROP;
  INSERT INTO tfix VALUES
    (vA, T - interval '24 hours', 'confirmed', ch),                 -- checkpoint is exactly now
    (vB, T - interval '25 hours', 'confirmed', ch),                 -- last accepted instant is exactly now
    (vC, T - interval '25 hours 1 second', 'confirmed', ch),        -- one second too late
    (vD, T - interval '24 hours 10 minutes', 'confirmed', ch),      -- the API never returns it
    (vF, T - interval '24 hours 10 minutes', 'confirmed', ch),      -- earlier checkpoint was already unavailable
    (vG, T - interval '2 days', 'confirmed', ch),                   -- paired late: D1 gone
    (vH, T - interval '24 hours 20 minutes', 'confirmed', ch),      -- old observation inside the window
    (vI, T - interval '26 hours', 'confirmed', ch),                 -- old observation after the window
    (vJ, T - interval '32 days', 'confirmed', ch),                  -- measurement older than retention
    (vK, T - interval '23 hours', 'confirmed', ch),                 -- not due yet
    (vN, T - interval '24 hours 5 minutes', 'confirmed', ch),       -- unusable count
    (vX1, T - interval '24 hours', 'candidate', ch), (vX2, T - interval '24 hours', 'confirmed', 'UC_other_channel'),
    (vX3, T + interval '2 hours', 'confirmed', ch), (vX4, NULL, 'confirmed', ch);
  FOR r IN SELECT * FROM tfix LOOP
    INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'TR teszt ' || r.v, 'tr-test-' || gen_random_uuid(), T - interval '3 days') RETURNING id INTO eA;
    INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
      VALUES (eA, pod, r.v, r.chn, 'Videó ' || r.v, r.pub, 3600, r.st, T - interval '1 hour');
  END LOOP;
  -- a second, later link to the same video (dedup must keep the first)
  SELECT episode_id INTO eA FROM episode_youtube_links WHERE youtube_video_id = vA;
  INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'TR teszt dup', 'tr-test-' || gen_random_uuid(), T) RETURNING id INTO eA2;
  INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_published_at, status, created_at)
    VALUES (eA2, pod, vA, ch, T - interval '24 hours', 'confirmed', T);

  -- 1) eligibility + dedup
  ASSERT (SELECT count(*) = 1 AND min(episode_id::text) = eA::text FROM trendradar_milestone_eligible_v1 WHERE youtube_video_id = vA), 'T1 dedup keeps first link';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestone_eligible_v1 WHERE youtube_video_id IN (vX1, vX2, vX3, vX4)), 'T1 unconfirmed / other channel / future / no publish time excluded';

  -- 2) exact seed from an existing raw observation (original time + count), nothing outside the window
  INSERT INTO trendradar_youtube_view_snapshots (youtube_video_id, episode_id, podcast_id, observed_on, observed_at, view_count)
    SELECT v, eA, pod, ((T - interval '10 minutes') AT TIME ZONE 'UTC')::date, T - interval '10 minutes', 777 FROM unnest(ARRAY[vH, vI]) v;
  PERFORM trendradar_milestone_seed_from_snapshots_v1();
  ASSERT (SELECT status = 'valid' AND view_count = 777 AND observed_at = T - interval '10 minutes' AND provenance = 'seed_daily_snapshot_v1'
          FROM trendradar_milestones WHERE youtube_video_id = vH AND milestone_hours = 24), 'T2 seed inside window';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id = vI AND status = 'valid'), 'T2 no seed after window';
  ASSERT trendradar_milestone_seed_from_snapshots_v1() = 0, 'T2 seed repeat is a no-op';

  -- 3) enrolment: only still-reachable checkpoints; late pairing never gets an old checkpoint
  PERFORM trendradar_milestone_enroll_v1();
  ASSERT (SELECT due_at = T AND status = 'pending' FROM trendradar_milestones WHERE youtube_video_id = vA AND milestone_hours = 24), 'T3 due = publication + 24h exactly';
  ASSERT (SELECT array_agg(milestone_hours ORDER BY milestone_hours) = ARRAY[24,72,168,720] FROM trendradar_milestones WHERE youtube_video_id = vA), 'T3 four active checkpoints';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id = vC AND milestone_hours = 24), 'T3 window closed 1s ago: not scheduled';
  ASSERT (SELECT array_agg(milestone_hours ORDER BY milestone_hours) = ARRAY[72,168,720] FROM trendradar_milestones WHERE youtube_video_id = vG), 'T3 late link: no D1 job';
  ASSERT (SELECT count(*) FROM trendradar_milestones WHERE youtube_video_id IN (vX1, vX2, vX3, vX4)) = 0, 'T3 ineligible never enrolled';
  ASSERT (SELECT (trendradar_milestone_enroll_v1()->>'enrolled')::int) = 0, 'T3 enrol repeat is a no-op';

  -- 4) claim: due-now only, earliest deadline first, one run at a time
  CREATE TEMP TABLE tclaim ON COMMIT DROP AS SELECT * FROM trendradar_milestone_claim_v1(1500, 300);
  ASSERT (SELECT count(*) FROM tclaim WHERE youtube_video_id IN (vA, vB, vD, vF, vN)) = 5, 'T4 due rows claimed';
  ASSERT NOT EXISTS (SELECT 1 FROM tclaim WHERE youtube_video_id IN (vK, vG, vC, vH) OR milestone_hours <> 24 AND youtube_video_id LIKE 'tst_%'), 'T4 nothing outside its window';
  ASSERT (SELECT count(*) FROM trendradar_milestone_claim_v1(1500, 300)) = 0, 'T4 second run blocked by the lease';
  ASSERT (SELECT bool_and(claimed_until > T) FROM trendradar_milestones WHERE youtube_video_id IN (vA, vB)), 'T4 claim marks rows';
  -- a blocked run gets no lease and cannot release the running one's lease or claims
  ASSERT (trendradar_milestone_claim_v2(1500, 300)->>'acquired') = 'false', 'T4 blocked run is told so';
  res := trendradar_milestone_finish_run_v1('{"api_calls": 0, "last_error": ""}'::jsonb);
  ASSERT res->>'released' = 'false' AND res->>'lease_until' IS NOT NULL, 'T4 finish without the run token releases nothing';
  res := trendradar_milestone_finish_run_v1('{"api_calls": 0, "run_token": "someone-else"}'::jsonb);
  ASSERT res->>'released' = 'false' AND (SELECT bool_and(claimed_until > T) FROM trendradar_milestones WHERE youtube_video_id IN (vA, vB)), 'T4 foreign token keeps lease and claims';

  -- 5) recording: boundaries inclusive, real zero kept, repeat/overwrite impossible
  SELECT id INTO mid FROM trendradar_milestones WHERE youtube_video_id = vA AND milestone_hours = 24;
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vA, 'r', 'ok', 'n', 0, 'o', T)));
  ASSERT (res->>'valid')::int = 1 AND (SELECT status = 'valid' AND view_count = 0 AND observed_at = T AND provenance = 'youtube_batch_get_stats_v1'
          FROM trendradar_milestones WHERE id = mid), 'T5 exact 24h boundary + genuine zero: ' || res::text;
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vA, 'r', 'ok', 'n', 999, 'o', T)));
  ASSERT (res->>'skipped')::int = 1 AND (SELECT view_count = 0 FROM trendradar_milestones WHERE id = mid), 'T5 repeat does not overwrite';
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vA, 'r', 'missing', 'o', T)));
  ASSERT (SELECT status = 'valid' AND view_count = 0 FROM trendradar_milestones WHERE id = mid), 'T5 later missing answer does not erase';
  BEGIN UPDATE trendradar_milestones SET view_count = 5 WHERE id = mid; RAISE EXCEPTION 'T5 direct overwrite was allowed';
  EXCEPTION WHEN others THEN IF SQLERRM <> 'trendradar_milestone_immutable' THEN RAISE; END IF; END;
  ASSERT (SELECT view_count = 0 AND observed_at = T FROM trendradar_youtube_view_snapshots WHERE youtube_video_id = vA AND observed_on = (T AT TIME ZONE 'UTC')::date), 'T5 compatibility raw row';

  SELECT id INTO mid FROM trendradar_milestones WHERE youtube_video_id = vB AND milestone_hours = 24;
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vB, 'r', 'ok', 'n', '12345', 'o', T)));
  ASSERT (SELECT status = 'valid' AND view_count = 12345 AND observed_at = due_at + interval '60 minutes' FROM trendradar_milestones WHERE id = mid), 'T5 due+60min inclusive';
  -- one second past the cutoff can never be stored as a measurement
  BEGIN
    INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at, status, view_count, observed_at)
      VALUES ('tst_Z_cutoff', 24, eA, pod, ch, T - interval '26 hours', T - interval '2 hours', 'valid', 1, T - interval '1 hour' + interval '1 second');
    RAISE EXCEPTION 'T5 late observation was storable';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- an observation time that is not "now" (backdated) is refused
  SELECT id INTO mid FROM trendradar_milestones WHERE youtube_video_id = vN AND milestone_hours = 24;
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vN, 'r', 'ok', 'n', 50, 'o', T - interval '4 minutes')));
  ASSERT (res->>'skipped')::int = 1 AND (SELECT status = 'pending' AND view_count IS NULL AND attempts = 0 FROM trendradar_milestones WHERE id = mid), 'T5 backdated observation refused';

  -- 6) unusable count / missing: never a number, bounded retries
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vN, 'r', 'ok', 'n', '-5', 'o', T)));
  ASSERT (res->>'retry')::int = 1 AND (SELECT status = 'pending' AND view_count IS NULL AND attempts = 1 AND last_reason = 'invalid' FROM trendradar_milestones WHERE id = mid), 'T6 malformed count';
  SELECT id INTO mid FROM trendradar_milestones WHERE youtube_video_id = vD AND milestone_hours = 24;
  FOR i IN 1..5 LOOP
    res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vD, 'r', 'missing', 'o', T)));
    ASSERT (SELECT view_count IS NULL AND attempts = i AND status = CASE WHEN i < 5 THEN 'pending' ELSE 'unavailable' END FROM trendradar_milestones WHERE id = mid), 'T6 missing attempt ' || i;
  END LOOP;
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vD, 'r', 'ok', 'n', 9, 'o', T)));
  ASSERT (res->>'skipped')::int = 1 AND (SELECT status = 'unavailable' AND view_count IS NULL FROM trendradar_milestones WHERE id = mid), 'T6 closed row stays closed';
  -- a video already unavailable at an earlier checkpoint gets a single attempt
  INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at, status, last_reason)
    SELECT vF, 1, episode_id, pod, ch, published_at, published_at + interval '1 hour', 'unavailable', 'missing' FROM trendradar_milestones WHERE youtube_video_id = vF AND milestone_hours = 24;
  SELECT id INTO mid FROM trendradar_milestones WHERE youtube_video_id = vF AND milestone_hours = 24;
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', vF, 'r', 'missing', 'o', T)));
  ASSERT (res->>'closed')::int = 1 AND (SELECT status = 'unavailable' AND attempts = 1 FROM trendradar_milestones WHERE id = mid), 'T6 one attempt after earlier unavailable';

  -- 7) finishing the run releases lease and claims; counter grows by the calls only
  SELECT COALESCE((value->'quota'->>'units')::int, 0) INTO n FROM app_settings WHERE key = 'trendradar_collector_state' AND value->'quota'->>'day' = (T AT TIME ZONE 'UTC')::date::text;
  res := trendradar_milestone_finish_run_v1(jsonb_build_object('api_calls', 1, 'last_error', '', 'run_token', (SELECT value->>'lease_token' FROM app_settings WHERE key = 'trendradar_collector_state')));
  ASSERT res->>'released' = 'true' AND res->>'lease_until' IS NULL AND res->>'lease_token' IS NULL AND res->>'mode' = 'milestones' AND (res->'quota'->>'units')::int = COALESCE(n, 0) + 1, 'T7 finish state: ' || res::text;
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE status = 'pending' AND claimed_until IS NOT NULL), 'T7 claims released';

  -- 8) a window that passed without a measurement is closed as missed, never filled later
  INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at)
    VALUES ('tst_M_missed', 24, eA, pod, ch, T - interval '25 hours 1 minute', T - interval '61 minutes') RETURNING id INTO mid;
  PERFORM trendradar_milestone_enroll_v1();
  ASSERT (SELECT status = 'missed' AND last_reason = 'not_measured_in_window' FROM trendradar_milestones WHERE id = mid), 'T8 swept to missed';
  res := trendradar_milestone_record_v1(jsonb_build_array(jsonb_build_object('id', mid, 'v', 'tst_M_missed', 'r', 'ok', 'n', 100, 'o', T)));
  ASSERT (SELECT status = 'missed' AND view_count IS NULL FROM trendradar_milestones WHERE id = mid), 'T8 missed is never filled with a later count';

  -- 9) private wide view: one row per video, statuses, optional horizons
  ASSERT (SELECT count(*) FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vA) = 1, 'T9 one row per video';
  SELECT * INTO r FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vA;
  ASSERT r.d1_views = 0 AND r.d1_status = 'valid' AND r.d1_observed_at = T AND r.d3_status = 'pending' AND r.d3_views IS NULL
     AND r.d60_status = 'not_scheduled' AND r.d90_status = 'not_scheduled' AND r.d120_status = 'not_scheduled' AND r.d60_views IS NULL
     AND r.youtube_channel_id = ch AND r.video_url = 'https://www.youtube.com/watch?v=' || vA AND r.duration_seconds = 3600
     AND r.published_at_utc = ((T - interval '24 hours') AT TIME ZONE 'UTC') AND r.milestones ? '2880' AND r.milestones->'24'->>'status' = 'valid', 'T9 wide row A';
  ASSERT (SELECT d1_status = 'missed' AND d1_views IS NULL AND d3_status = 'pending' FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vG), 'T9 late link shows D1 missed';
  ASSERT (SELECT d1_status = 'missed' AND d1_views IS NULL FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vC), 'T9 1s late shows missed';
  ASSERT (SELECT d1_status = 'unavailable' AND d1_views IS NULL FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vD), 'T9 unavailable has no number';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE milestone_hours IN (1440, 2160, 2880)), 'T9 optional horizons not scheduled by default';
  ASSERT EXISTS (SELECT 1 FROM trendradar_milestone_channels_v1 WHERE podcast_id = pod AND confirmed_video_rows >= 11 AND valid_measurements >= 3), 'T9 channel summary';
  ASSERT (SELECT count(*) FROM trendradar_milestone_channels_v1) = (SELECT count(*) FROM podcasts WHERE language_decision = 'accept_hungarian' AND language ILIKE 'hu%' AND youtube_channel_id IS NOT NULL), 'T9 channel list covers shows without videos';
  -- switching a horizon on / adding a new one needs no schema change
  UPDATE app_settings SET value = value || '{"active_hours": [24,72,168,720,1440], "display_hours": [24,72,168,720,1440,2160,2880,4320]}'::jsonb WHERE key = 'trendradar_milestone_controls';
  PERFORM trendradar_milestone_enroll_v1();
  ASSERT (SELECT status = 'pending' AND due_at = published_at + interval '1440 hours' FROM trendradar_milestones WHERE youtube_video_id = vA AND milestone_hours = 1440), 'T9 D60 schedulable by config';
  ASSERT (SELECT d60_status = 'pending' AND milestones->'4320'->>'status' = 'not_scheduled' FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vA), 'T9 extra horizon via config';
  UPDATE app_settings SET value = value || '{"grace_minutes": 600}'::jsonb WHERE key = 'trendradar_milestone_controls';
  ASSERT trendradar_milestone_grace_v1() = interval '60 minutes', 'T9 grace can never exceed 60 minutes';

  -- 10) retention: kept by default; with an explicit owner limit hidden on read, cleared by cleanup, metadata kept
  INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at, status, view_count, observed_at, provenance)
    VALUES (vJ, 24, eA, pod, ch, T - interval '32 days', T - interval '31 days', 'valid', 5000, T - interval '31 days' + interval '5 minutes', 'youtube_batch_get_stats_v1') RETURNING id INTO mid;
  ASSERT trendradar_retention_days_v1() = 36500, 'T10 owner default: nothing is deleted by age';
  ASSERT (SELECT d1_status = 'valid' AND d1_views = 5000 FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vJ), 'T10 old value stays readable by default';
  PERFORM trendradar_cleanup_v1();
  ASSERT (SELECT status = 'valid' AND view_count = 5000 FROM trendradar_milestones WHERE id = mid), 'T10 default cleanup deletes nothing';
  -- only an explicit owner retention setting deletes
  INSERT INTO app_settings (key, value) VALUES ('trendradar_retention_policy', '{"delete_after_days": 30}'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
  ASSERT trendradar_retention_days_v1() = 30, 'T10 explicit retention honoured';
  ASSERT (SELECT d1_status = 'expired' AND d1_views IS NULL AND milestones->'24'->>'views' IS NULL FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vJ), 'T10 strict read filter before cleanup';
  PERFORM trendradar_cleanup_v1();
  ASSERT (SELECT status = 'expired' AND view_count IS NULL AND observed_at = T - interval '31 days' + interval '5 minutes' FROM trendradar_milestones WHERE id = mid), 'T10 cleanup clears the number, keeps status/time';
  ASSERT (SELECT status = 'valid' AND view_count = 12345 FROM trendradar_milestones WHERE youtube_video_id = vB AND milestone_hours = 24), 'T10 recent values untouched';
  BEGIN UPDATE trendradar_milestones SET status = 'valid', view_count = 5000 WHERE id = mid; RAISE EXCEPTION 'T10 expired value could be restored';
  EXCEPTION WHEN others THEN IF SQLERRM <> 'trendradar_milestone_immutable' THEN RAISE; END IF; END;

  -- 11) publication time corrected: pending follows, captured value is not presented as that checkpoint
  UPDATE episode_youtube_links SET youtube_published_at = T - interval '22 hours' WHERE youtube_video_id = vK;
  UPDATE episode_youtube_links SET youtube_published_at = T - interval '30 hours' WHERE youtube_video_id = vA;
  PERFORM trendradar_milestone_enroll_v1();
  ASSERT (SELECT due_at = T + interval '2 hours' AND status = 'pending' AND last_reason = 'publication_time_corrected' FROM trendradar_milestones WHERE youtube_video_id = vK AND milestone_hours = 24), 'T11 pending follows the correction';
  ASSERT (SELECT status = 'valid' AND view_count = 0 AND due_at = T FROM trendradar_milestones WHERE youtube_video_id = vA AND milestone_hours = 24), 'T11 captured row unchanged';
  ASSERT (SELECT d1_status = 'superseded_publication_time' AND d1_views IS NULL FROM trendradar_milestone_wide_v1 WHERE youtube_video_id = vA), 'T11 not shown as D1 any more';

  -- 12) access: backend only; approval, collector caps and schedules untouched by all of the above
  FOR r IN SELECT c.oid, c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname LIKE 'trendradar_milestone%' AND c.relkind IN ('r', 'v') LOOP
    ASSERT NOT has_table_privilege('anon', r.oid, 'SELECT') AND NOT has_table_privilege('authenticated', r.oid, 'SELECT')
       AND NOT has_table_privilege('anon', r.oid, 'INSERT') AND has_table_privilege('service_role', r.oid, 'SELECT'), 'T12 table/view access ' || r.relname;
  END LOOP;
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'trendradar_milestone%' OR p.proname IN ('trendradar_cleanup_v1', 'trendradar_retention_days_v1')) LOOP
    ASSERT NOT has_function_privilege('anon', r.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', r.oid, 'EXECUTE'), 'T12 function access ' || r.proname;
  END LOOP;
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.trendradar_milestones'::regclass) AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'trendradar_milestones'), 'T12 row security on, no policy';
  ASSERT (SELECT value FROM app_settings WHERE key = 'trendradar_analytics_approval') = ap_before, 'T12 approval setting untouched';
  ASSERT (SELECT value FROM app_settings WHERE key = 'trendradar_collector_controls') = ctl_before, 'T12 collector caps untouched';
  ASSERT (SELECT string_agg(jobid || ':' || schedule || ':' || active || ':' || md5(command), ',' ORDER BY jobid) FROM cron.job) = cron_before, 'T12 schedules untouched';

  RAISE EXCEPTION 'ALL_PASS trendradar milestone ledger checks (rolled back)';
END $t$;
