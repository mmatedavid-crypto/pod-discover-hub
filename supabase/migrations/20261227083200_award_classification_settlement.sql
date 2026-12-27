-- Durable settlement only; no provider call, no grant activation, no refund by assumption.
ALTER TABLE public.award_classification_review_jobs ADD COLUMN IF NOT EXISTS terminal_account jsonb;
ALTER TABLE public.award_classification_review_jobs ADD COLUMN IF NOT EXISTS settled_at timestamptz;
CREATE OR REPLACE FUNCTION public.settle_award_classification_review_v1(
 _ref text,_token uuid,_manifest_hash text,_price_hash text,_primary jsonb,_independent jsonb,_known numeric,_complete boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE j public.award_classification_review_jobs; l public.external_ai_budget_ledger; g public.external_ai_budget_grants;
  a jsonb; complete_verified boolean; expected numeric; over_cap boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM award_classification_review_jobs WHERE ref=_ref AND token=_token FOR UPDATE;
 IF NOT FOUND OR j.manifest_hash IS DISTINCT FROM _manifest_hash OR j.primary_batch IS NULL OR j.independent_batch IS NULL
 OR j.primary_state NOT IN('submitted','terminal') OR j.independent_state NOT IN('submitted','terminal')
 OR j.settled_at IS NOT NULL OR _known IS NULL OR _known<0 OR _complete IS NULL THEN RAISE EXCEPTION 'classification_not_settleable'; END IF;
 SELECT * INTO l FROM external_ai_budget_ledger WHERE ref=j.ref AND grant_id=j.grant_id FOR UPDATE;
 IF NOT FOUND OR l.status<>'reserved' THEN RAISE EXCEPTION 'classification_ledger_not_reserved'; END IF;
 SELECT * INTO g FROM external_ai_budget_grants WHERE id=j.grant_id FOR UPDATE;
 IF _primary->>'batch_id' IS DISTINCT FROM j.primary_batch OR _independent->>'batch_id' IS DISTINCT FROM j.independent_batch
 OR _primary->>'pass' IS DISTINCT FROM 'primary' OR _independent->>'pass' IS DISTINCT FROM 'independent' THEN RAISE EXCEPTION 'classification_wrong_remote_batch'; END IF;
 FOR a IN SELECT _primary UNION ALL SELECT _independent LOOP
   IF coalesce(a->>'status','') NOT IN('completed','failed','expired','cancelled') OR a->>'expected' IS DISTINCT FROM j.packet_count::text
   OR coalesce(a->>'accounted','') !~ '^[0-9]+$' OR (a->>'accounted')::numeric>j.packet_count
   OR coalesce(a->>'known_usd','') !~ '^[0-9]+(\.[0-9]+)?$'
   OR coalesce(a->>'output_sha256','') !~ '^[0-9a-f]{64}$' OR coalesce(a->>'error_sha256','') !~ '^[0-9a-f]{64}$'
   THEN RAISE EXCEPTION 'classification_terminal_evidence_invalid'; END IF;
 END LOOP;
 expected:=( (_primary->>'known_usd')::numeric+(_independent->>'known_usd')::numeric);
 IF _known<expected OR _known-expected>0.000000002 OR _known<coalesce(l.actual_usd,0) THEN RAISE EXCEPTION 'classification_usage_inconsistent'; END IF;
 complete_verified:=coalesce(_complete AND g.baseline->>'pricing_sha256' IS NOT DISTINCT FROM _price_hash
   AND _primary->>'complete'='true' AND _independent->>'complete'='true'
   AND _primary->>'price_verified'='true' AND _independent->>'price_verified'='true'
   AND (_primary->>'accounted')::int=j.packet_count AND (_independent->>'accounted')::int=j.packet_count,false);
 -- No positive amount may be recorded using an unregistered/unknown price schedule.
 IF _known>0 AND (g.baseline->>'pricing_sha256' IS DISTINCT FROM _price_hash)
 THEN RAISE EXCEPTION 'classification_price_schedule_unverified'; END IF;
 over_cap:=_known>l.reserved_usd;
 UPDATE award_classification_review_jobs SET primary_state='terminal',independent_state='terminal',
   terminal_account=jsonb_build_object('primary',_primary,'independent',_independent,'price_sha256',_price_hash,
   'known_usd',_known,'complete',complete_verified,'over_reserve',over_cap),
   settled_at=CASE WHEN complete_verified THEN now() END,updated_at=now() WHERE ref=j.ref;
 UPDATE external_ai_budget_ledger SET actual_usd=_known,
   reserved_usd=CASE WHEN complete_verified THEN _known ELSE greatest(reserved_usd,_known) END,
   status=CASE WHEN complete_verified THEN 'settled' ELSE 'reserved' END,updated_at=now() WHERE ref=j.ref;
 IF over_cap THEN UPDATE external_ai_budget_grants SET status='paused',paused_reason='classification_actual_exceeds_reserve',updated_at=now() WHERE id=j.grant_id; END IF;
 RETURN jsonb_build_object('ref',j.ref,'complete',complete_verified,'actual_verified_floor_usd',_known,
 'committed_usd',CASE WHEN complete_verified THEN _known ELSE greatest(l.reserved_usd,_known) END,'over_reserve',over_cap);
END $$;
REVOKE ALL ON FUNCTION public.settle_award_classification_review_v1(text,uuid,text,text,jsonb,jsonb,numeric,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_award_classification_review_v1(text,uuid,text,text,jsonb,jsonb,numeric,boolean) TO service_role;
