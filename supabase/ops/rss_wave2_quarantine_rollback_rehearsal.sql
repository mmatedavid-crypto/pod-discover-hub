-- Managed rollback-only rehearsal: concatenate exact migration and this file in one transaction.
-- No provider requests, no public writes. Synthetic proof references within rollback are NOT owner approval.
-- Actual first 2400 canary must be settled, 5 rows (3 accepted + 2 invalid), all exact current snapshots.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
DO $test$
DECLARE ctl jsonb; proof jsonb; job rss_wave2_jobs; org text; n int; good int; invalid_n int; manifest_sha text; snap jsonb; line jsonb;
 new_job uuid:=gen_random_uuid(); amount numeric; hist_jobs text; hist_items text; hist_ledger text; after_jobs text; after_items text; after_ledger text;
BEGIN
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_review_controls';
 IF ctl->>'enabled' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'expected wave2 control OFF'; END IF;
 org:=ctl->>'organization_id';
 SELECT j.* INTO job FROM rss_wave2_jobs j WHERE EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=j.id AND i.request_line->'body'->'reasoning'->>'effort'='low' AND i.request_line->'body'->>'max_output_tokens'='2400' AND i.request_line->'body'->>'model'='gpt-6.2-sol') ORDER BY j.created_at,j.id LIMIT 1;
 IF NOT FOUND OR job.status IS DISTINCT FROM 'ingested' OR job.organization_id IS DISTINCT FROM org THEN RAISE EXCEPTION 'actual canary not settled'; END IF;
 SELECT count(*),count(*) FILTER(WHERE status IN('proposed','no_change')),count(*) FILTER(WHERE status='invalid'),
 encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'status',status,'actual_usd',actual_usd,'result_sha256',CASE WHEN result IS NULL THEN NULL ELSE encode(sha256(convert_to(result::text,'UTF8')),'hex') END) ORDER BY target_id)::text,'UTF8')),'hex')
 INTO n,good,invalid_n,manifest_sha FROM rss_wave2_items WHERE job_id=job.id;
 IF n<>5 OR good<>3 OR invalid_n<>2 OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=job.id AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) THEN RAISE EXCEPTION 'actual canary result or source drift'; END IF;
 IF has_function_privilege('anon','rss_wave2_canary_gate_v2(uuid,text)','EXECUTE') OR has_function_privilege('authenticated','rss_wave2_canary_gate_v2(uuid,text)','EXECUTE') OR NOT has_function_privilege('service_role','rss_wave2_canary_gate_v2(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'canary gate ACL mismatch'; END IF;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) INTO hist_jobs FROM rss_wave2_jobs x;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.lane,x.target_id),'')) INTO hist_items FROM rss_wave2_items x;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.ref),'')) INTO hist_ledger FROM external_ai_budget_ledger x;
 UPDATE app_settings SET value=value-'canary_quarantine_proof' WHERE key='rss_wave2_review_controls';
 IF rss_wave2_canary_gate_v2(job.id,org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'missing proof accepted'; END IF;
 proof:=jsonb_build_object('scope','dec28_rss_review_only_v1','purpose','review_only_per_row_quarantine','contract','gpt-6.2-sol:low:2400','job_id',job.id,'batch_id',job.batch_id,'organization_id',org,'manifest_sha256',manifest_sha,'authorization_ref','ROLLBACK_FIXTURE_NOT_REAL_APPROVAL','diagnostic_ref','ROLLBACK_FIXTURE_NOT_REAL_DIAGNOSTIC','verified_at',now(),'total_count',n,'completed_count',n,'http_200_count',n,'accepted_count',good,'invalid_count',invalid_n,'provider_error_count',0,'missing_count',0,'incomplete_count',0,'actual_usd',job.actual_usd);
 UPDATE app_settings SET value=jsonb_set(value,'{canary_quarantine_proof}',proof||'{"missing_count":1}') WHERE key='rss_wave2_review_controls';
 IF rss_wave2_canary_gate_v2(job.id,org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'missing provider output accepted'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{canary_quarantine_proof}',proof||'{"authorization_ref":""}') WHERE key='rss_wave2_review_controls';
 IF rss_wave2_canary_gate_v2(job.id,org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'missing owner approval accepted'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{canary_quarantine_proof}',proof) WHERE key='rss_wave2_review_controls';
 IF rss_wave2_canary_gate_v2(job.id,org) IS DISTINCT FROM true THEN RAISE EXCEPTION 'exact simulated proof rejected'; END IF;
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM false THEN RAISE EXCEPTION 'proof unexpectedly enables control'; END IF;
 -- A provisional new row is only a transactional fixture; no source is changed.
 WITH seed AS MATERIALIZED(SELECT e.id FROM episodes e JOIN podcasts p ON p.id=e.podcast_id JOIN episode_clean_text c ON c.episode_id=e.id WHERE p.language_decision='accept_hungarian' AND p.rss_status='active' AND e.is_prefetch_placeholder=false AND e.ai_summary_source='description' AND c.source_type='rss' AND c.quality_status='valid' AND c.cleaner_method LIKE 'deterministic_v4%' AND char_length(coalesce(c.cleaned_text,'')) BETWEEN 150 AND 2500 AND NOT EXISTS(SELECT 1 FROM rss_wave2_items w WHERE w.lane='episode' AND w.target_id=e.id) ORDER BY e.published_at DESC NULLS LAST,e.id LIMIT 150), snaps AS MATERIALIZED(SELECT rss_wave2_input_v1('episode',id) AS s FROM seed)
 SELECT s INTO snap FROM snaps WHERE s IS NOT NULL AND octet_length(s::text)<9000 LIMIT 1;
 IF snap IS NULL THEN RAISE EXCEPTION 'no current unused rehearsal source'; END IF;
 line:=jsonb_build_object('custom_id','dec28_rss_review_only_v1|episode|'||(snap->>'id')||'|'||(snap->>'fingerprint'),'method','POST','url','/v1/responses','body',jsonb_build_object('model','gpt-6.2-sol','store',false,'reasoning',jsonb_build_object('effort','low'),'max_output_tokens',2400,'input',snap::text));
 BEGIN PERFORM rss_wave2_reserve_v1(new_job,'episode',org,jsonb_build_array(line)); RAISE EXCEPTION 'OFF unexpectedly reserved'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'wave_gate' THEN RAISE; END IF; END;
 -- Existing real budget/rate/queue/deadline proof remains required; no invented balances.
 UPDATE app_settings SET value=value||'{"enabled":true}' WHERE key='rss_wave2_review_controls';
 IF rss_wave2_allowed_v1(org) IS DISTINCT FROM true THEN RAISE EXCEPTION 'actual budget or deadline gate unavailable: do not bypass'; END IF;
 amount:=rss_wave2_reserve_v1(new_job,'episode',org,jsonb_build_array(line)); IF amount<=0 OR amount>0.028 THEN RAISE EXCEPTION 'reservation bound'; END IF;
 IF rss_wave2_transition_v1(new_job,org,'reserved','uploading') IS DISTINCT FROM true THEN RAISE EXCEPTION 'uploading transition rejected'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{canary_quarantine_proof}',proof||'{"incomplete_count":1}') WHERE key='rss_wave2_review_controls';
 IF rss_wave2_transition_v1(new_job,org,'uploading','submitting','file-rollback-'||new_job,NULL) IS DISTINCT FROM false THEN RAISE EXCEPTION 'revoked proof did not block pre-POST'; END IF;
 UPDATE app_settings SET value=jsonb_set(value,'{canary_quarantine_proof}',proof) WHERE key='rss_wave2_review_controls';
 IF rss_wave2_transition_v1(new_job,org,'uploading','submitting','file-rollback-'||new_job,NULL) IS DISTINCT FROM true THEN RAISE EXCEPTION 'restored exact proof rejected'; END IF;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.id),'')) INTO after_jobs FROM rss_wave2_jobs x WHERE x.id<>new_job;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.lane,x.target_id),'')) INTO after_items FROM rss_wave2_items x WHERE x.job_id<>new_job;
 SELECT md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' ORDER BY x.ref),'')) INTO after_ledger FROM external_ai_budget_ledger x WHERE x.ref<>'rss_wave2:'||new_job;
 IF hist_jobs IS DISTINCT FROM after_jobs OR hist_items IS DISTINCT FROM after_items OR hist_ledger IS DISTINCT FROM after_ledger THEN RAISE EXCEPTION 'preexisting rows changed'; END IF;
 RAISE EXCEPTION 'WAVE2400_QUARANTINE_REHEARSAL_PASSED_ROLLBACK_REQUIRED';
END $test$;
