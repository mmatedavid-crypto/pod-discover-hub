-- Wave2 only: owner approved extra 65 credit-only, exact 215 cumulative conservative cap.
-- Existing global/other lane functions and old proof remain unchanged. No row changes.
-- Grant cap CAS and actual fresh billing/canary proof must be separately verified before activation.
CREATE OR REPLACE FUNCTION public.rss_wave2_allowed_v1(p_org text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT coalesce(((promo_unified_account_ok_v1() OR (
 EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_review_controls' AND value->'authorized_cap_usd'='215'::jsonb AND jsonb_typeof(value->'additional_text_credit_proof')='object'
    AND value->'additional_text_credit_proof'->>'scope'='dec29_wave2_extra_65_credit_only'
    AND value->'additional_text_credit_proof'->>'grant_id'='openai_promo_editorial_review_2026_12_27'
    AND value->'additional_text_credit_proof'->>'organization_id'=p_org
    AND value->'additional_text_credit_proof'->>'authorization_ref'='Sentinel_c7b456bb59c48191a9b26faf41f847aa'
    AND value->'additional_text_credit_proof'->'previous_text_cap_usd'='150'::jsonb
    AND value->'additional_text_credit_proof'->'new_text_cap_usd'='215'::jsonb
    AND value->'additional_text_credit_proof'->'max_additional_credit_usd'='65'::jsonb
    AND value->'additional_text_credit_proof'->'credit_only'='true'::jsonb
    AND value->'additional_text_credit_proof'->'cash_purchase_authorized'='false'::jsonb
    AND value->'additional_text_credit_proof'->'auto_reload_off'='true'::jsonb
    AND NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND NOT (grant_id='openai_promo_editorial_review_2026_12_27' AND ref LIKE 'rss_wave2:%'))
    AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND ref NOT LIKE 'rss_wave2:%' AND status<>'released'),0)<=2.47959134
    AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released'),0)<=0.01272924)
 AND NOT EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE provider LIKE 'openai%' AND NOT ((id='openai_legacy_editorial_review_2026_12_27' AND provider='openai_legacy_editorial_review') OR (id='openai_promo_editorial_review_2026_12_27' AND provider='openai_promo_editorial_review')) AND status='active' AND now() BETWEEN starts_at AND expires_at)
 AND NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND grant_id NOT IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27'))
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released'),0)<=5
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND status<>'released'),0)<=220
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27') AND status<>'released'),0)<=225
 AND NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND NOT (grant_id='openai_promo_editorial_review_2026_12_27' AND ref LIKE 'rss_wave2:%'))
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND ref NOT LIKE 'rss_wave2:%' AND status<>'released'),0)<=2.47959134
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released'),0)<=0.01272924
 ))
 AND (now()+interval '25 hours'<promo_editorial_expiry_v1()
   OR (now()+interval '24 hours 15 minutes'<promo_editorial_expiry_v1()
     AND EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_review_controls'
       AND jsonb_typeof(value->'deadline_extension_proof')='object'
       AND value->'deadline_extension_proof'->>'scope'='dec28_wave2_24h15_credit_only'
       AND value->'deadline_extension_proof'->>'grant_id'='openai_promo_editorial_review_2026_12_27'
       AND value->'deadline_extension_proof'->>'organization_id'=p_org
       AND value->'deadline_extension_proof'->>'expires_at_utc'=to_char(promo_editorial_expiry_v1() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
       AND value->'deadline_extension_proof'->'completion_window_hours'='24'::jsonb
       AND value->'deadline_extension_proof'->'buffer_minutes'='15'::jsonb
       AND nullif(btrim(coalesce(value->'deadline_extension_proof'->>'authorization_ref','')),'') IS NOT NULL)))
 AND EXISTS(SELECT 1 FROM app_settings WHERE key='background_jobs' AND value->>'enabled'='true' AND coalesce(value->>'incident_mode','false')='false')
 AND EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'organization_verified'='true' AND nullif(btrim(coalesce(value->>'organization_verification_ref','')),'') IS NOT NULL AND value->>'verified_organization_id'=p_org AND value->>'scope'='dec27_promo_review_v1')
 AND EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_review_controls' AND value->>'enabled'='true' AND value->>'scope'='dec28_rss_review_only_v1'
  AND value->>'organization_id'=p_org AND p_org ~ '^org-[A-Za-z0-9]+$'
  AND nullif(btrim(coalesce(value->>'authorization_ref','')),'') IS NOT NULL
  AND nullif(btrim(coalesce(value->>'balance_ref','')),'') IS NOT NULL
  AND nullif(btrim(coalesce(value->>'rate_ref','')),'') IS NOT NULL
  AND value->>'model'='gpt-6.2-sol'
  AND value->>'batch_input_usd_per_m'='1' AND value->>'batch_output_usd_per_m'='5'
  AND (value->>'verified_balance_at')::timestamptz BETWEEN now()-interval '2 hours' AND now()
  AND (value->>'model_queue_verified_at')::timestamptz BETWEEN now()-interval '2 hours' AND now()
  AND (value->>'available_batch_input_tokens')::bigint BETWEEN 10000 AND 1000000000
  AND value->>'available_promo_credit_usd' ~ '^[0-9]+(\.[0-9]+)?$' AND (value->>'available_promo_credit_usd')::numeric>0 AND (value->>'authorized_cap_usd')::numeric BETWEEN 0.01 AND 215
  AND ((value->>'authorized_cap_usd')::numeric<=150 OR (value->'authorized_cap_usd'='215'::jsonb AND jsonb_typeof(value->'additional_text_credit_proof')='object'
    AND value->'additional_text_credit_proof'->>'scope'='dec29_wave2_extra_65_credit_only'
    AND value->'additional_text_credit_proof'->>'grant_id'='openai_promo_editorial_review_2026_12_27'
    AND value->'additional_text_credit_proof'->>'organization_id'=p_org
    AND value->'additional_text_credit_proof'->>'authorization_ref'='Sentinel_c7b456bb59c48191a9b26faf41f847aa'
    AND value->'additional_text_credit_proof'->'previous_text_cap_usd'='150'::jsonb
    AND value->'additional_text_credit_proof'->'new_text_cap_usd'='215'::jsonb
    AND value->'additional_text_credit_proof'->'max_additional_credit_usd'='65'::jsonb
    AND value->'additional_text_credit_proof'->'credit_only'='true'::jsonb
    AND value->'additional_text_credit_proof'->'cash_purchase_authorized'='false'::jsonb
    AND value->'additional_text_credit_proof'->'auto_reload_off'='true'::jsonb
    AND NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND NOT (grant_id='openai_promo_editorial_review_2026_12_27' AND ref LIKE 'rss_wave2:%'))
    AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND ref NOT LIKE 'rss_wave2:%' AND status<>'released'),0)<=2.47959134
    AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released'),0)<=0.01272924))
  AND ((value->>'authorized_cap_usd')::numeric<=120 OR (
    jsonb_typeof(value->'credit_reallocation_proof')='object'
    AND value->'credit_reallocation_proof'->>'scope'='dec29_wave2_audio_to_text_credit_only'
    AND value->'credit_reallocation_proof'->>'grant_id'='openai_promo_editorial_review_2026_12_27'
    AND value->'credit_reallocation_proof'->>'organization_id'=p_org
    AND value->'credit_reallocation_proof'->'previous_text_cap_usd'='120'::jsonb
    AND value->'credit_reallocation_proof'->'new_text_cap_usd'='150'::jsonb
    AND value->'credit_reallocation_proof'->'audio_remaining_cap_usd'='0'::jsonb
    AND value->'credit_reallocation_proof'->'credit_only'='true'::jsonb
    AND nullif(btrim(coalesce(value->'credit_reallocation_proof'->>'authorization_ref','')),'') IS NOT NULL
    AND value->'credit_reallocation_proof'->>'authorization_ref'=value->>'authorization_ref'
  ))
  AND (SELECT coalesce(sum(greatest(l.reserved_usd,coalesce(l.actual_usd,0))),0) FROM external_ai_budget_ledger l
       WHERE l.grant_id IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27')
       AND (l.status='reserved' OR (l.status='settled' AND l.updated_at>=(value->>'verified_balance_at')::timestamptz))) <= (value->>'available_promo_credit_usd')::numeric
  AND (SELECT coalesce(sum(greatest(l.reserved_usd,coalesce(l.actual_usd,0))),0) FROM external_ai_budget_ledger l
       WHERE l.grant_id='openai_promo_editorial_review_2026_12_27' AND l.ref LIKE 'rss_wave2:%' AND l.status<>'released') <= (value->>'authorized_cap_usd')::numeric
  AND (SELECT coalesce(sum(octet_length((i.request_line->'body')::text)+1024),0) FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id WHERE j.status<>'ingested') <= (value->>'available_batch_input_tokens')::bigint)
 AND NOT EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE actual_usd>reserved_usd)
 AND NOT EXISTS(SELECT 1 FROM promo_editorial_review_jobs WHERE last_error='account_over_reservation')
 AND NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE actual_cost_usd>reserved_cost_usd)),false)
$function$
;
CREATE OR REPLACE FUNCTION public.rss_wave2_reserve_v1(p_job uuid, p_lane text, p_org text, p_lines jsonb)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 IF initial>5 OR amount+existing>least(CASE WHEN ctl->'authorized_cap_usd'='215'::jsonb THEN 220 ELSE 185 END,ga.total_cap_usd,ga.legacy_cap_usd,ga.account_ceiling_usd,ga.daily_cap_usd,CASE WHEN ctl->'authorized_cap_usd'='215'::jsonb THEN 225 ELSE 190 END-initial)
 OR wave+amount>least(CASE WHEN ctl->'authorized_cap_usd'='215'::jsonb THEN 215 ELSE 150 END,(ctl->>'authorized_cap_usd')::numeric)
 OR pending+amount>(ctl->>'available_promo_credit_usd')::numeric THEN RAISE EXCEPTION 'wave_budget_cap'; END IF;
 INSERT INTO rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(p_job,p_lane,'reserved',p_org,'gpt-6.2-sol',amount);
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('rss_wave2:'||p_job,ga.id,'legacy',amount,'reserved');
 FOR l IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  s:=(l->'body'->>'input')::jsonb;
  INSERT INTO rss_wave2_items(job_id,lane,target_id,fingerprint,snapshot,request_line,custom_id)
  VALUES(p_job,p_lane,(s->>'id')::uuid,s->>'fingerprint',s,l,l->>'custom_id');
 END LOOP;
 RETURN amount;
END $function$
;
