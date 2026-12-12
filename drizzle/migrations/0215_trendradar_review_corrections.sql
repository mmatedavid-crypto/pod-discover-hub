-- TrendRadar early discovery: independent-review correction pass (2026-12-12). Additive.
-- 1 pre-promotion before new stats, 2 attribution identity/audit, 3 promotion race, 4 hub lease + request generation,
-- 5 uploads continuation, 7 released (not failed) unsent requests, 8 claim/record proof, 9 audited clock revision,
-- 10 upcoming/reopen, 11 claim bookkeeping. Captured values and their times stay immutable.

ALTER TABLE public.trendradar_channel_watch
  ADD COLUMN IF NOT EXISTS sub_request_gen bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sub_verified_gen bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sub_prev_status text,
  ADD COLUMN IF NOT EXISTS uploads_page_token text,
  ADD COLUMN IF NOT EXISTS uploads_pages_done integer NOT NULL DEFAULT 0;
ALTER TABLE public.trendradar_video_inventory
  ADD COLUMN IF NOT EXISTS clock_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recheck_needed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recheck_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reopen_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.trendradar_video_observations ADD COLUMN IF NOT EXISTS claim_token text;
CREATE INDEX IF NOT EXISTS trvi_recheck ON public.trendradar_video_inventory (verify_next_at) WHERE recheck_needed;

-- One checkpoint row per (video, age, publication clock): a corrected clock gets its own rows, a captured row keeps its own.
CREATE UNIQUE INDEX IF NOT EXISTS trvo_video_hours_clock ON public.trendradar_video_observations (youtube_video_id, milestone_hours, published_at);
ALTER TABLE public.trendradar_video_observations DROP CONSTRAINT IF EXISTS trendradar_video_observations_youtube_video_id_milestone_ho_key;
CREATE INDEX IF NOT EXISTS trvo_video_hours ON public.trendradar_video_observations (youtube_video_id, milestone_hours);

CREATE TABLE IF NOT EXISTS public.trendradar_clock_revisions (
  id bigserial PRIMARY KEY,
  youtube_video_id text NOT NULL,
  revision integer NOT NULL,
  old_published_at timestamptz NOT NULL, old_clock_source text,
  new_published_at timestamptz NOT NULL, new_clock_source text,
  superseded_checkpoints integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (youtube_video_id, revision)
);
ALTER TABLE public.trendradar_clock_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trendradar_clock_revisions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.trendradar_clock_revisions TO service_role;
REVOKE ALL ON SEQUENCE public.trendradar_clock_revisions_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.trendradar_clock_revisions_id_seq TO service_role;

-- A verified clock changes only through an audited revision (revision number + 1).
CREATE OR REPLACE FUNCTION public.trendradar_inventory_guard_v1() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.first_seen_at <> OLD.first_seen_at OR NEW.first_seen_source <> OLD.first_seen_source OR NEW.youtube_channel_id <> OLD.youtube_channel_id THEN
    RAISE EXCEPTION 'trendradar_inventory_first_seen_immutable';
  END IF;
  IF OLD.verify_state = 'verified' AND (NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.clock_source IS DISTINCT FROM OLD.clock_source)
     AND NEW.clock_revision IS DISTINCT FROM OLD.clock_revision + 1 THEN
    RAISE EXCEPTION 'trendradar_inventory_clock_immutable';
  END IF;
  IF NEW.clock_revision <> OLD.clock_revision AND NEW.clock_revision <> OLD.clock_revision + 1 THEN RAISE EXCEPTION 'trendradar_inventory_clock_immutable'; END IF;
  RETURN NEW;
END $function$;

-- ───────────── WebSub: request generation, real lease, released (not failed) unsent requests ─────────────
DROP FUNCTION IF EXISTS public.trendradar_websub_claim_v1(integer, integer);
CREATE FUNCTION public.trendradar_websub_claim_v1(p_limit integer, p_renew_before_hours integer DEFAULT 36)
 RETURNS TABLE(youtube_channel_id text, topic_url text, callback_token text, hub_secret text, renewal boolean, request_gen bigint)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
#variable_conflict use_column
BEGIN
  UPDATE trendradar_channel_watch SET sub_status = 'expired', sub_last_error = 'lease_expired', sub_next_attempt_at = now(), updated_at = now()
   WHERE sub_status = 'verified' AND sub_lease_expires_at < now();
  UPDATE trendradar_channel_watch SET sub_status = 'failed', sub_last_error = 'hub_did_not_verify', sub_claimed_until = NULL,
         sub_next_attempt_at = now() + trendradar_backoff_v1(sub_attempts, 15, 720), updated_at = now()
   WHERE sub_status = 'pending' AND sub_requested_at < now() - interval '30 minutes';
  RETURN QUERY
  WITH pick AS (
    SELECT w.youtube_channel_id AS c, (w.sub_status = 'verified') AS ren, w.sub_status AS prev FROM trendradar_channel_watch w
     WHERE w.active AND (w.sub_claimed_until IS NULL OR w.sub_claimed_until <= now()) AND w.sub_next_attempt_at <= now()
       AND (w.sub_status IN ('none','failed','expired','denied','unsubscribed')
         -- renew before the real expiry: the configured lead time, but never more than half of the lease the hub actually granted
         OR (w.sub_status = 'verified' AND w.sub_lease_expires_at <= now() + LEAST(make_interval(hours => LEAST(GREATEST(p_renew_before_hours, 1), 120)),
                                                                                make_interval(secs => GREATEST(COALESCE(w.sub_lease_seconds, 0) / 2, 300)))))
     ORDER BY (w.sub_status = 'verified'), w.sub_next_attempt_at, w.youtube_channel_id
     LIMIT LEAST(GREATEST(p_limit, 1), 300) FOR UPDATE SKIP LOCKED)
  UPDATE trendradar_channel_watch w
     SET sub_claimed_until = now() + interval '5 minutes', sub_requested_at = now(), sub_attempts = w.sub_attempts + 1, sub_prev_status = pick.prev,
         sub_request_gen = w.sub_request_gen + 1, sub_status = CASE WHEN pick.ren THEN 'verified' ELSE 'pending' END, updated_at = now()
    FROM pick WHERE w.youtube_channel_id = pick.c
  RETURNING w.youtube_channel_id, w.topic_url, w.callback_token, w.hub_secret, pick.ren, w.sub_request_gen;
END $function$;

-- Rows: {c, g (request generation), ok, status, err} or {c, g, skip:true} for a request that was never sent.
-- A result of an older generation changes nothing (a newer claim owns the row).
CREATE OR REPLACE FUNCTION public.trendradar_websub_request_result_v1(p_rows jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r jsonb; g bigint; n int; n_ok int := 0; n_fail int := 0; n_rel int := 0; n_stale int := 0;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 300 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    g := CASE WHEN (r->>'g') ~ '^\d{1,18}$' THEN (r->>'g')::bigint END;
    IF (r->>'skip') = 'true' THEN
      -- not sent (run out of time): give the claim back; no attempt, no backoff, nothing for the hub to verify
      UPDATE trendradar_channel_watch SET sub_claimed_until = NULL, sub_attempts = GREATEST(sub_attempts - 1, 0), sub_requested_at = NULL, sub_next_attempt_at = now(),
             sub_status = CASE WHEN sub_status = 'pending' THEN COALESCE(sub_prev_status, 'none') ELSE sub_status END, updated_at = now()
       WHERE youtube_channel_id = r->>'c' AND (g IS NULL OR sub_request_gen = g) AND sub_verified_gen < sub_request_gen;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n = 1 THEN n_rel := n_rel + 1; ELSE n_stale := n_stale + 1; END IF;
    ELSIF (r->>'ok') = 'true' THEN
      UPDATE trendradar_channel_watch SET sub_accepted_at = now(), sub_http_status = (r->>'status')::int, sub_last_error = NULL, sub_claimed_until = NULL,
             sub_next_attempt_at = CASE WHEN sub_status = 'verified'
               THEN now() + GREATEST(interval '5 minutes', LEAST(interval '6 hours', (sub_lease_expires_at - now()) / 3))
               ELSE now() + interval '30 minutes' END, updated_at = now()
       WHERE youtube_channel_id = r->>'c' AND (g IS NULL OR sub_request_gen = g);
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n = 1 THEN n_ok := n_ok + 1; ELSE n_stale := n_stale + 1; END IF;
    ELSE
      -- a failure reported after the hub already confirmed this very request is not a failure
      UPDATE trendradar_channel_watch SET sub_http_status = NULLIF(r->>'status', '')::int, sub_last_error = left(COALESCE(r->>'err', 'request_failed'), 200),
             sub_claimed_until = NULL, sub_status = CASE WHEN sub_status = 'pending' THEN 'failed' ELSE sub_status END,
             sub_next_attempt_at = now() + trendradar_backoff_v1(sub_attempts, 15, 720), updated_at = now()
       WHERE youtube_channel_id = r->>'c' AND (g IS NULL OR sub_request_gen = g) AND sub_verified_gen < sub_request_gen;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n = 1 THEN n_fail := n_fail + 1; ELSE n_stale := n_stale + 1; END IF;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('accepted', n_ok, 'failed', n_fail, 'released', n_rel, 'stale', n_stale);
END $function$;

-- The hub's GET. One confirmation per request of ours: it stores the lease the hub really granted. A repeated GET for an
-- already confirmed, unexpired subscription is answered (the intent still holds) but extends nothing.
CREATE OR REPLACE FUNCTION public.trendradar_websub_verify_v1(p_channel text, p_mode text, p_lease_seconds integer) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE w trendradar_channel_watch%ROWTYPE; v_lease int;
BEGIN
  SELECT * INTO w FROM trendradar_channel_watch WHERE youtube_channel_id = p_channel FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_mode = 'subscribe' THEN
    IF NOT w.active OR p_lease_seconds IS NULL OR p_lease_seconds <= 0 THEN RETURN false; END IF;
    IF w.sub_request_gen > w.sub_verified_gen AND w.sub_requested_at IS NOT NULL AND w.sub_requested_at >= now() - interval '60 minutes' THEN
      v_lease := LEAST(p_lease_seconds, 2592000);  -- never rounded up
      UPDATE trendradar_channel_watch SET sub_status = 'verified', sub_verified_at = now(), sub_verify_count = sub_verify_count + 1, sub_verified_gen = sub_request_gen,
             sub_lease_seconds = v_lease, sub_lease_expires_at = now() + make_interval(secs => v_lease), sub_attempts = 0, sub_last_error = NULL,
             sub_claimed_until = NULL, sub_next_attempt_at = now(), updated_at = now()
       WHERE youtube_channel_id = p_channel;
      RETURN true;
    END IF;
    RETURN w.sub_status = 'verified' AND w.sub_lease_expires_at > now();
  ELSIF p_mode = 'unsubscribe' THEN
    IF w.active THEN RETURN false; END IF;
    UPDATE trendradar_channel_watch SET sub_status = 'unsubscribed', sub_lease_expires_at = NULL, updated_at = now() WHERE youtube_channel_id = p_channel;
    RETURN true;
  ELSIF p_mode = 'denied' THEN
    UPDATE trendradar_channel_watch SET sub_status = 'denied', sub_last_error = 'hub_denied', sub_claimed_until = NULL,
           sub_next_attempt_at = now() + interval '24 hours', updated_at = now() WHERE youtube_channel_id = p_channel;
    RETURN true;
  END IF;
  RETURN false;
END $function$;

-- ───────────── Uploads gap: the gap is cleared only by a fetched and stored page; long gaps continue ─────────────
DROP FUNCTION IF EXISTS public.trendradar_uploads_claim_v1(integer);
CREATE FUNCTION public.trendradar_uploads_claim_v1(p_limit integer) RETURNS TABLE(youtube_channel_id text, page_token text)
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  UPDATE trendradar_channel_watch w SET uploads_claimed_until = now() + interval '4 minutes', updated_at = now()
   WHERE w.youtube_channel_id IN (SELECT x.youtube_channel_id FROM trendradar_channel_watch x WHERE x.active AND x.uploads_reconcile_needed
      AND x.uploads_next_at <= now() AND (x.uploads_claimed_until IS NULL OR x.uploads_claimed_until <= now())
      ORDER BY x.uploads_checked_at NULLS FIRST LIMIT LEAST(GREATEST(p_limit, 1), 10) FOR UPDATE SKIP LOCKED)
  RETURNING w.youtube_channel_id, w.uploads_page_token;
$function$;

-- Failure (or the old one-page acknowledgement). After two failures the continuation restarts from the newest page.
CREATE OR REPLACE FUNCTION public.trendradar_uploads_result_v1(p_channel text, p_ok boolean) RETURNS void
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
 UPDATE trendradar_channel_watch SET uploads_reconcile_needed = NOT p_ok, uploads_claimed_until = NULL,
   uploads_checked_at = CASE WHEN p_ok THEN now() ELSE uploads_checked_at END,
   uploads_page_token = CASE WHEN p_ok OR uploads_fail_count >= 1 THEN NULL ELSE uploads_page_token END,
   uploads_pages_done = CASE WHEN p_ok OR uploads_fail_count >= 1 THEN 0 ELSE uploads_pages_done END,
   uploads_fail_count = CASE WHEN p_ok THEN 0 ELSE uploads_fail_count + 1 END,
   uploads_next_at = CASE WHEN p_ok THEN now() ELSE now() + trendradar_backoff_v1(uploads_fail_count, 15, 360) END, updated_at = now()
 WHERE youtube_channel_id = p_channel;
$function$;

-- One fetched page (newest first). Done when the page reaches a video we already knew, videos too old to measure,
-- the end of the playlist, or the page cap; otherwise the next page token is kept and the gap stays open.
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
    known := EXISTS (SELECT 1 FROM trendradar_video_inventory i WHERE i.youtube_video_id = last->>'v' AND i.youtube_channel_id = p_channel);
    old_enough := COALESCE(trendradar_ts_v1(last->>'p') < now() - make_interval(hours => max_h + 48), false);
    res := trendradar_inventory_ingest_v1(p_channel, 'uploads', p_items);
  END IF;
  pages := w.uploads_pages_done + 1;
  why := CASE WHEN n = 0 THEN 'empty_page' WHEN known THEN 'reached_known_video' WHEN old_enough THEN 'reached_unmeasurable_age'
              WHEN COALESCE(p_next_token, '') = '' THEN 'end_of_playlist' WHEN pages >= 10 THEN 'page_cap' END;
  done := why IS NOT NULL;
  UPDATE trendradar_channel_watch SET uploads_reconcile_needed = NOT done, uploads_page_token = CASE WHEN done THEN NULL ELSE left(p_next_token, 300) END,
         uploads_pages_done = CASE WHEN done THEN 0 ELSE pages END, uploads_claimed_until = CASE WHEN done THEN NULL ELSE uploads_claimed_until END,
         uploads_checked_at = now(), uploads_fail_count = 0, uploads_next_at = now(), updated_at = now()
   WHERE youtube_channel_id = p_channel;
  RETURN jsonb_build_object('done', done, 'reason', COALESCE(why, 'continues'), 'new', COALESCE((res->>'new')::int, 0), 'pages', pages);
END $function$;

-- ───────────── Sightings: bounded reopen of a closed video and bounded clock re-check ─────────────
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
    ELSIF i.verify_state = 'verified' AND NOT i.recheck_needed AND i.recheck_count < 3 AND pub IS NOT NULL AND i.feed_published_at IS NOT NULL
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

CREATE OR REPLACE FUNCTION public.trendradar_verify_claim_v1(p_limit integer) RETURNS TABLE(youtube_video_id text, youtube_channel_id text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH pick AS (SELECT i.youtube_video_id AS v FROM trendradar_video_inventory i JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id
     WHERE w.active AND (i.verify_state IN ('queued','upcoming','not_public','unavailable') OR (i.verify_state = 'verified' AND i.recheck_needed)) AND i.verify_next_at <= now()
       AND (i.verify_claimed_until IS NULL OR i.verify_claimed_until <= now())
     ORDER BY (COALESCE(i.feed_published_at, i.first_seen_at) > now() - interval '26 hours') DESC, i.verify_next_at, i.first_seen_at, i.youtube_video_id
     LIMIT LEAST(GREATEST(p_limit, 1), 500) FOR UPDATE OF i SKIP LOCKED)
  UPDATE trendradar_video_inventory i SET verify_claimed_until = now() + interval '4 minutes', updated_at = now()
    FROM pick WHERE i.youtube_video_id = pick.v
  RETURNING i.youtube_video_id, i.youtube_channel_id;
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

-- ───────────── Video-first claim/record: own, unexpired claim + expected clock ─────────────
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
                                            AND u.status = 'unavailable' AND u.milestone_hours < o.milestone_hours) THEN 1 ELSE mxa END
     ORDER BY o.due_at, o.id LIMIT LEAST(GREATEST(p_limit, 1), 1500) FOR UPDATE OF o SKIP LOCKED),
  upd AS (UPDATE trendradar_video_observations o SET claimed_until = now() + lease, claim_token = p_token, last_attempt_at = now(), updated_at = now()
            FROM due WHERE o.id = due.id RETURNING o.id, o.youtube_video_id, o.milestone_hours, o.due_at, o.attempts, o.published_at)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'youtube_video_id', youtube_video_id, 'milestone_hours', milestone_hours,
                                               'due_at', due_at, 'attempts', attempts, 'pub', published_at) ORDER BY due_at, id), '[]'::jsonb) INTO v_rows FROM upd;
  RETURN jsonb_build_object('acquired', true, 'rows', v_rows);
END $function$;

-- Rows: {id, v, r, n, o, pub}. Written only by the run that holds the lease, for rows it claimed itself,
-- on the publication clock it was handed. A late answer of an expired run changes nothing, not even the newer claim.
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
                                 AND u.status = 'unavailable' AND u.milestone_hours < m.milestone_hours) THEN 1 ELSE mxa END;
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

-- The episode ledger's recorder behind the same lease proof.
CREATE OR REPLACE FUNCTION public.trendradar_milestone_record_v2(p_token text, p_rows jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v jsonb;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR SHARE;
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') OR COALESCE((v->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('lease_lost', true, 'valid', 0, 'retry', 0, 'closed', 0, 'late', 0, 'skipped', 0);
  END IF;
  RETURN trendradar_milestone_record_v1(p_rows) || jsonb_build_object('lease_lost', false);
END $function$;

-- ───────────── Attribution: identity, audit, race-proof, shared by both workers ─────────────
CREATE OR REPLACE FUNCTION public.trendradar_video_obs_promote_v1(p_limit integer DEFAULT 500) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c record; m trendradar_milestones%ROWTYPE; g interval := trendradar_milestone_grace_v1(); v_due timestamptz; v_ins int; v_snap int; same_identity boolean;
  n_prom int := 0; n_same int := 0; n_conf int := 0; n_win int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM trendradar_video_observations WHERE status = 'valid' AND (promotion_state IS NULL OR promotion_state = 'window_mismatch')) THEN
    RETURN jsonb_build_object('promoted', 0, 'already_same', 0, 'conflict', 0, 'window_mismatch', 0);
  END IF;
  -- the two workers attach one after the other (short wait, never a silent skip)
  PERFORM pg_advisory_xact_lock(hashtext('trendradar_video_obs_promote_v1'));
  FOR c IN
    WITH candidates AS MATERIALIZED (SELECT DISTINCT youtube_video_id FROM trendradar_video_observations
      WHERE status = 'valid' AND (promotion_state IS NULL OR promotion_state = 'window_mismatch') ORDER BY youtube_video_id LIMIT LEAST(GREATEST(p_limit, 1), 2000)),
    e AS MATERIALIZED (SELECT v.* FROM candidates candidate CROSS JOIN LATERAL
      (SELECT * FROM trendradar_milestone_eligible_v1 v WHERE v.youtube_video_id = candidate.youtube_video_id OFFSET 0) v)
    SELECT o.id, o.youtube_video_id, o.milestone_hours, o.view_count, o.observed_at, o.provenance, o.published_at AS obs_published_at,
           e.episode_id, e.podcast_id, e.link_id, e.youtube_channel_id, e.published_at AS link_published_at, i.clock_source, i.published_at AS inv_published_at
      FROM trendradar_video_observations o
      JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id AND i.verify_state = 'verified'
      JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id AND w.active
      JOIN e ON e.youtube_video_id = o.youtube_video_id AND e.youtube_channel_id = i.youtube_channel_id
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

-- The collector's lease + claim. Stored video-first values are attached BEFORE anything new is chosen for the API,
-- and a checkpoint whose value is already stored (not yet attached) is never fetched again.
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
                        AND vo.status = 'valid' AND vo.promotion_state IS NULL AND vo.observed_at >= m.due_at AND vo.observed_at <= m.due_at + g)
    ORDER BY m.due_at, m.id
    LIMIT LEAST(GREATEST(p_limit, 1), 1500)
    FOR UPDATE OF m SKIP LOCKED),
  upd AS (
    UPDATE trendradar_milestones m SET claimed_until = now() + lease, last_attempt_at = now(), updated_at = now()
      FROM due WHERE m.id = due.id
    RETURNING m.id, m.youtube_video_id, m.milestone_hours, m.due_at, m.attempts)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'youtube_video_id', youtube_video_id, 'milestone_hours', milestone_hours,
                                               'due_at', due_at, 'attempts', attempts) ORDER BY due_at, id), '[]'::jsonb)
    INTO v_rows FROM upd;
  RETURN jsonb_build_object('acquired', true, 'token', v_token, 'rows', v_rows, 'pre_promote', v_pre);
END $function$;

CREATE OR REPLACE FUNCTION public.trendradar_milestone_finish_run_v1(p_patch jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v jsonb; v_today date := (now() AT TIME ZONE 'UTC')::date; v_quota jsonb; g interval := trendradar_milestone_grace_v1();
  v_pending bigint; v_due bigint; v_next timestamptz; v_owner boolean; v_vdue bigint; v_vnext timestamptz;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  v_quota := COALESCE(v->'quota', '{}'::jsonb);
  IF (v_quota->>'day') IS DISTINCT FROM v_today::text THEN v_quota := jsonb_build_object('day', v_today, 'units', 0); END IF;
  v_quota := jsonb_set(v_quota, '{units}', to_jsonb(COALESCE((v_quota->>'units')::int, 0) + GREATEST(COALESCE((p_patch->>'api_calls')::int, 0), 0)));
  v_owner := COALESCE(p_patch->>'run_token', '') <> '' AND (p_patch->>'run_token') = (v->>'lease_token');
  IF NOT v_owner THEN
    v := v || jsonb_build_object('quota', v_quota);
    UPDATE app_settings SET value = v, updated_at = now() WHERE key = 'trendradar_collector_state';
    RETURN v || jsonb_build_object('released', false);
  END IF;
  UPDATE trendradar_milestones SET claimed_until = NULL WHERE status = 'pending' AND claimed_until IS NOT NULL;
  UPDATE trendradar_video_observations SET claimed_until = NULL, claim_token = NULL WHERE status = 'pending' AND claimed_until IS NOT NULL;
  SELECT count(*) FILTER (WHERE due_at + g >= now() AND due_at < ((v_today + 1)::timestamp AT TIME ZONE 'UTC')),
         count(*) FILTER (WHERE due_at <= now() AND due_at + g >= now()),
         min(due_at) FILTER (WHERE due_at > now())
    INTO v_pending, v_due, v_next FROM trendradar_milestones WHERE status = 'pending';
  SELECT count(*) FILTER (WHERE due_at <= now() AND due_at + g >= now()), min(due_at) FILTER (WHERE due_at > now())
    INTO v_vdue, v_vnext FROM trendradar_video_observations WHERE status = 'pending';
  v := (v - 'lease_until' - 'lease_started_at' - 'lease_token') || (p_patch - 'api_calls' - 'run_token')
       || jsonb_build_object('quota', v_quota, 'last_run_at', now(), 'mode', 'milestones', 'pending_today', v_pending,
                             'milestone_due_now', v_due, 'milestone_next_due_at', v_next, 'video_first_due_now', v_vdue, 'video_first_next_due_at', v_vnext);
  IF v_due = 0 AND v_vdue = 0 AND COALESCE(p_patch->>'last_error', '') = '' THEN v := v || jsonb_build_object('last_complete_cycle', v_today); END IF;
  UPDATE app_settings SET value = v, updated_at = now() WHERE key = 'trendradar_collector_state';
  RETURN v || jsonb_build_object('released', true);
END $function$;

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
    'trendradar_inventory_guard_v1','trendradar_websub_claim_v1','trendradar_websub_request_result_v1','trendradar_websub_verify_v1','trendradar_uploads_claim_v1',
    'trendradar_uploads_result_v1','trendradar_uploads_page_v1','trendradar_inventory_ingest_v1','trendradar_verify_claim_v1','trendradar_verify_apply_v1',
    'trendradar_video_obs_claim_v1','trendradar_video_obs_record_v2','trendradar_milestone_record_v2','trendradar_video_obs_promote_v1','trendradar_milestone_claim_v2',
    'trendradar_milestone_finish_run_v1')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_codex') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM readonly_codex', f.sig); END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_codex') THEN REVOKE ALL ON public.trendradar_clock_revisions FROM readonly_codex; END IF;
END $$;

-- D1 health is judged on the current, audited publication clock.
CREATE OR REPLACE FUNCTION public.trendradar_discovery_metrics_v1()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH w AS (SELECT * FROM trendradar_channel_watch WHERE active),
  d1 AS (  -- settled: the D1 window (24h + 60 min) of the video's current clock has closed; last 7 days of publications.
           -- Captured = a real count observed inside that window (a value measured on a superseded clock counts only if it fits).
    SELECT i.youtube_video_id,
           CASE WHEN EXISTS (SELECT 1 FROM trendradar_video_observations o WHERE o.youtube_video_id = i.youtube_video_id AND o.milestone_hours = 24 AND o.status = 'valid'
                               AND o.observed_at >= i.published_at + interval '24 hours'
                               AND o.observed_at <= i.published_at + interval '24 hours' + public.trendradar_milestone_grace_v1()) THEN 'valid' END AS status,
           (i.first_seen_at <= i.published_at + interval '24 hours') AS seen_in_time
      FROM trendradar_video_inventory i JOIN trendradar_channel_watch cw ON cw.youtube_channel_id = i.youtube_channel_id
     WHERE i.verify_state = 'verified' AND i.published_at > cw.added_at
       AND i.published_at <= now() - interval '25 hours' AND i.published_at > now() - interval '8 days 1 hour'),
  lat AS (
    SELECT extract(epoch FROM (i.first_seen_at - i.published_at)) / 60.0 AS m
      FROM trendradar_video_inventory i JOIN trendradar_channel_watch cw ON cw.youtube_channel_id = i.youtube_channel_id
     WHERE i.verify_state = 'verified' AND i.clock_source = 'snippet_published_at' AND i.published_at > cw.added_at
       AND i.published_at > now() - interval '7 days' AND i.first_seen_at >= i.published_at)
  SELECT jsonb_build_object(
    'discovery_unhealthy', public.trendradar_runner_unhealthy_v1('trendradar-discovery'),
    'collection_unhealthy', public.trendradar_runner_unhealthy_v1('trendradar-youtube-collector'),
    'watched_channels', (SELECT count(*) FROM w),
    'subscriptions_verified', (SELECT count(*) FROM w WHERE sub_status = 'verified' AND sub_lease_expires_at > now()),
    'subscriptions_requested_unverified', (SELECT count(*) FROM w WHERE sub_status = 'pending'),
    'subscriptions_failed', (SELECT count(*) FROM w WHERE sub_status IN ('failed','denied','expired')),
    'subscriptions_not_requested', (SELECT count(*) FROM w WHERE sub_status IN ('none','unsubscribed')),
    'notifications_24h_channels', (SELECT count(*) FROM w WHERE last_notification_at > now() - interval '24 hours'),
    'feed_interval_minutes', public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240),
    'feed_fresh_channels', (SELECT count(*) FROM w WHERE feed_last_success_at > now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240))),
    'feed_overdue_channels', (SELECT count(*) FROM w WHERE feed_last_success_at IS NULL OR feed_last_success_at <= now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240))),
    'subscriptions_expiring_24h', (SELECT count(*) FROM w WHERE sub_status = 'verified' AND sub_lease_expires_at > now() AND sub_lease_expires_at <= now() + interval '24 hours'),
    'clock_revisions', (SELECT count(*) FROM trendradar_clock_revisions),
    'feed_failing_channels', (SELECT count(*) FROM w WHERE feed_fail_count >= 2),
    'feed_oldest_success_at', (SELECT min(feed_last_success_at) FROM w),
    'videos_discovered_7d', (SELECT count(*) FROM trendradar_video_inventory WHERE first_seen_at > now() - interval '7 days' AND verify_state <> 'baseline_old'),
    'videos_waiting_identity_check', (SELECT count(*) FROM trendradar_video_inventory WHERE verify_state IN ('queued','upcoming','not_public','unavailable')),
    'videos_unmatched_30d', (SELECT count(*) FROM trendradar_video_inventory i WHERE i.verify_state = 'verified' AND i.published_at > now() - interval '30 days'
        AND NOT EXISTS (SELECT 1 FROM episode_youtube_links l WHERE l.youtube_video_id = i.youtube_video_id AND l.status = 'confirmed')),
    'video_first_measurements', (SELECT count(*) FROM trendradar_video_observations WHERE status = 'valid'),
    'video_first_measurements_unmatched', (SELECT count(*) FROM trendradar_video_observations WHERE status = 'valid' AND promotion_state IS NULL),
    'attached_to_episodes', (SELECT count(*) FROM trendradar_video_observations WHERE promotion_state IN ('promoted','already_same')),
    'd1_window_days', 7, 'd1_settling_hours', 25,
    'd1_eligible', (SELECT count(*) FROM d1),
    'd1_captured', (SELECT count(*) FROM d1 WHERE status = 'valid'),
    'd1_missed', (SELECT count(*) FROM d1 WHERE status IS DISTINCT FROM 'valid'),
    'd1_missed_discovered_late', (SELECT count(*) FROM d1 WHERE status IS DISTINCT FROM 'valid' AND NOT seen_in_time),
    'discovery_latency_videos', (SELECT count(*) FROM lat),
    'discovery_latency_median_minutes', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1) FROM lat),
    'discovery_latency_p90_minutes', (SELECT round((percentile_cont(0.9) WITHIN GROUP (ORDER BY m))::numeric, 1) FROM lat),
    'last_discovery_run_at', (SELECT max(finished_at) FROM pipeline_runner_runs WHERE runner = 'trendradar-discovery' AND outcome = 'ok' AND started_at > now() - interval '2 days'),
    'last_collection_run_at', (SELECT max(finished_at) FROM pipeline_runner_runs WHERE runner = 'trendradar-youtube-collector' AND outcome = 'ok' AND started_at > now() - interval '2 days'),
    'last_measurement_at', GREATEST((SELECT max(observed_at) FROM trendradar_video_observations WHERE status = 'valid'),
                                    (SELECT max(observed_at) FROM trendradar_milestones WHERE status = 'valid'))
  );
$function$;
REVOKE ALL ON FUNCTION public.trendradar_discovery_metrics_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_discovery_metrics_v1() TO service_role;
