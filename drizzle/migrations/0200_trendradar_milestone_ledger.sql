-- TrendRadar milestone ledger (private): raw public YouTube view counts measured at exact video ages
-- (hours after the real YouTube publication time). Replaces daily whole-catalogue rescans.
-- Service-role only. No ranking, no derived metric, approval/retention setting untouched.

INSERT INTO public.app_settings(key, value) VALUES
 ('trendradar_milestone_controls', '{"enabled": true, "active_hours": [24,72,168,720], "display_hours": [24,72,168,720,1440,2160,2880], "grace_minutes": 60, "max_attempts": 5, "max_ids_per_run": 500}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE public.trendradar_milestones (
  id bigserial PRIMARY KEY,
  youtube_video_id text NOT NULL,
  milestone_hours integer NOT NULL CHECK (milestone_hours BETWEEN 1 AND 8760),
  episode_id uuid NOT NULL,
  podcast_id uuid NOT NULL,
  youtube_channel_id text NOT NULL,
  published_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','valid','missed','unavailable','invalid','expired')),
  view_count bigint CHECK (view_count >= 0),
  observed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  claimed_until timestamptz,
  last_reason text,
  provenance text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (youtube_video_id, milestone_hours),
  CONSTRAINT trm_due_matches CHECK (due_at = published_at + make_interval(hours => milestone_hours)),
  CONSTRAINT trm_count_only_valid CHECK ((status = 'valid') = (view_count IS NOT NULL)),
  CONSTRAINT trm_measured_in_window CHECK (status NOT IN ('valid','expired')
    OR (observed_at IS NOT NULL AND observed_at >= due_at AND observed_at <= due_at + interval '60 minutes'))
);
REVOKE ALL ON public.trendradar_milestones FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.trendradar_milestones TO service_role;
REVOKE ALL ON SEQUENCE public.trendradar_milestones_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.trendradar_milestones_id_seq TO service_role;
ALTER TABLE public.trendradar_milestones ENABLE ROW LEVEL SECURITY;
CREATE INDEX trm_status_due ON public.trendradar_milestones (status, due_at);
CREATE INDEX trm_podcast ON public.trendradar_milestones (podcast_id);
CREATE INDEX trm_valid_observed ON public.trendradar_milestones (observed_at) WHERE status = 'valid';

-- A captured measurement never changes; the only allowed change is retention clearing the count.
CREATE FUNCTION public.trendradar_milestone_guard_v1() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'valid' THEN
    IF NEW.youtube_video_id = OLD.youtube_video_id AND NEW.milestone_hours = OLD.milestone_hours
       AND NEW.published_at = OLD.published_at AND NEW.due_at = OLD.due_at AND NEW.observed_at = OLD.observed_at
       AND NEW.provenance IS NOT DISTINCT FROM OLD.provenance
       AND ((NEW.status = 'valid' AND NEW.view_count = OLD.view_count) OR (NEW.status = 'expired' AND NEW.view_count IS NULL)) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'trendradar_milestone_immutable';
  ELSIF OLD.status = 'expired' THEN
    IF NEW.status <> 'expired' OR NEW.view_count IS NOT NULL OR NEW.observed_at IS DISTINCT FROM OLD.observed_at
       OR NEW.youtube_video_id <> OLD.youtube_video_id OR NEW.milestone_hours <> OLD.milestone_hours THEN
      RAISE EXCEPTION 'trendradar_milestone_immutable';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trendradar_milestone_guard BEFORE UPDATE ON public.trendradar_milestones
  FOR EACH ROW EXECUTE FUNCTION public.trendradar_milestone_guard_v1();

-- Configuration helpers (list of checkpoint hours is data, not schema).
CREATE FUNCTION public.trendradar_milestone_hours_v1(p_kind text) RETURNS int[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(ARRAY(
    SELECT DISTINCT x::int FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(c.value -> p_kind) = 'array' THEN c.value -> p_kind ELSE d.def END) x
    WHERE x ~ '^\d{1,4}$' AND x::int BETWEEN 1 AND 8760 ORDER BY 1), '{}'::int[])
  FROM (SELECT CASE WHEN p_kind = 'active_hours' THEN '[24,72,168,720]'::jsonb ELSE '[24,72,168,720,1440,2160,2880]'::jsonb END AS def) d
  LEFT JOIN app_settings c ON c.key = 'trendradar_milestone_controls';
$$;

-- Accepted lateness after the checkpoint. Hard-capped at 60 minutes.
CREATE FUNCTION public.trendradar_milestone_grace_v1() RETURNS interval
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT make_interval(mins => LEAST(GREATEST(COALESCE(
    (SELECT CASE WHEN (value->>'grace_minutes') ~ '^\d{1,3}$' THEN (value->>'grace_minutes')::int END FROM app_settings WHERE key = 'trendradar_milestone_controls'), 60), 1), 60));
$$;

CREATE FUNCTION public.trendradar_retention_days_v1() RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT CASE WHEN COALESCE((value->>'approved')::boolean, false)
      THEN LEAST(GREATEST(COALESCE((value->>'retention_days')::int, 30), 30), 1095) ELSE 30 END
    FROM app_settings WHERE key = 'trendradar_analytics_approval'), 30);
$$;

-- One row per video: confirmed link, accepted Hungarian show, the link's channel is the show's
-- approved channel, real publication time in the past. Deterministic pick when a video has several links.
CREATE VIEW public.trendradar_milestone_eligible_v1 WITH (security_invoker = true) AS
SELECT DISTINCT ON (l.youtube_video_id)
  l.youtube_video_id, l.id AS link_id, l.episode_id, l.podcast_id, l.youtube_channel_id,
  p.youtube_channel_title, p.title AS podcast_title, l.youtube_title, ep.title AS episode_title,
  l.youtube_published_at AS published_at, l.youtube_duration_seconds, ep.duration_seconds AS episode_duration_seconds
FROM public.episode_youtube_links l
JOIN public.podcasts p ON p.id = l.podcast_id
JOIN public.episodes ep ON ep.id = l.episode_id
WHERE l.status = 'confirmed' AND l.youtube_video_id IS NOT NULL
  AND p.language_decision = 'accept_hungarian' AND p.language ILIKE 'hu%'
  AND p.youtube_channel_id IS NOT NULL AND l.youtube_channel_id = p.youtube_channel_id
  AND l.youtube_published_at IS NOT NULL AND l.youtube_published_at <= now()
  AND ep.is_prefetch_placeholder IS NOT TRUE
ORDER BY l.youtube_video_id, l.created_at, l.id;

-- Schedules still-reachable checkpoints for eligible videos, follows publication-time corrections
-- for rows without a captured value, and closes windows that passed without a measurement.
CREATE FUNCTION public.trendradar_milestone_enroll_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE hrs int[] := trendradar_milestone_hours_v1('active_hours'); g interval := trendradar_milestone_grace_v1();
  n_fix int := 0; n_new int := 0; n_swept int := 0;
BEGIN
  WITH e AS MATERIALIZED (SELECT youtube_video_id, published_at FROM trendradar_milestone_eligible_v1)
  UPDATE trendradar_milestones m
     SET published_at = e.published_at, due_at = e.published_at + make_interval(hours => m.milestone_hours),
         status = CASE WHEN e.published_at + make_interval(hours => m.milestone_hours) + g >= now() THEN 'pending' ELSE 'missed' END,
         attempts = 0, claimed_until = NULL, last_reason = 'publication_time_corrected', updated_at = now()
    FROM e
   WHERE e.youtube_video_id = m.youtube_video_id AND e.published_at <> m.published_at
     AND m.status IN ('pending','missed','unavailable','invalid');
  GET DIAGNOSTICS n_fix = ROW_COUNT;

  IF cardinality(hrs) > 0 THEN
    INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at)
    SELECT e.youtube_video_id, h, e.episode_id, e.podcast_id, e.youtube_channel_id, e.published_at, e.published_at + make_interval(hours => h)
    FROM trendradar_milestone_eligible_v1 e CROSS JOIN unnest(hrs) AS h
    WHERE e.published_at + make_interval(hours => h) + g >= now()
    ON CONFLICT (youtube_video_id, milestone_hours) DO NOTHING;
    GET DIAGNOSTICS n_new = ROW_COUNT;
  END IF;

  UPDATE trendradar_milestones m
     SET status = CASE m.last_reason WHEN 'missing' THEN 'unavailable' WHEN 'invalid' THEN 'invalid' ELSE 'missed' END,
         last_reason = COALESCE(m.last_reason, 'not_measured_in_window'), claimed_until = NULL, updated_at = now()
   WHERE m.status = 'pending' AND m.due_at + g < now();
  GET DIAGNOSTICS n_swept = ROW_COUNT;
  RETURN jsonb_build_object('enrolled', n_new, 'publication_corrected', n_fix, 'closed', n_swept);
END $$;

-- Copies existing raw daily observations that fall exactly inside a checkpoint window,
-- with their original time and count. No interpolation.
CREATE FUNCTION public.trendradar_milestone_seed_from_snapshots_v1() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE hrs int[] := trendradar_milestone_hours_v1('active_hours'); g interval := trendradar_milestone_grace_v1();
  keep_from timestamptz := now() - make_interval(days => trendradar_retention_days_v1()); n int := 0;
BEGIN
  INSERT INTO trendradar_milestones (youtube_video_id, milestone_hours, episode_id, podcast_id, youtube_channel_id, published_at, due_at,
                                     status, view_count, observed_at, provenance)
  SELECT DISTINCT ON (e.youtube_video_id, h) e.youtube_video_id, h, e.episode_id, e.podcast_id, e.youtube_channel_id, e.published_at,
         e.published_at + make_interval(hours => h), 'valid', s.view_count, s.observed_at, 'seed_daily_snapshot_v1'
  FROM trendradar_milestone_eligible_v1 e CROSS JOIN unnest(hrs) AS h
  JOIN trendradar_youtube_view_snapshots s ON s.youtube_video_id = e.youtube_video_id
   AND s.observed_at >= e.published_at + make_interval(hours => h)
   AND s.observed_at <= e.published_at + make_interval(hours => h) + g
  WHERE s.observed_at >= keep_from
  ORDER BY e.youtube_video_id, h, s.observed_at
  ON CONFLICT (youtube_video_id, milestone_hours) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Claims checkpoints that are due right now (earliest deadline first). One run at a time
-- (same lease as the daily collector).
CREATE FUNCTION public.trendradar_milestone_claim_v1(p_limit int, p_lease_seconds int DEFAULT 300)
RETURNS TABLE(id bigint, youtube_video_id text, milestone_hours int, due_at timestamptz, attempts int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE v_state jsonb; hrs int[]; g interval; mxa int; lease interval := make_interval(secs => LEAST(GREATEST(p_lease_seconds, 60), 900));
BEGIN
  SELECT value INTO v_state FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  IF v_state IS NULL THEN RAISE EXCEPTION 'trendradar_state_missing'; END IF;
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz > now() THEN
    RETURN;
  END IF;
  UPDATE app_settings SET value = v_state || jsonb_build_object('lease_until', now() + lease, 'lease_started_at', now()), updated_at = now()
   WHERE key = 'trendradar_collector_state';
  PERFORM trendradar_milestone_enroll_v1();
  hrs := trendradar_milestone_hours_v1('active_hours'); g := trendradar_milestone_grace_v1();
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  RETURN QUERY
  WITH el AS MATERIALIZED (SELECT e.youtube_video_id AS v, e.published_at AS pub FROM trendradar_milestone_eligible_v1 e),
  due AS (
    SELECT m.id FROM trendradar_milestones m JOIN el ON el.v = m.youtube_video_id AND el.pub = m.published_at
    WHERE m.status = 'pending' AND m.due_at <= now() AND m.due_at + g >= now() AND m.milestone_hours = ANY (hrs)
      AND (m.claimed_until IS NULL OR m.claimed_until <= now())
      AND m.attempts < CASE WHEN EXISTS (SELECT 1 FROM trendradar_milestones u WHERE u.youtube_video_id = m.youtube_video_id
                                           AND u.status = 'unavailable' AND u.milestone_hours < m.milestone_hours) THEN 1 ELSE mxa END
    ORDER BY m.due_at, m.id
    LIMIT LEAST(GREATEST(p_limit, 1), 1500)
    FOR UPDATE OF m SKIP LOCKED)
  UPDATE trendradar_milestones m SET claimed_until = now() + lease, last_attempt_at = now(), updated_at = now()
    FROM due WHERE m.id = due.id
  RETURNING m.id, m.youtube_video_id, m.milestone_hours, m.due_at, m.attempts;
END $$;

-- Records API outcomes. A count is stored only when its real observation time is inside
-- [due, due + grace]; an omitted/unusable answer is counted as an attempt and never stored as a number.
CREATE FUNCTION public.trendradar_milestone_record_v1(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; m trendradar_milestones%ROWTYPE; g interval := trendradar_milestone_grace_v1(); mxa int; lim int;
  o timestamptz; kind text; n_valid int := 0; n_retry int := 0; n_closed int := 0; n_late int := 0; n_skipped int := 0;
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN RAISE EXCEPTION 'bad_rows'; END IF;
  SELECT LEAST(GREATEST(COALESCE((value->>'max_attempts')::int, 5), 1), 5) INTO mxa FROM app_settings WHERE key = 'trendradar_milestone_controls';
  mxa := COALESCE(mxa, 5);
  FOR r IN SELECT x FROM jsonb_array_elements(p_rows) x LOOP
    IF COALESCE(r->>'id', '') !~ '^\d{1,18}$' THEN n_skipped := n_skipped + 1; CONTINUE; END IF;
    SELECT * INTO m FROM trendradar_milestones WHERE id = (r->>'id')::bigint AND youtube_video_id = r->>'v' FOR UPDATE;
    IF NOT FOUND OR m.status <> 'pending' THEN n_skipped := n_skipped + 1; CONTINUE; END IF; -- already settled: repeat is a no-op
    BEGIN o := (r->>'o')::timestamptz; EXCEPTION WHEN others THEN o := NULL; END;
    -- the observation time must be the real, current one (clock skew tolerance only)
    IF o IS NULL OR o > now() + interval '2 minutes' OR o < now() - interval '2 minutes' OR LEAST(o, clock_timestamp()) < m.due_at THEN
      UPDATE trendradar_milestones SET claimed_until = NULL, updated_at = now() WHERE id = m.id;
      n_skipped := n_skipped + 1; CONTINUE;
    END IF;
    o := LEAST(o, clock_timestamp());
    kind := r->>'r';
    IF kind = 'ok' AND COALESCE(r->>'n', '') !~ '^\d{1,16}$' THEN kind := 'invalid'; END IF;
    IF kind = 'ok' THEN
      IF o > m.due_at + g THEN
        UPDATE trendradar_milestones SET status = 'missed', last_reason = 'observed_after_window', attempts = attempts + 1, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_late := n_late + 1;
      ELSE
        UPDATE trendradar_milestones SET status = 'valid', view_count = (r->>'n')::bigint, observed_at = o, provenance = 'youtube_batch_get_stats_v1',
               attempts = attempts + 1, last_reason = NULL, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        -- compatibility: the existing raw "latest count" reads use the daily table (same retention cleanup)
        INSERT INTO trendradar_youtube_view_snapshots (youtube_video_id, episode_id, podcast_id, observed_on, observed_at, view_count)
        VALUES (m.youtube_video_id, m.episode_id, m.podcast_id, (o AT TIME ZONE 'UTC')::date, o, (r->>'n')::bigint)
        ON CONFLICT (youtube_video_id, observed_on) DO UPDATE SET view_count = EXCLUDED.view_count, observed_at = EXCLUDED.observed_at
          WHERE trendradar_youtube_view_snapshots.observed_at <= EXCLUDED.observed_at;
        n_valid := n_valid + 1;
      END IF;
    ELSIF kind IN ('missing', 'invalid') THEN
      lim := CASE WHEN EXISTS (SELECT 1 FROM trendradar_milestones u WHERE u.youtube_video_id = m.youtube_video_id
                                 AND u.status = 'unavailable' AND u.milestone_hours < m.milestone_hours) THEN 1 ELSE mxa END;
      IF m.attempts + 1 >= lim OR o > m.due_at + g THEN
        UPDATE trendradar_milestones SET status = CASE kind WHEN 'missing' THEN 'unavailable' ELSE 'invalid' END, last_reason = kind,
               attempts = attempts + 1, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_closed := n_closed + 1;
      ELSE
        UPDATE trendradar_milestones SET last_reason = kind, attempts = attempts + 1, claimed_until = NULL, updated_at = now() WHERE id = m.id;
        n_retry := n_retry + 1;
      END IF;
    ELSE
      UPDATE trendradar_milestones SET claimed_until = NULL, updated_at = now() WHERE id = m.id;
      n_skipped := n_skipped + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('valid', n_valid, 'retry', n_retry, 'closed', n_closed, 'late', n_late, 'skipped', n_skipped);
END $$;

-- Ends a milestone run: releases the lease and claims, adds the API calls to the daily counter,
-- and writes the state the existing coverage read shows (meaning under milestone mode: see docs).
CREATE FUNCTION public.trendradar_milestone_finish_run_v1(p_patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_today date := (now() AT TIME ZONE 'UTC')::date; v_quota jsonb; g interval := trendradar_milestone_grace_v1();
  v_pending bigint; v_due bigint; v_next timestamptz;
BEGIN
  SELECT value INTO v FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  v_quota := COALESCE(v->'quota', '{}'::jsonb);
  IF (v_quota->>'day') IS DISTINCT FROM v_today::text THEN v_quota := jsonb_build_object('day', v_today, 'units', 0); END IF;
  v_quota := jsonb_set(v_quota, '{units}', to_jsonb(COALESCE((v_quota->>'units')::int, 0) + COALESCE((p_patch->>'api_calls')::int, 0)));
  UPDATE trendradar_milestones SET claimed_until = NULL WHERE status = 'pending' AND claimed_until IS NOT NULL;
  SELECT count(*) FILTER (WHERE due_at + g >= now() AND due_at < ((v_today + 1)::timestamp AT TIME ZONE 'UTC')),
         count(*) FILTER (WHERE due_at <= now() AND due_at + g >= now()),
         min(due_at) FILTER (WHERE due_at > now())
    INTO v_pending, v_due, v_next FROM trendradar_milestones WHERE status = 'pending';
  v := (v - 'lease_until' - 'lease_started_at') || (p_patch - 'api_calls')
       || jsonb_build_object('quota', v_quota, 'last_run_at', now(), 'mode', 'milestones', 'pending_today', v_pending,
                             'milestone_due_now', v_due, 'milestone_next_due_at', v_next);
  IF v_due = 0 AND COALESCE(p_patch->>'last_error', '') = '' THEN v := v || jsonb_build_object('last_complete_cycle', v_today); END IF;
  UPDATE app_settings SET value = v, updated_at = now() WHERE key = 'trendradar_collector_state';
  RETURN v;
END $$;

-- Daily retention: unchanged for the daily table, and it now also clears milestone counts past the allowed age.
CREATE OR REPLACE FUNCTION public.trendradar_cleanup_v1()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE days int := trendradar_retention_days_v1(); n int; n2 int;
BEGIN
  DELETE FROM trendradar_youtube_view_snapshots WHERE observed_on < (now() AT TIME ZONE 'UTC')::date - days;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE trendradar_milestones SET status = 'expired', view_count = NULL, updated_at = now()
   WHERE status = 'valid' AND observed_at < now() - make_interval(days => days);
  GET DIAGNOSTICS n2 = ROW_COUNT;
  RETURN n + n2;
END $$;

-- Private spreadsheet view: one row per eligible video, grouped by channel, then show and publication time.
CREATE VIEW public.trendradar_milestone_wide_v1 WITH (security_invoker = true) AS
WITH cfg AS (
  SELECT a.act, ARRAY(SELECT DISTINCT x FROM unnest(a.act || a.disp) x ORDER BY 1) AS hrs, public.trendradar_milestone_grace_v1() AS g,
         now() - make_interval(days => public.trendradar_retention_days_v1()) AS keep_from
  FROM (SELECT public.trendradar_milestone_hours_v1('active_hours') AS act, public.trendradar_milestone_hours_v1('display_hours') AS disp) a
), e AS MATERIALIZED (SELECT * FROM public.trendradar_milestone_eligible_v1),
cell AS (
  SELECT e.youtube_video_id, h.h, e.published_at + make_interval(hours => h.h) AS due_at, m.attempts, m.provenance, m.last_reason, s.status,
         CASE WHEN s.status = 'valid' THEN m.view_count END AS views,
         CASE WHEN s.status IN ('valid', 'expired') THEN m.observed_at END AS observed_at
  FROM e CROSS JOIN cfg CROSS JOIN LATERAL unnest(cfg.hrs) AS h(h)
  LEFT JOIN public.trendradar_milestones m ON m.youtube_video_id = e.youtube_video_id AND m.milestone_hours = h.h
  CROSS JOIN LATERAL (SELECT CASE
      WHEN m.id IS NULL THEN CASE WHEN NOT (h.h = ANY (cfg.act)) THEN 'not_scheduled'
                                  WHEN e.published_at + make_interval(hours => h.h) + cfg.g < now() THEN 'missed' ELSE 'pending' END
      WHEN m.status IN ('valid', 'expired') AND (m.observed_at < e.published_at + make_interval(hours => h.h)
                                                OR m.observed_at > e.published_at + make_interval(hours => h.h) + cfg.g) THEN 'superseded_publication_time'
      WHEN m.status = 'valid' AND m.observed_at < cfg.keep_from THEN 'expired'
      WHEN m.status = 'pending' AND m.due_at + cfg.g < now() THEN 'missed'
      WHEN m.status = 'pending' AND NOT (h.h = ANY (cfg.act)) THEN 'not_scheduled'
      ELSE m.status END AS status) s
), agg AS (
  SELECT youtube_video_id,
    max(views) FILTER (WHERE h = 24) AS d1_views, max(status) FILTER (WHERE h = 24) AS d1_status, max(observed_at) FILTER (WHERE h = 24) AS d1_observed_at,
    max(views) FILTER (WHERE h = 72) AS d3_views, max(status) FILTER (WHERE h = 72) AS d3_status, max(observed_at) FILTER (WHERE h = 72) AS d3_observed_at,
    max(views) FILTER (WHERE h = 168) AS d7_views, max(status) FILTER (WHERE h = 168) AS d7_status, max(observed_at) FILTER (WHERE h = 168) AS d7_observed_at,
    max(views) FILTER (WHERE h = 720) AS d30_views, max(status) FILTER (WHERE h = 720) AS d30_status, max(observed_at) FILTER (WHERE h = 720) AS d30_observed_at,
    max(views) FILTER (WHERE h = 1440) AS d60_views, max(status) FILTER (WHERE h = 1440) AS d60_status, max(observed_at) FILTER (WHERE h = 1440) AS d60_observed_at,
    max(views) FILTER (WHERE h = 2160) AS d90_views, max(status) FILTER (WHERE h = 2160) AS d90_status, max(observed_at) FILTER (WHERE h = 2160) AS d90_observed_at,
    max(views) FILTER (WHERE h = 2880) AS d120_views, max(status) FILTER (WHERE h = 2880) AS d120_status, max(observed_at) FILTER (WHERE h = 2880) AS d120_observed_at,
    jsonb_object_agg(h::text, jsonb_build_object('status', status, 'views', views, 'observed_at', observed_at, 'due_at', due_at,
                                                 'attempts', attempts, 'provenance', provenance, 'reason', last_reason) ORDER BY h) AS milestones
  FROM cell GROUP BY youtube_video_id
)
SELECT e.youtube_channel_id, e.youtube_channel_title AS youtube_channel_name, e.podcast_id, e.podcast_title,
       e.youtube_video_id, e.youtube_title AS video_title, 'https://www.youtube.com/watch?v=' || e.youtube_video_id AS video_url,
       e.episode_id, e.episode_title, (e.published_at AT TIME ZONE 'UTC') AS published_at_utc,
       e.youtube_duration_seconds AS duration_seconds, e.episode_duration_seconds,
       a.d1_views, a.d1_status, a.d1_observed_at, a.d3_views, a.d3_status, a.d3_observed_at, a.d7_views, a.d7_status, a.d7_observed_at,
       a.d30_views, a.d30_status, a.d30_observed_at, a.d60_views, a.d60_status, a.d60_observed_at, a.d90_views, a.d90_status, a.d90_observed_at,
       a.d120_views, a.d120_status, a.d120_observed_at, a.milestones
FROM e JOIN agg a USING (youtube_video_id)
ORDER BY e.youtube_channel_title NULLS LAST, e.youtube_channel_id, e.podcast_title, e.podcast_id, e.published_at, e.youtube_video_id;

-- Private channel list: every accepted Hungarian show with an approved channel, also without linked videos.
CREATE VIEW public.trendradar_milestone_channels_v1 WITH (security_invoker = true) AS
WITH e AS MATERIALIZED (SELECT podcast_id, count(*) AS videos, count(*) FILTER (WHERE published_at > now() - interval '30 days') AS videos_30d,
                               max(published_at) AS last_video_published_at FROM public.trendradar_milestone_eligible_v1 GROUP BY podcast_id),
ms AS MATERIALIZED (
  SELECT m.podcast_id,
    count(*) FILTER (WHERE m.status = 'pending' AND m.due_at + public.trendradar_milestone_grace_v1() >= now()) AS pending,
    count(*) FILTER (WHERE m.status = 'valid' AND m.observed_at >= now() - make_interval(days => public.trendradar_retention_days_v1())) AS valid,
    min(m.due_at) FILTER (WHERE m.status = 'pending' AND m.due_at > now()) AS next_due_at
  FROM public.trendradar_milestones m GROUP BY m.podcast_id)
SELECT p.youtube_channel_id, p.youtube_channel_title AS youtube_channel_name, p.id AS podcast_id, p.title AS podcast_title,
       COALESCE(e.videos, 0) AS confirmed_video_rows, COALESCE(e.videos_30d, 0) AS videos_published_30d,
       (e.last_video_published_at AT TIME ZONE 'UTC') AS last_video_published_at_utc,
       COALESCE(ms.pending, 0) AS pending_checkpoints, COALESCE(ms.valid, 0) AS valid_measurements, ms.next_due_at
FROM public.podcasts p LEFT JOIN e ON e.podcast_id = p.id LEFT JOIN ms ON ms.podcast_id = p.id
WHERE p.language_decision = 'accept_hungarian' AND p.language ILIKE 'hu%' AND p.youtube_channel_id IS NOT NULL
ORDER BY p.youtube_channel_title NULLS LAST, p.youtube_channel_id, p.title, p.id;

REVOKE ALL ON public.trendradar_milestone_eligible_v1, public.trendradar_milestone_wide_v1, public.trendradar_milestone_channels_v1 FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trendradar_milestone_eligible_v1, public.trendradar_milestone_wide_v1, public.trendradar_milestone_channels_v1 TO service_role;

REVOKE ALL ON FUNCTION public.trendradar_milestone_guard_v1(), public.trendradar_milestone_hours_v1(text), public.trendradar_milestone_grace_v1(),
  public.trendradar_retention_days_v1(), public.trendradar_milestone_enroll_v1(), public.trendradar_milestone_seed_from_snapshots_v1(),
  public.trendradar_milestone_claim_v1(int, int), public.trendradar_milestone_record_v1(jsonb), public.trendradar_milestone_finish_run_v1(jsonb),
  public.trendradar_cleanup_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_milestone_hours_v1(text), public.trendradar_milestone_grace_v1(),
  public.trendradar_retention_days_v1(), public.trendradar_milestone_enroll_v1(), public.trendradar_milestone_seed_from_snapshots_v1(),
  public.trendradar_milestone_claim_v1(int, int), public.trendradar_milestone_record_v1(jsonb), public.trendradar_milestone_finish_run_v1(jsonb),
  public.trendradar_cleanup_v1() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_codex') THEN
    EXECUTE 'REVOKE ALL ON public.trendradar_milestones, public.trendradar_milestone_eligible_v1, public.trendradar_milestone_wide_v1, public.trendradar_milestone_channels_v1 FROM readonly_codex';
    EXECUTE 'REVOKE ALL ON FUNCTION public.trendradar_milestone_hours_v1(text), public.trendradar_milestone_grace_v1(), public.trendradar_retention_days_v1(), public.trendradar_milestone_enroll_v1(), public.trendradar_milestone_seed_from_snapshots_v1(), public.trendradar_milestone_claim_v1(int, int), public.trendradar_milestone_record_v1(jsonb), public.trendradar_milestone_finish_run_v1(jsonb) FROM readonly_codex';
  END IF;
END $$;

-- Starting rows of the new ledger: exact-window existing observations, then upcoming checkpoints.
SELECT public.trendradar_milestone_seed_from_snapshots_v1();
SELECT public.trendradar_milestone_enroll_v1();