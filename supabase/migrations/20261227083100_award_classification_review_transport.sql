-- An isolated, disabled-by-default review-only lane. Never creates/extends a grant.
-- Requires explicit operator-created scope after checking actual OpenAI promotion expiry/balance.
CREATE TABLE IF NOT EXISTS public.award_classification_review_jobs (
  ref text PRIMARY KEY, manifest_hash text NOT NULL, candidate_count integer NOT NULL CHECK(candidate_count BETWEEN 1 AND 1779),
  packet_count integer NOT NULL CHECK(packet_count BETWEEN 1 AND 1779), token uuid NOT NULL UNIQUE,
  grant_id text NOT NULL REFERENCES public.external_ai_budget_grants(id),
  primary_hash text NOT NULL, independent_hash text NOT NULL, candidate_ids uuid[] NOT NULL,
  primary_state text NOT NULL DEFAULT 'reserved' CHECK(primary_state IN('reserved','submitting','submitted','terminal')),
  independent_state text NOT NULL DEFAULT 'reserved' CHECK(independent_state IN('reserved','submitting','submitted','terminal')),
  primary_batch text UNIQUE, independent_batch text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.award_classification_review_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.award_classification_review_jobs FROM PUBLIC,anon,authenticated;
-- Reserve both passes atomically. No reuse of an old ref, no competing provider grant.
CREATE OR REPLACE FUNCTION public.reserve_award_classification_review_v1(
 _ref text,_manifest_hash text,_primary_hash text,_independent_hash text,_count integer,_packets integer,_amount numeric,_token uuid,_ids uuid[],_price_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE g public.external_ai_budget_grants; total numeric; daily numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 IF _ref IS NULL OR _manifest_hash IS NULL OR _primary_hash IS NULL OR _independent_hash IS NULL OR _count IS NULL OR _packets IS NULL OR _ids IS NULL OR _ref !~ '^legacy_classification_review:[0-9a-f]{40}$' OR _manifest_hash !~ '^[0-9a-f]{64}$' OR
 _primary_hash !~ '^[0-9a-f]{64}$' OR _independent_hash !~ '^[0-9a-f]{64}$' OR
 _primary_hash=_independent_hash OR _count NOT BETWEEN 1 AND 1779 OR _packets NOT BETWEEN 1 AND _count OR
 _amount IS NULL OR _amount<=0 OR _token IS NULL THEN RAISE EXCEPTION 'invalid_classification_manifest'; END IF;
 SELECT * INTO g FROM external_ai_budget_grants WHERE id='openai_legacy_classification_review_2026_12_27'
 AND provider='openai_legacy_classification_review' AND status='active'
 AND now()>=starts_at AND now()+interval '48 hours'<expires_at FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'no_verified_classification_grant'; END IF;
 IF g.baseline->>'scope' IS DISTINCT FROM '1779_legacy_person_pairs_review_only'
 OR g.baseline->>'balance_verified' IS DISTINCT FROM 'true'
 OR g.baseline->>'promotional_credit_verified' IS DISTINCT FROM 'true'
 OR coalesce(g.baseline->>'pricing_sha256','') !~ '^[0-9a-f]{64} RAISE EXCEPTION 'classification_grant_not_verified'; END IF;
 IF EXISTS(SELECT 1 FROM external_ai_budget_grants x WHERE x.id<>g.id AND x.status='active' AND now()<x.expires_at)
 OR EXISTS(SELECT 1 FROM external_ai_budget_ledger x WHERE x.grant_id<>g.id AND x.status='reserved')
 THEN RAISE EXCEPTION 'other_grant_or_unresolved_reservation'; END IF;
 IF cardinality(_ids)<>_count OR (SELECT count(DISTINCT id) FROM unnest(_ids) id)<>_count
 OR (SELECT count(*) FROM person_episode_mentions m JOIN people p ON p.id=m.person_id
      WHERE m.id=ANY(_ids) AND p.is_public IS TRUE AND m.relevance_status='accepted' AND m.source='ai_summary'
      AND m.validation_source IN ('ai','person_openai_batch_v1','person_openai_escalation_v1')
      AND NOT(coalesce(p.manually_seeded,false) OR coalesce(p.manual_approved,false)
      OR coalesce(p.identity_ambiguous,false) OR coalesce(p.needs_human_review_identity,false)
      OR coalesce(p.ai_review_status,'') IN ('needs_human_review','duplicate_candidate')))
      <>_count THEN RAISE EXCEPTION 'classification_scope_changed_or_protected'; END IF;
 IF EXISTS(SELECT 1 FROM award_classification_review_jobs j) THEN RAISE EXCEPTION 'one_manifest_only'; END IF;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0),
 coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))) FILTER (WHERE created_at>=date_trunc('day',now())),0)
 INTO total,daily FROM external_ai_budget_ledger WHERE grant_id=g.id AND status<>'released';
 IF total+_amount>least(g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd) OR daily+_amount>g.daily_cap_usd
 THEN RAISE EXCEPTION 'classification_budget_exhausted'; END IF;
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES(_ref,g.id,'legacy',_amount,'reserved');
 INSERT INTO award_classification_review_jobs(ref,manifest_hash,primary_hash,independent_hash,candidate_count,packet_count,grant_id,token,candidate_ids)
 VALUES(_ref,_manifest_hash,_primary_hash,_independent_hash,_count,_packets,g.id,_token,_ids);
 RETURN jsonb_build_object('grant_id',g.id,'ref',_ref,'reserved_usd',_amount,'review_only',true);
END $$;
-- One transition immediately before each external POST. If network outcome is uncertain, it stays submitting.
-- A submitting job must NOT be retried; locate remote batch by metadata/ref/hash, then save its ID.
CREATE OR REPLACE FUNCTION public.mark_award_classification_submit_v1(_ref text,_token uuid,_pass text,_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE j public.award_classification_review_jobs; g public.external_ai_budget_grants;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM award_classification_review_jobs WHERE ref=_ref AND token=_token FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'classification_job_missing'; END IF;
 SELECT * INTO g FROM external_ai_budget_grants WHERE id=j.grant_id AND status='active' AND now()+interval '48 hours'<expires_at;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref=_ref AND grant_id=j.grant_id AND status='reserved')
 OR EXISTS(SELECT 1 FROM external_ai_budget_grants x WHERE x.id<>j.grant_id AND x.status='active' AND now()<x.expires_at)
 OR EXISTS(SELECT 1 FROM external_ai_budget_ledger x WHERE x.grant_id<>j.grant_id AND x.status='reserved')
 THEN RAISE EXCEPTION 'classification_submission_denied'; END IF;
 IF _pass='primary' AND _hash=j.primary_hash AND j.primary_state='reserved' THEN
 UPDATE award_classification_review_jobs SET primary_state='submitting',updated_at=now() WHERE ref=_ref;
 ELSIF _pass='independent' AND _hash=j.independent_hash AND j.independent_state='reserved' AND j.primary_state IN('submitted','terminal') THEN
 UPDATE award_classification_review_jobs SET independent_state='submitting',updated_at=now() WHERE ref=_ref;
 ELSE RAISE EXCEPTION 'classification_duplicate_or_wrong_pass'; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.record_award_classification_batch_v1(_ref text,_token uuid,_pass text,_batch text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF _batch IS NULL OR _batch !~ '^batch_[a-zA-Z0-9_-]+$' THEN RAISE EXCEPTION 'bad_batch_id'; END IF;
 IF _pass='primary' THEN
 UPDATE award_classification_review_jobs SET primary_batch=_batch,primary_state='submitted',updated_at=now()
 WHERE ref=_ref AND token=_token AND primary_state='submitting' AND primary_batch IS NULL;
 ELSIF _pass='independent' THEN
 UPDATE award_classification_review_jobs SET independent_batch=_batch,independent_state='submitted',updated_at=now()
 WHERE ref=_ref AND token=_token AND independent_state='submitting' AND independent_batch IS NULL;
 ELSE RAISE EXCEPTION 'bad_pass'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'batch_state_changed'; END IF; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_award_classification_review_v1(text,text,text,text,integer,integer,numeric,uuid,uuid[],text),
 public.mark_award_classification_submit_v1(text,uuid,text,text),public.record_award_classification_batch_v1(text,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_award_classification_review_v1(text,text,text,text,integer,integer,numeric,uuid,uuid[],text),
 public.mark_award_classification_submit_v1(text,uuid,text,text),public.record_award_classification_batch_v1(text,uuid,text,text) TO service_role;
-- Intentionally no settle RPC until remote cost and terminal output are validated. Keep full amount reserved.
 THEN RAISE EXCEPTION 'classification_grant_not_verified'; END IF;
 IF EXISTS(SELECT 1 FROM external_ai_budget_grants x WHERE x.id<>g.id AND x.status='active' AND now()<x.expires_at)
 OR EXISTS(SELECT 1 FROM external_ai_budget_ledger x WHERE x.grant_id<>g.id AND x.status='reserved')
 THEN RAISE EXCEPTION 'other_grant_or_unresolved_reservation'; END IF;
 IF cardinality(_ids)<>_count OR (SELECT count(DISTINCT id) FROM unnest(_ids) id)<>_count
 OR (SELECT count(*) FROM person_episode_mentions m JOIN people p ON p.id=m.person_id
      WHERE m.id=ANY(_ids) AND p.is_public IS TRUE AND m.relevance_status='accepted' AND m.source='ai_summary'
      AND m.validation_source IN ('ai','person_openai_batch_v1','person_openai_escalation_v1')
      AND NOT(coalesce(p.manually_seeded,false) OR coalesce(p.manual_approved,false)
      OR coalesce(p.identity_ambiguous,false) OR coalesce(p.needs_human_review_identity,false)
      OR coalesce(p.ai_review_status,'') IN ('needs_human_review','duplicate_candidate')))
      <>_count THEN RAISE EXCEPTION 'classification_scope_changed_or_protected'; END IF;
 IF EXISTS(SELECT 1 FROM award_classification_review_jobs j) THEN RAISE EXCEPTION 'one_manifest_only'; END IF;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0),
 coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))) FILTER (WHERE created_at>=date_trunc('day',now())),0)
 INTO total,daily FROM external_ai_budget_ledger WHERE grant_id=g.id AND status<>'released';
 IF total+_amount>least(g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd) OR daily+_amount>g.daily_cap_usd
 THEN RAISE EXCEPTION 'classification_budget_exhausted'; END IF;
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES(_ref,g.id,'legacy',_amount,'reserved');
 INSERT INTO award_classification_review_jobs(ref,manifest_hash,primary_hash,independent_hash,candidate_count,packet_count,grant_id,token,candidate_ids)
 VALUES(_ref,_manifest_hash,_primary_hash,_independent_hash,_count,_packets,g.id,_token,_ids);
 RETURN jsonb_build_object('grant_id',g.id,'ref',_ref,'reserved_usd',_amount,'review_only',true);
END $$;
-- One transition immediately before each external POST. If network outcome is uncertain, it stays submitting.
-- A submitting job must NOT be retried; locate remote batch by metadata/ref/hash, then save its ID.
CREATE OR REPLACE FUNCTION public.mark_award_classification_submit_v1(_ref text,_token uuid,_pass text,_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE j public.award_classification_review_jobs; g public.external_ai_budget_grants;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM award_classification_review_jobs WHERE ref=_ref AND token=_token FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'classification_job_missing'; END IF;
 SELECT * INTO g FROM external_ai_budget_grants WHERE id=j.grant_id AND status='active' AND now()+interval '48 hours'<expires_at;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref=_ref AND grant_id=j.grant_id AND status='reserved')
 OR EXISTS(SELECT 1 FROM external_ai_budget_grants x WHERE x.id<>j.grant_id AND x.status='active' AND now()<x.expires_at)
 OR EXISTS(SELECT 1 FROM external_ai_budget_ledger x WHERE x.grant_id<>j.grant_id AND x.status='reserved')
 THEN RAISE EXCEPTION 'classification_submission_denied'; END IF;
 IF _pass='primary' AND _hash=j.primary_hash AND j.primary_state='reserved' THEN
 UPDATE award_classification_review_jobs SET primary_state='submitting',updated_at=now() WHERE ref=_ref;
 ELSIF _pass='independent' AND _hash=j.independent_hash AND j.independent_state='reserved' AND j.primary_state IN('submitted','terminal') THEN
 UPDATE award_classification_review_jobs SET independent_state='submitting',updated_at=now() WHERE ref=_ref;
 ELSE RAISE EXCEPTION 'classification_duplicate_or_wrong_pass'; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.record_award_classification_batch_v1(_ref text,_token uuid,_pass text,_batch text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF _batch IS NULL OR _batch !~ '^batch_[a-zA-Z0-9_-]+$' THEN RAISE EXCEPTION 'bad_batch_id'; END IF;
 IF _pass='primary' THEN
 UPDATE award_classification_review_jobs SET primary_batch=_batch,primary_state='submitted',updated_at=now()
 WHERE ref=_ref AND token=_token AND primary_state='submitting' AND primary_batch IS NULL;
 ELSIF _pass='independent' THEN
 UPDATE award_classification_review_jobs SET independent_batch=_batch,independent_state='submitted',updated_at=now()
 WHERE ref=_ref AND token=_token AND independent_state='submitting' AND independent_batch IS NULL;
 ELSE RAISE EXCEPTION 'bad_pass'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'batch_state_changed'; END IF; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_award_classification_review_v1(text,text,text,text,integer,integer,numeric,uuid,uuid[],text),
 public.mark_award_classification_submit_v1(text,uuid,text,text),public.record_award_classification_batch_v1(text,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_award_classification_review_v1(text,text,text,text,integer,integer,numeric,uuid,uuid[],text),
 public.mark_award_classification_submit_v1(text,uuid,text,text),public.record_award_classification_batch_v1(text,uuid,text,text) TO service_role;
-- Intentionally no settle RPC until remote cost and terminal output are validated. Keep full amount reserved.
