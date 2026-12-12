-- TrendRadar video-first discovery checks (run with supabase--run_sql; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ..." — any other error names the failing check. No fixture survives.
DO $t$
DECLARE
  T timestamptz := now(); pod uuid; ch text; ch2 text; chF text := 'UCtstFAKE0000000000000AB'; res jsonb; n int; fs timestamptz; ep uuid; ep2 uuid; mid bigint;
  legacy_before text; legacy_after text; ap_before jsonb; ctl_before jsonb; cap int; r record; ok boolean;
  vA text := 'tstVF_upl01'; vB text := 'tstVF_old01'; vC text := 'tstVF_upc01'; vD text := 'tstVF_prv01'; vE text := 'tstVF_gon01'; vF text := 'tstVF_mis01';
  vG text := 'tstVF_due01'; vH text := 'tstVF_zer01'; vI text := 'tstVF_inv01'; vK text := 'tstVF_cnf01'; vL text := 'tstVF_win01'; vM text := 'tstVF_cnd01';
  vN text := 'tstVF_new01'; vO text := 'tstVF_anc01';
BEGIN
  SELECT value INTO ap_before FROM app_settings WHERE key = 'trendradar_analytics_approval';
  SELECT value INTO ctl_before FROM app_settings WHERE key = 'trendradar_collector_controls';
  SELECT md5(string_agg(id || ':' || status || ':' || COALESCE(view_count::text, '') || ':' || COALESCE(observed_at::text, ''), ',' ORDER BY id)) INTO legacy_before
    FROM trendradar_milestones WHERE status = 'valid';
  SELECT id, youtube_channel_id INTO pod, ch FROM podcasts
   WHERE language_decision = 'accept_hungarian' AND language ILIKE 'hu%' AND youtube_pairing_status = 'paired' AND youtube_channel_id IS NOT NULL ORDER BY id LIMIT 1;
  SELECT youtube_channel_id INTO ch2 FROM trendradar_channel_watch WHERE active AND youtube_channel_id <> ch ORDER BY youtube_channel_id LIMIT 1;

  -- 1) registry: exactly the trusted channels, one row each; an untrusted channel is switched off, never deleted
  ASSERT (SELECT count(*) FROM trendradar_channel_watch WHERE active) = (SELECT count(*) FROM trendradar_trusted_channels_v1()), 'T1 registry = trusted channels';
  ASSERT (SELECT count(*) = count(DISTINCT c) FROM trendradar_trusted_channels_v1()), 'T1 shared channels deduplicated';
  INSERT INTO trendradar_channel_watch (youtube_channel_id, topic_url) VALUES (chF, 'https://www.youtube.com/xml/feeds/videos.xml?channel_id=' || chF);
  res := trendradar_watch_reconcile_v1();
  ASSERT (res->>'added')::int = 0 AND (res->>'deactivated')::int = 1, 'T1 reconcile adds nothing twice and drops the untrusted channel';
  ASSERT (SELECT NOT active AND deactivated_at IS NOT NULL FROM trendradar_channel_watch WHERE youtube_channel_id = chF), 'T1 untrusted is inactive';
  UPDATE podcasts SET youtube_pairing_status = 'rejected' WHERE youtube_channel_id = ch2;
  PERFORM trendradar_watch_reconcile_v1();
  ASSERT (SELECT NOT active FROM trendradar_channel_watch WHERE youtube_channel_id = ch2), 'T1 a no longer paired channel leaves the watch';
  UPDATE podcasts SET youtube_pairing_status = 'paired' WHERE youtube_channel_id = ch2;
  PERFORM trendradar_watch_reconcile_v1();
  ASSERT (SELECT active AND reactivated_at IS NOT NULL FROM trendradar_channel_watch WHERE youtube_channel_id = ch2), 'T1 re-paired channel returns';

  -- 2) WebSub state machine: isolate one real channel transactionally from its live subscription.
  UPDATE trendradar_channel_watch SET sub_status='none',sub_requested_at=NULL,sub_verified_at=NULL,sub_verify_count=0,sub_accepted_at=NULL,
         sub_claimed_until=NULL,sub_attempts=0,sub_lease_expires_at=NULL,notif_count=0 WHERE youtube_channel_id=ch;
  UPDATE trendradar_channel_watch SET sub_verified_at=NULL WHERE youtube_channel_id=ch2;
  ASSERT NOT trendradar_websub_verify_v1(ch, 'subscribe', 432000), 'T2 no handshake without a request of ours';
  UPDATE trendradar_channel_watch SET sub_next_attempt_at = T + interval '10 days' WHERE youtube_channel_id <> ch;
  UPDATE trendradar_channel_watch SET sub_next_attempt_at = T - interval '1 minute' WHERE youtube_channel_id = ch;
  ASSERT (SELECT count(*) = 1 AND bool_and(NOT renewal) FROM trendradar_websub_claim_v1(300, 36)), 'T2 only the due channel is claimed';
  ASSERT (SELECT sub_status = 'pending' AND sub_requested_at = T AND sub_verified_at IS NULL AND sub_accepted_at IS NULL FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 requested, not verified';
  PERFORM trendradar_websub_request_result_v1(jsonb_build_array(jsonb_build_object('c', ch, 'ok', true, 'status', 202)));
  ASSERT (SELECT sub_status = 'pending' AND sub_accepted_at = T AND sub_http_status = 202 FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 hub accepted ≠ verified';
  ASSERT NOT trendradar_websub_verify_v1('UCunknown0000000000000AB', 'subscribe', 432000), 'T2 unknown channel refused';
  ASSERT NOT trendradar_websub_verify_v1(chF, 'subscribe', 432000), 'T2 inactive channel refused';
  ASSERT NOT trendradar_websub_verify_v1(ch, 'unsubscribe', NULL), 'T2 nobody may unsubscribe a watched channel';
  ASSERT trendradar_websub_verify_v1(ch, 'subscribe', 432000), 'T2 handshake accepted';
  ASSERT (SELECT sub_status = 'verified' AND sub_verified_at = T AND sub_lease_seconds = 432000 AND sub_lease_expires_at = T + interval '432000 seconds' AND sub_attempts = 0
          FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 verified with the hub''s lease';
  ASSERT (SELECT count(*) FROM trendradar_websub_claim_v1(300, 36)) = 0, 'T2 a fresh lease is not renewed';
  UPDATE trendradar_channel_watch SET sub_lease_expires_at = T + interval '10 hours', sub_next_attempt_at = T WHERE youtube_channel_id = ch;
  ASSERT (SELECT count(*) = 1 AND bool_and(renewal) FROM trendradar_websub_claim_v1(300, 36)), 'T2 renewal claimed before expiry';
  ASSERT (SELECT sub_status = 'verified' FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 stays verified while renewing';
  ASSERT trendradar_websub_verify_v1(ch, 'subscribe', 864000), 'T2 renewal handshake';
  ASSERT (SELECT sub_verify_count = 2 AND sub_lease_expires_at = T + interval '864000 seconds' FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 lease extended';
  UPDATE trendradar_channel_watch SET sub_lease_expires_at = T - interval '1 minute', sub_claimed_until = NULL WHERE youtube_channel_id = ch;
  ASSERT (SELECT count(*) = 1 AND bool_and(NOT renewal) FROM trendradar_websub_claim_v1(300, 36)), 'T2 lapsed lease is requested again';
  UPDATE trendradar_channel_watch SET sub_requested_at = T - interval '31 minutes', sub_claimed_until = NULL WHERE youtube_channel_id = ch;
  PERFORM trendradar_websub_claim_v1(300, 36);
  ASSERT (SELECT sub_status = 'failed' AND sub_last_error = 'hub_did_not_verify' AND sub_next_attempt_at > T FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 unconfirmed request fails with backoff';
  PERFORM trendradar_websub_request_result_v1(jsonb_build_array(jsonb_build_object('c', ch2, 'ok', false, 'status', 503, 'err', 'hub_http_503')));
  ASSERT (SELECT sub_last_error = 'hub_http_503' AND sub_next_attempt_at > T AND sub_verified_at IS NULL FROM trendradar_channel_watch WHERE youtube_channel_id = ch2), 'T2 hub refusal recorded with backoff';
  ASSERT trendradar_websub_verify_v1(ch2, 'denied', NULL), 'T2 denial accepted';
  ASSERT (SELECT sub_status = 'denied' FROM trendradar_channel_watch WHERE youtube_channel_id = ch2), 'T2 denial recorded';

  -- 3) sightings: duplicates and updates never move first_seen; identity is the (video, channel) pair
  res := trendradar_websub_notify_v1(ch, jsonb_build_array(jsonb_build_object('v', vN, 'p', T - interval '1 hour', 't', 'Első cím')));
  ASSERT (res->>'new')::int = 1 AND (SELECT notif_count = 1 AND last_notification_at = T FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T3 notification queued';
  UPDATE trendradar_video_inventory SET last_seen_at = T - interval '5 minutes' WHERE youtube_video_id = vN;
  SELECT first_seen_at INTO fs FROM trendradar_video_inventory WHERE youtube_video_id = vN;
  res := trendradar_inventory_ingest_v1(ch, 'feed', jsonb_build_array(jsonb_build_object('v', vN, 'p', T - interval '30 minutes', 'u', T, 't', 'Javított cím')));
  ASSERT (res->>'new')::int = 0 AND (res->>'seen')::int = 1, 'T3 repeat is a sighting, not a new video';
  ASSERT (SELECT first_seen_at = fs AND first_seen_source = 'websub' AND seen_count = 2 AND feed_published_at = T - interval '1 hour' AND feed_title = 'Javított cím' AND verify_state = 'queued'
          FROM trendradar_video_inventory WHERE youtube_video_id = vN), 'T3 first_seen and first publication hint unchanged';
  res := trendradar_inventory_ingest_v1(ch2, 'feed', jsonb_build_array(jsonb_build_object('v', vN), jsonb_build_object('v', 'bad id'), jsonb_build_object('v', 'tstVF_xxx99', 'p', T - interval '40 days')));
  ASSERT (res->>'ignored')::int = 2 AND (res->>'new')::int = 1, 'T3 same ID under another channel and a malformed ID are ignored';
  ASSERT (SELECT verify_state = 'queued' FROM trendradar_video_inventory WHERE youtube_video_id = 'tstVF_xxx99'), 'T3 an old feed hint still needs an official identity check';
  res := trendradar_inventory_ingest_v1(chF, 'feed', jsonb_build_array(jsonb_build_object('v', 'tstVF_yyy99')));
  ASSERT res->>'reason' = 'channel_not_watched' AND NOT EXISTS (SELECT 1 FROM trendradar_video_inventory WHERE youtube_video_id = 'tstVF_yyy99'), 'T3 unwatched channel queues nothing';
  PERFORM trendradar_inventory_ingest_v1(ch, 'websub', jsonb_build_array(jsonb_build_object('v', vN, 'd', true)));
  ASSERT (SELECT deleted_hint_at = T AND verify_state = 'queued' AND first_seen_at = fs FROM trendradar_video_inventory WHERE youtube_video_id = vN), 'T3 deletion notice is only a hint';
  BEGIN UPDATE trendradar_video_inventory SET first_seen_at = T + interval '1 hour' WHERE youtube_video_id = vN; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T3 first_seen cannot be rewritten';

  -- 4) fallback feed bookkeeping: isolate freshness counters from real checks.
  UPDATE trendradar_channel_watch SET feed_last_success_at=NULL,feed_fail_count=0,feed_claimed_until=NULL,uploads_reconcile_needed=false;
  UPDATE trendradar_channel_watch SET uploads_claimed_until=NULL,uploads_next_at=T,uploads_fail_count=0 WHERE youtube_channel_id=ch;
  UPDATE trendradar_channel_watch SET feed_next_check_at = T + interval '1 day';
  UPDATE trendradar_channel_watch SET feed_next_check_at = T - interval '1 minute' WHERE youtube_channel_id IN (ch, ch2);
  ASSERT (SELECT count(*) FROM trendradar_feed_claim_v1(400)) = 2, 'T4 due channels claimed';
  ASSERT (SELECT count(*) FROM trendradar_feed_claim_v1(400)) = 0, 'T4 due channels claimed once';
  res := trendradar_feed_result_v1(jsonb_build_array(
    jsonb_build_object('c', ch, 'ok', true, 'nm', false, 'status', 200, 'gap', true, 'items', jsonb_build_array(jsonb_build_object('v', vA, 'p', T - interval '23 hours 30 minutes'), jsonb_build_object('v', vN))),
    jsonb_build_object('c', ch2, 'ok', false, 'status', 500, 'err', 'feed_http_500')));
  ASSERT (res->>'ok')::int = 1 AND (res->>'failed')::int = 1 AND (res->>'new_videos')::int = 1, 'T4 result counts';
  ASSERT (SELECT feed_last_success_at = T AND feed_baselined AND uploads_reconcile_needed AND feed_claimed_until IS NULL AND feed_next_check_at > T AND feed_next_check_at <= T + interval '25 minutes'
          FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 next check lands inside the 30-minute target';
  ASSERT (SELECT feed_fail_count = 1 AND feed_last_success_at IS NULL AND feed_last_error = 'feed_http_500' AND feed_next_check_at >= T + interval '30 minutes' FROM trendradar_channel_watch WHERE youtube_channel_id = ch2), 'T4 failure backs off, no false freshness';
  PERFORM trendradar_feed_result_v1(jsonb_build_array(jsonb_build_object('c', ch2, 'ok', true, 'nm', true, 'status', 304)));
  ASSERT (SELECT feed_fail_count = 0 AND feed_last_success_at = T AND feed_last_status = 304 FROM trendradar_channel_watch WHERE youtube_channel_id = ch2), 'T4 304 is a successful check';
  ASSERT (SELECT count(*) FROM trendradar_uploads_claim_v1(3)) = 1, 'T4 feed gap claims one uploads reconciliation';
  ASSERT (SELECT uploads_reconcile_needed FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 gap survives an unfinished claim';
  PERFORM trendradar_uploads_result_v1(ch,false);
  ASSERT (SELECT uploads_reconcile_needed AND uploads_fail_count=1 AND uploads_next_at>T FROM trendradar_channel_watch WHERE youtube_channel_id=ch),'T4 failure retains gap with backoff';
  PERFORM trendradar_uploads_result_v1(ch,true);
  ASSERT (SELECT NOT uploads_reconcile_needed FROM trendradar_channel_watch WHERE youtube_channel_id=ch),'T4 only success clears the gap';

  ASSERT (SELECT max(buckets.bucket_count)<=220 FROM (SELECT count(*) bucket_count FROM trendradar_channel_watch WHERE active
     GROUP BY floor(extract(epoch from trendradar_feed_next_v1(youtube_channel_id,30))/300)) buckets), 'T4 fixed channel phases fit the 220-check budget per 5min';

  -- 5) identity check: real publication clock, upcoming/live/private/unavailable kept apart, late discovery marked missed
  PERFORM trendradar_inventory_ingest_v1(ch, 'feed', (SELECT jsonb_agg(jsonb_build_object('v', v)) FROM unnest(ARRAY[vB, vC, vD, vE, vF, vG, vH, vI, vK, vL, vM, vO]) v));
  UPDATE trendradar_video_inventory SET verify_next_at=T+interval '2 days' WHERE youtube_video_id NOT LIKE 'tstVF_%';
  ASSERT (SELECT count(*) FROM trendradar_verify_claim_v1(500) WHERE youtube_video_id LIKE 'tstVF_%') = 15, 'T5 queued videos claimed';
  res := trendradar_verify_apply_v1(jsonb_build_array(
    jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '23 hours 30 minutes', 'dur', 3600, 'title', 'Adás'),
    jsonb_build_object('v', vB, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '2 days', 'dur', 40),
    jsonb_build_object('v', vC, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'upcoming', 'pub', T - interval '1 day', 'sched', T + interval '2 hours'),
    jsonb_build_object('v', vD, 'found', true, 'ch', ch, 'privacy', 'private', 'lbc', 'none', 'pub', T - interval '1 hour'),
    jsonb_build_object('v', vE, 'found', false),
    jsonb_build_object('v', vF, 'found', true, 'ch', ch2, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '1 hour'),
    jsonb_build_object('v', vG, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 5 minutes'),
    jsonb_build_object('v', vH, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 10 minutes'),
    jsonb_build_object('v', vI, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 10 minutes'),
    jsonb_build_object('v', vK, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 10 minutes'),
    jsonb_build_object('v', vL, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 5 minutes'),
    jsonb_build_object('v', vM, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 5 minutes'),
    -- a finished stream: announced 3 days ago, really started 24h05m ago
    jsonb_build_object('v', vO, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '3 days', 'sched', T - interval '24 hours 6 minutes', 'start', T - interval '24 hours 5 minutes', 'end', T - interval '23 hours')));
  ASSERT (res->>'verified')::int = 9 AND (res->>'upcoming')::int = 1 AND (res->>'not_public')::int = 1 AND (res->>'unavailable')::int = 1 AND (res->>'channel_mismatch')::int = 1, 'T5 outcome counts ' || res::text;
  ASSERT (SELECT verify_state = 'verified' AND published_at = T - interval '23 hours 30 minutes' AND clock_source = 'snippet_published_at' AND video_kind = 'upload' AND content_class = 'pending'
          FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 upload verified, classification still pending';
  ASSERT (SELECT array_agg(milestone_hours || ':' || status ORDER BY milestone_hours) = ARRAY['24:pending','72:pending','168:pending','720:pending'] FROM trendradar_video_observations WHERE youtube_video_id = vA), 'T5 all checkpoints scheduled without an episode';
  ASSERT (SELECT due_at = T + interval '30 minutes' FROM trendradar_video_observations WHERE youtube_video_id = vA AND milestone_hours = 24), 'T5 D1 = publication + 24h exactly';
  ASSERT (SELECT array_agg(milestone_hours || ':' || status ORDER BY milestone_hours) = ARRAY['24:missed','72:pending','168:pending','720:pending'] AND max(last_reason) FILTER (WHERE milestone_hours = 24) = 'discovered_after_window'
          FROM trendradar_video_observations WHERE youtube_video_id = vB), 'T5 older discovery: D1 marked missed, later checkpoints scheduled, short video not dropped';
  ASSERT (SELECT verify_state = 'upcoming' AND published_at IS NULL AND video_kind = 'upcoming' AND scheduled_start_at = T + interval '2 hours' AND verify_next_at = T + interval '2 hours 5 minutes'
          FROM trendradar_video_inventory WHERE youtube_video_id = vC) AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE youtube_video_id = vC), 'T5 upcoming: no clock, no checkpoints, re-check at the start';
  ASSERT (SELECT verify_state = 'not_public' AND verify_next_at > T FROM trendradar_video_inventory WHERE youtube_video_id = vD) AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE youtube_video_id = vD), 'T5 private waits';
  ASSERT (SELECT verify_state = 'unavailable' AND verify_attempts = 1 AND verify_next_at = T + interval '15 minutes' FROM trendradar_video_inventory WHERE youtube_video_id = vE), 'T5 unavailable retried with backoff';
  ASSERT (SELECT verify_state = 'channel_mismatch' FROM trendradar_video_inventory WHERE youtube_video_id = vF) AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE youtube_video_id = vF), 'T5 a video of another channel is never measured';
  ASSERT (SELECT published_at = T - interval '24 hours 5 minutes' AND clock_source = 'live_actual_start' AND video_kind = 'live_archive_or_premiere' AND snippet_published_at = T - interval '3 days'
          FROM trendradar_video_inventory WHERE youtube_video_id = vO), 'T5 live/premiere: the real start is the clock, the announcement is not';
  -- the upcoming one goes live: the clock is its actual start
  UPDATE trendradar_video_inventory SET verify_next_at = T WHERE youtube_video_id = vC;
  PERFORM trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vC, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'live', 'pub', T - interval '1 day', 'sched', T - interval '10 minutes', 'start', T - interval '9 minutes')));
  ASSERT (SELECT verify_state = 'verified' AND published_at = T - interval '9 minutes' AND video_kind = 'live' FROM trendradar_video_inventory WHERE youtube_video_id = vC)
     AND (SELECT due_at = T - interval '9 minutes' + interval '24 hours' FROM trendradar_video_observations WHERE youtube_video_id = vC AND milestone_hours = 24), 'T5 upcoming → live uses the actual start';
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '5 hours')));
  ASSERT (res->>'verified')::int = 0 AND (SELECT published_at = T - interval '23 hours 30 minutes' FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 a verified clock is not re-decided';
  BEGIN UPDATE trendradar_video_inventory SET published_at = T WHERE youtube_video_id = vA; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T5 verified clock immutable';

  -- 6) budgets: reserved before the call, only by the lease holder, never past the existing cap
  cap := LEAST(COALESCE((ctl_before->>'daily_quota_units')::int, 2000), 9000);
  UPDATE app_settings SET value = value || jsonb_build_object('lease_token', 'tok-run', 'lease_until', T + interval '5 minutes', 'quota', jsonb_build_object('day', (T AT TIME ZONE 'UTC')::date, 'units', cap - 2))
   WHERE key = 'trendradar_collector_state';
  ASSERT (trendradar_stats_reserve_v1('tok-other', 1)->>'reason') = 'lease_not_held', 'T6 only the lease holder reserves';
  ASSERT (trendradar_stats_reserve_v1('tok-run', 1)->>'ok') = 'true' AND (trendradar_stats_reserve_v1('tok-run', 1)->>'ok') = 'true', 'T6 two units left';
  ASSERT (trendradar_stats_reserve_v1('tok-run', 1)->>'reason') = 'daily_quota_budget_reached', 'T6 cap reached: refused';
  ASSERT (SELECT (value->'quota'->>'units')::int = cap FROM app_settings WHERE key = 'trendradar_collector_state'), 'T6 counter never passes the cap';
  ASSERT (trendradar_milestone_finish_run_v1('{"run_token": "someone-else", "api_calls": 0}'::jsonb)->'quota'->>'units')::int = cap, 'T6 reserved units are not charged a second time at the end';
  UPDATE app_settings SET value = value || jsonb_build_object('lease_token', 'tok-disc', 'lease_until', T + interval '5 minutes') WHERE key = 'trendradar_discovery_state';
  UPDATE youtube_scout_run_lease SET locked_until=T-interval '1 minute';
  cap := trendradar_discovery_ctl_int_v1('max_metadata_units_per_day', 300, 0, 600);
  INSERT INTO trendradar_discovery_quota (quota_day, metadata_units) VALUES (to_char(T AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD'), cap - 1)
    ON CONFLICT (quota_day) DO UPDATE SET metadata_units = EXCLUDED.metadata_units, blocked_reason = NULL;
  ASSERT (trendradar_metadata_reserve_v1('nope', 1)->>'reason') = 'lease_not_held', 'T6 metadata: lease required';
  ASSERT (trendradar_metadata_reserve_v1('tok-disc', 1)->>'ok') = 'true', 'T6 metadata: last unit';
  ASSERT (trendradar_metadata_reserve_v1('tok-disc', 1)->>'reason') = 'daily_metadata_cap', 'T6 metadata: cap refuses';
  UPDATE trendradar_discovery_quota SET metadata_units = 0;
  INSERT INTO app_settings (key, value) VALUES ('youtube_api_usage_' || to_char(T AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD'), '{"general_blocked_reason": "quotaExceeded"}'::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = app_settings.value || '{"general_blocked_reason": "quotaExceeded"}'::jsonb;
  ASSERT (trendradar_metadata_reserve_v1('tok-disc', 1)->>'reason') = 'shared_pool_blocked_today', 'T6 metadata: a shared-pool refusal is honoured';
  UPDATE app_settings SET value = value - 'general_blocked_reason' WHERE key = 'youtube_api_usage_' || to_char(T AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD');
  PERFORM trendradar_metadata_block_v1('youtube_http_403_quotaExceeded');
  ASSERT (trendradar_metadata_reserve_v1('tok-disc', 1)->>'reason') = 'blocked_today', 'T6 metadata: own refusal stops the day';

  -- 7) D1 captured while unmatched: no episode, no link, no episode-ledger row
  UPDATE app_settings SET value = value || jsonb_build_object('quota', jsonb_build_object('day', (T AT TIME ZONE 'UTC')::date, 'units', 0)) WHERE key = 'trendradar_collector_state';
  ASSERT (trendradar_video_obs_claim_v1('tok-other', 1500)->>'acquired') = 'false', 'T7 claim needs the run lease';
  res := trendradar_video_obs_claim_v1('tok-run', 1500);
  CREATE TEMP TABLE tvc ON COMMIT DROP AS SELECT * FROM jsonb_to_recordset(res->'rows') AS x(id bigint, youtube_video_id text, milestone_hours int, due_at timestamptz, attempts int);
  ASSERT (SELECT count(*) = 7 AND bool_and(milestone_hours = 24) FROM tvc WHERE youtube_video_id IN (vG, vH, vI, vK, vL, vM, vO)), 'T7 due D1 rows claimed';
  ASSERT NOT EXISTS (SELECT 1 FROM tvc WHERE youtube_video_id IN (vA, vB, vC, vD, vE, vF)), 'T7 not due / missed / unverified never claimed';
  ASSERT (SELECT jsonb_array_length(trendradar_video_obs_claim_v1('tok-run', 1500)->'rows')) = (SELECT 0), 'T7 claimed rows are not handed out twice';
  res := trendradar_video_obs_record_v1((SELECT jsonb_agg(CASE youtube_video_id
      WHEN vG THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 1234, 'o', T)
      WHEN vH THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 0, 'o', T)
      WHEN vI THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'missing', 'o', T)
      WHEN vK THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 500, 'o', T)
      WHEN vL THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 77, 'o', T)
      WHEN vM THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 'abc', 'o', T)
      ELSE jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 9, 'o', T - interval '3 hours') END) FROM tvc WHERE youtube_video_id LIKE 'tstVF_%'));
  ASSERT (res->>'valid')::int = 4 AND (res->>'retry')::int = 2 AND (res->>'skipped')::int = 1, 'T7 record counts ' || res::text;
  ASSERT (SELECT status = 'valid' AND view_count = 1234 AND observed_at = T AND provenance = 'youtube_batch_get_stats_v1' AND promotion_state IS NULL FROM trendradar_video_observations WHERE youtube_video_id = vG AND milestone_hours = 24), 'T7 D1 captured for an unmatched video';
  ASSERT (SELECT status = 'valid' AND view_count = 0 FROM trendradar_video_observations WHERE youtube_video_id = vH AND milestone_hours = 24), 'T7 a real zero is a value';
  ASSERT (SELECT bool_and(status = 'pending' AND view_count IS NULL AND attempts = 1) FROM trendradar_video_observations WHERE youtube_video_id IN (vI, vM) AND milestone_hours = 24), 'T7 missing / unusable count is never a number';
  ASSERT (SELECT status = 'pending' AND view_count IS NULL AND attempts = 0 FROM trendradar_video_observations WHERE youtube_video_id = vO AND milestone_hours = 24), 'T7 a count with an old time is refused';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id LIKE 'tstVF_%') AND NOT EXISTS (SELECT 1 FROM trendradar_youtube_view_snapshots WHERE youtube_video_id LIKE 'tstVF_%')
     AND NOT EXISTS (SELECT 1 FROM episode_youtube_links WHERE youtube_video_id LIKE 'tstVF_%'), 'T7 nothing invented in the episode ledger, daily table or links';
  res := trendradar_video_obs_record_v1((SELECT jsonb_agg(jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 99999, 'o', T)) FROM tvc WHERE youtube_video_id = vG));
  ASSERT (res->>'skipped')::int = 1 AND (SELECT view_count = 1234 FROM trendradar_video_observations WHERE youtube_video_id = vG AND milestone_hours = 24), 'T7 a captured value cannot be re-recorded';
  BEGIN UPDATE trendradar_video_observations SET view_count = 1 WHERE youtube_video_id = vG AND milestone_hours = 24; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T7 captured value immutable';
  BEGIN UPDATE trendradar_video_observations SET observed_at = T - interval '1 minute' WHERE youtube_video_id = vG AND milestone_hours = 24; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T7 captured time immutable';
  BEGIN DELETE FROM trendradar_video_observations WHERE youtube_video_id = vG AND milestone_hours = 24; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T7 captured value cannot be deleted';
  res := trendradar_milestone_finish_run_v1('{"run_token": "tok-run", "api_calls": 0, "last_error": ""}'::jsonb);
  ASSERT res->>'released' = 'true' AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE youtube_video_id LIKE 'tstVF_%' AND claimed_until IS NOT NULL), 'T7 the run releases its video-first claims';
  ASSERT (res->>'video_first_due_now')::int >= 3, 'T7 still-due video-first rows are reported';

  -- 8) later attribution: original value and time, deterministic, idempotent, never over a differing value
  res := trendradar_video_obs_promote_v1(500);
  ASSERT (res->>'promoted')::int = 0 AND (res->>'conflict')::int = 0, 'T8 nothing to attach without a confirmed link';
  FOR r IN SELECT * FROM (VALUES (vG, 'confirmed', ch, T - interval '24 hours 5 minutes'), (vH, 'confirmed', ch, T - interval '24 hours 10 minutes'), (vK, 'confirmed', ch, T - interval '24 hours 10 minutes'),
                                 (vL, 'confirmed', ch, T - interval '30 hours'), (vM, 'candidate', ch, T - interval '24 hours 5 minutes')) AS x(v, st, chn, pub) LOOP
    INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'VF teszt ' || r.v, 'vf-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO ep;
    INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
      VALUES (ep, pod, r.v, r.chn, 'Videó ' || r.v, r.pub, 3600, r.st, T - interval '10 minutes');
  END LOOP;
  SELECT episode_id INTO ep FROM episode_youtube_links WHERE youtube_video_id = vG;
  -- a second, later link to the same video: the first link stays the owner
  INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'VF teszt dup', 'vf-test-' || gen_random_uuid(), T) RETURNING id INTO ep2;
  INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_published_at, status, created_at) VALUES (ep2, pod, vG, ch, T - interval '24 hours 5 minutes', 'confirmed', T);
  -- vH: the episode ledger already holds an open checkpoint; vK: it already holds a different captured value
  PERFORM trendradar_milestone_enroll_v1();
  ASSERT (SELECT status = 'pending' FROM trendradar_milestones WHERE youtube_video_id = vH AND milestone_hours = 24), 'T8 fixture: open episode checkpoint';
  UPDATE trendradar_milestones SET status = 'valid', view_count = 999, observed_at = T - interval '2 minutes', provenance = 'youtube_batch_get_stats_v1' WHERE youtube_video_id = vK AND milestone_hours = 24;
  res := trendradar_video_obs_promote_v1(500);
  ASSERT (res->>'promoted')::int = 2 AND (res->>'conflict')::int = 1 AND (res->>'window_mismatch')::int = 1 AND (res->>'already_same')::int = 0, 'T8 promotion counts ' || res::text;
  ASSERT (SELECT count(*) = 1 AND bool_and(status = 'valid' AND view_count = 1234 AND observed_at = T AND episode_id = ep AND podcast_id = pod AND youtube_channel_id = ch
            AND provenance = 'video_first_v1+youtube_batch_get_stats_v1' AND published_at = T - interval '24 hours 5 minutes')
          FROM trendradar_milestones WHERE youtube_video_id = vG AND milestone_hours = 24), 'T8 exact count, original time, source and first-link episode';
  ASSERT (SELECT count(*) = 1 AND bool_and(view_count = 1234 AND observed_at = T AND episode_id = ep) FROM trendradar_youtube_view_snapshots WHERE youtube_video_id = vG), 'T8 daily consumer gets the same observation';
  ASSERT (SELECT status = 'valid' AND view_count = 0 AND observed_at = T FROM trendradar_milestones WHERE youtube_video_id = vH AND milestone_hours = 24), 'T8 open checkpoint filled with the stored real zero';
  ASSERT (SELECT view_count = 999 AND observed_at = T - interval '2 minutes' AND provenance = 'youtube_batch_get_stats_v1' FROM trendradar_milestones WHERE youtube_video_id = vK AND milestone_hours = 24), 'T8 a differing captured value is never overwritten';
  ASSERT (SELECT promotion_state = 'conflict' FROM trendradar_video_observations WHERE youtube_video_id = vK AND milestone_hours = 24)
     AND (SELECT detail->>'kept_view_count' = '999' AND view_count = 500 FROM trendradar_attribution_log WHERE youtube_video_id = vK AND action = 'conflict'), 'T8 conflict logged with both values';
  ASSERT (SELECT promotion_state = 'window_mismatch' FROM trendradar_video_observations WHERE youtube_video_id = vL AND milestone_hours = 24)
     AND NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id = vL AND status = 'valid'), 'T8 another publication clock: not attached';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id = vM), 'T8 unconfirmed link attaches nothing';
  ASSERT (SELECT attributed_episode_id = ep AND attributed_at = T FROM trendradar_video_inventory WHERE youtube_video_id = vG), 'T8 inventory records the attachment';
  ASSERT (SELECT count(*) FROM trendradar_attribution_log WHERE youtube_video_id = vG AND action = 'promoted') = 1, 'T8 provenance logged once';
  res := trendradar_video_obs_promote_v1(500);
  ASSERT res = '{"promoted": 0, "already_same": 0, "conflict": 0, "window_mismatch": 0}'::jsonb, 'T8 reprocessing changes nothing ' || res::text;
  ASSERT (SELECT count(*) FROM trendradar_milestones WHERE youtube_video_id = vG AND milestone_hours = 24) = 1 AND (SELECT count(*) FROM trendradar_youtube_view_snapshots WHERE youtube_video_id = vG) = 1, 'T8 no duplicates';
  -- the link's publication time is corrected to the real one: the stored observation is attached then
  UPDATE episode_youtube_links SET youtube_published_at = T - interval '24 hours 5 minutes' WHERE youtube_video_id = vL;
  res := trendradar_video_obs_promote_v1(500);
  ASSERT (res->>'promoted')::int = 1 AND (SELECT view_count = 77 AND observed_at = T FROM trendradar_milestones WHERE youtube_video_id = vL AND milestone_hours = 24 AND status = 'valid'), 'T8 attached after the clock agrees';
  ASSERT NOT EXISTS (SELECT 1 FROM episode_youtube_links WHERE youtube_video_id IN (vA, vB, vI, vO)) AND (SELECT count(*) FROM episode_youtube_links WHERE youtube_video_id LIKE 'tstVF_%') = 6, 'T8 promotion creates no links';
  SELECT md5(string_agg(id || ':' || status || ':' || COALESCE(view_count::text, '') || ':' || COALESCE(observed_at::text, ''), ',' ORDER BY id)) INTO legacy_after
    FROM trendradar_milestones WHERE status = 'valid' AND youtube_video_id NOT LIKE 'tstVF_%';
  ASSERT legacy_after = legacy_before, 'T8 every previously captured episode measurement is unchanged';

  -- Future events are never closed just because 80 verification attempts passed.
  PERFORM trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v','tstVF_long1','p',T-interval '40 days')));
  UPDATE trendradar_video_inventory SET verify_attempts=100 WHERE youtube_video_id='tstVF_long1';
  PERFORM trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v','tstVF_long1','found',true,'ch',ch,'privacy','public','lbc','upcoming','sched',T+interval '60 days','pub',T-interval '40 days')));
  ASSERT (SELECT verify_state='upcoming' AND published_at IS NULL FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'future still waiting after 100 attempts';

  -- 9) privacy and unchanged gates
  ASSERT NOT EXISTS (SELECT 1 FROM unnest(ARRAY['trendradar_channel_watch','trendradar_video_inventory','trendradar_video_observations','trendradar_attribution_log','trendradar_discovery_quota']) tbl
                      CROSS JOIN unnest(ARRAY['anon','authenticated']) ro WHERE has_table_privilege(ro, 'public.' || tbl, 'SELECT') OR has_table_privilege(ro, 'public.' || tbl, 'INSERT')), 'T9 tables closed to visitors';
  ASSERT (SELECT bool_and(c.relrowsecurity) FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('trendradar_channel_watch','trendradar_video_inventory','trendradar_video_observations','trendradar_attribution_log','trendradar_discovery_quota')), 'T9 RLS on';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN unnest(ARRAY['anon','authenticated']) ro WHERE p.pronamespace = 'public'::regnamespace
      AND (p.proname LIKE 'trendradar_websub%' OR p.proname LIKE 'trendradar_video_obs%' OR p.proname LIKE 'trendradar_verify%' OR p.proname LIKE 'trendradar_feed%' OR p.proname LIKE 'trendradar_discovery%'
           OR p.proname LIKE 'trendradar_metadata%' OR p.proname LIKE 'trendradar_inventory%' OR p.proname LIKE 'trendradar_watch%' OR p.proname LIKE 'trendradar_stats%' OR p.proname LIKE 'trendradar_uploads%' OR p.proname LIKE 'trendradar_trusted%')
      AND has_function_privilege(ro, p.oid, 'EXECUTE')), 'T9 functions closed to visitors';
  res := trendradar_coverage_v1()->'discovery';
  ASSERT (res->>'watched_channels')::int = (SELECT count(*) FROM trendradar_channel_watch WHERE active) AND res ? 'd1_eligible' AND res ? 'feed_overdue_channels' AND res ? 'discovery_latency_median_minutes', 'T9 aggregate figures present';
  ASSERT res::text !~ 'UC[A-Za-z0-9_-]{22}' AND res::text !~ '[a-f0-9]{48}', 'T9 no channel IDs or secrets in the public figures';
  ASSERT (SELECT value FROM app_settings WHERE key = 'trendradar_analytics_approval') = ap_before AND (SELECT value FROM app_settings WHERE key = 'trendradar_collector_controls') = ctl_before, 'T9 approval and caps untouched';

  INSERT INTO pipeline_runner_runs(runner,outcome,started_at,finished_at,stage) VALUES
  ('radar-rollback-health','error',T-interval '2 minutes',T-interval '2 minutes','done'),
  ('radar-rollback-health','error',T-interval '1 minute',T-interval '1 minute','done');
  ASSERT trendradar_runner_unhealthy_v1('radar-rollback-health'),'two failures detected';
  INSERT INTO pipeline_runner_runs(runner,outcome,started_at,finished_at,stage) VALUES('radar-rollback-health','ok',T,T,'done');
  ASSERT NOT trendradar_runner_unhealthy_v1('radar-rollback-health'),'successful recovery clears warning';

  UPDATE podcasts SET youtube_pairing_status='rejected' WHERE youtube_pairing_status='paired';
  PERFORM trendradar_watch_reconcile_v1();
  ASSERT NOT EXISTS(SELECT 1 FROM trendradar_channel_watch WHERE active),'zero trusted channels clears all active watches';

  RAISE EXCEPTION 'ALL_PASS trendradar video-first: registry, websub, sightings, feed, identity, budgets, unmatched D1, attribution, privacy';
END $t$;
