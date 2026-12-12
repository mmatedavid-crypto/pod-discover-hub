-- TrendRadar video-first discovery checks (run through the migration tool with this file as source; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ..." — any other error names the failing check. No fixture survives.
DO $t$
DECLARE
  T timestamptz := now(); pod uuid; ch text; ch2 text; chF text := 'UCtstFAKE0000000000000AB'; res jsonb; n int; fs timestamptz; ep uuid; ep2 uuid; mid bigint;
  legacy_before text; legacy_after text; ap_before jsonb; ctl_before jsonb; cap int; r record; ok boolean;
  vA text := 'tstVF_upl01'; vB text := 'tstVF_old01'; vC text := 'tstVF_upc01'; vD text := 'tstVF_prv01'; vE text := 'tstVF_gon01'; vF text := 'tstVF_mis01';
  vG text := 'tstVF_due01'; vH text := 'tstVF_zer01'; vI text := 'tstVF_inv01'; vK text := 'tstVF_cnf01'; vL text := 'tstVF_win01'; vM text := 'tstVF_cnd01';
  vN text := 'tstVF_new01'; vO text := 'tstVF_anc01'; vP text := 'tstVF_rev01'; vQ text := 'tstVF_pre01'; vR text := 'tstVF_exc01'; vS text := 'tstVF_idn01';
  g1 bigint; g2 bigint; epR uuid; epS uuid; epH uuid; kv text; tok text; row jsonb; vT text := 'tstVF_epc01';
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
  -- review #4: real lease, idempotent confirmation, request generations
  ASSERT trendradar_websub_verify_v1(ch, 'subscribe', 2592000), 'T2 a repeated GET for a confirmed subscription is answered';
  ASSERT (SELECT sub_verify_count = 2 AND sub_lease_seconds = 864000 AND sub_lease_expires_at = T + interval '864000 seconds' FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 a repeated GET extends nothing';
  ASSERT NOT trendradar_websub_verify_v1(ch, 'subscribe', NULL) AND NOT trendradar_websub_verify_v1(ch, 'subscribe', 0) AND NOT trendradar_websub_verify_v1(ch, 'subscribe', -30), 'T2 missing / non-positive lease refused';
  UPDATE trendradar_channel_watch SET sub_lease_expires_at = T + interval '10 minutes', sub_next_attempt_at = T WHERE youtube_channel_id = ch;
  SELECT request_gen INTO g1 FROM trendradar_websub_claim_v1(300, 36) WHERE youtube_channel_id = ch AND renewal;
  ASSERT g1 IS NOT NULL, 'T2 renewal carries a request generation';
  ASSERT NOT trendradar_websub_verify_v1(ch, 'subscribe', 0), 'T2 zero lease refused even for an open request';
  ASSERT trendradar_websub_verify_v1(ch, 'subscribe', 1800), 'T2 short lease accepted';
  ASSERT (SELECT sub_lease_seconds = 1800 AND sub_lease_expires_at = T + interval '1800 seconds' AND sub_verify_count = 3 AND sub_verified_gen = g1 FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 1800 s stored exactly, not rounded up';
  ASSERT (SELECT count(*) FROM trendradar_websub_claim_v1(300, 36)) = 0, 'T2 a short lease is not renewed in a loop (half-lease rule)';
  UPDATE trendradar_channel_watch SET sub_lease_expires_at = T + interval '10 minutes', sub_next_attempt_at = T WHERE youtube_channel_id = ch;
  SELECT request_gen INTO g2 FROM trendradar_websub_claim_v1(300, 36) WHERE youtube_channel_id = ch;
  ASSERT g2 = g1 + 1, 'T2 every claim is a new generation';
  res := trendradar_websub_request_result_v1(jsonb_build_array(jsonb_build_object('c', ch, 'g', g1, 'ok', false, 'status', 500, 'err', 'hub_http_500')));
  ASSERT (res->>'stale')::int = 1 AND (SELECT sub_claimed_until IS NOT NULL AND sub_last_error IS NULL AND sub_status = 'verified' FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 a delayed result of an older request changes nothing';
  res := trendradar_websub_request_result_v1(jsonb_build_array(jsonb_build_object('c', ch, 'g', g2, 'skip', true)));
  ASSERT (res->>'released')::int = 1 AND (res->>'failed')::int = 0
     AND (SELECT sub_claimed_until IS NULL AND sub_attempts = 0 AND sub_status = 'verified' AND sub_last_error IS NULL AND sub_next_attempt_at = T AND sub_requested_at IS NULL FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 an unsent request is released, not failed';
  ASSERT trendradar_websub_verify_v1(ch, 'subscribe', 5000) AND (SELECT sub_lease_seconds = 1800 AND sub_verify_count = 3 FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 an unsent request cannot be confirmed into a new lease';
  UPDATE trendradar_channel_watch SET sub_status = 'none', sub_next_attempt_at = T WHERE youtube_channel_id = ch;
  SELECT request_gen INTO g2 FROM trendradar_websub_claim_v1(300, 36) WHERE youtube_channel_id = ch;
  res := trendradar_websub_request_result_v1(jsonb_build_array(jsonb_build_object('c', ch, 'g', g2, 'skip', true)));
  ASSERT (SELECT sub_status = 'none' AND sub_attempts = 0 FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 an unsent first request returns to its earlier state without backoff';
  UPDATE trendradar_channel_watch SET sub_status = 'verified', sub_lease_expires_at = T - interval '1 minute', sub_claimed_until = NULL WHERE youtube_channel_id = ch;
  ASSERT (SELECT count(*) = 1 AND bool_and(NOT renewal) FROM trendradar_websub_claim_v1(300, 36)), 'T2 lapsed lease is requested again';
  UPDATE trendradar_channel_watch SET sub_requested_at = T - interval '31 minutes', sub_claimed_until = NULL WHERE youtube_channel_id = ch;
  PERFORM trendradar_websub_claim_v1(300, 36);
  ASSERT (SELECT sub_status = 'failed' AND sub_last_error = 'hub_did_not_verify' AND sub_next_attempt_at > T FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T2 unconfirmed request fails with backoff';
  UPDATE trendradar_channel_watch SET sub_request_gen = sub_verified_gen + 1 WHERE youtube_channel_id = ch2;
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
  ASSERT (SELECT uploads_reconcile_needed AND uploads_claimed_until IS NULL FROM trendradar_channel_watch WHERE youtube_channel_id=ch),'T4 an acknowledgement without a stored page never clears the gap';
  -- review #5: a long gap continues over pages; it closes only when a fetched page reaches a known video
  UPDATE trendradar_channel_watch SET uploads_reconcile_needed = true, uploads_next_at = T, uploads_claimed_until = NULL WHERE youtube_channel_id = ch;
  ASSERT (SELECT count(*) = 1 AND bool_and(page_token IS NULL) FROM trendradar_uploads_claim_v1(3)), 'T4 gap claimed from the newest page';
  ASSERT (SELECT uploads_reconcile_needed FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 a claim alone never clears the gap (budget refusal / timeout keeps it)';
  res := trendradar_uploads_page_v1(ch, jsonb_build_array(jsonb_build_object('v', 'tstVF_pg001', 'p', T - interval '1 hour'), jsonb_build_object('v', 'tstVF_pg002', 'p', T - interval '2 hours')), 'TOKEN2');
  ASSERT res->>'done' = 'false' AND (res->>'new')::int = 2
     AND (SELECT uploads_reconcile_needed AND uploads_page_token = 'TOKEN2' AND uploads_pages_done = 1 FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 unfinished gap keeps its continuation ' || res::text;
  UPDATE trendradar_channel_watch SET uploads_claimed_until = T - interval '1 minute' WHERE youtube_channel_id = ch;
  ASSERT (SELECT page_token FROM trendradar_uploads_claim_v1(3)) = 'TOKEN2', 'T4 the next run continues at the stored page';
  PERFORM trendradar_uploads_result_v1(ch, false);
  ASSERT (SELECT uploads_reconcile_needed AND uploads_page_token = 'TOKEN2' FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 one failed page keeps the continuation';
  UPDATE trendradar_channel_watch SET uploads_claimed_until = NULL, uploads_next_at = T WHERE youtube_channel_id = ch;
  res := trendradar_uploads_page_v1(ch, jsonb_build_array(jsonb_build_object('v', 'tstVF_pg003', 'p', T - interval '3 hours'), jsonb_build_object('v', 'tstVF_pg001', 'p', T - interval '1 hour')), 'TOKEN3');
  -- audit 2: a video stored by an earlier page of this same reconciliation is not "already known"
  ASSERT res->>'done' = 'false' AND (res->>'new')::int = 1
     AND (SELECT uploads_reconcile_needed AND uploads_page_token = 'TOKEN3' FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 own earlier page does not close the gap ' || res::text;
  -- a long-failing continuation restarts from the newest page; re-reading page 1 must not close the gap either
  UPDATE trendradar_channel_watch SET uploads_fail_count = 3 WHERE youtube_channel_id = ch;
  PERFORM trendradar_uploads_result_v1(ch, false);
  ASSERT (SELECT uploads_reconcile_needed AND uploads_page_token IS NULL AND uploads_pages_done = 0 AND uploads_reconcile_started_at IS NOT NULL FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 restart keeps the gap and its boundary';
  res := trendradar_uploads_page_v1(ch, jsonb_build_array(jsonb_build_object('v', 'tstVF_pg001', 'p', T - interval '1 hour'), jsonb_build_object('v', 'tstVF_pg002', 'p', T - interval '2 hours')), 'TOKEN2');
  ASSERT res->>'done' = 'false' AND (SELECT uploads_reconcile_needed FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 restarted page 1 does not falsely repair the gap ' || res::text;
  SELECT youtube_video_id INTO kv FROM trendradar_video_inventory WHERE youtube_channel_id = ch AND first_seen_source <> 'uploads' ORDER BY youtube_video_id LIMIT 1;
  ASSERT kv IS NOT NULL, 'T4 fixture: a video known before the reconciliation';
  res := trendradar_uploads_page_v1(ch, jsonb_build_array(jsonb_build_object('v', 'tstVF_pg004', 'p', T - interval '4 hours'), jsonb_build_object('v', kv, 'p', T - interval '5 hours')), 'TOKEN4');
  ASSERT res->>'done' = 'true' AND res->>'reason' = 'reached_known_video'
     AND (SELECT NOT uploads_reconcile_needed AND uploads_page_token IS NULL AND uploads_pages_done = 0 AND uploads_reconcile_started_at IS NULL FROM trendradar_channel_watch WHERE youtube_channel_id = ch), 'T4 gap closed at the real overlap ' || res::text;

  ASSERT (SELECT max(buckets.bucket_count)<=220 FROM (SELECT count(*) bucket_count FROM trendradar_channel_watch WHERE active
     GROUP BY floor(extract(epoch from trendradar_feed_next_v1(youtube_channel_id,30))/300)) buckets), 'T4 fixed channel phases fit the 220-check budget per 5min';

  -- 5) identity check: real publication clock, upcoming/live/private/unavailable kept apart, late discovery marked missed
  PERFORM trendradar_inventory_ingest_v1(ch, 'feed', (SELECT jsonb_agg(jsonb_build_object('v', v)) FROM unnest(ARRAY[vB, vC, vD, vE, vF, vG, vH, vI, vK, vL, vM, vO, vP, vQ, vR, vS]) v));
  UPDATE trendradar_video_inventory SET verify_next_at=T+interval '2 days' WHERE youtube_video_id NOT LIKE 'tstVF_%';
  ASSERT (SELECT count(*) FROM trendradar_verify_claim_v1(500) WHERE youtube_video_id LIKE 'tstVF_%') = 23, 'T5 queued videos claimed';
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
    jsonb_build_object('v', vP, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 10 minutes'),
    jsonb_build_object('v', vQ, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 5 minutes'),
    jsonb_build_object('v', vR, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 5 minutes'),
    jsonb_build_object('v', vS, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 5 minutes'),
    -- a finished stream: announced 3 days ago, really started 24h05m ago
    jsonb_build_object('v', vO, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '3 days', 'sched', T - interval '24 hours 6 minutes', 'start', T - interval '24 hours 5 minutes', 'end', T - interval '23 hours')));
  ASSERT (res->>'verified')::int = 13 AND (res->>'upcoming')::int = 1 AND (res->>'not_public')::int = 1 AND (res->>'unavailable')::int = 1 AND (res->>'channel_mismatch')::int = 1, 'T5 outcome counts ' || res::text;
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
  ASSERT ok, 'T5 a verified clock cannot be rewritten directly';
  -- review #9: bounded, metadata-backed, audited clock revision (open checkpoints follow, old claims die)
  res := trendradar_inventory_ingest_v1(ch, 'feed', jsonb_build_array(jsonb_build_object('v', vA, 'p', T - interval '22 hours')));
  ASSERT (res->>'recheck_requested')::int = 1 AND (SELECT recheck_needed AND published_at = T - interval '23 hours 30 minutes' FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 a changed feed time only asks for a re-check';
  ASSERT EXISTS (SELECT 1 FROM trendradar_verify_claim_v1(500) WHERE youtube_video_id = vA), 'T5 re-check is claimed';
  UPDATE trendradar_video_observations SET claimed_until = T + interval '5 minutes', claim_token = 'tok-old' WHERE youtube_video_id = vA AND milestone_hours = 24;
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '22 hours')));
  ASSERT (res->>'clock_revised')::int = 1 AND (res->>'verified')::int = 0, 'T5 clock revised ' || res::text;
  ASSERT (SELECT published_at = T - interval '22 hours' AND clock_revision = 1 AND NOT recheck_needed AND recheck_count = 1 AND verify_state = 'verified' FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 inventory carries the revised clock';
  ASSERT (SELECT revision = 1 AND old_published_at = T - interval '23 hours 30 minutes' AND new_published_at = T - interval '22 hours' AND superseded_checkpoints = 4 FROM trendradar_clock_revisions WHERE youtube_video_id = vA), 'T5 revision audited';
  ASSERT (SELECT count(*) = 4 AND bool_and(status = 'missed' AND last_reason = 'clock_superseded' AND claimed_until IS NULL AND claim_token IS NULL)
            FROM trendradar_video_observations WHERE youtube_video_id = vA AND published_at = T - interval '23 hours 30 minutes'), 'T5 old open checkpoints closed, their claims invalidated';
  ASSERT (SELECT count(*) = 4 AND bool_and(status = 'pending') AND min(due_at) = T + interval '2 hours'
            FROM trendradar_video_observations WHERE youtube_video_id = vA AND published_at = T - interval '22 hours'), 'T5 pending checkpoints follow the new clock';
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '5 hours')));
  ASSERT (res->>'clock_revised')::int = 0 AND (SELECT published_at = T - interval '22 hours' FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 no revision without a requested re-check';
  UPDATE trendradar_video_inventory SET recheck_needed = true WHERE youtube_video_id = vA;
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'private', 'lbc', 'none', 'pub', T - interval '5 hours')));
  ASSERT (res->>'clock_confirmed')::int = 1 AND (SELECT published_at = T - interval '22 hours' AND clock_revision = 1 AND NOT recheck_needed FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 an incomplete answer never revises a clock';
  UPDATE trendradar_video_inventory SET recheck_count = 3 WHERE youtube_video_id = vA;
  res := trendradar_inventory_ingest_v1(ch, 'feed', jsonb_build_array(jsonb_build_object('v', vA, 'p', T - interval '20 hours')));
  ASSERT (res->>'recheck_requested')::int = 0, 'T5 re-checks are bounded per video';
  -- audit 3: a clock that returns gets its own still reachable checkpoints back (and back again), captured rows aside
  UPDATE trendradar_video_inventory SET recheck_needed = true WHERE youtube_video_id = vA;
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '23 hours 30 minutes')));
  ASSERT (res->>'clock_revised')::int = 1 AND (SELECT count(*) = 4 AND bool_and(status = 'pending' AND attempts = 0 AND last_reason IS NULL) FROM trendradar_video_observations WHERE youtube_video_id = vA AND published_at = T - interval '23 hours 30 minutes'),
         'T5 the returning clock''s checkpoints are open again ' || res::text;
  UPDATE trendradar_video_inventory SET recheck_needed = true WHERE youtube_video_id = vA;
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vA, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '22 hours')));
  ASSERT (SELECT count(*) = 4 AND bool_and(status = 'pending') FROM trendradar_video_observations WHERE youtube_video_id = vA AND published_at = T - interval '22 hours')
     AND (SELECT count(*) = 4 AND bool_and(status = 'missed' AND last_reason = 'clock_superseded') FROM trendradar_video_observations WHERE youtube_video_id = vA AND published_at = T - interval '23 hours 30 minutes'), 'T5 and follow it back';
  -- audit 7: a verified clock cannot move without its audit record, even with the right revision number
  BEGIN
    UPDATE trendradar_video_inventory SET published_at = T - interval '21 hours', clock_revision = clock_revision + 1 WHERE youtube_video_id = vA;
    ok := true;
  EXCEPTION WHEN others THEN ok := false; END;
  ASSERT NOT ok, 'T5 unaudited clock change refused';
  -- audit 8: an uploads-list time never asks for a re-check
  UPDATE trendradar_video_inventory SET recheck_count = 0 WHERE youtube_video_id = vA;
  res := trendradar_inventory_ingest_v1(ch, 'uploads', jsonb_build_array(jsonb_build_object('v', vA, 'p', T - interval '19 hours')));
  ASSERT COALESCE((res->>'recheck_requested')::int, 0) = 0 AND (SELECT NOT recheck_needed FROM trendradar_video_inventory WHERE youtube_video_id = vA), 'T5 uploads hint does not trigger a re-check';
  UPDATE trendradar_video_inventory SET recheck_count = 3 WHERE youtube_video_id = vA;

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
  CREATE TEMP TABLE tvc ON COMMIT DROP AS SELECT * FROM jsonb_to_recordset(res->'rows') AS x(id bigint, youtube_video_id text, milestone_hours int, due_at timestamptz, attempts int, pub timestamptz);
  ASSERT (SELECT count(*) = 11 AND bool_and(milestone_hours = 24 AND pub IS NOT NULL) FROM tvc WHERE youtube_video_id IN (vG, vH, vI, vK, vL, vM, vO, vP, vQ, vR, vS)), 'T7 due D1 rows claimed with their clock';
  ASSERT NOT EXISTS (SELECT 1 FROM tvc WHERE youtube_video_id IN (vA, vB, vC, vD, vE, vF)), 'T7 not due / missed / unverified never claimed';
  ASSERT (SELECT jsonb_array_length(trendradar_video_obs_claim_v1('tok-run', 1500)->'rows')) = (SELECT 0), 'T7 claimed rows are not handed out twice';
  res := trendradar_video_obs_record_v2('tok-run', (SELECT jsonb_agg(jsonb_build_object('pub', pub) || CASE youtube_video_id
      WHEN vG THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 1234, 'o', T)
      WHEN vH THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 0, 'o', T)
      WHEN vI THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'missing', 'o', T)
      WHEN vK THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 500, 'o', T)
      WHEN vL THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 77, 'o', T)
      WHEN vP THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 4242, 'o', T)
      WHEN vQ THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 3131, 'o', T)
      WHEN vR THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 2121, 'o', T)
      WHEN vS THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 1111, 'o', T)
      WHEN vM THEN jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 'abc', 'o', T)
      ELSE jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 9, 'o', T - interval '3 hours') END) FROM tvc WHERE youtube_video_id LIKE 'tstVF_%'));
  ASSERT (res->>'valid')::int = 8 AND (res->>'retry')::int = 2 AND (res->>'skipped')::int = 1 AND res->>'lease_lost' = 'false', 'T7 record counts ' || res::text;
  ASSERT (SELECT status = 'valid' AND view_count = 1234 AND observed_at = T AND provenance = 'youtube_batch_get_stats_v1' AND promotion_state IS NULL FROM trendradar_video_observations WHERE youtube_video_id = vG AND milestone_hours = 24), 'T7 D1 captured for an unmatched video';
  ASSERT (SELECT status = 'valid' AND view_count = 0 FROM trendradar_video_observations WHERE youtube_video_id = vH AND milestone_hours = 24), 'T7 a real zero is a value';
  ASSERT (SELECT bool_and(status = 'pending' AND view_count IS NULL AND attempts = 1) FROM trendradar_video_observations WHERE youtube_video_id IN (vI, vM) AND milestone_hours = 24), 'T7 missing / unusable count is never a number';
  ASSERT (SELECT status = 'pending' AND view_count IS NULL AND attempts = 0 FROM trendradar_video_observations WHERE youtube_video_id = vO AND milestone_hours = 24), 'T7 a count with an old time is refused';
  ASSERT NOT EXISTS (SELECT 1 FROM trendradar_milestones WHERE youtube_video_id LIKE 'tstVF_%') AND NOT EXISTS (SELECT 1 FROM trendradar_youtube_view_snapshots WHERE youtube_video_id LIKE 'tstVF_%')
     AND NOT EXISTS (SELECT 1 FROM episode_youtube_links WHERE youtube_video_id LIKE 'tstVF_%'), 'T7 nothing invented in the episode ledger, daily table or links';
  res := trendradar_video_obs_record_v2('tok-run', (SELECT jsonb_agg(jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 99999, 'o', T, 'pub', pub)) FROM tvc WHERE youtube_video_id = vG));
  ASSERT (res->>'skipped')::int = 1 AND (SELECT view_count = 1234 FROM trendradar_video_observations WHERE youtube_video_id = vG AND milestone_hours = 24), 'T7 a captured value cannot be re-recorded';
  BEGIN UPDATE trendradar_video_observations SET view_count = 1 WHERE youtube_video_id = vG AND milestone_hours = 24; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T7 captured value immutable';
  BEGIN UPDATE trendradar_video_observations SET observed_at = T - interval '1 minute' WHERE youtube_video_id = vG AND milestone_hours = 24; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T7 captured time immutable';
  BEGIN DELETE FROM trendradar_video_observations WHERE youtube_video_id = vG AND milestone_hours = 24; ok := false; EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'T7 captured value cannot be deleted';
  -- review #8: run A claims, its lease expires, run B claims, A's late answer arrives
  res := trendradar_video_obs_claim_v1('tok-run', 1500);
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(res->'rows') x WHERE x->>'youtube_video_id' = vI), 'T7 run A re-claims the still open row';
  UPDATE trendradar_video_observations SET claimed_until = T - interval '1 second' WHERE claim_token = 'tok-run' AND status = 'pending';
  UPDATE app_settings SET value = value || jsonb_build_object('lease_token', 'tok-B', 'lease_until', T + interval '5 minutes') WHERE key = 'trendradar_collector_state';
  ASSERT (trendradar_video_obs_claim_v1('tok-run', 1500)->>'acquired') = 'false', 'T7 run A can no longer claim';
  res := trendradar_video_obs_claim_v1('tok-B', 1500);
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(res->'rows') x WHERE x->>'youtube_video_id' = vI), 'T7 run B claims the row';
  res := trendradar_video_obs_record_v2('tok-run', (SELECT jsonb_agg(jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 555, 'o', T, 'pub', pub)) FROM tvc WHERE youtube_video_id = vI));
  ASSERT res->>'lease_lost' = 'true' AND (res->>'valid')::int = 0, 'T7 a late answer of the expired run is refused';
  ASSERT (SELECT status = 'pending' AND view_count IS NULL AND claim_token = 'tok-B' AND claimed_until > T AND attempts = 1 FROM trendradar_video_observations WHERE youtube_video_id = vI AND milestone_hours = 24), 'T7 ... and leaves run B''s claim untouched';
  ASSERT (trendradar_milestone_record_v2('tok-run', '[]'::jsonb)->>'lease_lost') = 'true' AND (trendradar_stats_reserve_v1('tok-run', 1)->>'reason') = 'lease_not_held', 'T7 the expired run can neither record nor spend';
  -- a third run that holds the lease but never claimed the row, and the owner with a moved clock, are both refused per row
  UPDATE app_settings SET value = value || jsonb_build_object('lease_token', 'tok-C') WHERE key = 'trendradar_collector_state';
  res := trendradar_video_obs_record_v2('tok-C', (SELECT jsonb_agg(jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 555, 'o', T, 'pub', pub)) FROM tvc WHERE youtube_video_id = vI));
  ASSERT (res->>'stale')::int = 1 AND (SELECT claim_token = 'tok-B' AND status = 'pending' FROM trendradar_video_observations WHERE youtube_video_id = vI AND milestone_hours = 24), 'T7 a row claimed by another run is not written';
  UPDATE app_settings SET value = value || jsonb_build_object('lease_token', 'tok-B') WHERE key = 'trendradar_collector_state';
  res := trendradar_video_obs_record_v2('tok-B', (SELECT jsonb_agg(jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 555, 'o', T, 'pub', pub - interval '1 hour')) FROM tvc WHERE youtube_video_id = vI));
  ASSERT (res->>'stale')::int = 1 AND (SELECT status = 'pending' AND claim_token = 'tok-B' FROM trendradar_video_observations WHERE youtube_video_id = vI AND milestone_hours = 24), 'T7 a result for another publication clock is not written';
  res := trendradar_video_obs_record_v2('tok-B', (SELECT jsonb_agg(jsonb_build_object('id', id, 'v', youtube_video_id, 'r', 'ok', 'n', 555, 'o', T, 'pub', pub)) FROM tvc WHERE youtube_video_id = vI));
  ASSERT (res->>'valid')::int = 1 AND (SELECT status = 'valid' AND view_count = 555 AND claim_token IS NULL FROM trendradar_video_observations WHERE youtube_video_id = vI AND milestone_hours = 24), 'T7 the owning run records normally';
  UPDATE app_settings SET value = value || jsonb_build_object('lease_token', 'tok-run') WHERE key = 'trendradar_collector_state';
  -- review #9: a captured value survives a clock revision untouched and counts only where it fits
  UPDATE trendradar_video_inventory SET recheck_needed = true WHERE youtube_video_id = vP;
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vP, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '24 hours 30 minutes')));
  ASSERT (res->>'clock_revised')::int = 1, 'T7 clock revised after capture';
  ASSERT (SELECT count(*) = 1 AND bool_and(status = 'valid' AND view_count = 4242 AND observed_at = T AND published_at = T - interval '24 hours 10 minutes') FROM trendradar_video_observations WHERE youtube_video_id = vP AND milestone_hours = 24),
         'T7 the captured D1 is unchanged and, fitting the new window, is not scheduled again';
  ASSERT (SELECT count(*) = 3 AND bool_and(status = 'pending') FROM trendradar_video_observations WHERE youtube_video_id = vP AND published_at = T - interval '24 hours 30 minutes'), 'T7 later checkpoints move to the new clock';
  UPDATE trendradar_video_inventory SET recheck_needed = true WHERE youtube_video_id = vP;
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v', vP, 'found', true, 'ch', ch, 'privacy', 'public', 'lbc', 'none', 'pub', T - interval '26 hours')));
  ASSERT (SELECT clock_revision = 2 FROM trendradar_video_inventory WHERE youtube_video_id = vP)
     AND (SELECT status = 'valid' AND view_count = 4242 AND observed_at = T FROM trendradar_video_observations WHERE youtube_video_id = vP AND milestone_hours = 24 AND published_at = T - interval '24 hours 10 minutes')
     AND (SELECT status = 'missed' AND view_count IS NULL FROM trendradar_video_observations WHERE youtube_video_id = vP AND milestone_hours = 24 AND published_at = T - interval '26 hours'),
         'T7 on an incompatible clock the old value stays what it was and the new clock''s D1 is honestly missed';
  res := trendradar_milestone_finish_run_v1('{"run_token": "tok-run", "api_calls": 0, "last_error": ""}'::jsonb);
  ASSERT res->>'released' = 'true' AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE youtube_video_id LIKE 'tstVF_%' AND claimed_until IS NOT NULL), 'T7 the run releases its video-first claims';
  ASSERT (res->>'video_first_due_now')::int >= 2, 'T7 still-due video-first rows are reported';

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
  SELECT episode_id INTO epH FROM episode_youtube_links WHERE youtube_video_id = vH;
  UPDATE trendradar_milestones SET episode_id = ep2 WHERE youtube_video_id = vH AND milestone_hours = 24;  -- an open row that points at another episode
  res := trendradar_video_obs_promote_v1(500);
  ASSERT (res->>'promoted')::int = 2 AND (res->>'conflict')::int = 1 AND (res->>'window_mismatch')::int = 1 AND (res->>'already_same')::int = 0, 'T8 promotion counts ' || res::text;
  ASSERT (SELECT count(*) = 1 AND bool_and(status = 'valid' AND view_count = 1234 AND observed_at = T AND episode_id = ep AND podcast_id = pod AND youtube_channel_id = ch
            AND provenance = 'video_first_v1+youtube_batch_get_stats_v1' AND published_at = T - interval '24 hours 5 minutes')
          FROM trendradar_milestones WHERE youtube_video_id = vG AND milestone_hours = 24), 'T8 exact count, original time, source and first-link episode';
  ASSERT (SELECT count(*) = 1 AND bool_and(view_count = 1234 AND observed_at = T AND episode_id = ep) FROM trendradar_youtube_view_snapshots WHERE youtube_video_id = vG), 'T8 daily consumer gets the same observation';
  ASSERT (SELECT status = 'valid' AND view_count = 0 AND observed_at = T FROM trendradar_milestones WHERE youtube_video_id = vH AND milestone_hours = 24), 'T8 open checkpoint filled with the stored real zero';
  ASSERT (SELECT episode_id = epH AND podcast_id = pod AND youtube_channel_id = ch FROM trendradar_milestones WHERE youtube_video_id = vH AND milestone_hours = 24), 'T8 the filled row belongs to the currently confirmed link';
  ASSERT (SELECT detail->>'replaced_status' = 'pending' AND detail->'previous_assignment'->>'episode_id' = ep2::text AND detail->'previous_assignment'->>'changed' = 'true'
            FROM trendradar_attribution_log WHERE youtube_video_id = vH AND action = 'promoted'), 'T8 the previous assignment is audited';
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
  -- starvation regression: more unmatched stored values than the limit sort ahead of vL (by video id and by time); the limit must count attachable ones only
  SELECT count(*) INTO n FROM trendradar_video_observations o
   WHERE o.status = 'valid' AND o.promotion_state IS NULL AND o.youtube_video_id < vL AND o.observed_at <= T
     AND NOT EXISTS (SELECT 1 FROM trendradar_milestone_eligible_v1 ev WHERE ev.youtube_video_id = o.youtube_video_id);
  ASSERT n >= 2, 'T8 fixture: more unmatched earlier candidates than the limit (' || n || ')';
  res := trendradar_video_obs_promote_v1(1);
  ASSERT (res->>'promoted')::int = 1 AND (SELECT view_count = 77 AND observed_at = T FROM trendradar_milestones WHERE youtube_video_id = vL AND milestone_hours = 24 AND status = 'valid'), 'T8 attached after the clock agrees';
  ASSERT NOT EXISTS (SELECT 1 FROM episode_youtube_links WHERE youtube_video_id IN (vA, vB, vI, vO)) AND (SELECT count(*) FROM episode_youtube_links WHERE youtube_video_id LIKE 'tstVF_%') = 6, 'T8 promotion creates no links';
  SELECT md5(string_agg(id || ':' || status || ':' || COALESCE(view_count::text, '') || ':' || COALESCE(observed_at::text, ''), ',' ORDER BY id)) INTO legacy_after
    FROM trendradar_milestones WHERE status = 'valid' AND youtube_video_id NOT LIKE 'tstVF_%';
  ASSERT legacy_after = legacy_before, 'T8 every previously captured episode measurement is unchanged';

  -- review #1: the collector attaches a stored value BEFORE it chooses anything for the API.
  -- Exact order: D1 saved at 24h+5m (above), confirmed link arrives later, next collector run.
  FOR r IN SELECT * FROM (VALUES (vQ)) AS x(v) LOOP
    INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'VF teszt ' || r.v, 'vf-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO ep2;
    INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
      VALUES (ep2, pod, r.v, ch, 'Videó ' || r.v, T - interval '24 hours 5 minutes', 3600, 'confirmed', T);
  END LOOP;
  UPDATE app_settings SET value = value - 'lease_until' - 'lease_token' WHERE key = 'trendradar_collector_state';
  res := trendradar_milestone_claim_v2(1500, 300);
  ASSERT res->>'acquired' = 'true' AND (res->'pre_promote'->>'promoted')::int >= 1, 'T10 the claim attaches stored values first ' || (res->'pre_promote')::text;
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(res->'rows') x WHERE x->>'youtube_video_id' = vQ), 'T10 the satisfied checkpoint is not fetched again';
  ASSERT (SELECT status = 'valid' AND view_count = 3131 AND observed_at = T AND provenance = 'video_first_v1+youtube_batch_get_stats_v1' FROM trendradar_milestones WHERE youtube_video_id = vQ AND milestone_hours = 24)
     AND NOT EXISTS (SELECT 1 FROM trendradar_attribution_log WHERE youtube_video_id = vQ AND action = 'conflict'), 'T10 the original count reaches the episode, no self-made conflict';
  -- vR, vS: attachment switched off for this run → the stored value must still keep the checkpoint out of the API batch
  FOR r IN SELECT * FROM (VALUES (vR), (vS)) AS x(v) LOOP
    INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'VF teszt ' || r.v, 'vf-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO ep2;
    INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
      VALUES (ep2, pod, r.v, ch, 'Videó ' || r.v, T - interval '24 hours 5 minutes', 3600, 'confirmed', T);
  END LOOP;
  SELECT episode_id INTO epR FROM episode_youtube_links WHERE youtube_video_id = vR;
  SELECT episode_id INTO epS FROM episode_youtube_links WHERE youtube_video_id = vS;
  UPDATE app_settings SET value = value || '{"promote_enabled": false}'::jsonb WHERE key = 'trendradar_discovery_controls';
  UPDATE app_settings SET value = value - 'lease_until' - 'lease_token' WHERE key = 'trendradar_collector_state';
  res := trendradar_milestone_claim_v2(1500, 300);
  ASSERT res->'pre_promote' = 'null'::jsonb AND (SELECT status = 'pending' FROM trendradar_milestones WHERE youtube_video_id = vR AND milestone_hours = 24)
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(res->'rows') x WHERE x->>'youtube_video_id' IN (vR, vS)), 'T10 a stored, not yet attached value keeps its checkpoint out of the batch';
  UPDATE app_settings SET value = value || '{"promote_enabled": true}'::jsonb WHERE key = 'trendradar_discovery_controls';
  -- review #2: same value + same owner = already_same and still finalised; same value + another owner = recorded disagreement
  UPDATE trendradar_milestones SET status = 'valid', view_count = 2121, observed_at = T, provenance = 'youtube_batch_get_stats_v1' WHERE youtube_video_id = vR AND milestone_hours = 24;
  UPDATE trendradar_milestones SET status = 'valid', view_count = 1111, observed_at = T, provenance = 'youtube_batch_get_stats_v1', episode_id = epR WHERE youtube_video_id = vS AND milestone_hours = 24;
  res := trendradar_video_obs_promote_v1(500);
  ASSERT (res->>'already_same')::int = 1 AND (res->>'conflict')::int = 1 AND (res->>'promoted')::int = 0, 'T10 identity is part of "same" ' || res::text;
  ASSERT (SELECT attributed_episode_id = epR AND attributed_at = T FROM trendradar_video_inventory WHERE youtube_video_id = vR), 'T10 already_same is finalised on the inventory too';
  ASSERT (SELECT promotion_state = 'conflict' FROM trendradar_video_observations WHERE youtube_video_id = vS AND milestone_hours = 24)
     AND (SELECT detail->>'identity_differs' = 'true' AND detail->>'link_episode_id' = epS::text AND episode_id = epR FROM trendradar_attribution_log WHERE youtube_video_id = vS AND action = 'conflict')
     AND (SELECT episode_id = epR AND view_count = 1111 FROM trendradar_milestones WHERE youtube_video_id = vS AND milestone_hours = 24)
     AND (SELECT attributed_episode_id IS NULL FROM trendradar_video_inventory WHERE youtube_video_id = vS), 'T10 an owner disagreement is logged, the captured row untouched';
  UPDATE app_settings SET value = value - 'lease_until' - 'lease_token' WHERE key = 'trendradar_collector_state';

  -- audit 1: the episode recorder accepts only rows this run claimed, inside their claim, on the claimed clock
  INSERT INTO episodes (podcast_id, title, slug, published_at) VALUES (pod, 'VF teszt ' || vT, 'vf-test-' || gen_random_uuid(), T - interval '1 hour') RETURNING id INTO ep2;
  INSERT INTO episode_youtube_links (episode_id, podcast_id, youtube_video_id, youtube_channel_id, youtube_title, youtube_published_at, youtube_duration_seconds, status, created_at)
    VALUES (ep2, pod, vT, ch, 'Videó ' || vT, T - interval '24 hours 5 minutes', 3600, 'confirmed', T);
  res := trendradar_milestone_claim_v2(1500, 300);
  tok := res->>'token';
  SELECT x INTO row FROM jsonb_array_elements(res->'rows') x WHERE x->>'youtube_video_id' = vT AND x->>'milestone_hours' = '24';
  ASSERT row IS NOT NULL AND row->>'pub' IS NOT NULL AND (SELECT claim_token = tok FROM trendradar_milestones WHERE id = (row->>'id')::bigint), 'A1 claim carries its token and clock';
  res := trendradar_milestone_record_v2(tok, jsonb_build_array(jsonb_build_object('id', row->>'id', 'v', vT, 'r', 'ok', 'n', 42, 'o', T, 'pub', T - interval '25 hours')));
  ASSERT (res->>'stale')::int = 1 AND (res->>'valid')::int = 0, 'A1 another clock refused ' || res::text;
  res := trendradar_milestone_record_v2(tok, jsonb_build_array(jsonb_build_object('id', row->>'id', 'v', vT, 'r', 'ok', 'n', 42, 'o', T)));
  ASSERT (res->>'stale')::int = 1 AND (res->>'valid')::int = 0, 'A1 no clock, no record ' || res::text;
  UPDATE trendradar_milestones SET claim_token = 'tok-other' WHERE id = (row->>'id')::bigint;
  res := trendradar_milestone_record_v2(tok, jsonb_build_array(jsonb_build_object('id', row->>'id', 'v', vT, 'r', 'ok', 'n', 42, 'o', T, 'pub', row->>'pub')));
  ASSERT (res->>'stale')::int = 1 AND (SELECT status = 'pending' AND view_count IS NULL FROM trendradar_milestones WHERE id = (row->>'id')::bigint), 'A1 a row another run holds is refused ' || res::text;
  UPDATE trendradar_milestones SET claim_token = tok, claimed_until = T - interval '1 second' WHERE id = (row->>'id')::bigint;
  res := trendradar_milestone_record_v2(tok, jsonb_build_array(jsonb_build_object('id', row->>'id', 'v', vT, 'r', 'ok', 'n', 42, 'o', T, 'pub', row->>'pub')));
  ASSERT (res->>'stale')::int = 1 AND (SELECT status = 'pending' FROM trendradar_milestones WHERE id = (row->>'id')::bigint), 'A1 an expired claim is refused';
  UPDATE trendradar_milestones SET claimed_until = T + interval '5 minutes' WHERE id = (row->>'id')::bigint;
  res := trendradar_milestone_record_v2(tok, jsonb_build_array(jsonb_build_object('id', row->>'id', 'v', vT, 'r', 'ok', 'n', 42, 'o', T, 'pub', row->>'pub')));
  ASSERT (res->>'valid')::int = 1 AND (res->>'stale')::int = 0
     AND (SELECT status = 'valid' AND view_count = 42 AND claim_token IS NULL FROM trendradar_milestones WHERE id = (row->>'id')::bigint), 'A1 the owning run records normally ' || res::text;
  ASSERT NOT has_function_privilege('service_role', 'public.trendradar_milestone_record_v1(jsonb)', 'execute'), 'A1 the recorder without proof is not callable by workers';
  UPDATE app_settings SET value = value - 'lease_until' - 'lease_token' WHERE key = 'trendradar_collector_state';

  -- Future events are never closed just because 80 verification attempts passed.
  PERFORM trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v','tstVF_long1','p',T-interval '40 days')));
  UPDATE trendradar_video_inventory SET verify_attempts=100 WHERE youtube_video_id='tstVF_long1';
  PERFORM trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v','tstVF_long1','found',true,'ch',ch,'privacy','public','lbc','upcoming','sched',T+interval '60 days','pub',T-interval '40 days')));
  ASSERT (SELECT verify_state='upcoming' AND published_at IS NULL AND verify_attempts=100 AND verify_next_at=T+interval '24 hours' FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'future still waiting after 100 attempts, waiting costs no attempt';
  -- review #10: overdue start backs off; a never-started announcement closes; only a new trusted event reopens, a bounded number of times
  PERFORM trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v','tstVF_long1','found',true,'ch',ch,'privacy','public','lbc','upcoming','sched',T-interval '2 hours','pub',T-interval '40 days')));
  ASSERT (SELECT verify_state='upcoming' AND verify_attempts=101 AND verify_next_at=T+interval '24 hours' FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'overdue start is re-checked with a pause';
  res := trendradar_verify_apply_v1(jsonb_build_array(jsonb_build_object('v','tstVF_long1','found',true,'ch',ch,'privacy','public','lbc','upcoming','sched',T-interval '15 days','pub',T-interval '40 days')));
  ASSERT (res->>'closed')::int=1 AND (SELECT verify_state='closed' AND verify_reason='premiere_never_started' FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'never-started announcement closes';
  res := trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v','tstVF_long1','p',T-interval '40 days')));
  ASSERT (res->>'reopened')::int=0 AND (SELECT verify_state='closed' FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'a plain repeat sighting does not reopen';
  res := trendradar_inventory_ingest_v1(ch,'websub',jsonb_build_array(jsonb_build_object('v','tstVF_long1','u',T)));
  ASSERT (res->>'reopened')::int=1 AND (SELECT verify_state='queued' AND verify_attempts=0 AND reopen_count=1 AND verify_next_at=T FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'a new event reopens once';
  UPDATE trendradar_video_inventory SET verify_state='closed' WHERE youtube_video_id='tstVF_long1';
  res := trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v','tstVF_long1','u',T)));
  ASSERT (res->>'reopened')::int=0, 'the same event does not reopen again';
  PERFORM trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v','tstVF_long1','u',T+interval '1 minute')));
  UPDATE trendradar_video_inventory SET verify_state='closed' WHERE youtube_video_id='tstVF_long1';
  res := trendradar_inventory_ingest_v1(ch,'feed',jsonb_build_array(jsonb_build_object('v','tstVF_long1','u',T+interval '2 minutes')));
  ASSERT (res->>'reopened')::int=0 AND (SELECT reopen_count=2 AND verify_state='closed' FROM trendradar_video_inventory WHERE youtube_video_id='tstVF_long1'), 'reopening is bounded';
  PERFORM trendradar_inventory_ingest_v1(ch,'websub',jsonb_build_array(jsonb_build_object('v',vF,'u',T+interval '3 minutes')));
  ASSERT (SELECT verify_state='channel_mismatch' FROM trendradar_video_inventory WHERE youtube_video_id=vF), 'a proven identity mismatch is never reopened';

  -- 9) privacy and unchanged gates
  ASSERT NOT EXISTS (SELECT 1 FROM unnest(ARRAY['trendradar_channel_watch','trendradar_video_inventory','trendradar_video_observations','trendradar_attribution_log','trendradar_discovery_quota','trendradar_clock_revisions']) tbl
                      CROSS JOIN unnest(ARRAY['anon','authenticated']) ro WHERE has_table_privilege(ro, 'public.' || tbl, 'SELECT') OR has_table_privilege(ro, 'public.' || tbl, 'INSERT')), 'T9 tables closed to visitors';
  ASSERT (SELECT bool_and(c.relrowsecurity) FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('trendradar_channel_watch','trendradar_video_inventory','trendradar_video_observations','trendradar_attribution_log','trendradar_discovery_quota')), 'T9 RLS on';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN unnest(ARRAY['anon','authenticated']) ro WHERE p.pronamespace = 'public'::regnamespace
      AND (p.proname LIKE 'trendradar_websub%' OR p.proname LIKE 'trendradar_video_obs%' OR p.proname LIKE 'trendradar_verify%' OR p.proname LIKE 'trendradar_feed%' OR p.proname LIKE 'trendradar_discovery%'
           OR p.proname LIKE 'trendradar_metadata%' OR p.proname LIKE 'trendradar_inventory%' OR p.proname LIKE 'trendradar_watch%' OR p.proname LIKE 'trendradar_stats%' OR p.proname LIKE 'trendradar_uploads%' OR p.proname LIKE 'trendradar_trusted%' OR p.proname LIKE 'trendradar_milestone_record%' OR p.proname LIKE 'trendradar_milestone_claim%')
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

  RAISE EXCEPTION 'ALL_PASS trendradar video-first: registry, websub (lease/generation/release), sightings, feed, uploads paging, identity, clock revision, budgets, unmatched D1, stale-run refusal, attribution (identity/audit), pre-promotion order, starvation, episode claim proof, upcoming/reopen, privacy';
END $t$;
