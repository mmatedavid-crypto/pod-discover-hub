-- Channels whose Atom feed keeps failing stay covered by the uploads-list fallback.
CREATE OR REPLACE FUNCTION public.trendradar_feed_result_v1(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; iv int := trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240);
  n_ok int := 0; n_nm int := 0; n_fail int := 0; n_new int := 0; res jsonb;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 400 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    IF (r->>'ok') = 'true' THEN
      -- next check lands inside the interval even with a 5-minute scheduler
      UPDATE trendradar_channel_watch SET feed_last_checked_at = now(), feed_last_success_at = now(), feed_last_status = (r->>'status')::int,
             feed_fail_count = 0, feed_last_error = NULL, feed_claimed_until = NULL, feed_baselined = true,
             feed_etag = COALESCE(left(r->>'etag', 300), feed_etag), feed_last_modified = COALESCE(left(r->>'lm', 100), feed_last_modified),
             uploads_reconcile_needed = uploads_reconcile_needed OR COALESCE((r->>'gap')::boolean, false),
             feed_next_check_at = trendradar_feed_next_v1(r->>'c',iv), updated_at = now()
       WHERE youtube_channel_id = r->>'c';
      IF (r->>'nm') = 'true' THEN n_nm := n_nm + 1; ELSE n_ok := n_ok + 1; END IF;
      IF jsonb_typeof(r->'items') = 'array' AND jsonb_array_length(r->'items') > 0 THEN
        res := trendradar_inventory_ingest_v1(r->>'c', 'feed', r->'items');
        n_new := n_new + COALESCE((res->>'new')::int, 0);
      END IF;
    ELSE
      UPDATE trendradar_channel_watch SET feed_last_checked_at = now(), feed_last_status = NULLIF(r->>'status', '')::int,
             feed_fail_count = feed_fail_count + 1, feed_last_error = left(COALESCE(r->>'err', 'fetch_failed'), 200), feed_claimed_until = NULL,
             -- a channel whose feed keeps failing (e.g. HTTP 404) is read through its uploads list instead, at most every 6 hours
             uploads_reconcile_needed = uploads_reconcile_needed OR (feed_fail_count + 1 >= 3 AND (uploads_checked_at IS NULL OR uploads_checked_at < now() - interval '6 hours')),
             feed_next_check_at = now() + trendradar_backoff_v1(feed_fail_count, iv, 360), updated_at = now()
       WHERE youtube_channel_id = r->>'c';
      n_fail := n_fail + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', n_ok, 'not_modified', n_nm, 'failed', n_fail, 'new_videos', n_new);
END $$;
