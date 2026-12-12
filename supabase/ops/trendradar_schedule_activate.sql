-- Apply through Lovable Cloud AFTER migration 0223 and BOTH worker deploys.
-- No credential is read out or replaced. Original jobs 283/291 and their explicit
-- 120000 ms HTTP timeouts remain unchanged. This adds only the minute watchdog.
DO $activate$
DECLARE existing bigint;
BEGIN
  IF to_regprocedure('public.trendradar_schedule_tick_v1()') IS NULL
     OR to_regprocedure('public.trendradar_run_slot_begin_v1(text,timestamp with time zone,uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'apply_0223_before_activation';
  END IF;
  IF (SELECT count(*) FROM cron.job WHERE jobid IN(283,291) AND active
      AND substring(command FROM 'timeout_milliseconds[[:space:]]*:=[[:space:]]*([0-9]+)')::int>=120000)<>2 THEN
    RAISE EXCEPTION 'verify_original_jobs_and_120s_timeout_first';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM cron.job WHERE jobid=283 AND schedule='2-59/5 * * * *'
      AND command ~ '"mode"[[:space:]]*:[[:space:]]*"milestones"')
     OR NOT EXISTS(SELECT 1 FROM cron.job WHERE jobid=291 AND schedule='4-59/5 * * * *') THEN
    RAISE EXCEPTION 'verify_fixed_cadence_and_milestone_mode_first';
  END IF;
  SELECT jobid INTO existing FROM cron.job WHERE jobname='trendradar-schedule-watchdog';
  IF existing IS NULL THEN
    PERFORM cron.schedule('trendradar-schedule-watchdog','* * * * *','SELECT public.trendradar_schedule_tick_v1();');
  ELSE
    PERFORM cron.alter_job(existing,schedule:='* * * * *',command:='SELECT public.trendradar_schedule_tick_v1();',active:=true);
  END IF;
  UPDATE public.app_settings SET value=value||jsonb_build_object('enabled',true,
    'activated_at',to_jsonb(coalesce((value->>'activated_at')::timestamptz,now())),
    'materialized_until',CASE WHEN value->>'enabled'='true' THEN to_jsonb(coalesce((value->>'materialized_until')::timestamptz,now())) ELSE to_jsonb(now()) END),
    updated_at=now() WHERE key='trendradar_schedule_controls';
END $activate$;

SELECT jobid,jobname,schedule,active FROM cron.job WHERE jobid IN(283,291) OR jobname='trendradar-schedule-watchdog';
SELECT public.trendradar_schedule_health_v1();
