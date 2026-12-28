-- Explicit owner-approved Wave2 review-only timing extension; no credit/expiry or ledger changes.
-- The default 25-hour guard remains unless the exact existing grant/organization/expiry proof
-- is explicitly recorded. Existing promo_editorial_expiry_v1 hard-caps expiry at 2026-12-30 00:00 UTC.
-- 24h Batch completion + 15m safety cushion: strict actual cutoff 2026-12-28 23:45 UTC.
-- Other controls, all costs/queue checks and existing per-canary proof are unchanged.
CREATE OR REPLACE FUNCTION public.rss_wave2_allowed_v1(p_org text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT coalesce((promo_unified_account_ok_v1()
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
  AND value->>'available_promo_credit_usd' ~ '^[0-9]+(\.[0-9]+)?$' AND (value->>'available_promo_credit_usd')::numeric>0 AND (value->>'authorized_cap_usd')::numeric BETWEEN 0.01 AND 120
  AND (SELECT coalesce(sum(greatest(l.reserved_usd,coalesce(l.actual_usd,0))),0) FROM external_ai_budget_ledger l
       WHERE l.grant_id IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27')
       AND (l.status='reserved' OR (l.status='settled' AND l.updated_at>=(value->>'verified_balance_at')::timestamptz))) <= (value->>'available_promo_credit_usd')::numeric
  AND (SELECT coalesce(sum(greatest(l.reserved_usd,coalesce(l.actual_usd,0))),0) FROM external_ai_budget_ledger l
       WHERE l.grant_id='openai_promo_editorial_review_2026_12_27' AND l.ref LIKE 'rss_wave2:%' AND l.status<>'released') <= (value->>'authorized_cap_usd')::numeric
  AND (SELECT coalesce(sum(octet_length((i.request_line->'body')::text)+1024),0) FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id WHERE j.status<>'ingested') <= (value->>'available_batch_input_tokens')::bigint)
 AND NOT EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE actual_usd>reserved_usd)
 AND NOT EXISTS(SELECT 1 FROM promo_editorial_review_jobs WHERE last_error='account_over_reservation')
 AND NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE actual_cost_usd>reserved_cost_usd)),false)
$$;

