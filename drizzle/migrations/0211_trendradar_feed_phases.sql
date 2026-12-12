-- A channel has a fixed phase in a 25-minute cycle; the 5-minute scheduler therefore checks it
-- within 30 minutes without clustering all 713 checks at the previous sweep's completion time.
CREATE FUNCTION public.trendradar_feed_next_v1(p_channel text,p_interval_minutes int) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=public AS $$
 WITH cfg AS (SELECT GREATEST(p_interval_minutes-5,5)*60 AS secs),
 slot AS (SELECT to_timestamp(floor(extract(epoch from now())/secs)*secs + (abs(hashtext(p_channel)::bigint)%secs)) AS at, secs FROM cfg)
 SELECT at + CASE WHEN at<=now() THEN make_interval(secs=>secs) ELSE interval '0 seconds' END FROM slot;
$$;
REVOKE ALL ON FUNCTION public.trendradar_feed_next_v1(text,int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_feed_next_v1(text,int) TO service_role;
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
             feed_next_check_at = now() + trendradar_backoff_v1(feed_fail_count, iv, 360), updated_at = now()
       WHERE youtube_channel_id = r->>'c';
      n_fail := n_fail + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', n_ok, 'not_modified', n_nm, 'failed', n_fail, 'new_videos', n_new);
END $$;

