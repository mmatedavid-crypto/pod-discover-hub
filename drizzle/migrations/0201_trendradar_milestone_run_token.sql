-- A milestone run owns its lease through a token: a blocked invocation must never release another run's lease or claims.
CREATE FUNCTION public.trendradar_milestone_claim_v2(p_limit int, p_lease_seconds int DEFAULT 300) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_state jsonb; hrs int[]; g interval; mxa int; lease interval := make_interval(secs => LEAST(GREATEST(p_lease_seconds, 60), 900));
  v_token text := gen_random_uuid()::text; v_rows jsonb;
BEGIN
  SELECT value INTO v_state FROM app_settings WHERE key = 'trendradar_collector_state' FOR UPDATE;
  IF v_state IS NULL THEN RAISE EXCEPTION 'trendradar_state_missing'; END IF;
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz > now() THEN
    RETURN jsonb_build_object('acquired', false);
  END IF;
  UPDATE app_settings SET value = v_state || jsonb_build_object('lease_until', now() + lease, 'lease_started_at', now(), 'lease_token', v_token), updated_at = now()
   WHERE key = 'trendradar_collector_state';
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
  RETURN jsonb_build_object('acquired', true, 'token', v_token, 'rows', v_rows);
END $$;

-- Table-shaped form kept for checks; the lease token is then read from the state.
CREATE OR REPLACE FUNCTION public.trendradar_milestone_claim_v1(p_limit int, p_lease_seconds int DEFAULT 300)
RETURNS TABLE(id bigint, youtube_video_id text, milestone_hours int, due_at timestamptz, attempts int)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT x.id, x.youtube_video_id, x.milestone_hours, x.due_at, x.attempts
  FROM jsonb_to_recordset(COALESCE(public.trendradar_milestone_claim_v2(p_limit, p_lease_seconds)->'rows', '[]'::jsonb))
       AS x(id bigint, youtube_video_id text, milestone_hours int, due_at timestamptz, attempts int);
$$;

-- Only the run holding the lease (matching run_token) releases it, its claims and writes the run state.
-- API calls are always added to the daily counter.
CREATE OR REPLACE FUNCTION public.trendradar_milestone_finish_run_v1(p_patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_today date := (now() AT TIME ZONE 'UTC')::date; v_quota jsonb; g interval := trendradar_milestone_grace_v1();
  v_pending bigint; v_due bigint; v_next timestamptz; v_owner boolean;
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
  SELECT count(*) FILTER (WHERE due_at + g >= now() AND due_at < ((v_today + 1)::timestamp AT TIME ZONE 'UTC')),
         count(*) FILTER (WHERE due_at <= now() AND due_at + g >= now()),
         min(due_at) FILTER (WHERE due_at > now())
    INTO v_pending, v_due, v_next FROM trendradar_milestones WHERE status = 'pending';
  v := (v - 'lease_until' - 'lease_started_at' - 'lease_token') || (p_patch - 'api_calls' - 'run_token')
       || jsonb_build_object('quota', v_quota, 'last_run_at', now(), 'mode', 'milestones', 'pending_today', v_pending,
                             'milestone_due_now', v_due, 'milestone_next_due_at', v_next);
  IF v_due = 0 AND COALESCE(p_patch->>'last_error', '') = '' THEN v := v || jsonb_build_object('last_complete_cycle', v_today); END IF;
  UPDATE app_settings SET value = v, updated_at = now() WHERE key = 'trendradar_collector_state';
  RETURN v || jsonb_build_object('released', true);
END $$;

REVOKE ALL ON FUNCTION public.trendradar_milestone_claim_v2(int, int), public.trendradar_milestone_claim_v1(int, int), public.trendradar_milestone_finish_run_v1(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_milestone_claim_v2(int, int), public.trendradar_milestone_claim_v1(int, int), public.trendradar_milestone_finish_run_v1(jsonb) TO service_role;