-- Strict all-valid canary remains the default. A one-job review-only quarantine
-- exception requires a fresh explicit owner-authorization and verified provider
-- diagnostic/manifest proof. No public proposals are applied or invalid rows replayed.
CREATE FUNCTION public.rss_wave2_canary_gate_v2(p_first uuid,p_org text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j rss_wave2_jobs; n integer; good integer; invalid_n integer; usage_total numeric; manifest_sha text; proof jsonb; verified_at timestamptz;
BEGIN
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=p_first AND organization_id=p_org AND model='gpt-6.2-sol' AND status='ingested';
 IF NOT FOUND OR j.actual_usd IS NULL OR j.actual_usd<0 OR j.actual_usd::text IN('NaN','Infinity','-Infinity') OR j.actual_usd>j.reserved_usd THEN RETURN false; END IF;
 SELECT count(*),count(*) FILTER(WHERE status IN('proposed','no_change')),count(*) FILTER(WHERE status='invalid'),coalesce(sum(actual_usd),0),
  encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'status',status,'actual_usd',actual_usd,'result_sha256',CASE WHEN result IS NULL THEN NULL ELSE encode(sha256(convert_to(result::text,'UTF8')),'hex') END) ORDER BY target_id)::text,'UTF8')),'hex')
 INTO n,good,invalid_n,usage_total,manifest_sha FROM rss_wave2_items WHERE job_id=p_first;
 IF n NOT BETWEEN 3 AND 5 OR usage_total IS DISTINCT FROM j.actual_usd
 OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_first AND (
  i.request_line->'body'->'reasoning'->>'effort' IS DISTINCT FROM 'low' OR i.request_line->'body'->>'max_output_tokens' IS DISTINCT FROM '2400' OR i.request_line->'body'->>'model' IS DISTINCT FROM 'gpt-6.2-sol'
  OR i.status NOT IN('proposed','no_change','insufficient_source','invalid') OR i.actual_usd IS NULL OR i.actual_usd<0 OR i.actual_usd::text IN('NaN','Infinity','-Infinity')
  OR (i.status='invalid' AND i.result IS NOT NULL)))
 OR NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger l WHERE l.ref='rss_wave2:'||j.id AND l.grant_id='openai_promo_editorial_review_2026_12_27' AND l.status='settled' AND l.actual_usd=j.actual_usd AND l.reserved_usd=j.actual_usd)
 THEN RETURN false; END IF;
 -- Do not loosen the original all-valid path; genuine valid/abstained items only.
 IF invalid_n=0 THEN RETURN good>=1; END IF;
 -- Explicit narrow exception: actual structurally accepted outputs >=3 AND >=60%;
 -- only invalid rows with no retained proposal may remain quarantined. No missing,
 -- provider errors, stale inputs, unknown usage, or future generic authorization.
 IF invalid_n NOT BETWEEN 1 AND 2 OR good<3 OR good*5<n*3 OR good+invalid_n<>n
 OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_first AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id))
 THEN RETURN false; END IF;
 SELECT value->'canary_quarantine_proof' INTO proof FROM app_settings WHERE key='rss_wave2_review_controls';
 IF jsonb_typeof(proof) IS DISTINCT FROM 'object' OR proof->>'scope' IS DISTINCT FROM 'dec28_rss_review_only_v1'
 OR proof->>'purpose' IS DISTINCT FROM 'review_only_per_row_quarantine' OR proof->>'contract' IS DISTINCT FROM 'gpt-6.2-sol:low:2400'
 OR proof->>'job_id' IS DISTINCT FROM j.id::text OR j.batch_id !~ '^batch_[A-Za-z0-9_-]+$' OR j.batch_id IS NULL OR proof->>'batch_id' IS DISTINCT FROM j.batch_id
 OR proof->>'organization_id' IS DISTINCT FROM j.organization_id OR manifest_sha IS NULL OR proof->>'manifest_sha256' IS DISTINCT FROM manifest_sha
 OR nullif(btrim(coalesce(proof->>'authorization_ref','')),'') IS NULL OR nullif(btrim(coalesce(proof->>'diagnostic_ref','')),'') IS NULL
 OR proof->'total_count' IS DISTINCT FROM to_jsonb(n) OR proof->'completed_count' IS DISTINCT FROM to_jsonb(n) OR proof->'http_200_count' IS DISTINCT FROM to_jsonb(n)
 OR proof->'accepted_count' IS DISTINCT FROM to_jsonb(good) OR proof->'invalid_count' IS DISTINCT FROM to_jsonb(invalid_n)
 OR proof->'provider_error_count' IS DISTINCT FROM '0'::jsonb OR proof->'missing_count' IS DISTINCT FROM '0'::jsonb OR proof->'incomplete_count' IS DISTINCT FROM '0'::jsonb
 OR proof->'actual_usd' IS DISTINCT FROM to_jsonb(j.actual_usd)
 THEN RETURN false; END IF;
 IF coalesce(proof->>'verified_at','') !~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$' THEN RETURN false; END IF;
 BEGIN verified_at:=(proof->>'verified_at')::timestamptz; EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN false; END;
 RETURN (verified_at BETWEEN greatest(j.updated_at,now()-interval '1 hour') AND now()) IS TRUE;
END $$;
REVOKE ALL ON FUNCTION public.rss_wave2_canary_gate_v2(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rss_wave2_canary_gate_v2(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.rss_wave2_reserve_v1(p_job uuid,p_lane text,p_org text,p_lines jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE l jsonb; b jsonb; s jsonb; v_id uuid; amount numeric:=0; ga external_ai_budget_grants; ctl jsonb;
 existing numeric; wave numeric; initial numeric; pending numeric; tokens bigint:=0; queued_tokens bigint; first_cap_job uuid; seen_ids uuid[]:=ARRAY[]::uuid[];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 IF rss_wave2_allowed_v1(p_org) IS DISTINCT FROM true OR p_job IS NULL OR p_lane IS NULL OR p_lane NOT IN('episode','show') OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'wave_gate'; END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 250 THEN RAISE EXCEPTION 'wave_gate'; END IF;
 IF EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE rss_wave2_jobs.id=p_job) THEN RAISE EXCEPTION 'job_exists'; END IF;
 SELECT * INTO ga FROM external_ai_budget_grants WHERE id='openai_promo_editorial_review_2026_12_27' AND status='active' AND now() BETWEEN starts_at AND expires_at;
 IF NOT FOUND THEN RAISE EXCEPTION 'no_grant'; END IF;
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_review_controls';
 FOR l IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  b:=l->'body';s:=(b->>'input')::jsonb;v_id:=(s->>'id')::uuid;
  IF jsonb_typeof(s) IS DISTINCT FROM 'object' OR v_id IS NULL OR s->>'lane' IS DISTINCT FROM p_lane OR l->>'custom_id' IS DISTINCT FROM ('dec28_rss_review_only_v1|'||p_lane||'|'||v_id||'|'||(s->>'fingerprint'))
   OR l->>'method' IS DISTINCT FROM 'POST' OR l->>'url' IS DISTINCT FROM '/v1/responses'
   OR b->>'model' IS DISTINCT FROM 'gpt-6.2-sol' OR b->>'max_output_tokens' IS DISTINCT FROM '2400'
   OR b->>'store' IS DISTINCT FROM 'false' OR b->'reasoning'->>'effort' IS DISTINCT FROM 'low'
   OR b ? 'tools' OR b ? 'previous_response_id' OR octet_length(b::text)+1024>16000
   OR s IS DISTINCT FROM rss_wave2_input_v1(p_lane,v_id)
   OR v_id=ANY(seen_ids) OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.lane=p_lane AND i.target_id=v_id)
  THEN RAISE EXCEPTION 'invalid_or_stale_input'; END IF;
  seen_ids:=array_append(seen_ids,v_id);
  tokens:=tokens+octet_length(b::text)+1024;
  amount:=amount+(octet_length(b::text)+1024+2400*5)::numeric/1000000;
 END LOOP;
 -- Gate the first 2400-cap canary independently of historical 800/none jobs.
 -- Same central lock serializes admission, so concurrent calls cannot each
 -- treat themselves as the first canary. No additional corrected reservation
 -- until strict canary or exact owner-approved quarantine proof passes.
 SELECT j.id INTO first_cap_job FROM rss_wave2_jobs j
 WHERE EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=j.id AND i.request_line->'body'->'reasoning'->>'effort'='low' AND i.request_line->'body'->>'max_output_tokens'='2400' AND i.request_line->'body'->>'model'='gpt-6.2-sol')
 ORDER BY j.created_at,j.id LIMIT 1;
 IF first_cap_job IS NULL THEN
  IF jsonb_array_length(p_lines) NOT BETWEEN 3 AND 5 THEN RAISE EXCEPTION 'wave_first_2400_canary_3_to_5'; END IF;
 ELSE
  IF rss_wave2_canary_gate_v2(first_cap_job,p_org) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'wave_first_2400_canary_not_verified'; END IF;
 END IF;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO existing FROM external_ai_budget_ledger WHERE grant_id=ga.id AND status<>'released';
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO initial FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released';
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO wave FROM external_ai_budget_ledger WHERE grant_id=ga.id AND ref LIKE 'rss_wave2:%' AND status<>'released';
 -- Fresh balance check counts all currently unsettled work AND all spend settled since verified snapshot (may double-count conservatively).
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO pending FROM external_ai_budget_ledger
 WHERE grant_id IN (ga.id,'openai_legacy_editorial_review_2026_12_27') AND (status='reserved' OR (status='settled' AND updated_at>=(ctl->>'verified_balance_at')::timestamptz));
 SELECT coalesce(sum(octet_length((i.request_line->'body')::text)+1024),0) INTO queued_tokens FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id WHERE j.status<>'ingested';
 IF queued_tokens+tokens>(ctl->>'available_batch_input_tokens')::bigint THEN RAISE EXCEPTION 'wave_model_queue_cap'; END IF;
 IF initial>5 OR amount+existing>least(185,ga.total_cap_usd,ga.legacy_cap_usd,ga.account_ceiling_usd,ga.daily_cap_usd,190-initial)
 OR wave+amount>least(120,(ctl->>'authorized_cap_usd')::numeric)
 OR pending+amount>(ctl->>'available_promo_credit_usd')::numeric THEN RAISE EXCEPTION 'wave_budget_cap'; END IF;
 INSERT INTO rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(p_job,p_lane,'reserved',p_org,'gpt-6.2-sol',amount);
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('rss_wave2:'||p_job,ga.id,'legacy',amount,'reserved');
 FOR l IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  s:=(l->'body'->>'input')::jsonb;
  INSERT INTO rss_wave2_items(job_id,lane,target_id,fingerprint,snapshot,request_line,custom_id)
  VALUES(p_job,p_lane,(s->>'id')::uuid,s->>'fingerprint',s,l,l->>'custom_id');
 END LOOP;
 RETURN amount;
END $$;

CREATE OR REPLACE FUNCTION public.rss_wave2_transition_v1(p_job uuid,p_org text,p_from text,p_to text,p_file text DEFAULT NULL,p_batch text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j rss_wave2_jobs; first_cap_job uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=p_job AND organization_id=p_org AND status=p_from FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Unknown SQL booleans must never authorize a state transition. IDs can
 -- only be attached at their exact phase; a conflicting or NULL provider ID
 -- must not advance the job or alter its held reservation.
 IF ((p_from='reserved' AND p_to='uploading' AND p_file IS NULL AND p_batch IS NULL AND j.input_file IS NULL AND j.batch_id IS NULL)
 OR (p_from='uploading' AND p_to='submitting' AND p_file ~ '^file-[A-Za-z0-9_-]+$' AND p_batch IS NULL AND j.input_file IS NULL AND j.batch_id IS NULL)
 OR (p_from='submitting' AND p_to='submitted' AND p_file IS NULL AND p_batch ~ '^batch_[A-Za-z0-9_-]+$' AND j.input_file ~ '^file-[A-Za-z0-9_-]+$' AND j.batch_id IS NULL)) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref='rss_wave2:'||p_job AND grant_id='openai_promo_editorial_review_2026_12_27' AND status='reserved' AND reserved_usd=j.reserved_usd) THEN RETURN false; END IF;
 IF p_to IN('uploading','submitting') THEN
  -- Recheck any scoped quarantine proof at each pre-POST boundary. The first
  -- 2400 canary itself is allowed to submit before its own results exist.
  SELECT jj.id INTO first_cap_job FROM rss_wave2_jobs jj
  WHERE EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=jj.id AND i.request_line->'body'->'reasoning'->>'effort'='low' AND i.request_line->'body'->>'max_output_tokens'='2400' AND i.request_line->'body'->>'model'='gpt-6.2-sol')
  ORDER BY jj.created_at,jj.id LIMIT 1;
  IF first_cap_job IS NULL OR (first_cap_job IS DISTINCT FROM p_job AND rss_wave2_canary_gate_v2(first_cap_job,p_org) IS DISTINCT FROM true) THEN RETURN false; END IF;
  IF rss_wave2_allowed_v1(p_org) IS DISTINCT FROM true
  OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND (i.request_line->'body'->'reasoning'->>'effort' IS DISTINCT FROM 'low' OR i.request_line->'body'->>'max_output_tokens' IS DISTINCT FROM '2400' OR i.request_line->'body'->>'model' IS DISTINCT FROM 'gpt-6.2-sol'))
  OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) THEN RETURN false; END IF;
 END IF;
 UPDATE rss_wave2_jobs SET status=p_to,input_file=coalesce(p_file,input_file),batch_id=coalesce(p_batch,batch_id),updated_at=now() WHERE id=p_job;
 RETURN true;
END $$;
