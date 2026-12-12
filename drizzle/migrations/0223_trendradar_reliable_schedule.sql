-- Durable expected slots and retry attempts. A successful pg_cron dispatch is never
-- a successful measurement run. No stored observation/time/count is rewritten.
CREATE TABLE public.trendradar_run_slots (
  runner text NOT NULL CHECK (runner IN ('trendradar-youtube-collector','trendradar-discovery')),
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','dispatched','running','completed','error','paused','exhausted')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
  attempt_token uuid,
  first_started_at timestamptz,
  last_started_at timestamptz,
  completed_at timestamptz,
  next_attempt_at timestamptz NOT NULL,
  lease_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (runner, scheduled_for)
);
GRANT ALL ON public.trendradar_run_slots TO service_role;
REVOKE ALL ON public.trendradar_run_slots FROM PUBLIC, anon, authenticated;
ALTER TABLE public.trendradar_run_slots ENABLE ROW LEVEL SECURITY;
CREATE INDEX tr_run_slot_retry ON public.trendradar_run_slots (next_attempt_at, scheduled_for)
  WHERE status IN ('pending','error','dispatched','running');

CREATE TABLE public.trendradar_run_slot_attempts (
  attempt_token uuid PRIMARY KEY,
  runner text NOT NULL,
  scheduled_for timestamptz NOT NULL,
  attempt integer NOT NULL CHECK (attempt BETWEEN 1 AND 4),
  status text NOT NULL CHECK (status IN ('dispatched','running','ok','error','paused','expired')),
  request_id bigint,
  pipeline_run_id uuid,
  dispatched_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  FOREIGN KEY (runner, scheduled_for) REFERENCES public.trendradar_run_slots (runner, scheduled_for),
  UNIQUE (runner, scheduled_for, attempt)
);
GRANT ALL ON public.trendradar_run_slot_attempts TO service_role;
REVOKE ALL ON public.trendradar_run_slot_attempts FROM PUBLIC, anon, authenticated;
ALTER TABLE public.trendradar_run_slot_attempts ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_settings (key,value)
VALUES ('trendradar_schedule_controls', jsonb_build_object('enabled',false,'activated_at',null,'materialized_until',null))
ON CONFLICT (key) DO NOTHING;

CREATE FUNCTION public.trendradar_schedule_slot_v1(p_runner text, p_at timestamptz DEFAULT now())
RETURNS timestamptz LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE offset_seconds int;
BEGIN
  offset_seconds := CASE p_runner WHEN 'trendradar-youtube-collector' THEN 120 WHEN 'trendradar-discovery' THEN 240 ELSE NULL END;
  IF offset_seconds IS NULL THEN RAISE EXCEPTION 'invalid_radar_runner'; END IF;
  RETURN to_timestamp(floor((extract(epoch FROM p_at) - offset_seconds) / 300) * 300 + offset_seconds);
END $$;

CREATE FUNCTION public.trendradar_run_slot_begin_v1(
  p_runner text, p_scheduled_for timestamptz DEFAULT NULL, p_attempt_token uuid DEFAULT NULL, p_pipeline_run_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET lock_timeout = '750ms' AS $$
DECLARE s public.trendradar_run_slots%ROWTYPE; t timestamptz := clock_timestamp(); target timestamptz;
BEGIN
  target := coalesce(p_scheduled_for, trendradar_schedule_slot_v1(p_runner,t));
  IF target <> trendradar_schedule_slot_v1(p_runner,target) OR target > t OR target < t - interval '60 minutes' THEN
    RAISE EXCEPTION 'invalid_radar_slot';
  END IF;
  -- Explicit retries require the exact nonce reserved by the watchdog. A caller
  -- cannot invent an old/future slot or attach a stale retry to a newer attempt.
  IF p_scheduled_for IS NOT NULL AND p_attempt_token IS NULL THEN RAISE EXCEPTION 'retry_token_required'; END IF;
  INSERT INTO trendradar_run_slots (runner,scheduled_for,next_attempt_at)
    VALUES (p_runner,target,target + interval '30 seconds') ON CONFLICT DO NOTHING;
  SELECT * INTO s FROM trendradar_run_slots WHERE runner=p_runner AND scheduled_for=target FOR UPDATE;
  IF s.status='completed' THEN RETURN jsonb_build_object('acquired',false,'reason','completed'); END IF;
  IF p_attempt_token IS NOT NULL AND (s.attempt_token IS DISTINCT FROM p_attempt_token OR s.status <> 'dispatched') THEN
    RETURN jsonb_build_object('acquired',false,'reason','stale_attempt');
  END IF;
  IF s.status='running' AND s.lease_until>t THEN RETURN jsonb_build_object('acquired',false,'reason','running'); END IF;
  IF s.status='exhausted' OR (s.attempts>=4 AND s.status<>'dispatched') THEN
    RETURN jsonb_build_object('acquired',false,'reason','attempts_exhausted');
  END IF;
  IF s.status<>'dispatched' THEN
    IF s.attempt_token IS NOT NULL THEN
      UPDATE trendradar_run_slot_attempts SET status='expired',finished_at=t,error='superseded_after_lease'
       WHERE attempt_token=s.attempt_token AND status IN ('running','dispatched');
    END IF;
    s.attempt_token := gen_random_uuid(); s.attempts := s.attempts+1;
    INSERT INTO trendradar_run_slot_attempts (attempt_token,runner,scheduled_for,attempt,status,started_at,pipeline_run_id)
      VALUES (s.attempt_token,p_runner,target,s.attempts,'running',t,p_pipeline_run_id);
  ELSE
    UPDATE trendradar_run_slot_attempts SET status='running',started_at=t,pipeline_run_id=p_pipeline_run_id
      WHERE attempt_token=s.attempt_token;
  END IF;
  UPDATE trendradar_run_slots SET status='running',attempt_token=s.attempt_token,attempts=s.attempts,
    first_started_at=coalesce(first_started_at,t),last_started_at=t,lease_until=t+interval '6 minutes',updated_at=t
    WHERE runner=p_runner AND scheduled_for=target;
  RETURN jsonb_build_object('acquired',true,'scheduled_for',target,'attempt_token',s.attempt_token,'attempt',s.attempts);
END $$;

CREATE FUNCTION public.trendradar_run_slot_finish_v1(
  p_runner text,p_scheduled_for timestamptz,p_attempt_token uuid,p_outcome text,p_error text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET lock_timeout = '750ms' AS $$
DECLARE s public.trendradar_run_slots%ROWTYPE; t timestamptz:=clock_timestamp(); next_status text;
BEGIN
  IF p_outcome NOT IN ('ok','error','paused') THEN RAISE EXCEPTION 'invalid_radar_outcome'; END IF;
  SELECT * INTO s FROM trendradar_run_slots WHERE runner=p_runner AND scheduled_for=p_scheduled_for FOR UPDATE;
  IF NOT FOUND OR s.attempt_token IS DISTINCT FROM p_attempt_token OR s.status<>'running' THEN
    RETURN jsonb_build_object('accepted',false,'reason','stale_attempt');
  END IF;
  next_status := CASE p_outcome WHEN 'ok' THEN 'completed' WHEN 'paused' THEN 'paused'
    ELSE CASE WHEN s.attempts>=4 THEN 'exhausted' ELSE 'error' END END;
  UPDATE trendradar_run_slot_attempts SET status=p_outcome,finished_at=t,error=left(p_error,300) WHERE attempt_token=p_attempt_token;
  UPDATE trendradar_run_slots SET status=next_status,completed_at=CASE WHEN p_outcome='ok' THEN t ELSE NULL END,
    lease_until=NULL,last_error=CASE WHEN p_outcome='ok' THEN NULL ELSE left(p_error,300) END,
    next_attempt_at=t+make_interval(secs=>CASE s.attempts WHEN 1 THEN 60 WHEN 2 THEN 120 ELSE 240 END),updated_at=t
    WHERE runner=p_runner AND scheduled_for=p_scheduled_for;
  RETURN jsonb_build_object('accepted',true,'status',next_status);
END $$;

-- Called only by the watchdog's internal, allowlisted rewrite of an existing cron
-- SELECT net.http_post(...). Existing URL/auth headers stay inside PostgreSQL; no
-- secret is copied to a new table, a function definition, logs, or return values.
CREATE FUNCTION public.trendradar_dispatch_http_v1(
  p_runner text,p_scheduled_for timestamptz,p_attempt_token uuid,
  url text,body jsonb DEFAULT '{}'::jsonb,params jsonb DEFAULT '{}'::jsonb,
  headers jsonb DEFAULT '{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds integer DEFAULT 120000
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_request_id bigint; s public.trendradar_run_slots%ROWTYPE;
BEGIN
  IF p_runner NOT IN ('trendradar-youtube-collector','trendradar-discovery')
     OR url <> 'https://yoxewklaybougzpmzvkg.supabase.co/functions/v1/' || p_runner THEN
    RAISE EXCEPTION 'invalid_radar_dispatch_target';
  END IF;
  SELECT * INTO s FROM trendradar_run_slots WHERE runner=p_runner AND scheduled_for=p_scheduled_for FOR UPDATE;
  IF NOT FOUND OR s.status<>'dispatched' OR s.attempt_token IS DISTINCT FROM p_attempt_token THEN RAISE EXCEPTION 'stale_dispatch'; END IF;
  SELECT net.http_post(url:=url,body:=coalesce(body,'{}'::jsonb) || jsonb_build_object('schedule',jsonb_build_object(
    'scheduled_for',p_scheduled_for,'attempt_token',p_attempt_token)),params:=params,headers:=headers,
    timeout_milliseconds:=120000) INTO v_request_id;
  UPDATE trendradar_run_slot_attempts SET request_id=v_request_id,dispatched_at=clock_timestamp() WHERE attempt_token=p_attempt_token;
  RETURN v_request_id;
END $$;

CREATE FUNCTION public.trendradar_schedule_tick_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET lock_timeout = '750ms' SET statement_timeout = '15s' AS $$
DECLARE ctl jsonb; t timestamptz:=clock_timestamp(); from_at timestamptz; through_at timestamptz; first_slot timestamptz;
  runner_name text; job_id bigint; cmd text; rewritten text; active_job boolean; worker_enabled boolean; missing_job boolean;
  s public.trendradar_run_slots%ROWTYPE; tok uuid; req bigint; n_sent int:=0; n_expected int:=0; n int; response record; comment_end int;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('trendradar_schedule_tick_v1')) THEN RETURN jsonb_build_object('skipped','watchdog_busy'); END IF;
  SELECT value INTO ctl FROM app_settings WHERE key='trendradar_schedule_controls' FOR UPDATE;
  IF coalesce((ctl->>'enabled')::boolean,false) IS NOT TRUE THEN RETURN jsonb_build_object('skipped','disabled'); END IF;
  IF (ctl->>'last_tick_at') IS NOT NULL AND date_trunc('minute',(ctl->>'last_tick_at')::timestamptz)>=date_trunc('minute',t) THEN
    RETURN jsonb_build_object('skipped','already_ticked_this_minute');
  END IF;
  from_at:=coalesce((ctl->>'materialized_until')::timestamptz,(ctl->>'activated_at')::timestamptz,t);
  through_at:=least(t,from_at+interval '24 hours'); -- bounded catch-up after a DB outage, never silently omit old expected slots
  FOREACH runner_name IN ARRAY ARRAY['trendradar-youtube-collector','trendradar-discovery'] LOOP
    job_id:=CASE runner_name WHEN 'trendradar-youtube-collector' THEN 283 ELSE 291 END;
    SELECT command,active INTO cmd,active_job FROM cron.job WHERE jobid=job_id;
    missing_job:=NOT FOUND;
    SELECT CASE WHEN runner_name='trendradar-discovery' THEN coalesce((value->>'enabled')::boolean,false)
                ELSE coalesce((value->>'enabled')::boolean,true) END INTO worker_enabled FROM app_settings
      WHERE key=CASE runner_name WHEN 'trendradar-discovery' THEN 'trendradar_discovery_controls' ELSE 'trendradar_collector_controls' END;
    worker_enabled:=coalesce(active_job,false) AND coalesce(worker_enabled,false);
    first_slot:=trendradar_schedule_slot_v1(runner_name,from_at)+interval '5 minutes';
    INSERT INTO trendradar_run_slots (runner,scheduled_for,next_attempt_at,status,last_error)
      SELECT runner_name,g,g+interval '30 seconds',CASE WHEN missing_job THEN 'exhausted' WHEN worker_enabled THEN 'pending' ELSE 'paused' END,
        CASE WHEN missing_job THEN 'cron_job_missing' WHEN worker_enabled THEN NULL ELSE 'owner_disabled' END
      FROM generate_series(first_slot,through_at,interval '5 minutes') g ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n=ROW_COUNT; n_expected:=n_expected+n;
    -- HTTP failures are correlated by the pg_net request ID saved for this exact
    -- attempt. A cron-dispatch success cannot mask HTTP 500/timeout.
    FOR response IN
      SELECT a.attempt_token,h.status_code,h.timed_out FROM trendradar_run_slot_attempts a
        JOIN trendradar_run_slots r ON r.attempt_token=a.attempt_token
        JOIN net._http_response h ON h.id=a.request_id
       WHERE r.runner=runner_name AND r.status='dispatched' AND (h.timed_out OR h.status_code>=400)
    LOOP
      UPDATE trendradar_run_slot_attempts SET status='error',finished_at=t,
        error=CASE WHEN response.timed_out THEN 'http_timeout' ELSE 'http_'||response.status_code::text END
        WHERE attempt_token=response.attempt_token;
      UPDATE trendradar_run_slots SET status=CASE WHEN attempts>=4 THEN 'exhausted' ELSE 'error' END,
        last_error=CASE WHEN response.timed_out THEN 'http_timeout' ELSE 'http_'||response.status_code::text END,
        lease_until=NULL,next_attempt_at=t+interval '1 minute',updated_at=t
        WHERE attempt_token=response.attempt_token AND status='dispatched';
    END LOOP;
    UPDATE trendradar_run_slot_attempts a SET status='expired',finished_at=t,error='completion_timeout'
      FROM trendradar_run_slots r WHERE r.attempt_token=a.attempt_token AND r.runner=runner_name
        AND r.status IN ('running','dispatched') AND r.lease_until<=t AND a.status IN ('running','dispatched');
    UPDATE trendradar_run_slots SET status=CASE WHEN attempts>=4 THEN 'exhausted' ELSE 'error' END,
      last_error='completion_timeout',next_attempt_at=t,lease_until=NULL,updated_at=t
      WHERE runner=runner_name AND status IN ('running','dispatched') AND lease_until<=t;
    UPDATE trendradar_run_slots SET status='exhausted',last_error=coalesce(last_error,'recovery_window_expired'),updated_at=t
      WHERE runner=runner_name AND status IN ('pending','error') AND (attempts>=4 OR scheduled_for<t-interval '45 minutes');
    IF missing_job THEN
      UPDATE trendradar_run_slots SET status='exhausted',last_error='cron_job_missing',updated_at=t
        WHERE runner=runner_name AND status IN ('pending','error');
      CONTINUE;
    END IF;
    IF NOT worker_enabled THEN
      UPDATE trendradar_run_slots SET status='paused',last_error='owner_disabled',updated_at=t
        WHERE runner=runner_name AND status IN ('pending','error');
      CONTINUE;
    END IF;
    -- At most one retry per runner per minute. A healthy original cron retains its
    -- exact cadence; the watchdog waits thirty seconds before recovering a gap.
    SELECT * INTO s FROM trendradar_run_slots WHERE runner=runner_name AND status IN ('pending','error')
      AND next_attempt_at<=t AND attempts<4 ORDER BY scheduled_for LIMIT 1 FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;
    -- Lovable's managed cron may prefix its SELECT with a marker comment. Strip
    -- leading comments only; never parse, print or rewrite auth/header literals.
    cmd:=btrim(cmd);
    WHILE left(cmd,2) IN ('/*','--') LOOP
      IF left(cmd,2)='/*' THEN
        comment_end:=position('*/' IN cmd);
        IF comment_end=0 THEN EXIT; END IF;
        cmd:=btrim(substring(cmd FROM comment_end+2));
      ELSE
        comment_end:=position(E'\n' IN cmd);
        IF comment_end=0 THEN cmd:=''; EXIT; END IF;
        cmd:=btrim(substring(cmd FROM comment_end+1));
      END IF;
    END LOOP;
    IF cmd IS NULL OR cmd !~* '^\s*select\s+net[.]http_post\s*\('
       OR (SELECT count(*) FROM regexp_matches(cmd,'net[.]http_post\s*\(','gi'))<>1
       OR position('/functions/v1/'||runner_name IN cmd)=0 THEN
      UPDATE trendradar_run_slots SET status='exhausted',last_error='unexpected_cron_command',updated_at=t
        WHERE runner=runner_name AND scheduled_for=s.scheduled_for;
      CONTINUE;
    END IF;
    tok:=gen_random_uuid();
    UPDATE trendradar_run_slots SET status='dispatched',attempt_token=tok,attempts=attempts+1,
      lease_until=t+interval '150 seconds',updated_at=t WHERE runner=runner_name AND scheduled_for=s.scheduled_for;
    INSERT INTO trendradar_run_slot_attempts(attempt_token,runner,scheduled_for,attempt,status,dispatched_at)
      VALUES(tok,runner_name,s.scheduled_for,s.attempts+1,'dispatched',t);
    BEGIN
      rewritten:=regexp_replace(cmd,'net[.]http_post\s*\(',format('public.trendradar_dispatch_http_v1(%L,%L::timestamptz,%L::uuid,',runner_name,s.scheduled_for,tok),'i');
      EXECUTE rewritten INTO req;
      n_sent:=n_sent+1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE trendradar_run_slot_attempts SET status='error',finished_at=clock_timestamp(),error='dispatch_sql_'||SQLSTATE WHERE attempt_token=tok;
      UPDATE trendradar_run_slots SET status=CASE WHEN attempts>=4 THEN 'exhausted' ELSE 'error' END,
        lease_until=NULL,next_attempt_at=t+interval '1 minute',last_error='dispatch_sql_'||SQLSTATE,updated_at=t
        WHERE runner=runner_name AND scheduled_for=s.scheduled_for AND attempt_token=tok;
    END;
  END LOOP;
  UPDATE app_settings SET value=value||jsonb_build_object('materialized_until',through_at,'last_tick_at',t,'last_dispatched',n_sent),updated_at=t
    WHERE key='trendradar_schedule_controls';
  RETURN jsonb_build_object('expected_added',n_expected,'dispatched',n_sent,'through',through_at);
END $$;

-- Aggregate operational state only; no URLs, credentials, titles or private IDs.
CREATE FUNCTION public.trendradar_schedule_health_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'enabled',coalesce((c.value->>'enabled')::boolean,false),
    'last_tick_at',c.value->'last_tick_at',
    'watchdog_stale',coalesce((c.value->>'enabled')::boolean,false) AND
      coalesce((c.value->>'last_tick_at')::timestamptz,(c.value->>'activated_at')::timestamptz,'epoch'::timestamptz)<now()-interval '3 minutes',
    'runners',(SELECT coalesce(jsonb_agg(x),'[]'::jsonb) FROM (
      SELECT runner,count(*) AS expected,count(*) FILTER(WHERE status='completed') AS completed,
        count(*) FILTER(WHERE status='completed' AND (attempts>1 OR first_started_at>scheduled_for+interval '30 seconds')) AS recovered,
        count(*) FILTER(WHERE status='paused') AS paused,count(*) FILTER(WHERE status='exhausted') AS exhausted,
        count(*) FILTER(WHERE status NOT IN('completed','paused') AND scheduled_for<now()-interval '2 minutes') AS overdue,
        count(*) FILTER(WHERE status IN('running','dispatched')) AS in_progress,
        max(completed_at) AS last_completed_at,
        max(extract(epoch FROM (completed_at-scheduled_for))) FILTER(WHERE status='completed') AS max_completion_delay_seconds
      FROM trendradar_run_slots WHERE scheduled_for>=now()-interval '24 hours' GROUP BY runner
    ) x)) FROM app_settings c WHERE c.key='trendradar_schedule_controls';
$$;

-- Near-due enrolment uses the confirmed publication-time index and bounded rows,
-- rather than rescanning the entire catalogue while holding the collector lease.
CREATE INDEX eyl_trendradar_confirmed_published ON public.episode_youtube_links(youtube_published_at,youtube_video_id)
  WHERE status='confirmed' AND youtube_video_id IS NOT NULL;
CREATE INDEX trm_pending_deadline ON public.trendradar_milestones(due_at,id) WHERE status='pending';

CREATE FUNCTION public.trendradar_milestone_enroll_due_v1(p_limit int DEFAULT 500) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public SET lock_timeout='750ms' AS $$
DECLARE hrs int[]:=trendradar_milestone_hours_v1('active_hours'); g interval:=trendradar_milestone_grace_v1();
  lim int:=least(greatest(p_limit,1),1500); n int:=0; closed int:=0; r record;
BEGIN
  FOR r IN
    WITH candidates AS MATERIALIZED (
      SELECT DISTINCT l.youtube_video_id,h FROM unnest(hrs) h
      JOIN LATERAL (
        SELECT l.youtube_video_id,l.youtube_published_at FROM episode_youtube_links l
        WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL
          AND l.youtube_published_at>=now()-make_interval(hours=>h)-g
          AND l.youtube_published_at<=now()-make_interval(hours=>h)+interval '15 minutes'
          AND NOT EXISTS(SELECT 1 FROM trendradar_milestones m WHERE m.youtube_video_id=l.youtube_video_id AND m.milestone_hours=h
            AND (m.status='valid' OR (m.published_at=l.youtube_published_at AND m.episode_id=l.episode_id
              AND m.podcast_id=l.podcast_id AND m.youtube_channel_id=l.youtube_channel_id)))
        ORDER BY l.youtube_published_at,l.youtube_video_id LIMIT lim
      ) l ON true
    )
    SELECT e.*,c.h FROM candidates c
    CROSS JOIN LATERAL (SELECT e.* FROM trendradar_milestone_eligible_v1 e WHERE e.youtube_video_id=c.youtube_video_id LIMIT 1) e
    WHERE e.published_at+make_interval(hours=>c.h)+g>=now()
      AND e.published_at+make_interval(hours=>c.h)<=now()+interval '15 minutes'
    ORDER BY e.published_at+make_interval(hours=>c.h),c.youtube_video_id LIMIT lim
  LOOP
    INSERT INTO trendradar_milestones(youtube_video_id,milestone_hours,episode_id,podcast_id,youtube_channel_id,published_at,due_at)
      VALUES(r.youtube_video_id,r.h,r.episode_id,r.podcast_id,r.youtube_channel_id,r.published_at,r.published_at+make_interval(hours=>r.h))
    ON CONFLICT(youtube_video_id,milestone_hours) DO UPDATE SET
      published_at=excluded.published_at,due_at=excluded.due_at,episode_id=excluded.episode_id,podcast_id=excluded.podcast_id,
      youtube_channel_id=excluded.youtube_channel_id,status='pending',attempts=0,claimed_until=NULL,claim_token=NULL,
      last_reason='eligibility_or_publication_corrected',updated_at=now()
    WHERE trendradar_milestones.status IN('pending','missed','unavailable','invalid')
      AND (trendradar_milestones.claimed_until IS NULL OR trendradar_milestones.claimed_until<=now())
      AND (trendradar_milestones.published_at,trendradar_milestones.episode_id,trendradar_milestones.podcast_id,trendradar_milestones.youtube_channel_id)
        IS DISTINCT FROM (excluded.published_at,excluded.episode_id,excluded.podcast_id,excluded.youtube_channel_id);
    IF FOUND THEN n:=n+1; END IF;
  END LOOP;
  WITH expired AS(SELECT id FROM trendradar_milestones WHERE status='pending' AND due_at<now()-g
    ORDER BY due_at,id LIMIT lim FOR UPDATE SKIP LOCKED)
  UPDATE trendradar_milestones m SET status=CASE last_reason WHEN 'missing' THEN 'unavailable' WHEN 'invalid' THEN 'invalid' ELSE 'missed' END,
    last_reason=coalesce(last_reason,'not_measured_in_window'),claimed_until=NULL,claim_token=NULL,updated_at=now()
    FROM expired x WHERE x.id=m.id;
  GET DIAGNOSTICS closed=ROW_COUNT;
  RETURN jsonb_build_object('enrolled_or_corrected',n,'closed',closed);
END $$;

CREATE OR REPLACE FUNCTION public.trendradar_milestone_claim_v2(p_limit integer,p_lease_seconds integer DEFAULT 300) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public SET lock_timeout='750ms' AS $$
DECLARE v_state jsonb; hrs int[]; g interval; mxa int; lease interval:=make_interval(secs=>least(greatest(p_lease_seconds,60),900));
  v_token text:=gen_random_uuid()::text; v_rows jsonb; dc jsonb; v_pre jsonb;
BEGIN
  -- Avoid maintenance when a live collector already owns the run. The ownership
  -- decision is rechecked under FOR UPDATE below; this first read is only a fast path.
  SELECT value INTO v_state FROM app_settings WHERE key='trendradar_collector_state';
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz>now() THEN RETURN jsonb_build_object('acquired',false); END IF;
  PERFORM trendradar_milestone_enroll_due_v1(500);
  -- Promotion is idempotent and row-locked by its own implementation. It must precede
  -- a new stats claim, but must NOT hold the global collector state lock while scanning.
  SELECT value INTO dc FROM app_settings WHERE key='trendradar_discovery_controls';
  IF dc->>'enabled'='true' AND coalesce(dc->>'promote_enabled','true')<>'false' THEN
    v_pre:=trendradar_video_obs_promote_v1(100);
  END IF;
  SELECT value INTO v_state FROM app_settings WHERE key='trendradar_collector_state' FOR UPDATE;
  IF v_state IS NULL THEN RAISE EXCEPTION 'trendradar_state_missing'; END IF;
  IF (v_state->>'lease_until') IS NOT NULL AND (v_state->>'lease_until')::timestamptz>now() THEN RETURN jsonb_build_object('acquired',false); END IF;
  UPDATE app_settings SET value=v_state||jsonb_build_object('lease_until',now()+lease,'lease_started_at',now(),'lease_token',v_token),updated_at=now()
    WHERE key='trendradar_collector_state';
  hrs:=trendradar_milestone_hours_v1('active_hours'); g:=trendradar_milestone_grace_v1();
  SELECT least(greatest(coalesce((value->>'max_attempts')::int,5),1),5) INTO mxa FROM app_settings WHERE key='trendradar_milestone_controls';
  mxa:=coalesce(mxa,5);
  WITH due AS (
    SELECT m.id FROM trendradar_milestones m
    CROSS JOIN LATERAL(SELECT e.* FROM trendradar_milestone_eligible_v1 e WHERE e.youtube_video_id=m.youtube_video_id LIMIT 1) e
    WHERE m.status='pending' AND m.due_at<=now() AND m.due_at>=now()-g AND m.milestone_hours=ANY(hrs)
      AND e.published_at=m.published_at AND e.episode_id=m.episode_id AND e.podcast_id=m.podcast_id AND e.youtube_channel_id=m.youtube_channel_id
      AND (m.claimed_until IS NULL OR m.claimed_until<=now())
      AND m.attempts<CASE WHEN EXISTS(SELECT 1 FROM trendradar_milestones u WHERE u.youtube_video_id=m.youtube_video_id AND u.status='unavailable' AND u.milestone_hours<m.milestone_hours) THEN 1 ELSE mxa END
      AND NOT EXISTS(SELECT 1 FROM trendradar_video_observations vo WHERE vo.youtube_video_id=m.youtube_video_id AND vo.milestone_hours=m.milestone_hours
        AND vo.status='valid' AND (vo.promotion_state IS NULL OR vo.promotion_state='window_mismatch') AND vo.observed_at>=m.due_at AND vo.observed_at<=m.due_at+g)
    ORDER BY m.due_at,m.id LIMIT least(greatest(p_limit,1),1500) FOR UPDATE OF m SKIP LOCKED
  ), upd AS(
    UPDATE trendradar_milestones m SET claimed_until=now()+lease,claim_token=v_token,last_attempt_at=now(),updated_at=now()
      FROM due WHERE m.id=due.id RETURNING m.id,m.youtube_video_id,m.milestone_hours,m.due_at,m.attempts,m.published_at
  ) SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'youtube_video_id',youtube_video_id,'milestone_hours',milestone_hours,
    'due_at',due_at,'attempts',attempts,'pub',published_at) ORDER BY due_at,id),'[]'::jsonb) INTO v_rows FROM upd;
  RETURN jsonb_build_object('acquired',true,'token',v_token,'rows',v_rows,'pre_promote',v_pre);
END $$;

REVOKE ALL ON FUNCTION public.trendradar_schedule_slot_v1(text,timestamptz),
 public.trendradar_run_slot_begin_v1(text,timestamptz,uuid,uuid),public.trendradar_run_slot_finish_v1(text,timestamptz,uuid,text,text),
 public.trendradar_dispatch_http_v1(text,timestamptz,uuid,text,jsonb,jsonb,jsonb,integer),public.trendradar_schedule_tick_v1(),
 public.trendradar_schedule_health_v1(),public.trendradar_milestone_enroll_due_v1(integer),public.trendradar_milestone_claim_v2(integer,integer)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_schedule_slot_v1(text,timestamptz),
 public.trendradar_run_slot_begin_v1(text,timestamptz,uuid,uuid),public.trendradar_run_slot_finish_v1(text,timestamptz,uuid,text,text),
 public.trendradar_dispatch_http_v1(text,timestamptz,uuid,text,jsonb,jsonb,jsonb,integer),public.trendradar_schedule_tick_v1(),
 public.trendradar_schedule_health_v1(),public.trendradar_milestone_enroll_due_v1(integer),public.trendradar_milestone_claim_v2(integer,integer)
 TO service_role;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='readonly_codex') THEN
  EXECUTE 'REVOKE ALL ON public.trendradar_run_slots,public.trendradar_run_slot_attempts FROM readonly_codex';
  EXECUTE 'REVOKE ALL ON FUNCTION public.trendradar_schedule_slot_v1(text,timestamptz),public.trendradar_run_slot_begin_v1(text,timestamptz,uuid,uuid),public.trendradar_run_slot_finish_v1(text,timestamptz,uuid,text,text),public.trendradar_dispatch_http_v1(text,timestamptz,uuid,text,jsonb,jsonb,jsonb,integer),public.trendradar_schedule_tick_v1(),public.trendradar_schedule_health_v1(),public.trendradar_milestone_enroll_due_v1(integer) FROM readonly_codex';
 END IF;
END $$;

-- Exclude intentional duplicate/pause telemetry from the two-real-failures rule.
-- An actual claim/transport error has counts_for_health=true and still counts.
CREATE OR REPLACE FUNCTION public.trendradar_runner_unhealthy_v1(p_runner text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH recent AS (
   SELECT outcome,started_at,finished_at FROM pipeline_runner_runs
   WHERE runner=p_runner AND started_at>now()-interval '2 days'
     AND coalesce(meta->>'counts_for_health','true')<>'false'
   ORDER BY started_at DESC LIMIT 2
 )
 SELECT coalesce((SELECT count(*)=2 AND bool_and(outcome IN('error','killed')) FROM recent),false)
   OR EXISTS(SELECT 1 FROM recent WHERE outcome='running' AND started_at<now()-interval '5 minutes')
   OR coalesce((SELECT max(started_at)<now()-interval '15 minutes' FROM recent),false);
$$;
REVOKE ALL ON FUNCTION public.trendradar_runner_unhealthy_v1(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_runner_unhealthy_v1(text) TO service_role;

-- Keep all previous metrics; success timestamps require actual completed work.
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
    'last_discovery_run_at', (SELECT max(finished_at) FROM pipeline_runner_runs WHERE runner = 'trendradar-discovery' AND outcome = 'ok' AND coalesce(meta->>'completed_work','true')<>'false' AND started_at > now() - interval '2 days'),
    'last_collection_run_at', (SELECT max(finished_at) FROM pipeline_runner_runs WHERE runner = 'trendradar-youtube-collector' AND outcome = 'ok' AND coalesce(meta->>'completed_work','true')<>'false' AND started_at > now() - interval '2 days'),
    'last_measurement_at', GREATEST((SELECT max(observed_at) FROM trendradar_video_observations WHERE status = 'valid'),
                                    (SELECT max(observed_at) FROM trendradar_milestones WHERE status = 'valid'))
  );
$function$;
REVOKE ALL ON FUNCTION public.trendradar_discovery_metrics_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trendradar_discovery_metrics_v1() TO service_role;
