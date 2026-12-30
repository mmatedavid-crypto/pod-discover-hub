-- Check committed application receipts as well as dispatch states.
WITH wanted(name,kind,max_age) AS (
  VALUES ('podiverzum-shadow-catalog-v4','shadow_catalog_v4', interval '25 minutes'),
    ('podiverzum-shadow-content-v5','shadow_content_v5', interval '40 minutes'),
    ('podiverzum-shadow-roles-v5','shadow_roles_v5', interval '40 minutes'),
    ('podiverzum-shadow-links-v5','shadow_links_v5', interval '40 minutes')
), latest AS MATERIALIZED (
  SELECT DISTINCT ON (r.run_type) r.run_type,r.started_at,r.finished_at,r.state,r.summary
  FROM podiverzum_design.runs r JOIN wanted w ON r.run_type=w.kind
  ORDER BY r.run_type,r.started_at DESC
), dispatch AS MATERIALIZED (
  SELECT jobid,runid,start_time,end_time,status FROM cron.job_run_details ORDER BY runid DESC LIMIT 3000
)
SELECT w.name,j.active,j.schedule,md5(j.command) revision,d.status,
  r.started_at,r.finished_at,r.state,r.summary-'editorial_last' AS metrics,
  CASE WHEN j.active IS NOT TRUE THEN 'inactive'
    WHEN d.status='failed' THEN 'dispatch_failed'
    WHEN d.status IS NULL THEN 'awaiting_dispatch'
    WHEN d.status<>'succeeded' THEN 'in_progress'
    WHEN r.finished_at IS NULL OR r.finished_at<now()-w.max_age THEN 'stale'
    WHEN r.state<>'completed' OR r.summary->>'at_limit'='true' THEN 'review'
    WHEN r.started_at<d.start_time-interval '2 seconds' OR r.finished_at>d.end_time+interval '2 seconds' THEN 'verify_run'
    ELSE 'completed' END AS health
FROM wanted w LEFT JOIN cron.job j ON j.jobname=w.name AND j.database=current_database() AND j.username=current_user
LEFT JOIN latest r ON r.run_type=w.kind
LEFT JOIN LATERAL (SELECT * FROM dispatch x WHERE x.jobid=j.jobid ORDER BY x.runid DESC LIMIT 1) d ON true
ORDER BY w.name;
