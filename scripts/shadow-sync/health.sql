-- Only the newest scheduled attempt counts. Later manual receipts never replace it.
-- Bounded history keeps this cheap. no_dispatch means none in the retained sample.
WITH wanted(name,kind,cadence,offset_min,budget) AS (
  VALUES ('podiverzum-shadow-catalog-v4','shadow_catalog_v4',interval '15 min',14,interval '55 seconds'),
    ('podiverzum-shadow-content-v5','shadow_content_v5',interval '30 min',3,interval '45 seconds'),
    ('podiverzum-shadow-roles-v5','shadow_roles_v5',interval '30 min',11,interval '45 seconds'),
    ('podiverzum-shadow-links-v5','shadow_links_v5',interval '30 min',18,interval '45 seconds'),
    ('podiverzum-shadow-signals-v7','shadow_signals_v7',interval '15 min',9,interval '25 seconds'),
    ('podiverzum-shadow-state-v6','shadow_state_v6',interval '15 min',6,interval '20 seconds')
), history AS MATERIALIZED (
  SELECT jobid,runid,start_time,end_time,status,
    CASE WHEN status='failed' THEN return_message ~* '(time[ -]?out|timed out)' END timed_out
  FROM cron.job_run_details ORDER BY runid DESC LIMIT 3000
), jobs AS MATERIALIZED (
  SELECT w.*,j.jobid,j.active,j.schedule,md5(j.command) revision,d.*,
    date_bin(w.cadence,d.dispatch_start,timestamptz '2000-01-01 00:00+00'+make_interval(mins=>w.offset_min)) AS slot_start
  FROM wanted w LEFT JOIN cron.job j ON j.jobname=w.name AND j.database=current_database() AND j.username=current_user
  LEFT JOIN LATERAL (
    SELECT h.runid,h.start_time dispatch_start,h.end_time dispatch_end,h.status,h.timed_out
    FROM history h WHERE h.jobid=j.jobid ORDER BY h.runid DESC LIMIT 1
  ) d ON true
), matched AS MATERIALIZED (
  -- A receipt must start AND finish inside the same dispatch. No grace at either end.
  -- Older deployments lack a trigger marker. Ambiguous intervals are never green.
  SELECT DISTINCT ON (j.jobid) j.jobid,count(*) OVER (PARTITION BY j.jobid) n,
    r.started_at,r.finished_at,r.state,r.summary
  FROM jobs j JOIN podiverzum_design.runs r ON r.run_type=j.kind
    AND r.started_at>=j.dispatch_start AND r.finished_at<=j.dispatch_end AND r.finished_at>=r.started_at
    AND coalesce(r.summary->>'trigger','cron')='cron'
  WHERE j.status='succeeded'
  ORDER BY j.jobid,r.started_at DESC
), checked AS (
  SELECT j.*,coalesce(m.n,0) receipt_count,
    (SELECT count(*) FROM history h WHERE h.jobid=j.jobid AND h.start_time>=j.slot_start
      AND h.start_time<j.slot_start+j.cadence) attempts_in_slot,
    CASE WHEN m.n=1 THEN m.started_at END started_at,CASE WHEN m.n=1 THEN m.finished_at END finished_at,
    CASE WHEN m.n=1 THEN m.state END state,
    CASE WHEN m.n=1 AND jsonb_typeof(m.summary)='object' THEN
      (SELECT jsonb_object_agg(k,v) FROM jsonb_each(m.summary) metric(k,v)
       WHERE jsonb_typeof(v) IN ('boolean','number') AND k<>'editorial_last') END metrics
  FROM jobs j LEFT JOIN matched m ON m.jobid=j.jobid
)
SELECT name,active,schedule,revision,runid,status,dispatch_start,dispatch_end,attempts_in_slot,
  receipt_count,started_at,finished_at,state,metrics,
  CASE WHEN jobid IS NULL THEN 'missing_job'
    WHEN active IS NOT TRUE THEN 'paused'
    WHEN runid IS NULL THEN 'no_dispatch'
    WHEN status='failed' THEN CASE WHEN timed_out THEN 'timeout' ELSE 'dispatch_failed' END
    WHEN dispatch_start IS NULL THEN 'missing_start'
    WHEN status IS DISTINCT FROM 'succeeded' THEN
      CASE WHEN now()>dispatch_start+budget+interval '10 seconds' THEN 'overdue' ELSE 'in_progress' END
    WHEN dispatch_end IS NULL OR dispatch_end<dispatch_start THEN 'invalid_dispatch'
    WHEN receipt_count=0 THEN 'missing_receipt'
    WHEN receipt_count>1 THEN 'ambiguous_receipt'
    WHEN now()>slot_start+cadence+interval '10 minutes' THEN 'stale'
    WHEN now()>slot_start+cadence+interval '2 minutes' THEN 'late'
    WHEN metrics->>'blocked'='true' THEN 'blocked'
    WHEN state='review' OR metrics->>'at_limit'='true' THEN 'review'
    WHEN state IS DISTINCT FROM 'completed' OR metrics IS NULL THEN 'receipt_error'
    ELSE 'completed' END AS health
FROM checked ORDER BY name;
