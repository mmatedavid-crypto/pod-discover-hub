-- REHEARSAL ONLY. Never deploy or commit this transaction.
-- Run from a managed connection with maintenance privileges and no Wave2 jobs in flight.
-- The migration file must be concatenated verbatim between the two indicated sections.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '120s';
DO $pre$
BEGIN
 IF (SELECT value->>'enabled' FROM public.app_settings WHERE key='rss_wave2_review_controls') IS DISTINCT FROM 'false' THEN
   RAISE EXCEPTION 'admission_must_be_off';
 END IF;
 IF EXISTS(SELECT 1 FROM public.rss_wave2_jobs WHERE status <> 'ingested') THEN RAISE EXCEPTION 'open_jobs'; END IF;
 IF to_regclass('public.rss_wave2_items_sol_2400_low_job_idx') IS NOT NULL THEN RAISE EXCEPTION 'existing_index'; END IF;
END $pre$;
CREATE TEMP TABLE wave_index_baseline ON COMMIT DROP AS
SELECT (SELECT count(*) FROM public.rss_wave2_jobs) jobs,
       (SELECT count(*) FROM public.rss_wave2_items) items,
       (SELECT count(*) FROM public.external_ai_budget_ledger) ledger,
       (SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM public.external_ai_budget_ledger WHERE ref LIKE 'rss_wave2:%' AND status<>'released') accounted,
       (SELECT jsonb_agg(jsonb_build_array(oid::text,md5(prosrc),proacl::text) ORDER BY oid) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'rss_wave2_%') routines,
       (SELECT value FROM public.app_settings WHERE key='rss_wave2_review_controls') controls;
-- CONCATENATE THE EXACT MIGRATION HERE (do not run with the index omitted).
-- END EXACT MIGRATION.
DO $post$
DECLARE first_job uuid; plan json; ms numeric; b record;
BEGIN
 SELECT * INTO b FROM wave_index_baseline;
 SELECT j.id INTO first_job FROM public.rss_wave2_jobs j
 WHERE EXISTS(SELECT 1 FROM public.rss_wave2_items i WHERE i.job_id=j.id
   AND i.request_line->'body'->'reasoning'->>'effort'='low'
   AND i.request_line->'body'->>'max_output_tokens'='2400'
   AND i.request_line->'body'->>'model'='gpt-6.2-sol')
 ORDER BY j.created_at,j.id LIMIT 1;
 IF first_job IS DISTINCT FROM '4c976af4-13d9-492c-a6f3-a1915bffffd5'::uuid THEN RAISE EXCEPTION 'first_canary_changed'; END IF;
 EXECUTE $q$EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON)
 SELECT j.id FROM public.rss_wave2_jobs j
 WHERE EXISTS(SELECT 1 FROM public.rss_wave2_items i WHERE i.job_id=j.id
   AND i.request_line->'body'->'reasoning'->>'effort'='low'
   AND i.request_line->'body'->>'max_output_tokens'='2400'
   AND i.request_line->'body'->>'model'='gpt-6.2-sol')
 ORDER BY j.created_at,j.id LIMIT 1$q$ INTO plan;
 ms:=(plan->0->>'Execution Time')::numeric;
 IF plan::text NOT LIKE '%rss_wave2_items_sol_2400_low_job_idx%' OR ms>=1000 THEN
   RAISE EXCEPTION 'index_plan_failed, ms=%',ms;
 END IF;
 IF (SELECT count(*) FROM public.rss_wave2_jobs) IS DISTINCT FROM b.jobs OR
    (SELECT count(*) FROM public.rss_wave2_items) IS DISTINCT FROM b.items OR
    (SELECT count(*) FROM public.external_ai_budget_ledger) IS DISTINCT FROM b.ledger OR
    (SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM public.external_ai_budget_ledger WHERE ref LIKE 'rss_wave2:%' AND status<>'released') IS DISTINCT FROM b.accounted OR
    (SELECT jsonb_agg(jsonb_build_array(oid::text,md5(prosrc),proacl::text) ORDER BY oid) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'rss_wave2_%') IS DISTINCT FROM b.routines OR
    (SELECT value FROM public.app_settings WHERE key='rss_wave2_review_controls') IS DISTINCT FROM b.controls THEN
    RAISE EXCEPTION 'protected_state_changed';
 END IF;
 RAISE EXCEPTION 'WAVE2400_INDEX_REHEARSAL_PASSED_ROLLBACK_REQUIRED, first=%, execution_ms=%',first_job,ms;
END $post$;
ROLLBACK;
