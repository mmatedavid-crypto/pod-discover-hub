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
REVOKE ALL ON FUNCTION public.wave2_reconcile_zero_cost_exact_v2(jsonb,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT EXECUTE ON FUNCTION public.wave2_reconcile_zero_cost_exact_v2(jsonb,jsonb,boolean) TO service_role;
