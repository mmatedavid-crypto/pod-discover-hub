-- Managed rollback-only rehearsal: concatenate exact additive migration and this
-- file in one transaction. Synthetic references here are NOT real authorization
-- or provider diagnostics. No provider request or final account mutation.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
DO $test$
DECLARE jid uuid:='b25e8d99-4686-4dbb-899b-58572ca2bce3'; j rss_wave2_jobs; l external_ai_budget_ledger; proof jsonb; h text; n int; v_result jsonb;
 old_items text; old_other_jobs text; old_other_ledger text; old_grants text; old_settings text; audit rss_wave2_zero_cost_reconciliation_log;
BEGIN
 IF (SELECT value->>'enabled' FROM app_settings WHERE key='rss_wave2_review_controls') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'expected wave2 OFF'; END IF;
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=jid;
 SELECT * INTO l FROM external_ai_budget_ledger WHERE ref='rss_wave2:'||jid;
 SELECT count(*),encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'custom_id',custom_id,'status',status,'actual_usd',actual_usd,'result_is_null',result IS NULL,'effort',request_line->'body'->'reasoning'->>'effort','max_output_tokens',request_line->'body'->>'max_output_tokens','model',request_line->'body'->>'model') ORDER BY target_id)::text,'UTF8')),'hex') INTO n,h FROM rss_wave2_items WHERE job_id=jid;
 IF n<>99 OR j.actual_usd IS DISTINCT FROM 1.045673 OR l.actual_usd IS DISTINCT FROM 1.045673 THEN RAISE EXCEPTION 'actual exact historic batch drift'; END IF;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(i)::text),'' ORDER BY i.lane,i.target_id),'')) INTO old_items FROM rss_wave2_items i;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) INTO old_other_jobs FROM rss_wave2_jobs x WHERE x.id<>jid;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.ref),'')) INTO old_other_ledger FROM external_ai_budget_ledger x WHERE x.ref<>'rss_wave2:'||jid;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) INTO old_grants FROM external_ai_budget_grants x;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.key),'')) INTO old_settings FROM app_settings x;
 proof:=jsonb_build_object('scope','dec28_wave2_confirmed_zero_cost_v1','job_id',jid,'batch_id',j.batch_id,'organization_id',j.organization_id,'support_case_id','24511156','support_message_ref','gmail:1a2beb33f199382e','support_received_at_utc','2026-12-28T22:09:06Z','total_count',99,'failed_count',99,'completed_count',0,'observed_lines',99,'missing_lines',0,'unsupported_value_count',99,'input_tokens',0,'output_tokens',0,'reasoning_tokens',0,'actual_usd',0,'old_accounted_usd',1.045673,'provider_diagnostic_ref','ROLLBACK_FIXTURE_NOT_REAL_DIAGNOSTIC','owner_authorization_ref','ROLLBACK_FIXTURE_NOT_REAL_APPROVAL','manifest_sha256',h);
 BEGIN PERFORM rss_wave2_reconcile_confirmed_zero_cost_v1(jid,proof||'{"input_tokens":1}'); RAISE EXCEPTION 'nonzero usage accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'confirmed_zero_cost_exact_proof_required' THEN RAISE; END IF; END;
 BEGIN PERFORM rss_wave2_reconcile_confirmed_zero_cost_v1(jid,proof||'{"manifest_sha256":"bad"}'); RAISE EXCEPTION 'bad manifest accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'confirmed_zero_cost_manifest_mismatch' THEN RAISE; END IF; END;
 v_result:=rss_wave2_reconcile_confirmed_zero_cost_v1(jid,proof);
 IF v_result->>'already_reconciled' IS DISTINCT FROM 'false' OR v_result->'released_conservative_estimate_usd' IS DISTINCT FROM '1.045673'::jsonb THEN RAISE EXCEPTION 'unexpected first reconciliation result'; END IF;
 SELECT * INTO audit FROM rss_wave2_zero_cost_reconciliation_log WHERE job_id=jid;
 IF NOT FOUND OR audit.original_job IS DISTINCT FROM to_jsonb(j) OR audit.original_ledger IS DISTINCT FROM to_jsonb(l) OR audit.proof IS DISTINCT FROM proof OR audit.manifest_sha256 IS DISTINCT FROM h THEN RAISE EXCEPTION 'original audit evidence mismatch'; END IF;
 IF rss_wave2_settle_v1(jid) IS DISTINCT FROM 0 OR (rss_wave2_reconcile_confirmed_zero_cost_v1(jid,proof)->>'already_reconciled') IS DISTINCT FROM 'true' OR (SELECT count(*) FROM rss_wave2_zero_cost_reconciliation_log)<>1 THEN RAISE EXCEPTION 'idempotency mismatch'; END IF;
 IF (SELECT (to_jsonb(x)-'actual_usd'-'updated_at') FROM rss_wave2_jobs x WHERE id=jid) IS DISTINCT FROM (to_jsonb(j)-'actual_usd'-'updated_at')
 OR (SELECT (to_jsonb(x)-'actual_usd'-'reserved_usd'-'updated_at') FROM external_ai_budget_ledger x WHERE ref=l.ref) IS DISTINCT FROM (to_jsonb(l)-'actual_usd'-'reserved_usd'-'updated_at')
 OR (SELECT actual_usd FROM rss_wave2_jobs WHERE id=jid) IS DISTINCT FROM 0
 OR (SELECT actual_usd FROM external_ai_budget_ledger WHERE ref=l.ref) IS DISTINCT FROM 0
 OR (SELECT reserved_usd FROM external_ai_budget_ledger WHERE ref=l.ref) IS DISTINCT FROM 0
 THEN RAISE EXCEPTION 'unexpected targeted row change'; END IF;
 IF (SELECT md5(coalesce(string_agg(md5(to_jsonb(i)::text),'' ORDER BY i.lane,i.target_id),'')) FROM rss_wave2_items i) IS DISTINCT FROM old_items
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) FROM rss_wave2_jobs x WHERE x.id<>jid) IS DISTINCT FROM old_other_jobs
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.ref),'')) FROM external_ai_budget_ledger x WHERE x.ref<>'rss_wave2:'||jid) IS DISTINCT FROM old_other_ledger
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) FROM external_ai_budget_grants x) IS DISTINCT FROM old_grants
 OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.key),'')) FROM app_settings x) IS DISTINCT FROM old_settings
 THEN RAISE EXCEPTION 'unexpected unrelated row mutation'; END IF;
 IF has_function_privilege('anon','rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb)','EXECUTE') OR has_function_privilege('authenticated','rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb)','EXECUTE') OR has_table_privilege('service_role','rss_wave2_zero_cost_reconciliation_log','UPDATE') OR has_table_privilege('service_role','rss_wave2_zero_cost_reconciliation_log','DELETE') THEN RAISE EXCEPTION 'ACL mismatch'; END IF;
 RAISE EXCEPTION 'ZERO_COST_EXACT_BATCH_REHEARSAL_PASSED_ROLLBACK_REQUIRED';
END $test$;
