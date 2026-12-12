-- Run after 0223. The final ALL_PASS exception intentionally rolls back EVERY row.
-- Uses an old, closed slot; never calls the watchdog/network or an actual collector.
DO $test$
DECLARE r text:='trendradar-youtube-collector'; t timestamptz:=clock_timestamp(); s timestamptz;
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); x jsonb; caught boolean;
BEGIN
  s:=trendradar_schedule_slot_v1(r,t-interval '50 minutes');
  ASSERT trendradar_schedule_slot_v1(r,'2026-12-13 00:01:00+00')='2026-12-12 23:57:00+00'::timestamptz,'S1 calendar day boundary';
  ASSERT trendradar_schedule_slot_v1('trendradar-discovery','2026-12-13 00:03:00+00')='2026-12-12 23:59:00+00'::timestamptz,'S1 discovery offset';
  -- Any real historical rows at this slot are restored by the final rollback.
  DELETE FROM trendradar_run_slot_attempts WHERE runner=r AND scheduled_for=s;
  DELETE FROM trendradar_run_slots WHERE runner=r AND scheduled_for=s;
  INSERT INTO trendradar_run_slots(runner,scheduled_for,status,attempts,attempt_token,next_attempt_at,lease_until)
    VALUES(r,s,'dispatched',1,a,t,t+interval '150 seconds');
  INSERT INTO trendradar_run_slot_attempts(attempt_token,runner,scheduled_for,attempt,status,dispatched_at)
    VALUES(a,r,s,1,'dispatched',t);
  x:=trendradar_run_slot_begin_v1(r,s,a,NULL);
  ASSERT x->>'acquired'='true' AND x->>'attempt_token'=a::text,'S2 dispatch nonce owns attempt';
  ASSERT (SELECT status='running' AND completed_at IS NULL AND first_started_at>=t FROM trendradar_run_slots WHERE runner=r AND scheduled_for=s),'S2 actual start is recorded, not backdated';
  x:=trendradar_run_slot_begin_v1(r,s,a,NULL);
  ASSERT x->>'acquired'='false','S3 duplicate never runs again';
  x:=trendradar_run_slot_begin_v1(r,s,b,NULL);
  ASSERT x->>'reason'='stale_attempt','S3 forged/old nonce rejected';
  x:=trendradar_run_slot_finish_v1(r,s,a,'error','claim statement timeout');
  ASSERT x->>'accepted'='true' AND x->>'status'='error','S4 failure remains retryable';
  ASSERT (SELECT completed_at IS NULL AND next_attempt_at>t+interval '59 seconds' FROM trendradar_run_slots WHERE runner=r AND scheduled_for=s),'S4 backoff and no false completion';

  -- The watchdog reserves B; a delayed A result must not complete or alter B.
  UPDATE trendradar_run_slots SET status='dispatched',attempts=2,attempt_token=b,lease_until=t+interval '150 seconds' WHERE runner=r AND scheduled_for=s;
  INSERT INTO trendradar_run_slot_attempts(attempt_token,runner,scheduled_for,attempt,status,dispatched_at)
    VALUES(b,r,s,2,'dispatched',t);
  x:=trendradar_run_slot_begin_v1(r,s,b,NULL);
  ASSERT x->>'acquired'='true','S5 retry B starts';
  x:=trendradar_run_slot_finish_v1(r,s,a,'ok',NULL);
  ASSERT x->>'accepted'='false' AND (SELECT status='running' AND attempt_token=b AND completed_at IS NULL FROM trendradar_run_slots WHERE runner=r AND scheduled_for=s),'S5 late A cannot complete B';
  x:=trendradar_run_slot_finish_v1(r,s,b,'ok',NULL);
  ASSERT x->>'accepted'='true' AND x->>'status'='completed','S6 B completion is durable';
  ASSERT (SELECT attempts=2 AND completed_at>=t AND scheduled_for=s FROM trendradar_run_slots WHERE runner=r AND scheduled_for=s),'S6 scheduled time and actual completion remain distinct';
  x:=trendradar_run_slot_begin_v1(r,s,b,NULL);
  ASSERT x->>'reason'='completed','S6 completed slot cannot rerun';

  UPDATE trendradar_run_slots SET status='running',completed_at=NULL WHERE runner=r AND scheduled_for=s;
  x:=trendradar_run_slot_finish_v1(r,s,b,'paused','owner_disabled');
  ASSERT x->>'status'='paused' AND (SELECT completed_at IS NULL FROM trendradar_run_slots WHERE runner=r AND scheduled_for=s),'S7 explicit pause is not success';
  UPDATE trendradar_run_slots SET status='running',attempts=4 WHERE runner=r AND scheduled_for=s;
  x:=trendradar_run_slot_finish_v1(r,s,b,'error','test failure');
  ASSERT x->>'status'='exhausted','S8 retries have a hard cap';

  caught:=false;
  BEGIN PERFORM trendradar_run_slot_begin_v1(r,s,NULL,NULL);
  EXCEPTION WHEN raise_exception THEN caught:=SQLERRM='retry_token_required'; END;
  ASSERT caught,'S9 explicit retry requires nonce';
  caught:=false;
  BEGIN PERFORM trendradar_run_slot_begin_v1(r,trendradar_schedule_slot_v1(r,t)+interval '5 minutes',a,NULL);
  EXCEPTION WHEN raise_exception THEN caught:=SQLERRM='invalid_radar_slot'; END;
  ASSERT caught,'S9 future slot is rejected';
  ASSERT NOT has_function_privilege('anon','public.trendradar_run_slot_begin_v1(text,timestamptz,uuid,uuid)','EXECUTE')
    AND NOT has_function_privilege('authenticated','public.trendradar_schedule_tick_v1()','EXECUTE')
    AND NOT has_table_privilege('anon','public.trendradar_run_slots','SELECT'),'S10 ledger and dispatch stay private';
  -- Future fixture timestamps sort ahead of concurrent real runs; rollback removes
  -- them. No observation or publication time is altered by this health regression.
  INSERT INTO pipeline_runner_runs(runner,started_at,finished_at,outcome,meta) VALUES
    (r,t+interval '9 minutes',t+interval '9 minutes','ok','{}'),
    (r,t+interval '10 minutes',t+interval '10 minutes','error','{"completed_work":false,"counts_for_health":true}'),
    (r,t+interval '11 minutes',t+interval '11 minutes','error','{"completed_work":false,"counts_for_health":true}'),
    (r,t+interval '12 minutes',t+interval '12 minutes','ok','{"completed_work":false,"counts_for_health":false,"skipped":"running"}'),
    (r,t+interval '13 minutes',t+interval '13 minutes','ok','{"completed_work":false,"counts_for_health":false,"skipped":"disabled"}');
  ASSERT trendradar_runner_unhealthy_v1(r),'S11 duplicate/pause cannot mask two actual failures';
  ASSERT (trendradar_discovery_metrics_v1()->>'last_collection_run_at')::timestamptz=t+interval '9 minutes','S11 only completed work advances success, legacy rows stay supported';
  INSERT INTO pipeline_runner_runs(runner,started_at,finished_at,outcome,meta)
    VALUES(r,t+interval '14 minutes',t+interval '14 minutes','ok','{"completed_work":true,"counts_for_health":true}');
  ASSERT NOT trendradar_runner_unhealthy_v1(r),'S11 actual successful recovery clears consecutive failure';
  RAISE EXCEPTION 'ALL_PASS trendradar schedule: actual start/completion, duplicate and stale nonce exclusion, error backoff, A/B completion CAS, explicit pause, retry cap, service-only permissions, truthful health timestamps';
END $test$;
