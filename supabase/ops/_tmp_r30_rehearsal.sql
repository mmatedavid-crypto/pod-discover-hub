-- R30 ROLLBACK-ONLY REHEARSAL of PR88 (head 9153073a). Never keep. The final statement always raises, so the whole transaction is rolled back.
-- The private review input is read from its existing admin-only setting straight into PL/pgSQL variables; no private value appears in this file.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='180s';
DO $pre$
BEGIN
 IF to_regclass('wave2_audit_private.zero_cost_40_log') IS NOT NULL THEN RAISE EXCEPTION 'R30_PRE existing_audit_table'; END IF;
 IF EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_zero_cost_40_controls') THEN RAISE EXCEPTION 'R30_PRE existing_control'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'wave2_reconcile_zero_cost%') THEN RAISE EXCEPTION 'R30_PRE existing_routine'; END IF;
 IF (SELECT count(*) FROM public.app_settings WHERE key='rss_wave2_zero_cost_40_private_review_input' AND jsonb_typeof(value->'manifest')='array' AND jsonb_typeof(value->'proof')='object')<>1 THEN RAISE EXCEPTION 'R30_PRE private_input_missing'; END IF;
END $pre$;
CREATE TEMP TABLE r30_checks(label text) ON COMMIT DROP;
CREATE TEMP TABLE r30_pre ON COMMIT DROP AS SELECT
 (SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p')) fns,
 (SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') priv_acl,
 (SELECT string_agg(c.relname||'='||coalesce(c.relacl::text,''),';' ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='wave2_audit_private' AND c.relkind='r') priv_tables;
CREATE FUNCTION pg_temp.r30_ok(p_cond boolean,p_label text) RETURNS void LANGUAGE plpgsql AS $h$
BEGIN
 IF p_cond IS NOT TRUE THEN RAISE EXCEPTION 'R30_FAIL %',p_label; END IF;
 INSERT INTO r30_checks VALUES(p_label);
END $h$;
-- Runs setup + one call inside a savepoint, reads a probe (audit rows / corrected jobs / corrected ledger rows), then always undoes the savepoint.
CREATE FUNCTION pg_temp.r30_try(p_setup text[],p_m jsonb,p_p jsonb,p_dry boolean,p_ids uuid[]) RETURNS text LANGUAGE plpgsql AS $h$
DECLARE v_r text; v_pr text; v_s text; v_j jsonb;
BEGIN
 BEGIN
  IF p_setup IS NOT NULL THEN FOREACH v_s IN ARRAY p_setup LOOP EXECUTE v_s; END LOOP; END IF;
  BEGIN
   v_j:=public.wave2_reconcile_zero_cost_exact_v2(p_m,p_p,p_dry);
   v_r:='OK:'||coalesce(v_j->>'outcome','<null>');
  EXCEPTION WHEN OTHERS THEN v_r:='ERR:'||SQLERRM;
  END;
  SELECT (SELECT count(*) FROM wave2_audit_private.zero_cost_40_log)::text||'/'||(SELECT count(*) FROM public.rss_wave2_jobs WHERE id=ANY(p_ids) AND actual_usd=0)::text||'/'||
    (SELECT count(*) FROM public.external_ai_budget_ledger WHERE ref IN (SELECT 'rss_wave2:'||u::text FROM unnest(p_ids) u) AND (actual_usd=0 OR reserved_usd=0))::text INTO v_pr;
  RAISE EXCEPTION USING ERRCODE='R30RB', MESSAGE=v_r||' ['||v_pr||']';
 EXCEPTION WHEN SQLSTATE 'R30RB' THEN RETURN SQLERRM;
 END;
END $h$;
-- ===== EXACT PR88 MIGRATION BYTES FOLLOW (blob a2a8f79f5adbff46c4d4fd174803e566945ed1e5) =====
-- Exact-evidence-only historical accounting correction, no provider call or automatic application.
-- The two pinned SHA-256 digests bind private manifests supplied out-of-band.
CREATE TABLE wave2_audit_private.zero_cost_40_log (
 job_id uuid PRIMARY KEY REFERENCES public.rss_wave2_jobs(id),
 proof jsonb NOT NULL, original_job jsonb NOT NULL, original_ledger jsonb NOT NULL,
 items_hash text NOT NULL, corrected_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE wave2_audit_private.zero_cost_40_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wave2_audit_private.zero_cost_40_log FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON wave2_audit_private.zero_cost_40_log TO service_role;

CREATE FUNCTION public.wave2_reconcile_zero_cost_exact_v2(p_manifest jsonb,p_proof jsonb,p_dry_run boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE
 m record; j public.rss_wave2_jobs; l public.external_ai_budget_ledger;
 a wave2_audit_private.zero_cost_40_log; v_control jsonb; v_count integer; v_exact integer;
 v_hash text; v_log_count integer; v_proof jsonb; v_manifest_sha text; v_proof_sha text;
BEGIN
 IF p_dry_run IS NULL OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array' OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_exact_arguments'; END IF;
 v_manifest_sha:=encode(sha256(convert_to(p_manifest::text,'UTF8')),'hex');
 v_proof_sha:=encode(sha256(convert_to(p_proof::text,'UTF8')),'hex');
 IF v_manifest_sha IS DISTINCT FROM '5d4797ea9404f9bc044195c45605163f7b632463b0b9b52c974d708a71d6560d' OR v_proof_sha IS DISTINCT FROM 'daacc7c16d16c0e4cf851ef201c2fef90f89bd952797a48c8b675a586b2d7eb3' THEN RAISE EXCEPTION 'exact_review_digest_required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 IF NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key='promo_editorial_review_controls' AND value->>'organization_verified'='true' AND value->>'verified_organization_id'=(p_proof->>'organization_id') AND value->>'scope'='dec27_promo_review_v1')
 OR NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_review_controls' AND value->>'enabled'='false' AND value->>'organization_id'=(p_proof->>'organization_id') AND value->>'scope'='dec28_rss_review_only_v1') THEN RAISE EXCEPTION 'requires_disabled_same_org'; END IF;
 IF EXISTS(SELECT 1 FROM public.rss_wave2_jobs WHERE status IN ('reserved','uploading','submitting')) THEN RAISE EXCEPTION 'ambiguous_jobs_exist'; END IF;
 SELECT value INTO v_control FROM public.app_settings WHERE key='rss_wave2_zero_cost_40_controls' FOR UPDATE;
 IF NOT p_dry_run AND (v_control->>'enabled' IS DISTINCT FROM 'true' OR v_control->>'scope' IS DISTINCT FROM 'wave2_confirmed_zero_cost_exact_v1' OR v_control->>'manifest_sha' IS DISTINCT FROM v_manifest_sha OR v_control->>'proof_sha' IS DISTINCT FROM v_proof_sha OR
 coalesce((v_control->>'expires_at')::timestamptz,'-infinity'::timestamptz)<=now() OR (v_control->>'expires_at')::timestamptz>now()+interval '15 minutes') THEN RAISE EXCEPTION 'reconciliation_not_authorized'; END IF;
 IF jsonb_array_length(p_manifest) IS DISTINCT FROM (p_proof->>'confirmed_batch_count')::int OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_manifest) x) IS DISTINCT FROM jsonb_array_length(p_manifest) OR (SELECT sum((x->>'n')::int) FROM jsonb_array_elements(p_manifest) x) IS DISTINCT FROM (p_proof->>'confirmed_failed_requests')::int OR (SELECT sum((x->>'cost')::numeric) FROM jsonb_array_elements(p_manifest) x) IS DISTINCT FROM (p_proof->>'prior_accounted_usd')::numeric OR p_proof->'provider_charge_usd' IS DISTINCT FROM '0'::jsonb THEN RAISE EXCEPTION 'manifest_invariant'; END IF;
 SELECT count(*) INTO v_log_count FROM wave2_audit_private.zero_cost_40_log;
 IF v_log_count NOT IN (0,jsonb_array_length(p_manifest)) THEN RAISE EXCEPTION 'partial_audit_history'; END IF;
 FOR m IN SELECT * FROM jsonb_to_recordset(p_manifest) AS x(id uuid,batch_id text,n integer,cost numeric,job_hash text,ledger_hash text,items_hash text,diagnostic_id integer) ORDER BY id LOOP
  SELECT * INTO j FROM public.rss_wave2_jobs WHERE id=m.id FOR UPDATE;
  IF NOT FOUND OR j.batch_id IS DISTINCT FROM m.batch_id OR j.status IS DISTINCT FROM 'ingested' OR j.organization_id IS DISTINCT FROM (p_proof->>'organization_id') OR j.model IS DISTINCT FROM 'gpt-6.2-sol' OR j.reserved_usd IS DISTINCT FROM m.cost THEN RAISE EXCEPTION 'job_mismatch:%',m.id; END IF;
  SELECT * INTO l FROM public.external_ai_budget_ledger WHERE ref='rss_wave2:'||m.id::text FOR UPDATE;
  IF NOT FOUND OR l.status IS DISTINCT FROM 'settled' OR l.grant_id IS DISTINCT FROM (p_proof->>'grant_id') OR l.lane IS DISTINCT FROM 'legacy' THEN RAISE EXCEPTION 'ledger_mismatch:%',m.id; END IF;
  PERFORM 1 FROM public.rss_wave2_items WHERE job_id=m.id FOR SHARE;
  SELECT count(*),count(*) FILTER (WHERE status='provider_error' AND result IS NULL AND actual_usd IS NULL AND request_line->'body'->'reasoning'->>'effort'='none' AND request_line->'body'->>'max_output_tokens'='800' AND request_line->'body'->>'model'='gpt-6.2-sol'),md5(string_agg(md5(to_jsonb(i)::text),'|' ORDER BY i.target_id))
  INTO v_count,v_exact,v_hash FROM public.rss_wave2_items i WHERE job_id=m.id;
  IF v_count<>m.n OR v_exact<>m.n OR v_hash IS DISTINCT FROM m.items_hash THEN RAISE EXCEPTION 'immutable_item_manifest_mismatch:%',m.id; END IF;
  v_proof:=p_proof||jsonb_build_object('diagnostic_http_request_id',m.diagnostic_id,'batch_id',m.batch_id,'failed_requests',m.n,'prior_batch_accounting_usd',m.cost);
  IF v_log_count=jsonb_array_length(p_manifest) THEN
   SELECT * INTO a FROM wave2_audit_private.zero_cost_40_log WHERE job_id=m.id;
   IF NOT FOUND OR a.proof IS DISTINCT FROM v_proof OR a.items_hash IS DISTINCT FROM m.items_hash OR md5(a.original_job::text) IS DISTINCT FROM m.job_hash OR md5(a.original_ledger::text) IS DISTINCT FROM m.ledger_hash OR j.actual_usd IS DISTINCT FROM 0::numeric OR l.actual_usd IS DISTINCT FROM 0::numeric OR l.reserved_usd IS DISTINCT FROM 0::numeric THEN RAISE EXCEPTION 'replay_mismatch:%',m.id; END IF;
  ELSE
   IF md5(to_jsonb(j)::text) IS DISTINCT FROM m.job_hash OR md5(to_jsonb(l)::text) IS DISTINCT FROM m.ledger_hash OR j.actual_usd IS DISTINCT FROM m.cost OR l.actual_usd IS DISTINCT FROM m.cost OR l.reserved_usd IS DISTINCT FROM m.cost THEN RAISE EXCEPTION 'old_cas_mismatch:%',m.id; END IF;
   IF NOT p_dry_run THEN
    INSERT INTO wave2_audit_private.zero_cost_40_log(job_id,proof,original_job,original_ledger,items_hash) VALUES(m.id,v_proof,to_jsonb(j),to_jsonb(l),m.items_hash);
    UPDATE public.rss_wave2_jobs SET actual_usd=0,updated_at=now() WHERE id=m.id AND md5(to_jsonb(rss_wave2_jobs)::text)=m.job_hash;
    IF NOT FOUND THEN RAISE EXCEPTION 'job_cas_failed:%',m.id; END IF;
    UPDATE public.external_ai_budget_ledger SET actual_usd=0,reserved_usd=0,updated_at=now() WHERE ref='rss_wave2:'||m.id::text AND md5(to_jsonb(external_ai_budget_ledger)::text)=m.ledger_hash;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger_cas_failed:%',m.id; END IF;
   END IF;
  END IF;
 END LOOP;
 IF NOT p_dry_run AND (SELECT count(*) FROM wave2_audit_private.zero_cost_40_log)<>jsonb_array_length(p_manifest) THEN RAISE EXCEPTION 'audit_incomplete'; END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN v_log_count=jsonb_array_length(p_manifest) THEN 'already_reconciled' WHEN p_dry_run THEN 'eligible_no_write' ELSE 'reconciled_atomic' END,'jobs',jsonb_array_length(p_manifest),'failed_requests',p_proof->'confirmed_failed_requests','prior_accounting_usd',p_proof->'prior_accounted_usd','provider_charge_usd',0);
END
$$;
REVOKE ALL ON FUNCTION public.wave2_reconcile_zero_cost_exact_v2(jsonb,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.wave2_reconcile_zero_cost_exact_v2(jsonb,jsonb,boolean) TO service_role;

-- ===== END OF EXACT MIGRATION BYTES; REHEARSAL CHECKS FOLLOW =====
DO $test$
DECLARE
 v_exp_n constant integer:=40; v_exp_items constant integer:=3315; v_exp_usd constant numeric:=34.866968;
 v_priv constant text:='rss_wave2_zero_cost_40_private_review_input';
 v_key constant text:='rss_wave2_zero_cost_40_controls';
 v_wave constant text:='rss_wave2_review_controls';
 v_scope constant text:='wave2_confirmed_zero_cost_exact_v1';
 v_fn constant regprocedure:='public.wave2_reconcile_zero_cost_exact_v2(jsonb,jsonb,boolean)'::regprocedure;
 v_m jsonb; v_p jsonb; v_ids uuid[]; v_first uuid; v_mid uuid; v_last uuid; v_msha text; v_psha text;
 v_orig text:=current_setting('role'); v_runner text:=current_user; v_x text; v_j jsonb; v_q record; v_good jsonb; v_ctl text; v_dis text;
 v_priv_md5 text; v_wave_orig jsonb; v_keep text; v_other text; v_pre record; v_n integer; v_num numeric; v_state text; v_wave_was text;
 v_nt_jobs integer; v_nt_ledger integer; v_tbl_acl text; v_ro_exec boolean;
BEGIN
 SELECT * INTO v_pre FROM r30_pre;
 -- private input goes straight into variables; it is never returned, logged or stored
 SELECT value->'manifest',value->'proof',md5(value::text) INTO v_m,v_p,v_priv_md5 FROM public.app_settings WHERE key=v_priv;
 v_msha:=encode(sha256(convert_to(v_m::text,'UTF8')),'hex'); v_psha:=encode(sha256(convert_to(v_p::text,'UTF8')),'hex');
 SELECT array_agg((x->>'id')::uuid ORDER BY (x->>'id')::uuid) INTO v_ids FROM jsonb_array_elements(v_m) x;
 v_first:=v_ids[1]; v_mid:=v_ids[(array_length(v_ids,1)+1)/2]; v_last:=v_ids[array_length(v_ids,1)];
 SELECT value INTO v_wave_orig FROM public.app_settings WHERE key=v_wave;
 v_wave_was:=v_wave_orig->>'enabled';
 SELECT md5(string_agg(key||':'||md5(value::text),'|' ORDER BY key)) INTO v_keep FROM public.app_settings WHERE key IN (v_priv,'promo_editorial_review_controls','rss_wave2_title_bulk_controls','rss_wave2_exact_two_canary_controls');
 -- baseline of the target rows (live table rows, not the private input)
 CREATE TEMP TABLE r30_jobs ON COMMIT DROP AS SELECT j.id,to_jsonb(j) j FROM public.rss_wave2_jobs j WHERE j.id=ANY(v_ids);
 CREATE TEMP TABLE r30_ledger ON COMMIT DROP AS SELECT l.ref,to_jsonb(l) l FROM public.external_ai_budget_ledger l WHERE l.ref IN (SELECT 'rss_wave2:'||u::text FROM unnest(v_ids) u);
 CREATE TEMP TABLE r30_items ON COMMIT DROP AS SELECT i.job_id,count(*) n,md5(string_agg(md5(to_jsonb(i)::text),'|' ORDER BY i.target_id)) h FROM public.rss_wave2_items i WHERE i.job_id=ANY(v_ids) GROUP BY i.job_id;

 -- A. inputs and current state before anything is called
 PERFORM pg_temp.r30_ok(array_length(v_ids,1)=v_exp_n AND (SELECT count(DISTINCT u) FROM unnest(v_ids) u)=v_exp_n,'a01_manifest_has_expected_distinct_jobs');
 PERFORM pg_temp.r30_ok((SELECT sum((x->>'n')::int) FROM jsonb_array_elements(v_m) x)=v_exp_items AND (SELECT sum((x->>'cost')::numeric) FROM jsonb_array_elements(v_m) x)=v_exp_usd,'a02_manifest_totals');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM r30_jobs b JOIN jsonb_array_elements(v_m) x ON (x->>'id')::uuid=b.id WHERE md5(b.j::text)=x->>'job_hash' AND b.j->>'status'='ingested' AND (b.j->>'actual_usd')::numeric=(x->>'cost')::numeric AND (b.j->>'reserved_usd')::numeric=(x->>'cost')::numeric)=v_exp_n,'a03_current_job_rows_match_pinned_hashes');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM r30_ledger b JOIN jsonb_array_elements(v_m) x ON 'rss_wave2:'||(x->>'id')=b.ref WHERE md5(b.l::text)=x->>'ledger_hash' AND b.l->>'status'='settled' AND (b.l->>'actual_usd')::numeric=(x->>'cost')::numeric)=v_exp_n,'a04_current_ledger_rows_match_pinned_hashes');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM r30_items b JOIN jsonb_array_elements(v_m) x ON (x->>'id')::uuid=b.job_id WHERE b.h=x->>'items_hash' AND b.n=(x->>'n')::int)=v_exp_n AND (SELECT sum(n) FROM r30_items)=v_exp_items,'a05_current_items_match_pinned_hashes');
 PERFORM pg_temp.r30_ok((SELECT sum((j->>'actual_usd')::numeric) FROM r30_jobs)=v_exp_usd AND (SELECT sum((l->>'actual_usd')::numeric) FROM r30_ledger)=v_exp_usd,'a06_prior_internal_accounting_total');

 -- B. structure and access after the migration
 PERFORM pg_temp.r30_ok((SELECT NOT p.prosecdef AND p.proconfig::text LIKE '%search_path=public, pg_temp%' FROM pg_proc p WHERE p.oid=v_fn),'b01_security_invoker_fixed_search_path');
 PERFORM pg_temp.r30_ok(has_function_privilege('service_role',v_fn,'EXECUTE') AND NOT has_function_privilege('anon',v_fn,'EXECUTE') AND NOT has_function_privilege('authenticated',v_fn,'EXECUTE') AND NOT has_function_privilege('public',v_fn,'EXECUTE'),'b02_execute_service_only_not_anon_auth_public');
 v_ro_exec:=has_function_privilege('readonly_codex',v_fn,'EXECUTE');
 PERFORM pg_temp.r30_ok(has_table_privilege('service_role','wave2_audit_private.zero_cost_40_log','SELECT') AND has_table_privilege('service_role','wave2_audit_private.zero_cost_40_log','INSERT')
   AND NOT has_table_privilege('service_role','wave2_audit_private.zero_cost_40_log','UPDATE') AND NOT has_table_privilege('service_role','wave2_audit_private.zero_cost_40_log','DELETE') AND NOT has_table_privilege('service_role','wave2_audit_private.zero_cost_40_log','TRUNCATE'),'b03_audit_table_service_select_insert_only');
 PERFORM pg_temp.r30_ok(NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','readonly_codex']) o, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) pr WHERE has_table_privilege(o,'wave2_audit_private.zero_cost_40_log',pr)),'b04_audit_table_no_anon_auth_readonly');
 SELECT relacl::text INTO v_tbl_acl FROM pg_class WHERE oid='wave2_audit_private.zero_cost_40_log'::regclass;
 PERFORM pg_temp.r30_ok((SELECT relrowsecurity FROM pg_class WHERE oid='wave2_audit_private.zero_cost_40_log'::regclass) AND NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='wave2_audit_private.zero_cost_40_log'::regclass),'b05_audit_table_rls_on_no_policy');
 PERFORM pg_temp.r30_ok((SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') IS NOT DISTINCT FROM v_pre.priv_acl
   AND (SELECT string_agg(c.relname||'='||coalesce(c.relacl::text,''),';' ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='wave2_audit_private' AND c.relkind='r' AND c.relname<>'zero_cost_40_log') IS NOT DISTINCT FROM v_pre.priv_tables,'b06_private_schema_and_older_audit_tables_access_unchanged');
 SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) INTO v_other FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p') AND p.oid<>v_fn;
 PERFORM pg_temp.r30_ok(v_other=v_pre.fns,'b07_every_other_public_function_unchanged');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM wave2_audit_private.zero_cost_40_log)=0 AND NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key=v_key),'b08_default_off_no_control_no_audit_rows');
 PERFORM pg_temp.r30_ok(v_msha='5d4797ea9404f9bc044195c45605163f7b632463b0b9b52c974d708a71d6560d' AND v_psha='daacc7c16d16c0e4cf851ef201c2fef90f89bd952797a48c8b675a586b2d7eb3','b09_private_input_matches_pinned_digests');

 -- C. gates. Wave2 review is switched off only inside this transaction.
 v_good:=jsonb_build_object('enabled',true,'scope',v_scope,'manifest_sha',v_msha,'proof_sha',v_psha,'expires_at',now()+interval '9 minutes');
 v_ctl:=format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,v_good::text);
 v_dis:=format($q$UPDATE public.app_settings SET value=value||'{"enabled":false}'::jsonb WHERE key=%L$q$,v_wave);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$UPDATE public.app_settings SET value=value||'{"enabled":true}'::jsonb WHERE key=%L$q$,v_wave)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:requires_disabled_same_org [0/0/0]','c01_refused_while_wave2_review_enabled:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,v_dis,$q$UPDATE public.app_settings SET value=value||'{"organization_verified":false}'::jsonb WHERE key='promo_editorial_review_controls'$q$],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:requires_disabled_same_org [0/0/0]','c02_refused_without_verified_organisation:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,v_dis,format($q$UPDATE public.app_settings SET value=value||'{"organization_id":"r30_other_org"}'::jsonb WHERE key=%L$q$,v_wave)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:requires_disabled_same_org [0/0/0]','c03_refused_for_other_organisation:'||v_x);
 EXECUTE v_dis;
 PERFORM pg_temp.r30_ok((SELECT value->>'enabled' FROM public.app_settings WHERE key=v_wave)='false','c04_wave2_review_off_inside_transaction_only');
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$INSERT INTO public.rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(%L,'episode','reserved','r30_synthetic_rollback_only','gpt-6.2-sol',0.000001)$q$,gen_random_uuid())],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:ambiguous_jobs_exist [0/0/0]','c05_refused_while_a_job_is_unsettled:'||v_x);
 v_x:=pg_temp.r30_try(NULL,v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:reconciliation_not_authorized [0/0/0]','c06_default_off_without_control:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],v_m,v_p,NULL,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:invalid_exact_arguments [0/0/0]','c07_null_dry_run:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],jsonb_build_object('rows',v_m),v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:invalid_exact_arguments [0/0/0]','c08_manifest_not_an_array:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],v_m,jsonb_build_array(v_p),false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:invalid_exact_arguments [0/0/0]','c09_proof_not_an_object:'||v_x);
 -- wrong manifest / wrong proof, each with a fully valid control present
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],jsonb_set(v_m,'{0,cost}',to_jsonb((v_m->0->>'cost')::numeric+0.000001)),v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]','c10_manifest_one_cost_changed:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],v_m-(jsonb_array_length(v_m)-1),v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]','c11_manifest_one_job_removed:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],(SELECT jsonb_agg(x ORDER BY ord DESC) FROM jsonb_array_elements(v_m) WITH ORDINALITY t(x,ord)),v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]' OR jsonb_array_length(v_m)=1,'c12_manifest_reordered:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],v_m,v_p||'{"provider_charge_usd":0.01}'::jsonb,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]','c13_proof_nonzero_charge:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],v_m,v_p||'{"r30_extra":1}'::jsonb,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]','c14_proof_extra_field:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl],v_m,v_p-'organization_id'::text,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]','c15_proof_field_removed:'||v_x);
 v_x:=pg_temp.r30_try(NULL,v_m,v_p||'{"r30_extra":1}'::jsonb,true,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:exact_review_digest_required [0/0/0]','c16_wrong_proof_refused_even_as_dry_run:'||v_x);
 -- control must be exact, current and short-lived
 FOR v_q IN SELECT * FROM (VALUES
   ('disabled',v_good||'{"enabled":false}'::jsonb),
   ('enabled_missing',v_good-'enabled'::text),
   ('wrong_scope',v_good||'{"scope":"wave2_title_bulk_50_v1"}'::jsonb),
   ('scope_missing',v_good-'scope'::text),
   ('wrong_manifest_sha',v_good||jsonb_build_object('manifest_sha',repeat('0',64))),
   ('manifest_sha_is_proof_sha',v_good||jsonb_build_object('manifest_sha',v_psha)),
   ('manifest_sha_missing',v_good-'manifest_sha'::text),
   ('manifest_sha_uppercase',v_good||jsonb_build_object('manifest_sha',upper(v_msha))),
   ('wrong_proof_sha',v_good||jsonb_build_object('proof_sha',repeat('0',64))),
   ('proof_sha_missing',v_good-'proof_sha'::text),
   ('aged_expired',v_good||jsonb_build_object('expires_at',now()-interval '1 second')),
   ('aged_expired_yesterday',v_good||jsonb_build_object('expires_at',now()-interval '1 day')),
   ('expires_now',v_good||jsonb_build_object('expires_at',now())),
   ('expires_too_far',v_good||jsonb_build_object('expires_at',now()+interval '16 minutes')),
   ('expires_missing',v_good-'expires_at'::text),
   ('expires_null',v_good||'{"expires_at":null}'::jsonb)) w(label,val) LOOP
  v_x:=pg_temp.r30_try(ARRAY[format('INSERT INTO public.app_settings(key,value) VALUES(%L,%L::jsonb)',v_key,v_q.val::text)],v_m,v_p,false,v_ids);
  PERFORM pg_temp.r30_ok(v_x='ERR:reconciliation_not_authorized [0/0/0]','c_control_'||v_q.label||':'||v_x);
 END LOOP;
 -- one stale row stops the whole set, nothing partial
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_jobs SET updated_at=updated_at+interval '1 microsecond' WHERE id=%L$q$,v_last)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:old_cas_mismatch:'||v_last||' [0/0/0]','d01_late_stale_job_row_after_all_earlier_writes:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$UPDATE public.external_ai_budget_ledger SET updated_at=updated_at+interval '1 microsecond' WHERE ref=%L$q$,'rss_wave2:'||v_last)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:old_cas_mismatch:'||v_last||' [0/0/0]','d02_late_stale_ledger_row:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_items SET fingerprint=fingerprint||'r30' WHERE job_id=%L AND target_id=(SELECT min(target_id::text)::uuid FROM public.rss_wave2_items WHERE job_id=%L)$q$,v_mid,v_mid)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:immutable_item_manifest_mismatch:'||v_mid||' [0/0/0]','d03_one_item_changed_mid_set:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$UPDATE public.rss_wave2_jobs SET status='submitted' WHERE id=%L$q$,v_first)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:job_mismatch:'||v_first||' [0/0/0]','d04_job_not_ingested:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$UPDATE public.external_ai_budget_ledger SET status='released' WHERE ref=%L$q$,'rss_wave2:'||v_first)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:ledger_mismatch:'||v_first||' [0/0/0]','d05_ledger_not_settled:'||v_x);
 v_x:=pg_temp.r30_try(ARRAY[v_ctl,format($q$INSERT INTO wave2_audit_private.zero_cost_40_log(job_id,proof,original_job,original_ledger,items_hash) VALUES(%L,'{}','{}','{}','r30')$q$,v_first)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:partial_audit_history [1/0/0]' OR v_exp_n=1,'d06_partial_audit_history_refused:'||v_x);
 SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(j)::text),'|' ORDER BY j.id))||'/'||(SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(l)::text),'|' ORDER BY l.ref)) FROM public.external_ai_budget_ledger l WHERE l.ref IN (SELECT ref FROM r30_ledger)) INTO v_state FROM public.rss_wave2_jobs j WHERE j.id=ANY(v_ids);
 PERFORM pg_temp.r30_ok(NOT EXISTS(SELECT 1 FROM public.rss_wave2_jobs j JOIN r30_jobs b USING(id) WHERE to_jsonb(j) IS DISTINCT FROM b.j) AND NOT EXISTS(SELECT 1 FROM public.external_ai_budget_ledger l JOIN r30_ledger b USING(ref) WHERE to_jsonb(l) IS DISTINCT FROM b.l)
   AND (SELECT count(*) FROM wave2_audit_private.zero_cost_40_log)=0 AND NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key=v_key),'d07_target_rows_byte_identical_after_all_refusals');

 -- E. dry run as the backend service role
 PERFORM set_config('role','service_role',true);
 IF current_user IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'R30_FAIL role_not_service:%',current_user; END IF;
 v_j:=public.wave2_reconcile_zero_cost_exact_v2(v_m,v_p,true);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r30_ok(v_j->>'outcome'='eligible_no_write' AND (v_j->>'jobs')::int=v_exp_n AND (v_j->>'failed_requests')::int=v_exp_items AND (v_j->>'prior_accounting_usd')::numeric=v_exp_usd AND (v_j->>'provider_charge_usd')::numeric=0,'e01_dry_run_eligible_no_write:'||(v_j->>'outcome'));
 PERFORM pg_temp.r30_ok(NOT EXISTS(SELECT 1 FROM public.rss_wave2_jobs j JOIN r30_jobs b USING(id) WHERE to_jsonb(j) IS DISTINCT FROM b.j) AND NOT EXISTS(SELECT 1 FROM public.external_ai_budget_ledger l JOIN r30_ledger b USING(ref) WHERE to_jsonb(l) IS DISTINCT FROM b.l)
   AND (SELECT count(*) FROM wave2_audit_private.zero_cost_40_log)=0,'e02_dry_run_wrote_nothing');

 -- F. scoped temporary control, real correction of exactly the pinned jobs
 CREATE TEMP TABLE r30_nt_jobs ON COMMIT DROP AS SELECT j.id,md5(to_jsonb(j)::text) h,j.updated_at u FROM public.rss_wave2_jobs j WHERE NOT (j.id=ANY(v_ids));
 CREATE TEMP TABLE r30_nt_ledger ON COMMIT DROP AS SELECT l.ref,md5(to_jsonb(l)::text) h,l.updated_at u FROM public.external_ai_budget_ledger l WHERE l.ref NOT IN (SELECT ref FROM r30_ledger);
 INSERT INTO public.app_settings(key,value) VALUES(v_key,v_good);
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_reconcile_zero_cost_exact_v2(v_m,v_p,false);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r30_ok(v_j->>'outcome'='reconciled_atomic' AND (v_j->>'jobs')::int=v_exp_n AND (v_j->>'failed_requests')::int=v_exp_items AND (v_j->>'prior_accounting_usd')::numeric=v_exp_usd AND (v_j->>'provider_charge_usd')::numeric=0,'f01_reconciled_atomic:'||(v_j->>'outcome'));
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM public.rss_wave2_jobs j JOIN r30_jobs b USING(id) WHERE j.actual_usd=0 AND j.status='ingested' AND j.reserved_usd=(b.j->>'reserved_usd')::numeric
   AND (to_jsonb(j)-ARRAY['actual_usd','updated_at'])=(b.j-ARRAY['actual_usd','updated_at']))=v_exp_n AND (SELECT sum(reserved_usd) FROM public.rss_wave2_jobs WHERE id=ANY(v_ids))=v_exp_usd,'f02_jobs_only_actual_cost_zeroed_reserved_kept');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM public.external_ai_budget_ledger l JOIN r30_ledger b USING(ref) WHERE l.actual_usd=0 AND l.reserved_usd=0 AND l.status='settled'
   AND (to_jsonb(l)-ARRAY['actual_usd','reserved_usd','updated_at'])=(b.l-ARRAY['actual_usd','reserved_usd','updated_at']))=v_exp_n,'f03_ledger_only_amounts_zeroed');
 PERFORM pg_temp.r30_ok((SELECT sum((b.l->>'actual_usd')::numeric)-sum(l.actual_usd) FROM public.external_ai_budget_ledger l JOIN r30_ledger b USING(ref))=v_exp_usd,'f04_accounting_reduced_by_exact_prior_total');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM r30_items b WHERE (SELECT md5(string_agg(md5(to_jsonb(i)::text),'|' ORDER BY i.target_id)) FROM public.rss_wave2_items i WHERE i.job_id=b.job_id)=b.h)=v_exp_n
   AND (SELECT count(*) FROM public.rss_wave2_items WHERE job_id=ANY(v_ids))=v_exp_items,'f05_all_historical_item_bytes_unchanged');
 PERFORM pg_temp.r30_ok((SELECT count(*) FROM wave2_audit_private.zero_cost_40_log)=v_exp_n AND (SELECT count(*) FROM wave2_audit_private.zero_cost_40_log a JOIN r30_jobs bj ON bj.id=a.job_id JOIN r30_ledger bl ON bl.ref='rss_wave2:'||a.job_id::text
   JOIN r30_items bi ON bi.job_id=a.job_id JOIN jsonb_array_elements(v_m) x ON (x->>'id')::uuid=a.job_id
   WHERE a.original_job=bj.j AND a.original_ledger=bl.l AND a.items_hash=bi.h AND a.items_hash=x->>'items_hash' AND md5(a.original_job::text)=x->>'job_hash' AND md5(a.original_ledger::text)=x->>'ledger_hash'
   AND (a.proof-ARRAY['diagnostic_http_request_id','batch_id','failed_requests','prior_batch_accounting_usd'])=(v_p-ARRAY['diagnostic_http_request_id','batch_id','failed_requests','prior_batch_accounting_usd']) AND a.proof->'provider_charge_usd'='0'::jsonb AND a.proof->>'batch_id'=bj.j->>'batch_id' AND (a.proof->>'failed_requests')::int=bi.n AND (a.proof->>'prior_batch_accounting_usd')::numeric=(bj.j->>'actual_usd')::numeric)=v_exp_n,'f06_audit_rows_hold_original_snapshots_and_zero_provider_cost');
 SELECT count(*) INTO v_nt_jobs FROM public.rss_wave2_jobs j JOIN r30_nt_jobs s USING(id) WHERE md5(to_jsonb(j)::text)<>s.h;
 SELECT count(*) INTO v_nt_ledger FROM public.external_ai_budget_ledger l JOIN r30_nt_ledger s USING(ref) WHERE md5(to_jsonb(l)::text)<>s.h;
 PERFORM pg_temp.r30_ok(NOT EXISTS(SELECT 1 FROM public.rss_wave2_jobs j JOIN r30_nt_jobs s USING(id) WHERE md5(to_jsonb(j)::text)<>s.h AND (j.updated_at=now() OR j.updated_at=s.u))
   AND NOT EXISTS(SELECT 1 FROM public.external_ai_budget_ledger l JOIN r30_nt_ledger s USING(ref) WHERE md5(to_jsonb(l)::text)<>s.h AND (l.updated_at=now() OR l.updated_at=s.u)),'f07_no_other_job_or_ledger_row_written_by_this_transaction');
 PERFORM pg_temp.r30_ok((SELECT md5(string_agg(key||':'||md5(value::text),'|' ORDER BY key)) FROM public.app_settings WHERE key IN (v_priv,'promo_editorial_review_controls','rss_wave2_title_bulk_controls','rss_wave2_exact_two_canary_controls'))=v_keep
   AND (SELECT value-'enabled'::text FROM public.app_settings WHERE key=v_wave)=(v_wave_orig-'enabled'::text) AND (SELECT md5(value::text) FROM public.app_settings WHERE key=v_priv)=v_priv_md5,'f08_private_input_and_other_controls_untouched');
 SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(j)::text),'|' ORDER BY j.id))||'/'||(SELECT md5(string_agg(md5(to_jsonb(l)::text),'|' ORDER BY l.ref)) FROM public.external_ai_budget_ledger l WHERE l.ref IN (SELECT ref FROM r30_ledger))
   ||'/'||(SELECT md5(string_agg(md5(to_jsonb(a)::text),'|' ORDER BY a.job_id)) FROM wave2_audit_private.zero_cost_40_log a) INTO v_state FROM public.rss_wave2_jobs j WHERE j.id=ANY(v_ids);
 -- repeat and settle
 PERFORM set_config('role','service_role',true);
 v_j:=public.wave2_reconcile_zero_cost_exact_v2(v_m,v_p,false);
 v_num:=public.rss_wave2_settle_v1(v_first)+public.rss_wave2_settle_v1(v_last);
 PERFORM set_config('role',v_orig,true);
 PERFORM pg_temp.r30_ok(v_j->>'outcome'='already_reconciled' AND (v_j->>'jobs')::int=v_exp_n,'f09_repeat_is_idempotent:'||(v_j->>'outcome'));
 PERFORM pg_temp.r30_ok(v_num=0,'f10_settle_on_already_ingested_jobs_returns_zero:'||v_num::text);
 v_j:=public.wave2_reconcile_zero_cost_exact_v2(v_m,v_p,true);
 PERFORM pg_temp.r30_ok(v_j->>'outcome'='already_reconciled','f11_repeat_dry_run_already_reconciled:'||(v_j->>'outcome'));
 v_x:=pg_temp.r30_try(ARRAY[format($q$UPDATE public.rss_wave2_jobs SET actual_usd=reserved_usd WHERE id=%L$q$,v_last)],v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x LIKE 'ERR:replay_mismatch:'||v_last||' [%','f12_replay_refused_if_a_corrected_row_moved:'||v_x);
 UPDATE public.app_settings SET value=value||'{"enabled":false}'::jsonb WHERE key=v_key;
 v_x:=pg_temp.r30_try(NULL,v_m,v_p,false,v_ids);
 PERFORM pg_temp.r30_ok(v_x='ERR:reconciliation_not_authorized ['||v_exp_n||'/'||v_exp_n||'/'||v_exp_n||']','f13_control_switched_off_refuses:'||v_x);
 PERFORM pg_temp.r30_ok((SELECT count(*)::text||':'||md5(string_agg(md5(to_jsonb(j)::text),'|' ORDER BY j.id))||'/'||(SELECT md5(string_agg(md5(to_jsonb(l)::text),'|' ORDER BY l.ref)) FROM public.external_ai_budget_ledger l WHERE l.ref IN (SELECT ref FROM r30_ledger))
   ||'/'||(SELECT md5(string_agg(md5(to_jsonb(a)::text),'|' ORDER BY a.job_id)) FROM wave2_audit_private.zero_cost_40_log a) FROM public.rss_wave2_jobs j WHERE j.id=ANY(v_ids))=v_state
   AND (SELECT value->>'enabled' FROM public.app_settings WHERE key=v_key)='false','f14_state_identical_after_repeat_settle_and_refusals');

 -- G. nothing else moved
 SELECT count(*)::text||':'||md5(string_agg(md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) INTO v_other FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p') AND p.oid<>v_fn;
 PERFORM pg_temp.r30_ok(v_other=v_pre.fns AND current_setting('role')=v_orig AND current_user=v_runner,'g01_other_functions_and_role_unchanged_at_end');
 SELECT count(*) INTO v_n FROM r30_checks;
 RAISE EXCEPTION 'WAVE2_EXACT_ZERO_COST_RECONCILIATION_40_REHEARSAL_PASSED_ROLLBACK_REQUIRED checks=% jobs=% items=% corrected_usd=% provider_charge_usd=0 audit_rows=% runner=% exec_role=service_role wave2_review_enabled_before=% other_job_rows_moved_by_others=% other_ledger_rows_moved_by_others=% readonly_codex_can_execute=% audit_table_acl=% manifest_sha=% proof_sha=%',
   v_n,v_exp_n,v_exp_items,v_exp_usd,v_exp_n,v_runner,v_wave_was,v_nt_jobs,v_nt_ledger,v_ro_exec,v_tbl_acl,v_msha,v_psha;
END $test$;
