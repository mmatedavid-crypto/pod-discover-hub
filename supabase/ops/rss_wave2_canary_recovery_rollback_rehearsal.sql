-- Managed rollback-only rehearsal: concatenate exact additive migration and this
-- file in one transaction. Explicitly synthetic structural candidate/ref/file;
-- no provider calls, facts, public writes or actual queue authority. Always rollback.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
DO $test$
DECLARE jid uuid:='4c976af4-13d9-492c-a6f3-a1915bffffd5'; org text:='org-XiCu9aHgxyjN0Ei1gW1Tdpt2'; item rss_wave2_items; proof jsonb; h text; n int; good int; invalid_n int; c jsonb; candidate jsonb; v_result jsonb; old_items text; old_jobs text; old_ledger text; old_public text; ev text;
BEGIN
 IF (SELECT value->>'enabled' FROM app_settings WHERE key='rss_wave2_review_controls') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'expected wave2 OFF'; END IF;
 SELECT count(*),count(*) FILTER(WHERE status='proposed'),count(*) FILTER(WHERE status='invalid'),encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'status',status,'actual_usd',actual_usd,'result_sha256',CASE WHEN result IS NULL THEN NULL ELSE encode(sha256(convert_to(result::text,'UTF8')),'hex') END) ORDER BY target_id)::text,'UTF8')),'hex') INTO n,good,invalid_n,h FROM rss_wave2_items WHERE job_id=jid;
 IF n<>5 OR good<>3 OR invalid_n<>2 OR h IS NULL OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=jid AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) THEN RAISE EXCEPTION 'actual canary source/status drift'; END IF;
 SELECT * INTO item FROM rss_wave2_items i WHERE i.job_id=jid AND i.status='invalid' AND length(coalesce(i.snapshot->'current'->>'seo_title',''))<=1200 AND length(i.snapshot->'source'->>'description')>=4 ORDER BY i.target_id LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'no bounded staging fixture source'; END IF;
 ev:=left(item.snapshot->'source'->>'description',least(60,length(item.snapshot->'source'->>'description')));
 c:=jsonb_build_object('field','seo_title','action','replace','old_value',coalesce(item.snapshot->'current'->>'seo_title',''),'replacement','ROLLBACK FIXTURE — NOT PUBLIC','evidence_field','description','evidence',ev,'evidence_2','','evidence_3','','reason','Synthetic structural staging fixture; not a fact or provider output.');
 candidate:=jsonb_build_object('target_id',item.target_id,'fingerprint',item.fingerprint,'candidate_index',0,'response_sha256',repeat('a',64),'correction',c);
 proof:=jsonb_build_object('enabled',true,'scope','dec28_wave2_canary_recovery_v1','job_id',jid,'batch_id','batch_6b32de5c68bc8190921fba795cc6a74b','organization_id',org,'diagnostic_ref','actual_scheduler_diag_http200_req196498','authorization_ref','ROLLBACK_FIXTURE_NOT_REAL_APPROVAL','expected_invalid_rows',2,'expected_corrections_examined',7,'expected_individual_pass',4,'manifest_sha256',h,'candidate_set_sha256',rss_wave2_recovery_candidate_set_sha_v1(jsonb_build_array(candidate)),'provider_output_file_sha256',encode(sha256(convert_to('file-rollback-no-provider','UTF8')),'hex'));
 SELECT md5(coalesce(string_agg(md5(to_jsonb(i)::text),'' ORDER BY i.lane,i.target_id),'')) INTO old_items FROM rss_wave2_items i;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(j)::text),'' ORDER BY j.id),'')) INTO old_jobs FROM rss_wave2_jobs j;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),'' ORDER BY l.ref),'')) INTO old_ledger FROM external_ai_budget_ledger l;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(e)::text),'' ORDER BY e.id),'')) INTO old_public FROM episodes e JOIN rss_wave2_items i ON i.target_id=e.id AND i.job_id=jid;
 UPDATE app_settings SET value=value-'canary_recovery_proof' WHERE key='rss_wave2_review_controls';
 BEGIN PERFORM rss_wave2_queue_recovered_canary_v1(jid,org,'file-rollback-no-provider',jsonb_build_array(candidate)); RAISE EXCEPTION 'missing owner proof accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'recovery_requires_scoped_owner_approval_and_off' THEN RAISE; END IF; END;
 UPDATE app_settings SET value=jsonb_set(value,'{canary_recovery_proof}',proof) WHERE key='rss_wave2_review_controls';
 BEGIN PERFORM rss_wave2_queue_recovered_canary_v1(jid,org,'file-rollback-no-provider',jsonb_build_array(candidate||jsonb_build_object('correction',c||'{"old_value":"WRONG OLD CAS"}'))); RAISE EXCEPTION 'wrong old value accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'recovery_scalar_contract' THEN RAISE; END IF; END;
 v_result:=rss_wave2_queue_recovered_canary_v1(jid,org,'file-rollback-no-provider',jsonb_build_array(candidate));
 IF v_result->'queued' IS DISTINCT FROM '1'::jsonb OR v_result->'independently_fact_validated' IS DISTINCT FROM '0'::jsonb OR v_result->'applied' IS DISTINCT FROM '0'::jsonb OR (SELECT count(*) FROM rss_wave2_recovered_canary_corrections WHERE review_status='requires_independent_validation')<>1 THEN RAISE EXCEPTION 'review-only queue result mismatch'; END IF;
 IF rss_wave2_queue_recovered_canary_v1(jid,org,'file-rollback-no-provider',jsonb_build_array(candidate))->'already_queued' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'idempotency mismatch'; END IF;
 IF (SELECT md5(coalesce(string_agg(md5(to_jsonb(i)::text),'' ORDER BY i.lane,i.target_id),'')) FROM rss_wave2_items i) IS DISTINCT FROM old_items OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(j)::text),'' ORDER BY j.id),'')) FROM rss_wave2_jobs j) IS DISTINCT FROM old_jobs OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(l)::text),'' ORDER BY l.ref),'')) FROM external_ai_budget_ledger l) IS DISTINCT FROM old_ledger OR (SELECT md5(coalesce(string_agg(md5(to_jsonb(e)::text),'' ORDER BY e.id),'')) FROM episodes e JOIN rss_wave2_items i ON i.target_id=e.id AND i.job_id=jid) IS DISTINCT FROM old_public THEN RAISE EXCEPTION 'unexpected historical or public mutation'; END IF;
 IF has_function_privilege('anon','rss_wave2_queue_recovered_canary_v1(uuid,text,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','rss_wave2_queue_recovered_canary_v1(uuid,text,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','rss_wave2_queue_recovered_canary_v1(uuid,text,text,jsonb)','EXECUTE') OR has_table_privilege('service_role','rss_wave2_recovered_canary_corrections','UPDATE') OR has_table_privilege('service_role','rss_wave2_recovered_canary_corrections','DELETE') THEN RAISE EXCEPTION 'queue ACL mismatch'; END IF;
 RAISE EXCEPTION 'RECOVERY_QUEUE_REHEARSAL_PASSED_ROLLBACK_REQUIRED';
END $test$;
