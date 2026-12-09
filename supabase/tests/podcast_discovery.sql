-- New-show discovery ledger checks (run with supabase--run_sql; everything is rolled back by the final RAISE).
-- Expected result: ERROR "ALL_PASS ..." — any other error names the failing check.
DO $t$
DECLARE
  res jsonb; n int; day text := to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD'); ukey text;
  pod record; cap int; lead record; cron_before text; cron_after text; st jsonb; blk text;
BEGIN
  ukey := 'youtube_api_usage_' || day;
  SELECT string_agg(jobid || ':' || schedule || ':' || active || ':' || md5(command), ',' ORDER BY jobid) INTO cron_before FROM cron.job;
  SELECT id, rss_url, title INTO pod FROM podcasts WHERE language_decision = 'accept_hungarian' AND rss_url IS NOT NULL AND length(normalized_title) >= 8
    AND NOT EXISTS (SELECT 1 FROM podcast_canonical_mappings m WHERE m.alias_podcast_id = podcasts.id) ORDER BY id LIMIT 1;
  SELECT GREATEST(1, LEAST(90, COALESCE((value ->> 'max_searches_per_day')::int, 20))) INTO cap FROM app_settings WHERE key = 'youtube_scout_controls';

  -- 1. access: nothing for visitors or signed-in users
  IF has_table_privilege('anon', 'public.podcast_discovery_leads', 'SELECT') OR has_table_privilege('authenticated', 'public.podcast_discovery_leads', 'SELECT')
     OR has_table_privilege('anon', 'public.podcast_discovery_runs', 'SELECT') OR has_table_privilege('authenticated', 'public.podcast_discovery_runs', 'INSERT')
     OR has_table_privilege('authenticated', 'public.podcast_discovery_youtube_reservations', 'SELECT') OR has_table_privilege('anon', 'public.podcast_discovery_lease', 'UPDATE')
  THEN RAISE EXCEPTION 'FAIL access: table privilege leaked'; END IF;
  SELECT count(*) INTO n FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname LIKE 'podcast_discovery_%' AND relkind = 'r' AND NOT relrowsecurity;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL access: RLS off on % tables', n; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND (p.proname LIKE 'podcast_discovery_%' OR p.proname LIKE '%youtube_discovery_%' OR p.proname LIKE '%podcast_discovery_run_v1')
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL access: % functions executable by visitors', n; END IF;

  -- 2. shared YouTube budget: no lease, no call
  UPDATE youtube_scout_run_lease SET locked_until = now() - interval '1 second' WHERE id;
  res := reserve_youtube_discovery_units_v1('tst-owner', 1, 0);
  IF res ->> 'reason' <> 'lease_not_held' THEN RAISE EXCEPTION 'FAIL lease: %', res; END IF;
  IF NOT acquire_youtube_scout_run_v1('tst-owner', 60) THEN RAISE EXCEPTION 'FAIL lease: could not take the scout lease'; END IF;
  IF acquire_youtube_scout_run_v1('scout-run', 60) THEN RAISE EXCEPTION 'FAIL lease: scout ran while discovery held it'; END IF;
  DELETE FROM podcast_discovery_youtube_reservations WHERE quota_day = day;
  INSERT INTO app_settings (key, value, updated_at) VALUES (ukey, '{}'::jsonb, now()) ON CONFLICT (key) DO NOTHING;
  UPDATE app_settings SET value = jsonb_build_object('searches', cap - 1, 'other_units', 7, 'units', 7 + 100 * (cap - 1), 'quota_day', 'pacific') WHERE key = ukey;
  res := reserve_youtube_discovery_units_v1('tst-owner', 1, 0);
  IF NOT (res ->> 'ok')::boolean OR (res ->> 'searches_today')::int <> cap THEN RAISE EXCEPTION 'FAIL last free search: %', res; END IF;
  SELECT (value ->> 'searches')::int INTO n FROM app_settings WHERE key = ukey;
  IF n <> cap THEN RAISE EXCEPTION 'FAIL shared counter not incremented: %', n; END IF;
  res := reserve_youtube_discovery_units_v1('tst-owner', 1, 0);
  IF res ->> 'reason' <> 'shared_search_cap' THEN RAISE EXCEPTION 'FAIL shared cap bypassed: %', res; END IF;
  SELECT (value ->> 'searches')::int INTO n FROM app_settings WHERE key = ukey;
  IF n <> cap THEN RAISE EXCEPTION 'FAIL refused call was counted: %', n; END IF;
  -- other units still work and keep the search count
  res := reserve_youtube_discovery_units_v1('tst-owner', 0, 1);
  IF NOT (res ->> 'ok')::boolean OR (res ->> 'other_units_today')::int <> 8 THEN RAISE EXCEPTION 'FAIL other unit: %', res; END IF;
  -- discovery's own share: at most its daily cap even when the shared counter has room
  UPDATE app_settings SET value = value || '{"searches": 0}'::jsonb WHERE key = ukey;
  INSERT INTO podcast_discovery_youtube_reservations (quota_day, owner, searches) VALUES (day, 'x', 3);
  res := reserve_youtube_discovery_units_v1('tst-owner', 1, 0);
  IF res ->> 'reason' <> 'discovery_daily_cap' THEN RAISE EXCEPTION 'FAIL discovery share: %', res; END IF;
  DELETE FROM podcast_discovery_youtube_reservations WHERE owner = 'x';
  -- a quota refusal recorded by either worker stops searches for the day
  IF NOT note_youtube_discovery_search_block_v1('tst-owner', 'quotaExceeded') THEN RAISE EXCEPTION 'FAIL block note'; END IF;
  res := reserve_youtube_discovery_units_v1('tst-owner', 1, 0);
  IF res ->> 'reason' <> 'search_blocked_today' THEN RAISE EXCEPTION 'FAIL search block ignored: %', res; END IF;
  IF note_youtube_discovery_search_block_v1('other-owner', 'x') THEN RAISE EXCEPTION 'FAIL block note without lease'; END IF;
  res := reserve_youtube_discovery_units_v1('tst-owner', 3, 0);
  IF res ->> 'reason' <> 'bad_request' THEN RAISE EXCEPTION 'FAIL oversize request: %', res; END IF;

  -- 3. duplicate check
  res := podcast_discovery_match_known_v1(jsonb_build_array(
    jsonb_build_object('k', 'a', 'rss_url', pod.rss_url),
    jsonb_build_object('k', 'b', 'rss_url', 'https://tst-discovery.invalid/feed.xml', 'title', 'Zzq Tst Nemletezo Musor 9911'),
    jsonb_build_object('k', 'c', 'title', upper(pod.title))));
  IF res -> 0 ->> 'podcast_id' <> pod.id::text OR res -> 0 ->> 'how' <> 'rss' THEN RAISE EXCEPTION 'FAIL match rss: %', res -> 0; END IF;
  IF res -> 1 ->> 'podcast_id' IS NOT NULL OR (res -> 1 ->> 'blocked')::boolean THEN RAISE EXCEPTION 'FAIL match unknown: %', res -> 1; END IF;
  IF res -> 2 ->> 'how' <> 'title' THEN RAISE EXCEPTION 'FAIL match title: %', res -> 2; END IF;
  SELECT rss_url INTO blk FROM podcast_feed_blocklist WHERE rss_url IS NOT NULL LIMIT 1;
  IF blk IS NOT NULL THEN
    res := podcast_discovery_match_known_v1(jsonb_build_array(jsonb_build_object('k', 'x', 'rss_url', blk)));
    IF NOT (res -> 0 ->> 'blocked')::boolean THEN RAISE EXCEPTION 'FAIL blocklisted feed not flagged'; END IF;
  END IF;

  -- 4. leads: evidence accumulates, a pipeline decision is never reopened
  res := podcast_discovery_upsert_leads_v1(jsonb_build_array(jsonb_build_object('lead_key', 'rss:tst-discovery.invalid/feed.xml', 'lane', 'podcast_index', 'title', 'Tst Műsor',
    'rss_url', 'https://tst-discovery.invalid/feed.xml', 'source_urls', jsonb_build_array(jsonb_build_object('url', 'https://a.invalid', 'kind', 'x')),
    'is_new_launch', true, 'decision', 'ready_for_existing_ingest', 'decision_reason', 'declared_hungarian', 'first_episode_at', now() - interval '5 days')));
  IF (res ->> 'inserted')::int <> 1 OR (res ->> 'new_launch_inserted')::int <> 1 THEN RAISE EXCEPTION 'FAIL first save: %', res; END IF;
  res := podcast_discovery_upsert_leads_v1(jsonb_build_array(jsonb_build_object('lead_key', 'rss:tst-discovery.invalid/feed.xml', 'lane', 'podcast_index', 'title', 'Tst Műsor',
    'rss_url', 'https://tst-discovery.invalid/feed.xml', 'source_urls', jsonb_build_array(jsonb_build_object('url', 'https://a.invalid', 'kind', 'x'), jsonb_build_object('url', 'https://b.invalid', 'kind', 'y')),
    'is_new_launch', true, 'decision', 'ready_for_existing_ingest', 'decision_reason', 'declared_hungarian')));
  IF (res ->> 'inserted')::int <> 0 OR (res ->> 'new_launch_inserted')::int <> 0 THEN RAISE EXCEPTION 'FAIL repeat counted as new: %', res; END IF;
  SELECT * INTO lead FROM podcast_discovery_leads WHERE lead_key = 'rss:tst-discovery.invalid/feed.xml';
  IF jsonb_array_length(lead.source_urls) <> 2 THEN RAISE EXCEPTION 'FAIL evidence merge: %', lead.source_urls; END IF;
  UPDATE podcast_discovery_leads SET decision = 'staged' WHERE id = lead.id;
  PERFORM podcast_discovery_upsert_leads_v1(jsonb_build_array(jsonb_build_object('lead_key', 'rss:tst-discovery.invalid/feed.xml', 'lane', 'podcast_index', 'title', 'Tst Műsor',
    'decision', 'rejected_language', 'decision_reason', 'x')));
  SELECT * INTO lead FROM podcast_discovery_leads WHERE id = lead.id;
  IF lead.decision <> 'staged' THEN RAISE EXCEPTION 'FAIL staged lead reopened: %', lead.decision; END IF;
  -- a staged lead whose feed is not in the catalogue stays staged; one that the pipeline imported becomes imported
  PERFORM podcast_discovery_sync_staged_v1();
  SELECT decision INTO blk FROM podcast_discovery_leads WHERE id = lead.id;
  IF blk <> 'staged' THEN RAISE EXCEPTION 'FAIL sync invented an import: %', blk; END IF;
  UPDATE podcast_discovery_leads SET rss_url = pod.rss_url, rss_url_norm = normalize_rss_url(pod.rss_url) WHERE id = lead.id;
  PERFORM podcast_discovery_sync_staged_v1();
  SELECT * INTO lead FROM podcast_discovery_leads WHERE id = lead.id;
  IF lead.decision <> 'imported' OR lead.known_podcast_id <> pod.id THEN RAISE EXCEPTION 'FAIL sync imported: % %', lead.decision, lead.known_podcast_id; END IF;
  BEGIN
    INSERT INTO podcast_discovery_leads (lead_key, lane, title, decision) VALUES ('tst:bad', 'podcast_index', 'x', 'accepted');
    RAISE EXCEPTION 'FAIL unknown decision stored';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- 5. normalized RSS keys and refreshed mutable evidence
  res := podcast_discovery_upsert_leads_v1('[{"lead_key":"rss:tst-discovery.invalid/variants?utm_source=a", "lane":"podcast_index", "title":"Tst Variant", "rss_url":"http://www.tst-discovery.invalid/variants/?utm_source=a", "decision":"needs_review", "language_evidence":{"verified_full_episodes":1}}]'::jsonb);
  IF (res ->> 'inserted')::int <> 1 THEN RAISE EXCEPTION 'FAIL normalized first insert'; END IF;
  res := podcast_discovery_upsert_leads_v1('[{"lead_key":"rss:tst-discovery.invalid/variants", "lane":"podcast_index", "title":"Tst Variant", "rss_url":"https://tst-discovery.invalid/variants", "decision":"new", "language_evidence":{"verified_full_episodes":2}}]'::jsonb);
  IF (res ->> 'inserted')::int <> 0 THEN RAISE EXCEPTION 'FAIL feed variant duplicated'; END IF;
  SELECT * INTO lead FROM podcast_discovery_leads WHERE lead_key='rss:tst-discovery.invalid/variants';
  IF lead.decision <> 'new' OR (lead.language_evidence ->> 'verified_full_episodes')::int <> 2 THEN RAISE EXCEPTION 'FAIL evidence does not justify new decision'; END IF;
  UPDATE podcast_discovery_leads SET decision='imported' WHERE id=lead.id;
  PERFORM podcast_discovery_upsert_leads_v1('[{"lead_key":"rss:tst-discovery.invalid/variants", "lane":"podcast_index", "title":"Tst Variant", "rss_url":"https://tst-discovery.invalid/variants", "decision":"rejected_language", "language_evidence":{"verified_full_episodes":0}}]'::jsonb);
  SELECT * INTO lead FROM podcast_discovery_leads WHERE lead_key='rss:tst-discovery.invalid/variants';
  IF lead.decision <> 'imported' OR (lead.language_evidence ->> 'verified_full_episodes')::int <> 2 THEN RAISE EXCEPTION 'FAIL protected evidence overwritten'; END IF;

  -- 5. lane state: one lane never overwrites another
  PERFORM podcast_discovery_patch_state_v1('tst_a', '{"since_ts": 5}'::jsonb);
  PERFORM podcast_discovery_patch_state_v1('tst_b', '{"idx": 2}'::jsonb);
  PERFORM podcast_discovery_patch_state_v1('tst_a', '{"failures": 1}'::jsonb);
  SELECT value INTO st FROM app_settings WHERE key = 'podcast_discovery_state';
  IF st -> 'tst_a' <> '{"since_ts": 5, "failures": 1}'::jsonb OR st -> 'tst_b' <> '{"idx": 2}'::jsonb THEN RAISE EXCEPTION 'FAIL state patch: %', st; END IF;

  -- 6. one run at a time; no cron or approval setting touched
  IF NOT acquire_podcast_discovery_run_v1('tst-1', 60) THEN
    UPDATE podcast_discovery_lease SET locked_until = now() - interval '1 second';
    IF NOT acquire_podcast_discovery_run_v1('tst-1', 60) THEN RAISE EXCEPTION 'FAIL run lease'; END IF;
  END IF;
  IF acquire_podcast_discovery_run_v1('tst-2', 60) THEN RAISE EXCEPTION 'FAIL two runs at once'; END IF;
  PERFORM release_podcast_discovery_run_v1('tst-2');
  IF acquire_podcast_discovery_run_v1('tst-2', 60) THEN RAISE EXCEPTION 'FAIL foreign release freed the lease'; END IF;
  PERFORM release_podcast_discovery_run_v1('tst-1');
  IF NOT acquire_podcast_discovery_run_v1('tst-2', 60) THEN RAISE EXCEPTION 'FAIL release'; END IF;
  SELECT string_agg(jobid || ':' || schedule || ':' || active || ':' || md5(command), ',' ORDER BY jobid) INTO cron_after FROM cron.job;
  IF cron_before IS DISTINCT FROM cron_after THEN RAISE EXCEPTION 'FAIL cron changed'; END IF;

  RAISE EXCEPTION 'ALL_PASS podcast discovery: access, shared quota, duplicate check, lead protection, sync, state, lease';
END $t$;
