-- Rehearsal ONLY. Concatenate exact migration SQL at marked insertion point.
-- Run once via managed transaction, deliberate final exception means rollback.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='120s';
DO $pre$
BEGIN
 IF EXISTS(SELECT 1 FROM public.rss_wave2_jobs WHERE status<>'ingested') THEN RAISE EXCEPTION 'open_wave2_jobs'; END IF;
 IF EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_exact_two_canary_controls') THEN RAISE EXCEPTION 'existing_control'; END IF;
 IF to_regnamespace('wave2_audit_private') IS NOT NULL THEN RAISE EXCEPTION 'existing_schema'; END IF;
END $pre$;
CREATE TEMP TABLE wave2_real_canary_baseline ON COMMIT DROP AS
SELECT e.id,to_jsonb(e)-'updated_at' exact_row,md5(to_jsonb(e)::text) row_md5,
       (SELECT to_jsonb(d) FROM public.episode_derivation_state d WHERE d.episode_id=e.id) derivation,
       public.rss_wave2_input_v1('episode',e.id) snapshot
FROM public.episodes e WHERE e.id IN ('9f5974a5-bddd-467a-88d2-6e4ac43492b5','3705768d-22dc-4281-9267-2249a9dd2746');
CREATE TEMP TABLE wave2_real_canary_ledger ON COMMIT DROP AS
SELECT (SELECT count(*) FROM public.rss_wave2_jobs) jobs,
       (SELECT count(*) FROM public.rss_wave2_items) items,
       (SELECT count(*) FROM public.external_ai_budget_ledger) ledger,
       (SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM public.external_ai_budget_ledger l WHERE l.ref LIKE 'rss_wave2:%' AND l.status<>'released') accounted,
       (SELECT value FROM public.app_settings WHERE key='rss_wave2_review_controls') wave_control,
       (SELECT proacl::text FROM pg_proc WHERE oid='public.undo_ai_summary_restore_v1(uuid)'::regprocedure) old_undo_acl;
-- INSERT EXACT MIGRATION HERE
DO $test$
DECLARE r record; n integer:=0; before_state record; ref text:='rollback_only_synthetic_authorization_never_publish'; x text;
BEGIN
 IF (SELECT count(*) FROM wave2_real_canary_baseline)<>2 THEN RAISE EXCEPTION 'missing_exact_targets'; END IF;
 SELECT * INTO before_state FROM wave2_real_canary_ledger;
 IF has_schema_privilege('anon','wave2_audit_private','USAGE') OR has_schema_privilege('authenticated','wave2_audit_private','USAGE')
 OR has_table_privilege('anon','wave2_audit_private.field_canary_log','SELECT') OR has_table_privilege('authenticated','wave2_audit_private.field_canary_log','SELECT')
 OR has_function_privilege('anon','public.wave2_apply_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.wave2_apply_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR has_function_privilege('anon','public.wave2_rollback_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.wave2_rollback_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR has_function_privilege('readonly_codex','public.wave2_apply_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR has_function_privilege('readonly_codex','public.wave2_rollback_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.wave2_apply_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.wave2_rollback_exact_two_canary_v1(uuid,text)','EXECUTE')
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='wave2_audit_private.field_canary_log'::regclass)
 OR has_table_privilege('service_role','wave2_audit_private.field_canary_log','DELETE')
 OR (SELECT proacl::text FROM pg_proc WHERE oid='public.undo_ai_summary_restore_v1(uuid)'::regprocedure) IS DISTINCT FROM before_state.old_undo_acl
 THEN RAISE EXCEPTION 'acl_guard_failed'; END IF;
 IF public.wave2_apply_exact_two_canary_v1('9f5974a5-bddd-467a-88d2-6e4ac43492b5',ref) IS DISTINCT FROM 'apply_not_authorized'
 THEN RAISE EXCEPTION 'default_off_failed'; END IF;
 INSERT INTO public.app_settings(key,value) VALUES('rss_wave2_exact_two_canary_controls',jsonb_build_object('enabled',true,'scope','wave2_real_two_v1','approval_ref',ref,'reviewer_ref','pr82_86df6a2f_actual_rollback_source_review','expires_at',now()+interval '5 minutes'));
 IF public.wave2_apply_exact_two_canary_v1('9f5974a5-bddd-467a-88d2-6e4ac43492b5','wrong') IS DISTINCT FROM 'apply_not_authorized'
 OR public.wave2_apply_exact_two_canary_v1('00000000-0000-0000-0000-000000000000',ref) IS DISTINCT FROM 'not_exact_canary'
 THEN RAISE EXCEPTION 'scope_or_approval_failed'; END IF;
 FOR r IN SELECT * FROM wave2_real_canary_baseline ORDER BY id LOOP
   x:=public.wave2_apply_exact_two_canary_v1(r.id,ref);
   IF x IS DISTINCT FROM 'applied_field_local_audited' THEN RAISE EXCEPTION 'exact_apply_failed:%:%',r.id,x; END IF;
   IF public.wave2_apply_exact_two_canary_v1(r.id,ref) IS DISTINCT FROM 'already_processed' THEN RAISE EXCEPTION 'idempotence_failed'; END IF;
   IF public.undo_ai_summary_restore_v1(r.id) IS DISTINCT FROM 'skip_newer_editorial_repair' THEN RAISE EXCEPTION 'older_undo_lifo_failed'; END IF;
   x:=public.wave2_rollback_exact_two_canary_v1(r.id,'synthetic_rollback_only');
   IF x IS DISTINCT FROM 'rolled_back_field_local_audited' THEN RAISE EXCEPTION 'exact_undo_failed:%:%',r.id,x; END IF;
   IF (SELECT to_jsonb(e)-'updated_at' FROM public.episodes e WHERE e.id=r.id) IS DISTINCT FROM r.exact_row
   OR (SELECT to_jsonb(d) FROM public.episode_derivation_state d WHERE d.episode_id=r.id) IS DISTINCT FROM r.derivation
   OR public.rss_wave2_input_v1('episode',r.id) IS DISTINCT FROM r.snapshot
   OR public.wave2_rollback_exact_two_canary_v1(r.id,'synthetic_rollback_only') IS DISTINCT FROM 'no_active_log'
   THEN RAISE EXCEPTION 'exact_inverse_failed:%',r.id; END IF;
   n:=n+1;
 END LOOP;
 IF n<>2 OR (SELECT count(*) FROM wave2_audit_private.field_canary_log WHERE rolled_back_at IS NOT NULL)<>2
 OR (SELECT count(*) FROM public.rss_wave2_jobs) IS DISTINCT FROM before_state.jobs
 OR (SELECT count(*) FROM public.rss_wave2_items) IS DISTINCT FROM before_state.items
 OR (SELECT count(*) FROM public.external_ai_budget_ledger) IS DISTINCT FROM before_state.ledger
 OR (SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM public.external_ai_budget_ledger l WHERE l.ref LIKE 'rss_wave2:%' AND l.status<>'released') IS DISTINCT FROM before_state.accounted
 OR (SELECT value FROM public.app_settings WHERE key='rss_wave2_review_controls') IS DISTINCT FROM before_state.wave_control THEN RAISE EXCEPTION 'audit_or_unrelated_state_failed'; END IF;
 RAISE EXCEPTION 'WAVE2_EXACT_AUDITED_CANARY_REHEARSAL_PASSED_ROLLBACK_REQUIRED processed=%',n;
END $test$;
ROLLBACK;
