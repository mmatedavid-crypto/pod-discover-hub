-- Verified original expiry, not a credit extension or new purchase. Human OpenAI
-- Support case 24511156 (Dec28 22:09:06Z) corrected previous conservative midnight assumption.
-- Require exact independently recorded owner/support proof and owner-scoped organization,
-- controls OFF, and original exact grant CAS. Only the single grant expiry changes.
DO $support_expiry$
DECLARE n integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 IF NOT EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'organization_verified'='true' AND value->>'verified_organization_id'='org-XiCu9aHgxyjN0Ei1gW1Tdpt2' AND value->>'scope'='dec27_promo_review_v1' AND nullif(btrim(coalesce(value->>'organization_verification_ref','')),'') IS NOT NULL)
 OR NOT EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_review_controls' AND value->>'enabled'='false' AND value->>'scope'='dec28_rss_review_only_v1' AND value->>'organization_id'='org-XiCu9aHgxyjN0Ei1gW1Tdpt2'
  AND value->'support_expiry_correction_proof'=jsonb_build_object('scope','dec28_support_verified_promo_expiry','grant_id','openai_promo_editorial_review_2026_12_27','organization_id','org-XiCu9aHgxyjN0Ei1gW1Tdpt2','support_case_id','24511156','support_message_ref','gmail:1a2beb33f199382e','support_received_at_utc','2026-12-28T22:09:06Z','original_credit_usd',200,'old_expiry_utc','2026-12-30T00:00:00Z','verified_expiry_utc','2026-12-30T21:01:00Z','authorization_ref','Sentinel_3593896429648191a52c107d30db186d','cash_purchase_authorized',false))
 THEN RAISE EXCEPTION 'support_expiry_proof_or_disabled_control_missing'; END IF;
 UPDATE external_ai_budget_grants SET expires_at='2026-12-30 21:01:00+00'::timestamptz
 WHERE id='openai_promo_editorial_review_2026_12_27' AND provider='openai_promo_editorial_review' AND status='active' AND paused_reason IS NULL
 AND granted_by='owner_confirmed_expiring_promo_only' AND starts_at='2026-12-27 10:22:57.774457+00'::timestamptz AND created_at=starts_at AND updated_at=starts_at
 AND expires_at='2026-12-30 00:00:00+00'::timestamptz AND total_cap_usd=185 AND legacy_cap_usd=185 AND account_ceiling_usd=185 AND daily_cap_usd=185 AND pilot_cap_usd=0
 AND baseline->>'cutoff'='2026-12-30T00:00:00Z' AND baseline->'cash_purchase_authorized'='false'::jsonb AND baseline->'combined_cap_usd'='190'::jsonb AND baseline->'verified_promo_balance_usd'='199.98'::jsonb;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'support_expiry_exact_original_grant_cas_failed'; END IF;
END $support_expiry$;

-- If the recorded exact proof or verified organization is removed or mismatched,
-- fall back to the original conservative midnight cutoff. Existing callers and
-- 25h/24h15/50h admission gates retain their own windows, caps and controls.
CREATE OR REPLACE FUNCTION public.promo_editorial_expiry_v1()
RETURNS timestamptz LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT least(expires_at,CASE WHEN
  EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'organization_verified'='true' AND value->>'verified_organization_id'='org-XiCu9aHgxyjN0Ei1gW1Tdpt2' AND value->>'scope'='dec27_promo_review_v1' AND nullif(btrim(coalesce(value->>'organization_verification_ref','')),'') IS NOT NULL)
  AND EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_review_controls' AND value->>'scope'='dec28_rss_review_only_v1' AND value->>'organization_id'='org-XiCu9aHgxyjN0Ei1gW1Tdpt2'
    AND value->'support_expiry_correction_proof'=jsonb_build_object('scope','dec28_support_verified_promo_expiry','grant_id','openai_promo_editorial_review_2026_12_27','organization_id','org-XiCu9aHgxyjN0Ei1gW1Tdpt2','support_case_id','24511156','support_message_ref','gmail:1a2beb33f199382e','support_received_at_utc','2026-12-28T22:09:06Z','original_credit_usd',200,'old_expiry_utc','2026-12-30T00:00:00Z','verified_expiry_utc','2026-12-30T21:01:00Z','authorization_ref','Sentinel_3593896429648191a52c107d30db186d','cash_purchase_authorized',false))
  THEN '2026-12-30 21:01:00+00'::timestamptz ELSE '2026-12-30 00:00:00+00'::timestamptz END)
 FROM external_ai_budget_grants
 WHERE id='openai_promo_editorial_review_2026_12_27' AND provider='openai_promo_editorial_review' AND status='active' AND now()>=starts_at
$$;
