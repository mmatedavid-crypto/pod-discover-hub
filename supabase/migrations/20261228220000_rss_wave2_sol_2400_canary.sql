-- 800-token low-effort production canary returned 3 proposals + 2 incomplete.
-- A fresh 2400-token cap gives room for reasoning and bounded structured output.
-- Same account lock, rates, source gates, hard cap and 25-hour expiry cushion.
-- No settings or historical jobs changed. Old 800/none jobs can settle, never replay/post.
CREATE OR REPLACE FUNCTION public.rss_wave2_reserve_v1(p_job uuid,p_lane text,p_org text,p_lines jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE l jsonb; b jsonb; s jsonb; v_id uuid; amount numeric:=0; ga external_ai_budget_grants; ctl jsonb;
 existing numeric; wave numeric; initial numeric; pending numeric; tokens bigint:=0; queued_tokens bigint; first_cap_job uuid; first_cap_count integer; seen_ids uuid[]:=ARRAY[]::uuid[];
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
 -- until every first-canary row has a genuine complete, schema-checked result.
 SELECT j.id INTO first_cap_job FROM rss_wave2_jobs j
 WHERE EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=j.id AND i.request_line->'body'->'reasoning'->>'effort'='low' AND i.request_line->'body'->>'max_output_tokens'='2400' AND i.request_line->'body'->>'model'='gpt-6.2-sol')
 ORDER BY j.created_at,j.id LIMIT 1;
 IF first_cap_job IS NULL THEN
  IF jsonb_array_length(p_lines) NOT BETWEEN 3 AND 5 THEN RAISE EXCEPTION 'wave_first_2400_canary_3_to_5'; END IF;
 ELSE
  SELECT count(*) INTO first_cap_count FROM rss_wave2_items WHERE job_id=first_cap_job;
  IF first_cap_count NOT BETWEEN 3 AND 5
    OR NOT EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE id=first_cap_job AND status='ingested' AND actual_usd IS NOT NULL AND actual_usd<=reserved_usd)
    OR EXISTS(SELECT 1 FROM rss_wave2_items WHERE job_id=first_cap_job AND (
      request_line->'body'->'reasoning'->>'effort' IS DISTINCT FROM 'low'
      OR request_line->'body'->>'max_output_tokens' IS DISTINCT FROM '2400' OR request_line->'body'->>'model' IS DISTINCT FROM 'gpt-6.2-sol'
      OR status NOT IN('proposed','no_change','insufficient_source') OR actual_usd IS NULL OR actual_usd<0 OR actual_usd::text IN('NaN','Infinity','-Infinity')))
    OR NOT EXISTS(SELECT 1 FROM rss_wave2_jobs j JOIN external_ai_budget_ledger l ON l.ref='rss_wave2:'||j.id WHERE j.id=first_cap_job AND l.grant_id=ga.id AND l.status='settled' AND l.actual_usd=j.actual_usd AND l.reserved_usd=j.actual_usd)
    OR NOT EXISTS(SELECT 1 FROM rss_wave2_items WHERE job_id=first_cap_job AND status IN('proposed','no_change'))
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
DECLARE j rss_wave2_jobs;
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
  IF rss_wave2_allowed_v1(p_org) IS DISTINCT FROM true
  OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND (i.request_line->'body'->'reasoning'->>'effort' IS DISTINCT FROM 'low' OR i.request_line->'body'->>'max_output_tokens' IS DISTINCT FROM '2400' OR i.request_line->'body'->>'model' IS DISTINCT FROM 'gpt-6.2-sol'))
  OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) THEN RETURN false; END IF;
 END IF;
 UPDATE rss_wave2_jobs SET status=p_to,input_file=coalesce(p_file,input_file),batch_id=coalesce(p_batch,batch_id),updated_at=now() WHERE id=p_job;
 RETURN true;
END $$;
