-- Second independent audit of the correction pass: episode claim proof, uploads boundary, clock reactivation,
-- per-clock retry allowance, stored-value suppression, audited clock guard, uploads hints excluded from recheck.


ALTER TABLE public.trendradar_milestones ADD COLUMN IF NOT EXISTS claim_token text;
ALTER TABLE public.trendradar_channel_watch ADD COLUMN IF NOT EXISTS uploads_reconcile_started_at timestamptz;


CREATE OR REPLACE FUNCTION public.trendradar_inventory_guard_v1() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.first_seen_at <> OLD.first_seen_at OR NEW.first_seen_source <> OLD.first_seen_source OR NEW.youtube_channel_id <> OLD.youtube_channel_id THEN
    RAISE EXCEPTION 'trendradar_inventory_first_seen_immutable';
  END IF;
  IF OLD.verify_state = 'verified' AND (NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.clock_source IS DISTINCT FROM OLD.clock_source)
     AND (NEW.clock_revision IS DISTINCT FROM OLD.clock_revision + 1
          OR NOT EXISTS (SELECT 1 FROM trendradar_clock_revisions r WHERE r.youtube_video_id = NEW.youtube_video_id AND r.revision = NEW.clock_revision
                           AND r.new_published_at IS NOT DISTINCT FROM NEW.published_at AND r.old_published_at IS NOT DISTINCT FROM OLD.published_at)) THEN
    RAISE EXCEPTION 'trendradar_inventory_clock_immutable';
  END IF;
  IF NEW.clock_revision <> OLD.clock_revision AND NEW.clock_revision <> OLD.clock_revision + 1 THEN RAISE EXCEPTION 'trendradar_inventory_clock_immutable'; END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_uploads_result_v1(p_channel text, p_ok boolean) RETURNS void
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
 -- p_ok no longer closes a gap (only a stored page does); a failure keeps the continuation, and only a long-failing
 -- continuation restarts from the newest page, keeping the boundary of what was known before this reconciliation began.
 UPDATE trendradar_channel_watch SET uploads_claimed_until = NULL,
   uploads_page_token = CASE WHEN NOT p_ok AND uploads_fail_count >= 3 THEN NULL ELSE uploads_page_token END,
   uploads_pages_done = CASE WHEN NOT p_ok AND uploads_fail_count >= 3 THEN 0 ELSE uploads_pages_done END,
   uploads_fail_count = CASE WHEN p_ok THEN uploads_fail_count ELSE uploads_fail_count + 1 END,
   uploads_next_at = CASE WHEN p_ok THEN uploads_next_at ELSE now() + trendradar_backoff_v1(uploads_fail_count, 15, 360) END, updated_at = now()
 WHERE youtube_channel_id = p_channel;
$function$;

CREATE OR REPLACE FUNCTION public.trendradar_uploads_page_v1(p_channel text, p_items jsonb, p_next_token text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE w trendradar_channel_watch%ROWTYPE; n int; last jsonb; known boolean := false; old_enough boolean := false; res jsonb := '{}'::jsonb; pages int; done boolean; why text;
  max_h int := COALESCE((SELECT max(x) FROM unnest(trendradar_milestone_hours_v1('active_hours')) x), 720);
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 50 THEN RAISE EXCEPTION 'bad_items'; END IF;
  SELECT * INTO w FROM trendradar_channel_watch WHERE youtube_channel_id = p_channel FOR UPDATE;
  IF NOT FOUND OR NOT w.active OR NOT w.uploads_reconcile_needed THEN RETURN jsonb_build_object('done', true, 'reason', 'not_needed', 'new', 0); END IF;
  n := jsonb_array_length(p_items);
  IF n > 0 THEN
    last := p_items->(n - 1);
    -- "known" means known before this reconciliation began, never a video an earlier page of it stored
    known := EXISTS (SELECT 1 FROM trendradar_video_inventory i WHERE i.youtube_video_id = last->>'v' AND i.youtube_channel_id = p_channel
                       AND NOT (i.first_seen_source = 'uploads' AND w.uploads_reconcile_started_at IS NOT NULL AND i.first_seen_at >= w.uploads_reconcile_started_at));
    old_enough := COALESCE(trendradar_ts_v1(last->>'p') < now() - make_interval(hours => max_h + 48), false);
    res := trendradar_inventory_ingest_v1(p_channel, 'uploads', p_items);
  END IF;
  pages := w.uploads_pages_done + 1;
  why := CASE WHEN n = 0 THEN 'empty_page' WHEN known THEN 'reached_known_video' WHEN old_enough THEN 'reached_unmeasurable_age'
              WHEN COALESCE(p_next_token, '') = '' THEN 'end_of_playlist' WHEN pages >= 10 THEN 'page_cap' END;
  done := why IS NOT NULL;
  UPDATE trendradar_channel_watch SET uploads_reconcile_needed = NOT done,
         uploads_reconcile_started_at = CASE WHEN done THEN NULL ELSE COALESCE(uploads_reconcile_started_at, now()) END, uploads_page_token = CASE WHEN done THEN NULL ELSE left(p_next_token, 300) END,
         uploads_pages_done = CASE WHEN done THEN 0 ELSE pages END, uploads_claimed_until = CASE WHEN done THEN NULL ELSE uploads_claimed_until END,
         uploads_checked_at = now(), uploads_fail_count = 0, uploads_next_at = now(), updated_at = now()
   WHERE youtube_channel_id = p_channel;
  RETURN jsonb_build_object('done', done, 'reason', COALESCE(why, 'continues'), 'new', COALESCE((res->>'new')::int, 0), 'pages', pages);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_inventory_ingest_v1(p_channel text, p_source text, p_items jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r jsonb; v text; pub timestamptz; upd timestamptz; n_new int := 0; n_seen int := 0; n_bad int := 0; n int; n_reopen int := 0; n_recheck int := 0;
  i trendradar_video_inventory%ROWTYPE;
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
    VALUES (v, p_channel, p_source, pub, upd, left(r->>'t', 300), CASE WHEN r ? 's' THEN (r->>'s') = 'true' END, 'queued')
    ON CONFLICT (youtube_video_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 1 THEN n_new := n_new + 1; CONTINUE; END IF;
    SELECT * INTO i FROM trendradar_video_inventory WHERE youtube_video_id = v AND youtube_channel_id = p_channel FOR UPDATE;
    IF NOT FOUND THEN n_bad := n_bad + 1; CONTINUE; END IF;  -- same ID under another channel: ignored
    n_seen := n_seen + 1;
    IF i.verify_state = 'closed' AND i.reopen_count < 2 AND upd IS NOT NULL AND (i.feed_updated_at IS NULL OR upd > i.feed_updated_at) THEN
      -- a genuinely new availability event on a trusted channel: one more bounded round of identity checks
      -- (a video proven to belong to another channel has its own state and is never reopened)
      UPDATE trendradar_video_inventory SET verify_state = 'queued', verify_attempts = 0, verify_next_at = now(), verify_claimed_until = NULL,
             verify_reason = 'reopened_by_' || p_source, reopen_count = reopen_count + 1 WHERE youtube_video_id = v;
      n_reopen := n_reopen + 1;
    ELSIF p_source <> 'uploads' AND i.verify_state = 'verified' AND NOT i.recheck_needed AND i.recheck_count < 3 AND pub IS NOT NULL AND i.feed_published_at IS NOT NULL
          AND abs(extract(epoch FROM (pub - i.feed_published_at))) > 60 AND i.published_at > now() - make_interval(hours => max_h + 2) THEN
      -- the channel's own feed now states another publication time: ask the official metadata once more
      UPDATE trendradar_video_inventory SET recheck_needed = true, verify_next_at = now(), verify_claimed_until = NULL, feed_published_at = pub WHERE youtube_video_id = v;
      n_recheck := n_recheck + 1;
    END IF;
    UPDATE trendradar_video_inventory SET last_seen_at = now(), seen_count = seen_count + 1,
           feed_updated_at = GREATEST(feed_updated_at, upd), feed_title = COALESCE(left(r->>'t', 300), feed_title), updated_at = now()
     WHERE youtube_video_id = v;
  END LOOP;
  RETURN jsonb_build_object('new', n_new, 'seen', n_seen, 'ignored', n_bad, 'reopened', n_reopen, 'recheck_requested', n_recheck);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_verify_apply_v1(p_rows jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r jsonb; i trendradar_video_inventory%ROWTYPE; hrs int[] := trendradar_milestone_hours_v1('active_hours'); g interval := trendradar_milestone_grace_v1();
  pub timestamptz; sched timestamptz; st timestamptz; en timestamptz; clock timestamptz; src text; kind text; lbc text; a int;
  n_ver int := 0; n_up int := 0; n_np int := 0; n_un int := 0; n_mm int := 0; n_closed int := 0; n_sched int := 0; n_missed int := 0; n_rev int := 0; n_same int := 0; n int; n_sup int;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    SELECT * INTO i FROM trendradar_video_inventory WHERE youtube_video_id = r->>'v' FOR UPDATE;
    IF NOT FOUND OR NOT (i.verify_state IN ('queued','upcoming','not_public','unavailable') OR (i.verify_state = 'verified' AND i.recheck_needed)) THEN CONTINUE; END IF;
    pub := trendradar_ts_v1(r->>'pub'); sched := trendradar_ts_v1(r->>'sched'); st := trendradar_ts_v1(r->>'start'); en := trendradar_ts_v1(r->>'end');
    lbc := COALESCE(r->>'lbc', 'none');

    IF i.verify_state = 'verified' THEN
      -- requested re-check of an already verified clock: only a complete, public, same-channel answer with a real past clock may revise it
      clock := NULL;
      IF (r->>'found') = 'true' AND (r->>'ch') = i.youtube_channel_id AND COALESCE(r->>'privacy', '') = 'public'
         AND NOT (st IS NULL AND (lbc IN ('upcoming','live') OR sched IS NOT NULL)) THEN
        IF st IS NOT NULL THEN clock := st; src := 'live_actual_start'; kind := CASE WHEN lbc = 'live' THEN 'live' ELSE 'live_archive_or_premiere' END;
        ELSE clock := pub; src := 'snippet_published_at'; kind := 'upload'; END IF;
        IF clock > now() THEN clock := NULL; END IF;
      END IF;
      IF clock IS NULL OR clock = i.published_at THEN
        UPDATE trendradar_video_inventory SET recheck_needed = false, recheck_count = recheck_count + 1, verify_claimed_until = NULL, updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
        n_same := n_same + 1; CONTINUE;
      END IF;
      -- open checkpoints of the old clock are closed (their claims with them); captured rows are never touched
      UPDATE trendradar_video_observations SET status = 'missed', last_reason = 'clock_superseded', claimed_until = NULL, claim_token = NULL, updated_at = now()
       WHERE youtube_video_id = i.youtube_video_id AND published_at = i.published_at AND status = 'pending';
      GET DIAGNOSTICS n_sup = ROW_COUNT;
      INSERT INTO trendradar_clock_revisions (youtube_video_id, revision, old_published_at, old_clock_source, new_published_at, new_clock_source, superseded_checkpoints)
      VALUES (i.youtube_video_id, i.clock_revision + 1, i.published_at, i.clock_source, clock, src, n_sup);
      UPDATE trendradar_video_inventory SET published_at = clock, clock_source = src, video_kind = kind, clock_revision = clock_revision + 1, recheck_needed = false,
             recheck_count = recheck_count + 1, snippet_published_at = pub, scheduled_start_at = sched, actual_start_at = st, actual_end_at = en,
             live_broadcast_content = left(lbc, 20), verify_claimed_until = NULL, updated_at = now()
       WHERE youtube_video_id = i.youtube_video_id;
      n_rev := n_rev + 1;
    ELSE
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
      IF COALESCE(r->>'privacy', '') <> 'public' THEN
        UPDATE trendradar_video_inventory SET verify_state = CASE WHEN a >= 8 THEN 'closed' ELSE 'not_public' END, verify_reason = 'privacy_' || left(COALESCE(r->>'privacy', 'unknown'), 20),
               privacy_status = left(r->>'privacy', 20), title = left(r->>'title', 300), verify_attempts = a, verify_claimed_until = NULL,
               verify_next_at = now() + trendradar_backoff_v1(a - 1, 30, 2880), updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
        n_np := n_np + 1; CONTINUE;
      END IF;
      IF st IS NULL AND (lbc IN ('upcoming','live') OR sched IS NOT NULL) THEN
        IF sched IS NOT NULL AND sched < now() - interval '14 days' THEN
          -- announced, never started for two weeks: closed (a new feed/notification event may reopen it)
          UPDATE trendradar_video_inventory SET verify_state = 'closed', verify_reason = 'premiere_never_started', scheduled_start_at = sched, verify_attempts = a,
                 verify_claimed_until = NULL, updated_at = now() WHERE youtube_video_id = i.youtube_video_id;
          n_closed := n_closed + 1; CONTINUE;
        END IF;
        -- an announcement is not a publication. A known future start is simply waited for (no failure counted);
        -- an overdue start is re-checked with a growing pause.
        UPDATE trendradar_video_inventory SET verify_state = 'upcoming', verify_reason = 'scheduled', video_kind = 'upcoming',
               live_broadcast_content = left(lbc, 20), privacy_status = 'public', snippet_published_at = pub, scheduled_start_at = sched, title = left(r->>'title', 300),
               verify_attempts = CASE WHEN sched > now() THEN i.verify_attempts ELSE a END, verify_claimed_until = NULL,
               verify_next_at = CASE WHEN sched > now() THEN LEAST(sched + interval '5 minutes', now() + interval '24 hours')
                                     ELSE now() + LEAST(trendradar_backoff_v1(LEAST(a - 1, 7), 15, 1440), interval '24 hours') END, updated_at = now()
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
    END IF;
    -- a clock that returns after a revision gets its own still reachable, never captured checkpoints back
    UPDATE trendradar_video_observations SET status = 'pending', last_reason = NULL, attempts = 0, claimed_until = NULL, claim_token = NULL, updated_at = now()
     WHERE youtube_video_id = i.youtube_video_id AND published_at = clock AND status = 'missed' AND last_reason = 'clock_superseded' AND due_at + g >= now()
       AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations o2 WHERE o2.youtube_video_id = i.youtube_video_id AND o2.milestone_hours = trendradar_video_observations.milestone_hours
                         AND o2.status = 'valid' AND o2.observed_at >= trendradar_video_observations.due_at AND o2.observed_at <= trendradar_video_observations.due_at + g);
    -- checkpoints of the (new) clock; an age already captured inside this clock's window is not scheduled again
    INSERT INTO trendradar_video_observations (youtube_video_id, milestone_hours, published_at, due_at)
    SELECT i.youtube_video_id, h, clock, clock + make_interval(hours => h) FROM unnest(hrs) h
     WHERE clock + make_interval(hours => h) + g >= now()
       AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations o2 WHERE o2.youtube_video_id = i.youtube_video_id AND o2.milestone_hours = h AND o2.status = 'valid'
                         AND o2.observed_at >= clock + make_interval(hours => h) AND o2.observed_at <= clock + make_interval(hours => h) + g)
    ON CONFLICT (youtube_video_id, milestone_hours, published_at) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT; n_sched := n_sched + n;
    INSERT INTO trendradar_video_observations (youtube_video_id, milestone_hours, published_at, due_at, status, last_reason)
    SELECT i.youtube_video_id, h, clock, clock + make_interval(hours => h), 'missed', 'discovered_after_window' FROM unnest(hrs) h
     WHERE clock + make_interval(hours => h) + g < now()
       AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations o2 WHERE o2.youtube_video_id = i.youtube_video_id AND o2.milestone_hours = h AND o2.status = 'valid'
                         AND o2.observed_at >= clock + make_interval(hours => h) AND o2.observed_at <= clock + make_interval(hours => h) + g)
    ON CONFLICT (youtube_video_id, milestone_hours, published_at) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT; n_missed := n_missed + n;
  END LOOP;
  RETURN jsonb_build_object('verified', n_ver, 'upcoming', n_up, 'not_public', n_np, 'unavailable', n_un, 'channel_mismatch', n_mm, 'closed', n_closed,
                            'checkpoints_scheduled', n_sched, 'checkpoints_missed', n_missed, 'clock_revised', n_rev, 'clock_confirmed', n_same);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_video_obs_claim_v1(p_token text, p_limit integer, p_lease_seconds integer DEFAULT 300) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v jsonb; hrs int[] := trendradar_milestone_hours_v1('active_hours'); g interval := trendradar_milestone_grace_v1(); mxa int; v_rows jsonb;
  lease interval := make_interval(secs => LEAST(GREATEST(p_lease_seconds, 60), 900)); max_h int;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR SHARE;
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') OR COALESCE((v->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('acquired', false);
  END IF;
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  SELECT max(x) INTO max_h FROM unnest(hrs) x;
  IF max_h IS NOT NULL THEN
    INSERT INTO trendradar_video_observations (youtube_video_id, milestone_hours, published_at, due_at)
    SELECT i.youtube_video_id, h, i.published_at, i.published_at + make_interval(hours => h)
      FROM trendradar_video_inventory i CROSS JOIN unnest(hrs) h
     WHERE i.verify_state = 'verified' AND i.published_at > now() - make_interval(hours => max_h + 2)
       AND i.published_at + make_interval(hours => h) + g >= now()
       AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations o2 WHERE o2.youtube_video_id = i.youtube_video_id AND o2.milestone_hours = h
                         AND (o2.published_at = i.published_at OR (o2.status = 'valid' AND o2.observed_at >= i.published_at + make_interval(hours => h)
                              AND o2.observed_at <= i.published_at + make_interval(hours => h) + g)))
    ON CONFLICT (youtube_video_id, milestone_hours, published_at) DO NOTHING;
  END IF;
  UPDATE trendradar_video_observations o
     SET status = CASE o.last_reason WHEN 'missing' THEN 'unavailable' WHEN 'invalid' THEN 'invalid' ELSE 'missed' END,
         last_reason = COALESCE(o.last_reason, 'not_measured_in_window'), claimed_until = NULL, claim_token = NULL, updated_at = now()
   WHERE o.status = 'pending' AND o.due_at + g < now();
  WITH due AS (
    SELECT o.id FROM trendradar_video_observations o
      JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id AND i.verify_state = 'verified' AND i.published_at = o.published_at
      JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id AND w.active
     WHERE o.status = 'pending' AND o.due_at <= now() AND o.due_at + g >= now() AND o.milestone_hours = ANY (hrs)
       AND (o.claimed_until IS NULL OR o.claimed_until <= now())
       AND o.attempts < CASE WHEN EXISTS (SELECT 1 FROM trendradar_video_observations u WHERE u.youtube_video_id = o.youtube_video_id
                                            AND u.published_at = o.published_at AND u.status = 'unavailable' AND u.milestone_hours < o.milestone_hours) THEN 1 ELSE mxa END
     ORDER BY o.due_at, o.id LIMIT LEAST(GREATEST(p_limit, 1), 1500) FOR UPDATE OF o SKIP LOCKED),
  upd AS (UPDATE trendradar_video_observations o SET claimed_until = now() + lease, claim_token = p_token, last_attempt_at = now(), updated_at = now()
            FROM due WHERE o.id = due.id RETURNING o.id, o.youtube_video_id, o.milestone_hours, o.due_at, o.attempts, o.published_at)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'youtube_video_id', youtube_video_id, 'milestone_hours', milestone_hours,
                                               'due_at', due_at, 'attempts', attempts, 'pub', published_at) ORDER BY due_at, id), '[]'::jsonb) INTO v_rows FROM upd;
  RETURN jsonb_build_object('acquired', true, 'rows', v_rows);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_video_obs_record_v2(p_token text, p_rows jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v jsonb; r jsonb; m trendradar_video_observations%ROWTYPE; g interval := trendradar_milestone_grace_v1(); mxa int; lim int; xp timestamptz;
  o timestamptz; kind text; n_valid int := 0; n_retry int := 0; n_closed int := 0; n_late int := 0; n_skipped int := 0; n_stale int := 0;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR SHARE;
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') OR COALESCE((v->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('lease_lost', true, 'valid', 0, 'retry', 0, 'closed', 0, 'late', 0, 'skipped', 0, 'stale', jsonb_array_length(p_rows));
  END IF;
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    IF COALESCE(r->>'id', '') !~ '^\d{1,18}$' THEN n_skipped := n_skipped + 1; CONTINUE; END IF;
    SELECT * INTO m FROM trendradar_video_observations WHERE id = (r->>'id')::bigint AND youtube_video_id = r->>'v' FOR UPDATE;
    IF NOT FOUND OR m.status <> 'pending' THEN n_skipped := n_skipped + 1; CONTINUE; END IF;
    xp := trendradar_ts_v1(r->>'pub');
    IF m.claim_token IS DISTINCT FROM p_token OR m.claimed_until IS NULL OR m.claimed_until <= now() OR xp IS NULL OR xp <> m.published_at THEN
      n_stale := n_stale + 1; CONTINUE;  -- not our current claim, or the clock moved: leave the row exactly as it is
    END IF;
    BEGIN o := (r->>'o')::timestamptz; EXCEPTION WHEN others THEN o := NULL; END;
    IF o IS NULL OR o > now() + interval '2 minutes' OR o < now() - interval '2 minutes' OR LEAST(o, clock_timestamp()) < m.due_at THEN
      UPDATE trendradar_video_observations SET claimed_until = NULL, claim_token = NULL, updated_at = now() WHERE id = m.id;
      n_skipped := n_skipped + 1; CONTINUE;
    END IF;
    o := LEAST(o, clock_timestamp());
    kind := r->>'r';
    IF kind = 'ok' AND COALESCE(r->>'n', '') !~ '^\d{1,16}$' THEN kind := 'invalid'; END IF;
    IF kind = 'ok' THEN
      IF o > m.due_at + g THEN
        UPDATE trendradar_video_observations SET status = 'missed', last_reason = 'observed_after_window', attempts = attempts + 1, claimed_until = NULL, claim_token = NULL, updated_at = now() WHERE id = m.id;
        n_late := n_late + 1;
      ELSE
        UPDATE trendradar_video_observations SET status = 'valid', view_count = (r->>'n')::bigint, observed_at = o, provenance = 'youtube_batch_get_stats_v1',
               attempts = attempts + 1, last_reason = NULL, claimed_until = NULL, claim_token = NULL, updated_at = now() WHERE id = m.id;
        n_valid := n_valid + 1;
      END IF;
    ELSIF kind IN ('missing', 'invalid') THEN
      lim := CASE WHEN EXISTS (SELECT 1 FROM trendradar_video_observations u WHERE u.youtube_video_id = m.youtube_video_id
                                 AND u.published_at = m.published_at AND u.status = 'unavailable' AND u.milestone_hours < m.milestone_hours) THEN 1 ELSE mxa END;
      IF m.attempts + 1 >= lim OR o > m.due_at + g THEN
        UPDATE trendradar_video_observations SET status = CASE kind WHEN 'missing' THEN 'unavailable' ELSE 'invalid' END, last_reason = kind,
               attempts = attempts + 1, claimed_until = NULL, claim_token = NULL, updated_at = now() WHERE id = m.id;
        n_closed := n_closed + 1;
      ELSE
        UPDATE trendradar_video_observations SET last_reason = kind, attempts = attempts + 1, claimed_until = NULL, claim_token = NULL, updated_at = now() WHERE id = m.id;
        n_retry := n_retry + 1;
      END IF;
    ELSE
      UPDATE trendradar_video_observations SET claimed_until = NULL, claim_token = NULL, updated_at = now() WHERE id = m.id;
      n_skipped := n_skipped + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('lease_lost', false, 'valid', n_valid, 'retry', n_retry, 'closed', n_closed, 'late', n_late, 'skipped', n_skipped, 'stale', n_stale);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_milestone_claim_v2(p_limit integer, p_lease_seconds integer DEFAULT 300) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_state jsonb; hrs int[]; g interval; mxa int; lease interval := make_interval(secs => LEAST(GREATEST(p_lease_seconds, 60), 900));
  v_token text := gen_random_uuid()::text; v_rows jsonb; dc jsonb; v_pre jsonb;
BEGIN
  SELECT value INTO v_state FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  IF v_state IS NULL THEN RAISE EXCEPTION 'trendradar_state_missing'; END IF;
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz > now() THEN
    RETURN jsonb_build_object('acquired', false);
  END IF;
  UPDATE app_settings SET value = v_state || jsonb_build_object('lease_until', now() + lease, 'lease_started_at', now(), 'lease_token', v_token), updated_at = now()
   WHERE key = 'trendradar_collector_state';
  SELECT value INTO dc FROM app_settings WHERE key = 'trendradar_discovery_controls';
  IF (dc->>'enabled') = 'true' AND COALESCE(dc->>'promote_enabled', 'true') <> 'false' THEN
    v_pre := trendradar_video_obs_promote_v1(500);
  END IF;
  PERFORM trendradar_milestone_enroll_v1();
  hrs := trendradar_milestone_hours_v1('active_hours'); g := trendradar_milestone_grace_v1();
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  WITH el AS MATERIALIZED (SELECT e.youtube_video_id AS v, e.published_at AS pub FROM trendradar_milestone_eligible_v1 e),
  due AS (
    SELECT m.id FROM trendradar_milestones m JOIN el ON el.v = m.youtube_video_id AND el.pub = m.published_at
    WHERE m.status = 'pending' AND m.due_at <= now() AND m.due_at + g >= now() AND m.milestone_hours = ANY (hrs)
      AND (m.claimed_until IS NULL OR m.claimed_until <= now())
      AND m.attempts < CASE WHEN EXISTS (SELECT 1 FROM trendradar_milestones u WHERE u.youtube_video_id = m.youtube_video_id
                                           AND u.status = 'unavailable' AND u.milestone_hours < m.milestone_hours) THEN 1 ELSE mxa END
      AND NOT EXISTS (SELECT 1 FROM trendradar_video_observations vo WHERE vo.youtube_video_id = m.youtube_video_id AND vo.milestone_hours = m.milestone_hours
                        AND vo.status = 'valid' AND (vo.promotion_state IS NULL OR vo.promotion_state = 'window_mismatch') AND vo.observed_at >= m.due_at AND vo.observed_at <= m.due_at + g)
    ORDER BY m.due_at, m.id
    LIMIT LEAST(GREATEST(p_limit, 1), 1500)
    FOR UPDATE OF m SKIP LOCKED),
  upd AS (
    UPDATE trendradar_milestones m SET claimed_until = now() + lease, claim_token = v_token, last_attempt_at = now(), updated_at = now()
      FROM due WHERE m.id = due.id
    RETURNING m.id, m.youtube_video_id, m.milestone_hours, m.due_at, m.attempts, m.published_at)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'youtube_video_id', youtube_video_id, 'milestone_hours', milestone_hours,
                                               'due_at', due_at, 'attempts', attempts, 'pub', published_at) ORDER BY due_at, id), '[]'::jsonb)
    INTO v_rows FROM upd;
  RETURN jsonb_build_object('acquired', true, 'token', v_token, 'rows', v_rows, 'pre_promote', v_pre);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_milestone_record_v2(p_token text, p_rows jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v jsonb; own jsonb; n_all int; n_own int; res jsonb;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR SHARE;
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') OR COALESCE((v->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('lease_lost', true, 'valid', 0, 'retry', 0, 'closed', 0, 'late', 0, 'skipped', 0, 'stale', 0);
  END IF;
  IF jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'bad_rows'; END IF;
  n_all := jsonb_array_length(p_rows);
  -- only rows this run claimed itself, still inside their claim, on the publication clock they were claimed on
  SELECT COALESCE(jsonb_agg(r), '[]'::jsonb), count(*) INTO own, n_own
    FROM jsonb_array_elements(p_rows) r
    JOIN trendradar_milestones m ON m.id = CASE WHEN r->>'id' ~ '^\d{1,18}$' THEN (r->>'id')::bigint END AND m.youtube_video_id = r->>'v'
   WHERE m.claim_token = p_token AND m.claimed_until > now() AND m.published_at = trendradar_ts_v1(r->>'pub');
  res := CASE WHEN n_own > 0 THEN trendradar_milestone_record_v1(own) ELSE jsonb_build_object('valid', 0, 'retry', 0, 'closed', 0, 'late', 0, 'skipped', 0) END;
  UPDATE trendradar_milestones SET claim_token = NULL WHERE claim_token = p_token AND (claimed_until IS NULL OR status <> 'pending');
  RETURN res || jsonb_build_object('lease_lost', false, 'stale', n_all - n_own);
END $function$;
-- the recorder without proof is reachable only through the proving wrapper above
REVOKE ALL ON FUNCTION public.trendradar_milestone_record_v1(jsonb) FROM PUBLIC, anon, authenticated, service_role;
