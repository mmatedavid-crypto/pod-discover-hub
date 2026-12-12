CREATE OR REPLACE FUNCTION public.trendradar_watch_reconcile_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n_new int := 0; n_re int := 0; n_off int := 0; n_t int;
BEGIN
  SELECT count(*) INTO n_t FROM trendradar_trusted_channels_v1();
  INSERT INTO trendradar_channel_watch (youtube_channel_id, topic_url, podcast_count, feed_next_check_at)
  SELECT t.c, 'https://www.youtube.com/xml/feeds/videos.xml?channel_id=' || t.c, t.n, now() + make_interval(secs => abs(hashtext(t.c)) % 1500)
    FROM trendradar_trusted_channels_v1() t ON CONFLICT (youtube_channel_id) DO NOTHING;
  GET DIAGNOSTICS n_new = ROW_COUNT;
  UPDATE trendradar_channel_watch w SET active = true, deactivated_at = NULL, reactivated_at = now(), podcast_count = t.n,
         sub_next_attempt_at = now(), feed_next_check_at = now(), feed_fail_count = 0, updated_at = now()
    FROM trendradar_trusted_channels_v1() t WHERE t.c = w.youtube_channel_id AND NOT w.active;
  GET DIAGNOSTICS n_re = ROW_COUNT;
  UPDATE trendradar_channel_watch w SET podcast_count = t.n, updated_at = now()
    FROM trendradar_trusted_channels_v1() t WHERE t.c = w.youtube_channel_id AND w.podcast_count <> t.n;
    UPDATE trendradar_channel_watch w SET active = false, deactivated_at = now(), podcast_count = 0, updated_at = now()
     WHERE w.active AND NOT EXISTS (SELECT 1 FROM trendradar_trusted_channels_v1() t WHERE t.c = w.youtube_channel_id);
    GET DIAGNOSTICS n_off = ROW_COUNT;
  RETURN jsonb_build_object('trusted', n_t, 'added', n_new, 'reactivated', n_re, 'deactivated', n_off);
END $$;

-- One discovery run at a time; the lease belongs to the run that holds the token.

CREATE OR REPLACE FUNCTION public.trendradar_inventory_ingest_v1(p_channel text, p_source text, p_items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; v text; pub timestamptz; upd timestamptz; n_new int := 0; n_seen int := 0; n_bad int := 0; n int;
  max_h int := COALESCE((SELECT max(x) FROM unnest(trendradar_milestone_hours_v1('active_hours')) x), 720);
BEGIN
  IF p_source NOT IN ('websub','feed','uploads') OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 200 THEN RAISE EXCEPTION 'bad_items'; END IF;
  IF NOT EXISTS (SELECT 1 FROM trendradar_channel_watch WHERE youtube_channel_id = p_channel AND active) THEN
    RETURN jsonb_build_object('new', 0, 'seen', 0, 'ignored', jsonb_array_length(p_items), 'reason', 'channel_not_watched');
  END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_items) x LOOP
    v := r->>'v';
    IF v IS NULL OR v !~ '^[A-Za-z0-9_-]{11}$' THEN n_bad := n_bad + 1; CONTINUE; END IF;
    IF (r->>'d') = 'true' THEN
      UPDATE trendradar_video_inventory SET deleted_hint_at = now(), last_seen_at = now(), updated_at = now()
       WHERE youtube_video_id = v AND youtube_channel_id = p_channel;
      CONTINUE;
    END IF;
    pub := trendradar_ts_v1(r->>'p'); upd := trendradar_ts_v1(r->>'u');
    INSERT INTO trendradar_video_inventory (youtube_video_id, youtube_channel_id, first_seen_source, feed_published_at, feed_updated_at, feed_title, short_hint, verify_state)
    VALUES (v, p_channel, p_source, pub, upd, left(r->>'t', 300), CASE WHEN r ? 's' THEN (r->>'s') = 'true' END,
            'queued')
    ON CONFLICT (youtube_video_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 1 THEN n_new := n_new + 1;
    ELSE
      UPDATE trendradar_video_inventory SET last_seen_at = now(), seen_count = seen_count + 1,
             feed_updated_at = GREATEST(feed_updated_at, upd), feed_title = COALESCE(left(r->>'t', 300), feed_title), updated_at = now()
       WHERE youtube_video_id = v AND youtube_channel_id = p_channel;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n = 1 THEN n_seen := n_seen + 1; ELSE n_bad := n_bad + 1; END IF;  -- same ID under another channel: ignored
    END IF;
  END LOOP;
  RETURN jsonb_build_object('new', n_new, 'seen', n_seen, 'ignored', n_bad);
END $$;


CREATE OR REPLACE FUNCTION public.trendradar_verify_apply_v1(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; i trendradar_video_inventory%ROWTYPE; hrs int[] := trendradar_milestone_hours_v1('active_hours'); g interval := trendradar_milestone_grace_v1();
  pub timestamptz; sched timestamptz; st timestamptz; en timestamptz; clock timestamptz; src text; kind text; lbc text; a int;
  n_ver int := 0; n_up int := 0; n_np int := 0; n_un int := 0; n_mm int := 0; n_closed int := 0; n_sched int := 0; n_missed int := 0; n int;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    SELECT * INTO i FROM trendradar_video_inventory WHERE youtube_video_id = r->>'v' FOR UPDATE;
    IF NOT FOUND OR i.verify_state NOT IN ('queued','upcoming','not_public','unavailable') THEN CONTINUE; END IF;
    a := i.verify_attempts + 1;
    IF (r->>'found') IS DISTINCT FROM 'true' THEN
      IF a >= 6 THEN
        UPDATE trendradar_video_inventory SET verify_state = 'closed', verify_reason = 'unavailable', verify_attempts = a, verify_claimed_until = NULL, updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
        n_closed := n_closed + 1;
      ELSE
        UPDATE trendradar_video_inventory SET verify_state = 'unavailable', verify_reason = 'not_returned', verify_attempts = a, verify_claimed_until = NULL,
               verify_next_at = now() + trendradar_backoff_v1(a - 1, 15, 2880), updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
        n_un := n_un + 1;
      END IF;
      CONTINUE;
    END IF;
    IF (r->>'ch') IS DISTINCT FROM i.youtube_channel_id THEN
      UPDATE trendradar_video_inventory SET verify_state = 'channel_mismatch', verify_reason = 'api_channel_differs', verify_attempts = a, verify_claimed_until = NULL, updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
      n_mm := n_mm + 1; CONTINUE;
    END IF;
    pub := trendradar_ts_v1(r->>'pub'); sched := trendradar_ts_v1(r->>'sched'); st := trendradar_ts_v1(r->>'start'); en := trendradar_ts_v1(r->>'end');
    lbc := COALESCE(r->>'lbc', 'none');
    IF COALESCE(r->>'privacy', '') <> 'public' THEN
      UPDATE trendradar_video_inventory SET verify_state = CASE WHEN a >= 8 THEN 'closed' ELSE 'not_public' END, verify_reason = 'privacy_' || left(COALESCE(r->>'privacy', 'unknown'), 20),
             privacy_status = left(r->>'privacy', 20), title = left(r->>'title', 300), verify_attempts = a, verify_claimed_until = NULL,
             verify_next_at = now() + trendradar_backoff_v1(a - 1, 30, 2880), updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
      n_np := n_np + 1; CONTINUE;
    END IF;
    IF lbc = 'upcoming' OR (st IS NULL AND sched IS NOT NULL AND sched > now()) THEN
      -- an announcement is not a publication: wait for the real start
      UPDATE trendradar_video_inventory SET verify_state = 'upcoming', verify_reason = 'scheduled', video_kind = 'upcoming',
             live_broadcast_content = left(lbc, 20), privacy_status = 'public', snippet_published_at = pub, scheduled_start_at = sched, title = left(r->>'title', 300),
             verify_attempts = a, verify_claimed_until = NULL,
             verify_next_at = LEAST(GREATEST(COALESCE(sched, now()) + interval '5 minutes', now() + interval '15 minutes'), now() + interval '24 hours'), updated_at = now()
       WHERE youtube_video_id = i.youtube_video_id;
      n_up := n_up + 1; CONTINUE;
    END IF;
    IF st IS NOT NULL THEN clock := st; src := 'live_actual_start'; kind := CASE WHEN lbc = 'live' THEN 'live' ELSE 'live_archive_or_premiere' END;
    ELSE clock := pub; src := 'snippet_published_at'; kind := 'upload'; END IF;
    IF clock IS NULL OR clock > now() THEN
      UPDATE trendradar_video_inventory SET verify_state = CASE WHEN a >= 6 THEN 'closed' ELSE 'unavailable' END, verify_reason = 'no_usable_publication_time', verify_attempts = a,
             verify_claimed_until = NULL, verify_next_at = now() + trendradar_backoff_v1(a - 1, 15, 2880), updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
      n_un := n_un + 1; CONTINUE;
    END IF;
    UPDATE trendradar_video_inventory SET verify_state = 'verified', verified_at = now(), verify_reason = NULL, verify_attempts = a, verify_claimed_until = NULL,
           published_at = clock, clock_source = src, video_kind = kind, snippet_published_at = pub, scheduled_start_at = sched, actual_start_at = st, actual_end_at = en,
           live_broadcast_content = left(lbc, 20), privacy_status = 'public', title = left(r->>'title', 300),
           duration_seconds = CASE WHEN (r->>'dur') ~ '^\d{1,7}$' THEN (r->>'dur')::int END, updated_at = now()
     WHERE youtube_video_id = i.youtube_video_id;
    n_ver := n_ver + 1;
    INSERT INTO trendradar_video_observations (youtube_video_id, milestone_hours, published_at, due_at)
    SELECT i.youtube_video_id, h, clock, clock + make_interval(hours => h) FROM unnest(hrs) h
     WHERE clock + make_interval(hours => h) + g >= now() ON CONFLICT (youtube_video_id, milestone_hours) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT; n_sched := n_sched + n;
    INSERT INTO trendradar_video_observations (youtube_video_id, milestone_hours, published_at, due_at, status, last_reason)
    SELECT i.youtube_video_id, h, clock, clock + make_interval(hours => h), 'missed', 'discovered_after_window' FROM unnest(hrs) h
     WHERE clock + make_interval(hours => h) + g < now() ON CONFLICT (youtube_video_id, milestone_hours) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT; n_missed := n_missed + n;
  END LOOP;
  RETURN jsonb_build_object('verified', n_ver, 'upcoming', n_up, 'not_public', n_np, 'unavailable', n_un, 'channel_mismatch', n_mm, 'closed', n_closed,
                            'checkpoints_scheduled', n_sched, 'checkpoints_missed', n_missed);
END $$;

-- Statistics budget: one unit reserved before each batchGetStats call by the run that holds the collector lease.

ALTER TABLE public.trendradar_channel_watch ADD COLUMN uploads_claimed_until timestamptz,
  ADD COLUMN uploads_next_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN uploads_fail_count int NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION public.trendradar_uploads_claim_v1(p_limit int) RETURNS TABLE(youtube_channel_id text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE trendradar_channel_watch w SET uploads_claimed_until=now()+interval '4 minutes',updated_at=now()
   WHERE w.youtube_channel_id IN (SELECT x.youtube_channel_id FROM trendradar_channel_watch x WHERE x.active AND x.uploads_reconcile_needed
      AND x.uploads_next_at<=now() AND (x.uploads_claimed_until IS NULL OR x.uploads_claimed_until<=now())
      ORDER BY x.uploads_checked_at NULLS FIRST LIMIT LEAST(GREATEST(p_limit,1),10) FOR UPDATE SKIP LOCKED)
  RETURNING w.youtube_channel_id;
$$;
CREATE FUNCTION public.trendradar_uploads_result_v1(p_channel text,p_ok boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE trendradar_channel_watch SET uploads_reconcile_needed=NOT p_ok,uploads_claimed_until=NULL,
   uploads_checked_at=CASE WHEN p_ok THEN now() ELSE uploads_checked_at END,
   uploads_fail_count=CASE WHEN p_ok THEN 0 ELSE uploads_fail_count+1 END,
   uploads_next_at=CASE WHEN p_ok THEN now() ELSE now()+trendradar_backoff_v1(uploads_fail_count,15,360) END,updated_at=now()
 WHERE youtube_channel_id=p_channel;
$$;
REVOKE ALL ON FUNCTION public.trendradar_uploads_result_v1(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_uploads_result_v1(text,boolean) TO service_role;
-- New inventory rows whose old feed hint bypassed metadata still need their one official identity check;
-- no catalogue, episode or captured observation changes.
UPDATE public.trendradar_video_inventory SET verify_state='queued',verify_next_at=now() WHERE verify_state='baseline_old';
