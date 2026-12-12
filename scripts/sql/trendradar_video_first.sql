-- TrendRadar video-first early discovery (private). Watches every trusted Hungarian YouTube channel,
-- finds new public videos (WebSub + Atom fallback), measures the same age checkpoints without an
-- episode link, and later attaches the original observation to the confirmed episode.
-- Service-role only. Caps, ranking approval, retention and the live 60-minute rule are unchanged.

INSERT INTO public.app_settings(key, value) VALUES
 ('trendradar_discovery_controls', '{"enabled": true, "websub_enabled": true, "feed_enabled": true, "verify_enabled": true, "promote_enabled": true,
   "feed_interval_minutes": 30, "feed_batch": 220, "feed_concurrency": 12, "feed_timeout_ms": 8000,
   "sub_batch": 120, "sub_concurrency": 8, "lease_seconds": 864000, "renew_before_hours": 36,
   "max_metadata_units_per_day": 300, "max_metadata_calls_per_run": 6, "uploads_reconcile_per_run": 3, "time_budget_ms": 100000}'::jsonb),
 ('trendradar_discovery_state', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE public.trendradar_channel_watch (
  youtube_channel_id text PRIMARY KEY CHECK (youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  active boolean NOT NULL DEFAULT true,
  podcast_count integer NOT NULL DEFAULT 0,
  added_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz,
  reactivated_at timestamptz,
  topic_url text NOT NULL,
  callback_token text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  hub_secret text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  sub_status text NOT NULL DEFAULT 'none' CHECK (sub_status IN ('none','pending','verified','denied','failed','expired','unsubscribed')),
  sub_requested_at timestamptz,
  sub_accepted_at timestamptz,
  sub_http_status integer,
  sub_verified_at timestamptz,
  sub_verify_count integer NOT NULL DEFAULT 0,
  sub_lease_seconds integer,
  sub_lease_expires_at timestamptz,
  sub_attempts integer NOT NULL DEFAULT 0,
  sub_next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sub_claimed_until timestamptz,
  sub_last_error text,
  notif_count bigint NOT NULL DEFAULT 0,
  last_notification_at timestamptz,
  bad_signature_count integer NOT NULL DEFAULT 0,
  feed_etag text,
  feed_last_modified text,
  feed_last_checked_at timestamptz,
  feed_last_success_at timestamptz,
  feed_last_status integer,
  feed_fail_count integer NOT NULL DEFAULT 0,
  feed_next_check_at timestamptz NOT NULL DEFAULT now(),
  feed_claimed_until timestamptz,
  feed_last_error text,
  feed_baselined boolean NOT NULL DEFAULT false,
  uploads_reconcile_needed boolean NOT NULL DEFAULT false,
  uploads_checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trcw_feed_due ON public.trendradar_channel_watch (feed_next_check_at) WHERE active;
CREATE INDEX trcw_sub_due ON public.trendradar_channel_watch (sub_next_attempt_at) WHERE active;

CREATE TABLE public.trendradar_video_inventory (
  youtube_video_id text PRIMARY KEY CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  youtube_channel_id text NOT NULL REFERENCES public.trendradar_channel_watch(youtube_channel_id),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  first_seen_source text NOT NULL CHECK (first_seen_source IN ('websub','feed','uploads')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  seen_count integer NOT NULL DEFAULT 1,
  feed_published_at timestamptz,
  feed_updated_at timestamptz,
  feed_title text,
  short_hint boolean,
  deleted_hint_at timestamptz,
  verify_state text NOT NULL DEFAULT 'queued'
    CHECK (verify_state IN ('queued','verified','upcoming','not_public','unavailable','channel_mismatch','baseline_old','closed')),
  verify_attempts integer NOT NULL DEFAULT 0,
  verify_next_at timestamptz NOT NULL DEFAULT now(),
  verify_claimed_until timestamptz,
  verified_at timestamptz,
  verify_reason text,
  published_at timestamptz,               -- the measurement clock (see clock_source)
  clock_source text CHECK (clock_source IN ('snippet_published_at','live_actual_start')),
  snippet_published_at timestamptz,
  scheduled_start_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz,
  video_kind text CHECK (video_kind IN ('upload','live','live_archive_or_premiere','upcoming')),
  live_broadcast_content text,
  privacy_status text,
  duration_seconds integer,
  title text,
  content_class text NOT NULL DEFAULT 'pending',  -- raw collection is not a podcast/full-episode decision
  attributed_episode_id uuid,
  attributed_podcast_id uuid,
  attributed_link_id uuid,
  attributed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trvi_verified_has_clock CHECK (verify_state <> 'verified' OR (published_at IS NOT NULL AND clock_source IS NOT NULL))
);
CREATE INDEX trvi_verify_due ON public.trendradar_video_inventory (verify_next_at) WHERE verify_state IN ('queued','upcoming','not_public','unavailable');
CREATE INDEX trvi_channel ON public.trendradar_video_inventory (youtube_channel_id, first_seen_at);
CREATE INDEX trvi_published ON public.trendradar_video_inventory (published_at) WHERE verify_state = 'verified';

CREATE TABLE public.trendradar_video_observations (
  id bigserial PRIMARY KEY,
  youtube_video_id text NOT NULL REFERENCES public.trendradar_video_inventory(youtube_video_id),
  milestone_hours integer NOT NULL CHECK (milestone_hours BETWEEN 1 AND 8760),
  published_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','valid','missed','unavailable','invalid')),
  view_count bigint CHECK (view_count >= 0),
  observed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  claimed_until timestamptz,
  last_reason text,
  provenance text,
  promotion_state text CHECK (promotion_state IN ('promoted','already_same','conflict','window_mismatch')),
  promoted_at timestamptz,
  promoted_milestone_id bigint,
  promoted_link_published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (youtube_video_id, milestone_hours),
  CONSTRAINT trvo_due_matches CHECK (due_at = published_at + make_interval(hours => milestone_hours)),
  CONSTRAINT trvo_count_only_valid CHECK ((status = 'valid') = (view_count IS NOT NULL)),
  CONSTRAINT trvo_measured_in_window CHECK (status <> 'valid'
    OR (observed_at IS NOT NULL AND observed_at >= due_at AND observed_at <= due_at + interval '60 minutes'))
);
CREATE INDEX trvo_status_due ON public.trendradar_video_observations (status, due_at);
CREATE INDEX trvo_unpromoted ON public.trendradar_video_observations (observed_at) WHERE status = 'valid' AND promotion_state IS NULL;

CREATE TABLE public.trendradar_attribution_log (
  id bigserial PRIMARY KEY,
  youtube_video_id text NOT NULL,
  milestone_hours integer NOT NULL,
  action text NOT NULL CHECK (action IN ('promoted','already_same','conflict','window_mismatch')),
  episode_id uuid, podcast_id uuid, link_id uuid, milestone_id bigint,
  view_count bigint, observed_at timestamptz,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tral_video ON public.trendradar_attribution_log (youtube_video_id, milestone_hours);

CREATE TABLE public.trendradar_discovery_quota (
  quota_day text PRIMARY KEY,            -- Pacific day, the day Google resets quota on
  metadata_units integer NOT NULL DEFAULT 0 CHECK (metadata_units >= 0),
  blocked_reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trendradar_channel_watch','trendradar_video_inventory','trendradar_video_observations','trendradar_attribution_log','trendradar_discovery_quota'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_codex') THEN EXECUTE format('REVOKE ALL ON public.%I FROM readonly_codex', t); END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['trendradar_video_observations_id_seq','trendradar_attribution_log_id_seq'] LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO service_role', t);
  END LOOP;
END $$;

-- A captured observation never changes; only its attachment bookkeeping may.
CREATE FUNCTION public.trendradar_video_obs_guard_v1() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'valid' AND (NEW.status <> 'valid' OR NEW.view_count IS DISTINCT FROM OLD.view_count OR NEW.observed_at IS DISTINCT FROM OLD.observed_at
      OR NEW.youtube_video_id <> OLD.youtube_video_id OR NEW.milestone_hours <> OLD.milestone_hours
      OR NEW.published_at <> OLD.published_at OR NEW.due_at <> OLD.due_at OR NEW.provenance IS DISTINCT FROM OLD.provenance) THEN
    RAISE EXCEPTION 'trendradar_video_observation_immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trendradar_video_obs_guard BEFORE UPDATE ON public.trendradar_video_observations
  FOR EACH ROW EXECUTE FUNCTION public.trendradar_video_obs_guard_v1();
CREATE FUNCTION public.trendradar_video_obs_nodelete_v1() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'valid' THEN RAISE EXCEPTION 'trendradar_video_observation_immutable'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER trendradar_video_obs_nodelete BEFORE DELETE ON public.trendradar_video_observations
  FOR EACH ROW EXECUTE FUNCTION public.trendradar_video_obs_nodelete_v1();
-- The first sighting and its clock are facts: later notifications never move them.
CREATE FUNCTION public.trendradar_inventory_guard_v1() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.first_seen_at <> OLD.first_seen_at OR NEW.first_seen_source <> OLD.first_seen_source OR NEW.youtube_channel_id <> OLD.youtube_channel_id THEN
    RAISE EXCEPTION 'trendradar_inventory_first_seen_immutable';
  END IF;
  IF OLD.verify_state = 'verified' AND (NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.clock_source IS DISTINCT FROM OLD.clock_source) THEN
    RAISE EXCEPTION 'trendradar_inventory_clock_immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trendradar_inventory_guard BEFORE UPDATE ON public.trendradar_video_inventory
  FOR EACH ROW EXECUTE FUNCTION public.trendradar_inventory_guard_v1();

CREATE FUNCTION public.trendradar_ts_v1(p text) RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path = public AS $$
BEGIN
  IF p IS NULL OR p !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}' THEN RETURN NULL; END IF;
  RETURN p::timestamptz;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
CREATE FUNCTION public.trendradar_backoff_v1(p_attempts int, p_base_minutes int, p_cap_minutes int) RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT make_interval(mins => LEAST(GREATEST(p_base_minutes, 1) * (2 ^ LEAST(GREATEST(p_attempts, 0), 12))::int, GREATEST(p_cap_minutes, 1)));
$$;
CREATE FUNCTION public.trendradar_discovery_ctl_int_v1(p_key text, p_def int, p_min int, p_max int) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT LEAST(GREATEST(COALESCE((SELECT CASE WHEN (value->>p_key) ~ '^\d{1,9}$' THEN (value->>p_key)::int END
    FROM app_settings WHERE key = 'trendradar_discovery_controls'), p_def), p_min), p_max);
$$;

-- Registry = channels of accepted Hungarian shows whose pairing is confirmed; one row per channel.
CREATE FUNCTION public.trendradar_trusted_channels_v1() RETURNS TABLE(c text, n int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT youtube_channel_id, count(*)::int FROM podcasts
   WHERE language_decision = 'accept_hungarian' AND language ILIKE 'hu%' AND youtube_pairing_status = 'paired'
     AND youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$' GROUP BY 1;
$$;
CREATE FUNCTION public.trendradar_watch_reconcile_v1() RETURNS jsonb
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
  IF n_t > 0 THEN  -- an empty read never switches the whole registry off
    UPDATE trendradar_channel_watch w SET active = false, deactivated_at = now(), podcast_count = 0, updated_at = now()
     WHERE w.active AND NOT EXISTS (SELECT 1 FROM trendradar_trusted_channels_v1() t WHERE t.c = w.youtube_channel_id);
    GET DIAGNOSTICS n_off = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('trusted', n_t, 'added', n_new, 'reactivated', n_re, 'deactivated', n_off);
END $$;

-- One discovery run at a time; the lease belongs to the run that holds the token.
CREATE FUNCTION public.trendradar_discovery_begin_v1(p_lease_seconds int DEFAULT 150) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_token text := gen_random_uuid()::text; v_rec jsonb;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_discovery_state' FOR UPDATE;
  IF v IS NULL THEN RAISE EXCEPTION 'trendradar_discovery_state_missing'; END IF;
  IF (v->>'lease_until') IS NOT NULL AND (v->>'lease_until')::timestamptz > now() THEN RETURN jsonb_build_object('acquired', false); END IF;
  UPDATE app_settings SET value = v || jsonb_build_object('lease_until', now() + make_interval(secs => LEAST(GREATEST(p_lease_seconds, 60), 300)),
         'lease_token', v_token, 'lease_started_at', now()), updated_at = now() WHERE key = 'trendradar_discovery_state';
  v_rec := trendradar_watch_reconcile_v1();
  RETURN jsonb_build_object('acquired', true, 'token', v_token, 'registry', v_rec);
END $$;
CREATE FUNCTION public.trendradar_discovery_finish_v1(p_token text, p_patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_discovery_state' FOR UPDATE;
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') THEN RETURN jsonb_build_object('released', false); END IF;
  v := (v - 'lease_until' - 'lease_token' - 'lease_started_at') || COALESCE(p_patch, '{}'::jsonb) || jsonb_build_object('last_run_at', now());
  UPDATE app_settings SET value = v, updated_at = now() WHERE key = 'trendradar_discovery_state';
  RETURN jsonb_build_object('released', true);
END $$;

-- WebSub: claim channels that need a (re)subscription request. A request is not a subscription:
-- only the hub's own verification call (trendradar_websub_verify_v1) sets 'verified'.
CREATE FUNCTION public.trendradar_websub_claim_v1(p_limit int, p_renew_before_hours int DEFAULT 36)
RETURNS TABLE(youtube_channel_id text, topic_url text, callback_token text, hub_secret text, renewal boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  UPDATE trendradar_channel_watch SET sub_status = 'expired', sub_last_error = 'lease_expired', sub_next_attempt_at = now(), updated_at = now()
   WHERE sub_status = 'verified' AND sub_lease_expires_at < now();
  UPDATE trendradar_channel_watch SET sub_status = 'failed', sub_last_error = 'hub_did_not_verify', sub_claimed_until = NULL,
         sub_next_attempt_at = now() + trendradar_backoff_v1(sub_attempts, 15, 720), updated_at = now()
   WHERE sub_status = 'pending' AND sub_requested_at < now() - interval '30 minutes';
  RETURN QUERY
  WITH pick AS (
    SELECT w.youtube_channel_id AS c, (w.sub_status = 'verified') AS ren FROM trendradar_channel_watch w
     WHERE w.active AND (w.sub_claimed_until IS NULL OR w.sub_claimed_until <= now()) AND w.sub_next_attempt_at <= now()
       AND (w.sub_status IN ('none','failed','expired','denied','unsubscribed')
         OR (w.sub_status = 'verified' AND w.sub_lease_expires_at <= now() + make_interval(hours => LEAST(GREATEST(p_renew_before_hours, 1), 120))))
     ORDER BY (w.sub_status = 'verified'), w.sub_next_attempt_at, w.youtube_channel_id
     LIMIT LEAST(GREATEST(p_limit, 1), 300) FOR UPDATE SKIP LOCKED)
  UPDATE trendradar_channel_watch w
     SET sub_claimed_until = now() + interval '5 minutes', sub_requested_at = now(), sub_attempts = w.sub_attempts + 1,
         sub_status = CASE WHEN pick.ren THEN 'verified' ELSE 'pending' END, updated_at = now()
    FROM pick WHERE w.youtube_channel_id = pick.c
  RETURNING w.youtube_channel_id, w.topic_url, w.callback_token, w.hub_secret, pick.ren;
END $$;

CREATE FUNCTION public.trendradar_websub_request_result_v1(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; n_ok int := 0; n_fail int := 0;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 300 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    IF (r->>'ok') = 'true' THEN
      UPDATE trendradar_channel_watch SET sub_accepted_at = now(), sub_http_status = (r->>'status')::int, sub_last_error = NULL, sub_claimed_until = NULL,
             sub_next_attempt_at = CASE WHEN sub_status = 'verified' THEN now() + interval '6 hours' ELSE now() + interval '30 minutes' END, updated_at = now()
       WHERE youtube_channel_id = r->>'c';
      n_ok := n_ok + 1;
    ELSE
      UPDATE trendradar_channel_watch SET sub_http_status = NULLIF(r->>'status', '')::int, sub_last_error = left(COALESCE(r->>'err', 'request_failed'), 200),
             sub_claimed_until = NULL, sub_status = CASE WHEN sub_status = 'pending' THEN 'failed' ELSE sub_status END,
             sub_next_attempt_at = now() + trendradar_backoff_v1(sub_attempts, 15, 720), updated_at = now()
       WHERE youtube_channel_id = r->>'c';
      n_fail := n_fail + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('accepted', n_ok, 'failed', n_fail);
END $$;

-- The hub's verification of intent. Returns true only when the challenge may be echoed.
CREATE FUNCTION public.trendradar_websub_verify_v1(p_channel text, p_mode text, p_lease_seconds int) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w trendradar_channel_watch%ROWTYPE; v_lease int;
BEGIN
  SELECT * INTO w FROM trendradar_channel_watch WHERE youtube_channel_id = p_channel FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_mode = 'subscribe' THEN
    -- only a subscription we asked for recently, on a channel we still watch
    IF NOT w.active OR w.sub_requested_at IS NULL OR w.sub_requested_at < now() - interval '60 minutes' THEN RETURN false; END IF;
    v_lease := LEAST(GREATEST(COALESCE(p_lease_seconds, 432000), 3600), 2592000);
    UPDATE trendradar_channel_watch SET sub_status = 'verified', sub_verified_at = now(), sub_verify_count = sub_verify_count + 1,
           sub_lease_seconds = v_lease, sub_lease_expires_at = now() + make_interval(secs => v_lease), sub_attempts = 0, sub_last_error = NULL,
           sub_claimed_until = NULL, sub_next_attempt_at = now(), updated_at = now()
     WHERE youtube_channel_id = p_channel;
    RETURN true;
  ELSIF p_mode = 'unsubscribe' THEN
    IF w.active THEN RETURN false; END IF;  -- nobody else may unsubscribe a channel we watch
    UPDATE trendradar_channel_watch SET sub_status = 'unsubscribed', sub_lease_expires_at = NULL, updated_at = now() WHERE youtube_channel_id = p_channel;
    RETURN true;
  ELSIF p_mode = 'denied' THEN
    UPDATE trendradar_channel_watch SET sub_status = 'denied', sub_last_error = 'hub_denied', sub_claimed_until = NULL,
           sub_next_attempt_at = now() + interval '24 hours', updated_at = now() WHERE youtube_channel_id = p_channel;
    RETURN true;
  END IF;
  RETURN false;
END $$;

-- Queue of sightings. A repeat sighting (upload, title or description update) only refreshes
-- last_seen: first_seen, the publication clock and every sample stay as they are.
CREATE FUNCTION public.trendradar_inventory_ingest_v1(p_channel text, p_source text, p_items jsonb) RETURNS jsonb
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
            CASE WHEN pub IS NOT NULL AND pub < now() - make_interval(hours => max_h + 2) THEN 'baseline_old' ELSE 'queued' END)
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

CREATE FUNCTION public.trendradar_websub_notify_v1(p_channel text, p_items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE trendradar_channel_watch SET notif_count = notif_count + 1, last_notification_at = now(), updated_at = now()
   WHERE youtube_channel_id = p_channel AND active;
  IF NOT FOUND THEN RETURN jsonb_build_object('new', 0, 'seen', 0, 'ignored', 0, 'reason', 'channel_not_watched'); END IF;
  RETURN trendradar_inventory_ingest_v1(p_channel, 'websub', p_items);
END $$;
CREATE FUNCTION public.trendradar_websub_bad_signature_v1(p_channel text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE trendradar_channel_watch SET bad_signature_count = bad_signature_count + 1, updated_at = now() WHERE youtube_channel_id = p_channel;
$$;

-- Fallback Atom checks: every active channel is due once per interval.
CREATE FUNCTION public.trendradar_feed_claim_v1(p_limit int)
RETURNS TABLE(youtube_channel_id text, feed_etag text, feed_last_modified text, feed_baselined boolean, feed_last_success_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH pick AS (SELECT w.youtube_channel_id AS c FROM trendradar_channel_watch w
     WHERE w.active AND w.feed_next_check_at <= now() AND (w.feed_claimed_until IS NULL OR w.feed_claimed_until <= now())
     ORDER BY w.feed_next_check_at, w.youtube_channel_id LIMIT LEAST(GREATEST(p_limit, 1), 400) FOR UPDATE SKIP LOCKED)
  UPDATE trendradar_channel_watch w SET feed_claimed_until = now() + interval '3 minutes', updated_at = now()
    FROM pick WHERE w.youtube_channel_id = pick.c
  RETURNING w.youtube_channel_id, w.feed_etag, w.feed_last_modified, w.feed_baselined, w.feed_last_success_at;
END $$;

CREATE FUNCTION public.trendradar_feed_result_v1(p_rows jsonb) RETURNS jsonb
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
             feed_next_check_at = now() + make_interval(mins => GREATEST(iv - 6, 5)), updated_at = now()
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

CREATE FUNCTION public.trendradar_uploads_claim_v1(p_limit int) RETURNS TABLE(youtube_channel_id text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE trendradar_channel_watch w SET uploads_reconcile_needed = false, uploads_checked_at = now(), updated_at = now()
   WHERE w.youtube_channel_id IN (SELECT x.youtube_channel_id FROM trendradar_channel_watch x WHERE x.active AND x.uploads_reconcile_needed
      ORDER BY x.uploads_checked_at NULLS FIRST LIMIT LEAST(GREATEST(p_limit, 1), 10) FOR UPDATE SKIP LOCKED)
  RETURNING w.youtube_channel_id;
$$;

-- Metadata (videos.list / playlistItems.list) budget: own daily ledger, reserved before each call by the
-- run that holds the discovery lease. A refusal recorded by the other YouTube workers is honoured.
CREATE FUNCTION public.trendradar_metadata_reserve_v1(p_token text, p_units int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_day text := to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD'); q trendradar_discovery_quota%ROWTYPE;
  v_cap int := trendradar_discovery_ctl_int_v1('max_metadata_units_per_day', 300, 0, 600); v_shared jsonb; v_st jsonb;
BEGIN
  IF p_units IS NULL OR p_units < 1 OR p_units > 10 THEN RETURN jsonb_build_object('ok', false, 'reason', 'bad_request'); END IF;
  SELECT value INTO v_st FROM app_settings WHERE key = 'trendradar_discovery_state';
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v_st->>'lease_token') OR COALESCE((v_st->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lease_not_held');
  END IF;
  INSERT INTO trendradar_discovery_quota (quota_day) VALUES (v_day) ON CONFLICT DO NOTHING;
  SELECT * INTO q FROM trendradar_discovery_quota WHERE quota_day = v_day FOR UPDATE;
  IF COALESCE(q.blocked_reason, '') <> '' THEN RETURN jsonb_build_object('ok', false, 'reason', 'blocked_today'); END IF;
  SELECT value INTO v_shared FROM app_settings WHERE key = 'youtube_api_usage_' || v_day;
  IF COALESCE(v_shared->>'general_blocked_reason', v_shared->>'blocked_reason', '') <> '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'shared_pool_blocked_today');
  END IF;
  IF q.metadata_units + p_units > v_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'daily_metadata_cap', 'used', q.metadata_units, 'cap', v_cap); END IF;
  UPDATE trendradar_discovery_quota SET metadata_units = metadata_units + p_units, updated_at = now() WHERE quota_day = v_day;
  RETURN jsonb_build_object('ok', true, 'used', q.metadata_units + p_units, 'cap', v_cap);
END $$;
CREATE FUNCTION public.trendradar_metadata_block_v1(p_reason text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO trendradar_discovery_quota (quota_day, blocked_reason) VALUES (to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD'), left(p_reason, 120))
  ON CONFLICT (quota_day) DO UPDATE SET blocked_reason = EXCLUDED.blocked_reason, updated_at = now();
$$;

-- Videos waiting for an identity check, the ones closest to their first checkpoint first.
CREATE FUNCTION public.trendradar_verify_claim_v1(p_limit int) RETURNS TABLE(youtube_video_id text, youtube_channel_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH pick AS (SELECT i.youtube_video_id AS v FROM trendradar_video_inventory i JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id
     WHERE w.active AND i.verify_state IN ('queued','upcoming','not_public','unavailable') AND i.verify_next_at <= now()
       AND (i.verify_claimed_until IS NULL OR i.verify_claimed_until <= now())
     ORDER BY (COALESCE(i.feed_published_at, i.first_seen_at) > now() - interval '26 hours') DESC, i.verify_next_at, i.first_seen_at, i.youtube_video_id
     LIMIT LEAST(GREATEST(p_limit, 1), 500) FOR UPDATE OF i SKIP LOCKED)
  UPDATE trendradar_video_inventory i SET verify_claimed_until = now() + interval '4 minutes', updated_at = now()
    FROM pick WHERE i.youtube_video_id = pick.v
  RETURNING i.youtube_video_id, i.youtube_channel_id;
END $$;

-- Applies videos.list metadata. Only a public video on its own watched channel with a real past clock
-- is scheduled; a checkpoint whose window already passed is stored as missed, never measured later.
CREATE FUNCTION public.trendradar_verify_apply_v1(p_rows jsonb) RETURNS jsonb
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
      UPDATE trendradar_video_inventory SET verify_state = CASE WHEN a >= 80 THEN 'closed' ELSE 'upcoming' END, verify_reason = 'scheduled', video_kind = 'upcoming',
             live_broadcast_content = left(lbc, 20), privacy_status = 'public', snippet_published_at = pub, scheduled_start_at = sched, title = left(r->>'title', 300),
             verify_attempts = a, verify_claimed_until = NULL,
             verify_next_at = LEAST(GREATEST(COALESCE(sched, now()) + interval '5 minutes', now() + interval '15 minutes'), now() + interval '6 hours'), updated_at = now()
       WHERE youtube_video_id = i.youtube_video_id;
      n_up := n_up + 1; CONTINUE;
    END IF;
    IF st IS NOT NULL THEN clock := st; src := 'live_actual_start'; kind := CASE WHEN lbc = 'live' THEN 'live' ELSE 'live_archive_or_premiere' END;
    ELSE clock := pub; src := 'snippet_published_at'; kind := 'upload'; END IF;
    IF clock IS NULL OR clock > now() + interval '2 minutes' THEN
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
CREATE FUNCTION public.trendradar_stats_reserve_v1(p_token text, p_units int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_today date := (now() AT TIME ZONE 'UTC')::date; v_quota jsonb; v_used int;
  v_cap int := LEAST(COALESCE((SELECT CASE WHEN (value->>'daily_quota_units') ~ '^\d{1,6}$' THEN (value->>'daily_quota_units')::int END
                               FROM app_settings WHERE key = 'trendradar_collector_controls'), 2000), 9000);
BEGIN
  IF p_units IS NULL OR p_units < 1 OR p_units > 30 THEN RETURN jsonb_build_object('ok', false, 'reason', 'bad_request'); END IF;
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') OR COALESCE((v->>'lease_until')::timestamptz, now() - interval '1 second') <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lease_not_held');
  END IF;
  v_quota := COALESCE(v->'quota', '{}'::jsonb);
  IF (v_quota->>'day') IS DISTINCT FROM v_today::text THEN v_quota := jsonb_build_object('day', v_today, 'units', 0); END IF;
  v_used := COALESCE((v_quota->>'units')::int, 0);
  IF v_used + p_units > v_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'daily_quota_budget_reached', 'used', v_used, 'cap', v_cap); END IF;
  UPDATE app_settings SET value = v || jsonb_build_object('quota', jsonb_set(v_quota, '{units}', to_jsonb(v_used + p_units))), updated_at = now()
   WHERE key = 'trendradar_collector_state';
  RETURN jsonb_build_object('ok', true, 'used', v_used + p_units, 'cap', v_cap);
END $$;

-- Video-first checkpoints due right now, for the run that holds the collector lease.
CREATE FUNCTION public.trendradar_video_obs_claim_v1(p_token text, p_limit int, p_lease_seconds int DEFAULT 300) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; hrs int[] := trendradar_milestone_hours_v1('active_hours'); g interval := trendradar_milestone_grace_v1(); mxa int; v_rows jsonb;
  lease interval := make_interval(secs => LEAST(GREATEST(p_lease_seconds, 60), 900)); max_h int;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state';
  IF COALESCE(p_token, '') = '' OR p_token IS DISTINCT FROM (v->>'lease_token') THEN RETURN jsonb_build_object('acquired', false); END IF;
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  SELECT max(x) INTO max_h FROM unnest(hrs) x;
  -- a checkpoint added to the settings later is scheduled for already verified, still young videos
  IF max_h IS NOT NULL THEN
    INSERT INTO trendradar_video_observations (youtube_video_id, milestone_hours, published_at, due_at)
    SELECT i.youtube_video_id, h, i.published_at, i.published_at + make_interval(hours => h)
      FROM trendradar_video_inventory i CROSS JOIN unnest(hrs) h
     WHERE i.verify_state = 'verified' AND i.published_at > now() - make_interval(hours => max_h + 2)
       AND i.published_at + make_interval(hours => h) + g >= now()
    ON CONFLICT (youtube_video_id, milestone_hours) DO NOTHING;
  END IF;
  UPDATE trendradar_video_observations o
     SET status = CASE o.last_reason WHEN 'missing' THEN 'unavailable' WHEN 'invalid' THEN 'invalid' ELSE 'missed' END,
         last_reason = COALESCE(o.last_reason, 'not_measured_in_window'), claimed_until = NULL, updated_at = now()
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
  upd AS (UPDATE trendradar_video_observations o SET claimed_until = now() + lease, last_attempt_at = now(), updated_at = now()
            FROM due WHERE o.id = due.id RETURNING o.id, o.youtube_video_id, o.milestone_hours, o.due_at, o.attempts)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'youtube_video_id', youtube_video_id, 'milestone_hours', milestone_hours,
                                               'due_at', due_at, 'attempts', attempts) ORDER BY due_at, id), '[]'::jsonb) INTO v_rows FROM upd;
  RETURN jsonb_build_object('acquired', true, 'rows', v_rows);
END $$;

-- Same recording rule as the episode ledger: the count is kept only when really observed, now, inside [due, due + grace].
CREATE FUNCTION public.trendradar_video_obs_record_v1(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; m trendradar_video_observations%ROWTYPE; g interval := trendradar_milestone_grace_v1(); mxa int; lim int;
  o timestamptz; kind text; n_valid int := 0; n_retry int := 0; n_closed int := 0; n_late int := 0; n_skipped int := 0;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    IF COALESCE(r->>'id', '') !~ '^\d{1,18}$' THEN n_skipped := n_skipped + 1; CONTINUE; END IF;
    SELECT * INTO m FROM trendradar_video_observations WHERE id = (r->>'id')::bigint AND youtube_video_id = r->>'v' FOR UPDATE;
    IF NOT FOUND OR m.status <> 'pending' THEN n_skipped := n_skipped + 1; CONTINUE; END IF;
    BEGIN o := (r->>'o')::timestamptz; EXCEPTION WHEN others THEN o := NULL; END;
    IF o IS NULL OR o > now() + interval '2 minutes' OR o < now() - interval '2 minutes' OR LEAST(o, clock_timestamp()) < m.due_at THEN
      UPDATE trendradar_video_observations SET claimed_until = NULL, updated_at = now() WHERE id = m.id;
      n_skipped := n_skipped + 1; CONTINUE;
    END IF;
    o := LEAST(o, clock_timestamp());
    kind := r->>'r';
    IF kind = 'ok' AND COALESCE(r->>'n', '') !~ '^\d{1,16}$' THEN kind := 'invalid'; END IF;
    IF kind = 'ok' THEN
      IF o > m.due_at + g THEN
        UPDATE trendradar_video_observations SET status = 'missed', last_reason = 'observed_after_window', attempts = attempts + 1, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_late := n_late + 1;
      ELSE
        UPDATE trendradar_video_observations SET status = 'valid', view_count = (r->>'n')::bigint, observed_at = o, provenance = 'youtube_batch_get_stats_v1',
               attempts = attempts + 1, last_reason = NULL, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_valid := n_valid + 1;
      END IF;
    ELSIF kind IN ('missing', 'invalid') THEN
      lim := CASE WHEN EXISTS (SELECT 1 FROM trendradar_video_observations u WHERE u.youtube_video_id = m.youtube_video_id
                                 AND u.status = 'unavailable' AND u.milestone_hours < m.milestone_hours) THEN 1 ELSE mxa END;
      IF m.attempts + 1 >= lim OR o > m.due_at + g THEN
        UPDATE trendradar_video_observations SET status = CASE kind WHEN 'missing' THEN 'unavailable' ELSE 'invalid' END, last_reason = kind,
               attempts = attempts + 1, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_closed := n_closed + 1;
      ELSE
        UPDATE trendradar_video_observations SET last_reason = kind, attempts = attempts + 1, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_retry := n_retry + 1;
      END IF;
    ELSE
      UPDATE trendradar_video_observations SET claimed_until = NULL, updated_at = now() WHERE id = m.id;
      n_skipped := n_skipped + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('valid', n_valid, 'retry', n_retry, 'closed', n_closed, 'late', n_late, 'skipped', n_skipped);
END $$;

-- Attaches stored video-first observations to the episode ledger once a confirmed link exists.
-- Reads only rows already stored here; keeps the exact count, time and source; never replaces a
-- differing captured value; creates no link and no episode.
CREATE FUNCTION public.trendradar_video_obs_promote_v1(p_limit int DEFAULT 500) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; m trendradar_milestones%ROWTYPE; g interval := trendradar_milestone_grace_v1(); v_due timestamptz; v_mid bigint; v_snap int;
  n_prom int := 0; n_same int := 0; n_conf int := 0; n_win int := 0;
BEGIN
  FOR c IN
    WITH e AS MATERIALIZED (SELECT * FROM trendradar_milestone_eligible_v1)
    SELECT o.id, o.youtube_video_id, o.milestone_hours, o.view_count, o.observed_at, o.provenance, o.published_at AS obs_published_at,
           e.episode_id, e.podcast_id, e.link_id, e.youtube_channel_id, e.published_at AS link_published_at, i.clock_source
      FROM trendradar_video_observations o
      JOIN trendradar_video_inventory i ON i.youtube_video_id = o.youtube_video_id AND i.verify_state = 'verified'
      JOIN trendradar_channel_watch w ON w.youtube_channel_id = i.youtube_channel_id AND w.active
      JOIN e ON e.youtube_video_id = o.youtube_video_id AND e.youtube_channel_id = i.youtube_channel_id
     WHERE o.status = 'valid'
       AND (o.promotion_state IS NULL OR (o.promotion_state = 'window_mismatch' AND o.promoted_link_published_at IS DISTINCT FROM e.published_at))
     ORDER BY o.observed_at, o.id LIMIT LEAST(GREATEST(p_limit, 1), 2000) FOR UPDATE OF o SKIP LOCKED
  LOOP
    v_due := c.link_published_at + make_interval(hours => c.milestone_hours);
    IF c.observed_at < v_due OR c.observed_at > v_due + g THEN
      -- the link's publication clock puts this observation outside the checkpoint window: not attached
      UPDATE trendradar_video_observations SET promotion_state = 'window_mismatch', promoted_at = now(), promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
      INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, view_count, observed_at, detail)
      VALUES (c.youtube_video_id, c.milestone_hours, 'window_mismatch', c.episode_id, c.podcast_id, c.link_id, c.view_count, c.observed_at,
              jsonb_build_object('video_clock', c.obs_published_at, 'clock_source', c.clock_source, 'link_clock', c.link_published_at));
      n_win := n_win + 1; CONTINUE;
    END IF;
    SELECT * INTO m FROM trendradar_milestones WHERE youtube_video_id = c.youtube_video_id AND milestone_hours = c.milestone_hours FOR UPDATE;
    IF FOUND AND m.status IN ('valid', 'expired') THEN
      IF m.status = 'valid' AND m.view_count = c.view_count AND m.observed_at = c.observed_at THEN
        UPDATE trendradar_video_observations SET promotion_state = 'already_same', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
        INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at)
        VALUES (c.youtube_video_id, c.milestone_hours, 'already_same', m.episode_id, m.podcast_id, c.link_id, m.id, c.view_count, c.observed_at);
        n_same := n_same + 1;
      ELSE
        UPDATE trendradar_video_observations SET promotion_state = 'conflict', promoted_at = now(), promoted_milestone_id = m.id, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
        INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
        VALUES (c.youtube_video_id, c.milestone_hours, 'conflict', m.episode_id, m.podcast_id, c.link_id, m.id, c.view_count, c.observed_at,
                jsonb_build_object('kept_status', m.status, 'kept_view_count', m.view_count, 'kept_observed_at', m.observed_at, 'kept_provenance', m.provenance));
        n_conf := n_conf + 1;
      END IF;
      CONTINUE;
    END IF;
    IF FOUND THEN
      UPDATE trendradar_milestones SET published_at = c.link_published_at, due_at = v_due, status = 'valid', view_count = c.view_count, observed_at = c.observed_at,
             provenance = 'video_first_v1+' || COALESCE(c.provenance, 'unknown'), last_reason = NULL, claimed_until = NULL, updated_at = now()
       WHERE id = m.id RETURNING id INTO v_mid;
    ELSE
      INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at, status, view_count, observed_at, provenance)
      VALUES (c.youtube_video_id, c.milestone_hours, c.episode_id, c.podcast_id, c.youtube_channel_id, c.link_published_at, v_due, 'valid', c.view_count, c.observed_at,
              'video_first_v1+' || COALESCE(c.provenance, 'unknown')) RETURNING id INTO v_mid;
    END IF;
    -- the daily table the public "latest raw count" reads: added only when that day has no row yet
    INSERT INTO trendradar_youtube_view_snapshots (youtube_video_id, episode_id, podcast_id, observed_on, observed_at, view_count)
    VALUES (c.youtube_video_id, c.episode_id, c.podcast_id, (c.observed_at AT TIME ZONE 'UTC')::date, c.observed_at, c.view_count)
    ON CONFLICT (youtube_video_id, observed_on) DO NOTHING;
    GET DIAGNOSTICS v_snap = ROW_COUNT;
    UPDATE trendradar_video_observations SET promotion_state = 'promoted', promoted_at = now(), promoted_milestone_id = v_mid, promoted_link_published_at = c.link_published_at, updated_at = now() WHERE id = c.id;
    UPDATE trendradar_video_inventory SET attributed_episode_id = c.episode_id, attributed_podcast_id = c.podcast_id, attributed_link_id = c.link_id, attributed_at = now(), updated_at = now()
     WHERE youtube_video_id = c.youtube_video_id AND attributed_episode_id IS NULL;
    INSERT INTO trendradar_attribution_log (youtube_video_id, milestone_hours, action, episode_id, podcast_id, link_id, milestone_id, view_count, observed_at, detail)
    VALUES (c.youtube_video_id, c.milestone_hours, 'promoted', c.episode_id, c.podcast_id, c.link_id, v_mid, c.view_count, c.observed_at,
            jsonb_build_object('provenance', c.provenance, 'daily_snapshot_added', v_snap = 1, 'replaced_status', CASE WHEN m.id IS NOT NULL THEN m.status END));
    n_prom := n_prom + 1;
  END LOOP;
  RETURN jsonb_build_object('promoted', n_prom, 'already_same', n_same, 'conflict', n_conf, 'window_mismatch', n_win);
END $$;

-- End of a collector run: unchanged, plus releasing video-first claims and reporting their due count.
CREATE OR REPLACE FUNCTION public.trendradar_milestone_finish_run_v1(p_patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  UPDATE trendradar_video_observations SET claimed_until = NULL WHERE status = 'pending' AND claimed_until IS NOT NULL;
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
END $$;

-- Aggregate operating figures only (no IDs, tokens or per-channel rows).
CREATE FUNCTION public.trendradar_discovery_metrics_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH w AS (SELECT * FROM trendradar_channel_watch WHERE active),
  d1 AS (  -- settled: the D1 window (24h + 60 min) has closed; last 7 days of publications
    SELECT i.youtube_video_id, o.status, (i.first_seen_at <= i.published_at + interval '24 hours') AS seen_in_time
      FROM trendradar_video_inventory i JOIN trendradar_channel_watch cw ON cw.youtube_channel_id = i.youtube_channel_id
      LEFT JOIN trendradar_video_observations o ON o.youtube_video_id = i.youtube_video_id AND o.milestone_hours = 24
     WHERE i.verify_state = 'verified' AND i.published_at > cw.added_at
       AND i.published_at <= now() - interval '25 hours' AND i.published_at > now() - interval '8 days 1 hour'),
  lat AS (
    SELECT extract(epoch FROM (i.first_seen_at - i.published_at)) / 60.0 AS m
      FROM trendradar_video_inventory i JOIN trendradar_channel_watch cw ON cw.youtube_channel_id = i.youtube_channel_id
     WHERE i.verify_state = 'verified' AND i.clock_source = 'snippet_published_at' AND i.published_at > cw.added_at
       AND i.published_at > now() - interval '7 days' AND i.first_seen_at >= i.published_at)
  SELECT jsonb_build_object(
    'watched_channels', (SELECT count(*) FROM w),
    'subscriptions_verified', (SELECT count(*) FROM w WHERE sub_status = 'verified' AND sub_lease_expires_at > now()),
    'subscriptions_requested_unverified', (SELECT count(*) FROM w WHERE sub_status = 'pending'),
    'subscriptions_failed', (SELECT count(*) FROM w WHERE sub_status IN ('failed','denied','expired')),
    'subscriptions_not_requested', (SELECT count(*) FROM w WHERE sub_status IN ('none','unsubscribed')),
    'notifications_24h_channels', (SELECT count(*) FROM w WHERE last_notification_at > now() - interval '24 hours'),
    'feed_interval_minutes', public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240),
    'feed_fresh_channels', (SELECT count(*) FROM w WHERE feed_last_success_at > now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240) + 5)),
    'feed_overdue_channels', (SELECT count(*) FROM w WHERE feed_last_success_at IS NULL OR feed_last_success_at <= now() - make_interval(mins => public.trendradar_discovery_ctl_int_v1('feed_interval_minutes', 30, 10, 240) + 5)),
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
$$;

CREATE OR REPLACE FUNCTION public.trendradar_coverage_v1()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH e AS (
    SELECT l.youtube_video_id, l.podcast_id FROM episode_youtube_links l JOIN podcasts p ON p.id=l.podcast_id
    WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL AND p.language ILIKE 'hu%'
  ), s AS (SELECT * FROM trendradar_youtube_view_snapshots), st AS (SELECT value FROM app_settings WHERE key='trendradar_collector_state'),
  ap AS (SELECT value FROM app_settings WHERE key='trendradar_analytics_approval')
  SELECT jsonb_build_object(
    'eligible_links', (SELECT count(*) FROM e),
    'eligible_videos', (SELECT count(DISTINCT youtube_video_id) FROM e),
    'eligible_podcasts', (SELECT count(DISTINCT podcast_id) FROM e),
    'hu_podcasts_total', (SELECT count(*) FROM podcasts WHERE language ILIKE 'hu%'),
    'snapshot_rows', (SELECT count(*) FROM s),
    'videos_observed_today', (SELECT count(*) FROM s WHERE observed_on=(now() AT TIME ZONE 'UTC')::date),
    'videos_observed_7d', (SELECT count(DISTINCT youtube_video_id) FROM s WHERE observed_on >= (now() AT TIME ZONE 'UTC')::date - 6),
    'podcasts_with_data', (SELECT count(DISTINCT podcast_id) FROM s),
    'first_observed_on', (SELECT min(observed_on) FROM s),
    'last_observed_at', (SELECT max(observed_at) FROM s),
    'history_days', (SELECT count(DISTINCT observed_on) FROM s),
    'last_run_at', (SELECT value->>'last_run_at' FROM st),
    'last_complete_cycle', (SELECT value->>'last_complete_cycle' FROM st),
    'pending_today', (SELECT value->'pending_today' FROM st),
    'last_run_had_error', (SELECT COALESCE(value->>'last_error','') <> '' FROM st),
    'approved', (SELECT COALESCE((value->>'approved')::boolean,false) FROM ap),
    'retention_days', public.trendradar_retention_days_v1(),
    'discovery', public.trendradar_discovery_metrics_v1()
  );
$function$;

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
    'trendradar_video_obs_guard_v1','trendradar_video_obs_nodelete_v1','trendradar_inventory_guard_v1','trendradar_ts_v1','trendradar_backoff_v1',
    'trendradar_discovery_ctl_int_v1','trendradar_trusted_channels_v1','trendradar_watch_reconcile_v1','trendradar_discovery_begin_v1','trendradar_discovery_finish_v1',
    'trendradar_websub_claim_v1','trendradar_websub_request_result_v1','trendradar_websub_verify_v1','trendradar_inventory_ingest_v1',
    'trendradar_websub_notify_v1','trendradar_websub_bad_signature_v1','trendradar_feed_claim_v1','trendradar_feed_result_v1','trendradar_uploads_claim_v1',
    'trendradar_metadata_reserve_v1','trendradar_metadata_block_v1','trendradar_verify_claim_v1','trendradar_verify_apply_v1','trendradar_stats_reserve_v1',
    'trendradar_video_obs_claim_v1','trendradar_video_obs_record_v1','trendradar_video_obs_promote_v1','trendradar_milestone_finish_run_v1','trendradar_discovery_metrics_v1')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_codex') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM readonly_codex', f.sig); END IF;
  END LOOP;
END $$;

-- Bootstrap: the registry of currently trusted channels (no network call here).
SELECT public.trendradar_watch_reconcile_v1();
