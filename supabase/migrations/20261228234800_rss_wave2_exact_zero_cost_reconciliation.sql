-- One evidence-confirmed historical zero-charge batch only. Not a generic
-- missing-usage refund. No automatic execution, retries, public apply or cap changes.
CREATE TABLE public.rss_wave2_zero_cost_reconciliation_log (
 job_id uuid PRIMARY KEY REFERENCES public.rss_wave2_jobs(id),
 proof jsonb NOT NULL,
 original_job jsonb NOT NULL,
 original_ledger jsonb NOT NULL,
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 corrected_usd numeric NOT NULL CHECK(corrected_usd=0),
 corrected_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rss_wave2_zero_cost_reconciliation_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rss_wave2_zero_cost_reconciliation_log FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.rss_wave2_zero_cost_reconciliation_log TO service_role;

CREATE FUNCTION public.rss_wave2_reconcile_confirmed_zero_cost_v1(p_job uuid,p_proof jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j rss_wave2_jobs; l external_ai_budget_ledger; a rss_wave2_zero_cost_reconciliation_log; n integer; manifest_sha text; original_cost constant numeric:=1.045673;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 -- Exact Support-confirmed batch; this function cannot silently generalize to
 -- other batches, projects, time-window aggregates or unknown token usage.
 IF p_job IS DISTINCT FROM 'b25e8d99-4686-4dbb-899b-58572ca2bce3'::uuid OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object'
 OR p_proof->>'scope' IS DISTINCT FROM 'dec28_wave2_confirmed_zero_cost_v1'
 OR p_proof->>'job_id' IS DISTINCT FROM p_job::text OR p_proof->>'batch_id' IS DISTINCT FROM 'batch_6b32c147a4088190b095cce44cf9ca24'
 OR p_proof->>'organization_id' IS DISTINCT FROM 'org-XiCu9aHgxyjN0Ei1gW1Tdpt2'
 OR p_proof->>'support_case_id' IS DISTINCT FROM '24511156' OR p_proof->>'support_message_ref' IS DISTINCT FROM 'gmail:1a2beb33f199382e'
 OR p_proof->>'support_received_at_utc' IS DISTINCT FROM '2026-12-28T22:09:06Z'
 OR p_proof->'total_count' IS DISTINCT FROM '99'::jsonb OR p_proof->'failed_count' IS DISTINCT FROM '99'::jsonb OR p_proof->'completed_count' IS DISTINCT FROM '0'::jsonb
 OR p_proof->'observed_lines' IS DISTINCT FROM '99'::jsonb OR p_proof->'missing_lines' IS DISTINCT FROM '0'::jsonb OR p_proof->'unsupported_value_count' IS DISTINCT FROM '99'::jsonb
 OR p_proof->'input_tokens' IS DISTINCT FROM '0'::jsonb OR p_proof->'output_tokens' IS DISTINCT FROM '0'::jsonb OR p_proof->'reasoning_tokens' IS DISTINCT FROM '0'::jsonb
 OR p_proof->'actual_usd' IS DISTINCT FROM '0'::jsonb OR p_proof->'old_accounted_usd' IS DISTINCT FROM to_jsonb(original_cost)
 OR nullif(btrim(coalesce(p_proof->>'provider_diagnostic_ref','')),'') IS NULL OR nullif(btrim(coalesce(p_proof->>'owner_authorization_ref','')),'') IS NULL
 THEN RAISE EXCEPTION 'confirmed_zero_cost_exact_proof_required'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_proof))<>21 OR length(p_proof->>'provider_diagnostic_ref')>200 OR length(p_proof->>'owner_authorization_ref')>200 THEN RAISE EXCEPTION 'confirmed_zero_cost_exact_proof_required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'organization_verified'='true' AND value->>'verified_organization_id'='org-XiCu9aHgxyjN0Ei1gW1Tdpt2' AND value->>'scope'='dec27_promo_review_v1')
 OR NOT EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_review_controls' AND value->>'enabled'='false' AND value->>'organization_id'='org-XiCu9aHgxyjN0Ei1gW1Tdpt2' AND value->>'scope'='dec28_rss_review_only_v1')
 THEN RAISE EXCEPTION 'confirmed_zero_cost_requires_disabled_same_org'; END IF;
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status IS DISTINCT FROM 'ingested' OR j.organization_id IS DISTINCT FROM 'org-XiCu9aHgxyjN0Ei1gW1Tdpt2' OR j.batch_id IS DISTINCT FROM 'batch_6b32c147a4088190b095cce44cf9ca24' OR j.model IS DISTINCT FROM 'gpt-6.2-sol' OR j.reserved_usd IS DISTINCT FROM original_cost THEN RAISE EXCEPTION 'confirmed_zero_cost_job_mismatch'; END IF;
 SELECT * INTO l FROM external_ai_budget_ledger WHERE ref='rss_wave2:'||p_job AND grant_id='openai_promo_editorial_review_2026_12_27' AND lane='legacy' AND status='settled' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'confirmed_zero_cost_ledger_mismatch'; END IF;
 SELECT count(*),encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'custom_id',custom_id,'status',status,'actual_usd',actual_usd,'result_is_null',result IS NULL,'effort',request_line->'body'->'reasoning'->>'effort','max_output_tokens',request_line->'body'->>'max_output_tokens','model',request_line->'body'->>'model') ORDER BY target_id)::text,'UTF8')),'hex')
 INTO n,manifest_sha FROM rss_wave2_items WHERE job_id=p_job;
 IF n<>99 OR manifest_sha IS NULL OR p_proof->>'manifest_sha256' IS DISTINCT FROM manifest_sha OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND (i.status IS DISTINCT FROM 'provider_error' OR i.result IS NOT NULL OR i.actual_usd IS NOT NULL OR i.request_line->'body'->'reasoning'->>'effort' IS DISTINCT FROM 'none' OR i.request_line->'body'->>'max_output_tokens' IS DISTINCT FROM '800' OR i.request_line->'body'->>'model' IS DISTINCT FROM 'gpt-6.2-sol'))
 THEN RAISE EXCEPTION 'confirmed_zero_cost_manifest_mismatch'; END IF;
 SELECT * INTO a FROM rss_wave2_zero_cost_reconciliation_log WHERE job_id=p_job;
 IF FOUND THEN
  IF a.proof IS DISTINCT FROM p_proof OR a.manifest_sha256 IS DISTINCT FROM manifest_sha OR j.actual_usd IS DISTINCT FROM 0 OR l.actual_usd IS DISTINCT FROM 0 OR l.reserved_usd IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'confirmed_zero_cost_replay_mismatch'; END IF;
  RETURN jsonb_build_object('already_reconciled',true,'corrected_usd',0,'released_conservative_estimate_usd',original_cost,'affected_failed_rows',99);
 END IF;
 IF j.actual_usd IS DISTINCT FROM original_cost OR j.updated_at IS DISTINCT FROM '2026-12-28 20:34:57.456818+00'::timestamptz OR l.actual_usd IS DISTINCT FROM original_cost OR l.reserved_usd IS DISTINCT FROM original_cost OR l.updated_at IS DISTINCT FROM j.updated_at THEN RAISE EXCEPTION 'confirmed_zero_cost_exact_old_cas_failed'; END IF;
 -- Preserve the original settled estimate and exact manifest proof. Items stay
 -- immutable provider_error with NULL individual usage/result; zero is backed by
 -- independently verified aggregate billing proof, not fabricated per-row usage.
 INSERT INTO rss_wave2_zero_cost_reconciliation_log(job_id,proof,original_job,original_ledger,manifest_sha256,corrected_usd) VALUES(p_job,p_proof,to_jsonb(j),to_jsonb(l),manifest_sha,0);
 UPDATE rss_wave2_jobs SET actual_usd=0,updated_at=now() WHERE id=p_job;
 UPDATE external_ai_budget_ledger SET actual_usd=0,reserved_usd=0,updated_at=now() WHERE ref=l.ref;
 RETURN jsonb_build_object('already_reconciled',false,'corrected_usd',0,'released_conservative_estimate_usd',original_cost,'affected_failed_rows',99);
END $$;
REVOKE ALL ON FUNCTION public.rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb) TO service_role;
