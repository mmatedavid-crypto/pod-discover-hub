-- ISOLATED DATABASE ONLY. The harness must supply net.http_post backed solely by
-- net.fake_requests, plus cron.job/net._http_response. The first assertions make
-- this test fail closed on production. Nothing is sent to a network endpoint.
-- The final ALL_PASS exception rolls back every fixture, request and control change.
DO $test$
DECLARE x jsonb; a record; b uuid; count_before bigint;
BEGIN
  ASSERT to_regclass('net.fake_requests') IS NOT NULL,'isolated_transport_stub_required';
  ASSERT position('insert into net.fake_requests' IN lower(pg_get_functiondef('net.http_post(text,jsonb,jsonb,jsonb,integer)'::regprocedure)))>0,
    'isolated_transport_stub_required';
  INSERT INTO cron.job(jobid,jobname,schedule,active,command) VALUES
    (283,'collector','2-59/5 * * * *',true,$cmd$SELECT net.http_post(url:='https://yoxewklaybougzpmzvkg.supabase.co/functions/v1/trendradar-youtube-collector',headers:='{"Authorization":"Bearer TEST_ONLY"}'::jsonb,body:='{"mode":"milestones"}'::jsonb,timeout_milliseconds:=120000);$cmd$),
    (291,'discovery','4-59/5 * * * *',true,$cmd$/* managed marker */ SELECT net.http_post(url:='https://yoxewklaybougzpmzvkg.supabase.co/functions/v1/trendradar-discovery',headers:='{"Authorization":"Bearer TEST_ONLY"}'::jsonb,body:='{}'::jsonb,timeout_milliseconds:=120000);$cmd$);
  UPDATE app_settings SET value='{"enabled":true}'::jsonb||jsonb_build_object('activated_at',now()-interval '10 minutes','materialized_until',now()-interval '10 minutes')
    WHERE key='trendradar_schedule_controls';
  x:=trendradar_schedule_tick_v1();
  ASSERT (x->>'dispatched')::int=2,'W1 missing primary slots recovered for both runners';
  ASSERT trendradar_schedule_tick_v1()->>'skipped'='already_ticked_this_minute','W1 per-minute retry cap';
  ASSERT (SELECT count(*)=2 AND bool_and(timeout_ms=120000 AND body ? 'schedule') FROM net.fake_requests),'W1 real timeout and explicit nonce';
  SELECT q.*,s.runner,s.scheduled_for,s.attempt_token INTO a FROM net.fake_requests q
    JOIN trendradar_run_slot_attempts ar ON ar.request_id=q.id JOIN trendradar_run_slots s ON s.attempt_token=ar.attempt_token
    WHERE s.runner='trendradar-youtube-collector' LIMIT 1;
  ASSERT a.body->'schedule'->>'attempt_token'=a.attempt_token::text,'W1 exact dispatch correlation';
  ASSERT (a.body->'schedule'->>'scheduled_for')::timestamptz=a.scheduled_for,'W1 original scheduled time retained';

  INSERT INTO net._http_response(id,status_code,timed_out) VALUES(a.id,500,false);
  UPDATE app_settings SET value=value||jsonb_build_object('last_tick_at',now()-interval '2 minutes') WHERE key='trendradar_schedule_controls';
  PERFORM trendradar_schedule_tick_v1();
  ASSERT (SELECT status='error' AND last_error='http_500' AND completed_at IS NULL FROM trendradar_run_slots WHERE runner=a.runner AND scheduled_for=a.scheduled_for),'W2 transport failure is visible';
  UPDATE trendradar_run_slots SET next_attempt_at=now()-interval '1 second' WHERE runner=a.runner AND scheduled_for=a.scheduled_for;
  UPDATE app_settings SET value=value||jsonb_build_object('last_tick_at',now()-interval '2 minutes') WHERE key='trendradar_schedule_controls';
  PERFORM trendradar_schedule_tick_v1();
  SELECT attempt_token INTO b FROM trendradar_run_slots WHERE runner=a.runner AND scheduled_for=a.scheduled_for;
  ASSERT b<>a.attempt_token AND (SELECT attempts=2 FROM trendradar_run_slots WHERE runner=a.runner AND scheduled_for=a.scheduled_for),'W3 retry has a new nonce';
  x:=trendradar_run_slot_begin_v1(a.runner,a.scheduled_for,b,NULL);
  ASSERT x->>'acquired'='true','W3 dispatched retry starts';
  UPDATE trendradar_run_slots SET lease_until=now()-interval '1 second' WHERE runner=a.runner AND scheduled_for=a.scheduled_for;
  UPDATE app_settings SET value=value||jsonb_build_object('last_tick_at',now()-interval '2 minutes') WHERE key='trendradar_schedule_controls';
  PERFORM trendradar_schedule_tick_v1();
  ASSERT (SELECT status='expired' FROM trendradar_run_slot_attempts WHERE attempt_token=b),'W4 killed worker stays visible';
  ASSERT (SELECT attempts=3 AND attempt_token<>b AND status='dispatched' FROM trendradar_run_slots WHERE runner=a.runner AND scheduled_for=a.scheduled_for),'W4 expired worker gets bounded retry';
  ASSERT trendradar_run_slot_finish_v1(a.runner,a.scheduled_for,b,'ok',NULL)->>'accepted'='false','W4 late killed worker cannot complete replacement';

  -- Neither an inactive nor a missing original job may become a silent success.
  UPDATE cron.job SET active=false WHERE jobid=291;
  UPDATE app_settings SET value=value||jsonb_build_object('last_tick_at',now()-interval '2 minutes') WHERE key='trendradar_schedule_controls';
  PERFORM trendradar_schedule_tick_v1();
  ASSERT NOT EXISTS(SELECT 1 FROM trendradar_run_slots WHERE runner='trendradar-discovery' AND status IN('pending','error')),'W5 explicit pause is respected';
  DELETE FROM cron.job WHERE jobid=283;
  UPDATE trendradar_run_slots SET status='error',lease_until=NULL,next_attempt_at=now() WHERE runner=a.runner AND scheduled_for=a.scheduled_for;
  UPDATE app_settings SET value=value||jsonb_build_object('last_tick_at',now()-interval '2 minutes') WHERE key='trendradar_schedule_controls';
  PERFORM trendradar_schedule_tick_v1();
  ASSERT (SELECT status='exhausted' AND last_error='cron_job_missing' FROM trendradar_run_slots WHERE runner=a.runner AND scheduled_for=a.scheduled_for),'W5 missing scheduler is an error';
  RAISE EXCEPTION 'ALL_PASS trendradar schedule transport: expected slots, both cron forms, nonce/request correlation,120s timeout,minute cap,HTTP failure,expired worker retry,late response CAS,pause and missing-job visibility';
END $test$;
