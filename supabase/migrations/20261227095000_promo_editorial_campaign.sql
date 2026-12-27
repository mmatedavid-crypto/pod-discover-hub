-- Future promo-only campaign, after PR27. Lovable deployment only.
CREATE TABLE IF NOT EXISTS public.promo_editorial_review_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','primary_submitting','primary_submitted','prepare_second','second_submitting','second_submitted','cleanup','ingested','aborted')),
  lease_token uuid, lease_until timestamptz, next_poll_at timestamptz NOT NULL DEFAULT now(),
  reserved_cost_usd numeric NOT NULL DEFAULT 0 CHECK(reserved_cost_usd>=0),
  actual_cost_usd numeric CHECK(actual_cost_usd>=0),
  primary_accounted_usd numeric NOT NULL DEFAULT 0 CHECK(primary_accounted_usd>=0),
  second_reserved_usd numeric NOT NULL DEFAULT 0 CHECK(second_reserved_usd>=0),
  second_prepared boolean NOT NULL DEFAULT false,
  primary_custom_ids text[] NOT NULL DEFAULT '{}',second_custom_ids text[] NOT NULL DEFAULT '{}',
  primary_batch_id text, second_batch_id text,
  primary_input_file_id text, second_input_file_id text,
  files text[] NOT NULL DEFAULT '{}',
  last_error text, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.promo_editorial_review_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.promo_editorial_review_jobs TO service_role;
ALTER TABLE public.promo_editorial_review_jobs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.promo_editorial_review_items (
  episode_id uuid PRIMARY KEY REFERENCES public.episodes(id) ON DELETE CASCADE,
  ordinal bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  priority integer NOT NULL CHECK(priority BETWEEN 1 AND 3),
  admitted_fingerprint text NOT NULL,
  admission_ref text NOT NULL,
  expected_clean_hash text, expected_summary_source text NOT NULL CHECK(expected_summary_source IN ('description','transcript')),
  signals text[] NOT NULL DEFAULT '{}',
  job_id uuid REFERENCES public.promo_editorial_review_jobs(id),
  status text NOT NULL DEFAULT 'selected' CHECK(status IN ('selected','prepared','primary_done','reviewed','no_change','invalid','stale','source_needed','applied','rolled_back','deferred_budget')),
  fingerprint text, proposals jsonb, final_fields jsonb,
  primary_usd numeric, second_usd numeric,
  error text, updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.promo_editorial_review_items FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.promo_editorial_review_items TO service_role;
ALTER TABLE public.promo_editorial_review_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS promo_editorial_review_items_queue ON public.promo_editorial_review_items(status,priority,ordinal);
CREATE INDEX IF NOT EXISTS promo_editorial_review_items_job ON public.promo_editorial_review_items(job_id,status);

CREATE TABLE IF NOT EXISTS public.promo_editorial_review_apply_log (
  episode_id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES public.promo_editorial_review_jobs(id),
  before_fields jsonb NOT NULL, after_fields jsonb NOT NULL,
  after_fingerprint text NOT NULL, clean_hash text NOT NULL,
  before_seo_state jsonb NOT NULL, after_seo_state jsonb NOT NULL,
  source_kind text NOT NULL, prior_restore_digest text, state_existed boolean NOT NULL, original_ai_enriched_at timestamptz,
  applied_at timestamptz NOT NULL DEFAULT now(), rolled_back_at timestamptz
);
REVOKE ALL ON public.promo_editorial_review_apply_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.promo_editorial_review_apply_log TO service_role;
ALTER TABLE public.promo_editorial_review_apply_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.patch_promo_editorial_review_item_v1(p_job uuid,p_token uuid,p_episode uuid,p_expected text,p_patch jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i promo_editorial_review_items; j promo_editorial_review_jobs;
BEGIN
 SELECT * INTO j FROM promo_editorial_review_jobs WHERE id=p_job AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'lease_lost'; END IF;
 SELECT * INTO i FROM promo_editorial_review_items WHERE episode_id=p_episode AND job_id=p_job FOR UPDATE;
 IF NOT FOUND OR i.status IS DISTINCT FROM p_expected THEN RETURN false; END IF;
 IF NOT ((p_expected='prepared' AND (p_patch->>'status') IN ('prepared','source_needed','stale','primary_done','no_change','invalid','selected')) OR
         (p_expected='primary_done' AND (p_patch->>'status') IN ('reviewed','stale','invalid','deferred_budget'))) THEN RAISE EXCEPTION 'invalid_transition'; END IF;
 UPDATE promo_editorial_review_items SET
   status=p_patch->>'status',fingerprint=CASE WHEN p_patch->>'status'='selected' THEN i.admitted_fingerprint WHEN p_patch?'fingerprint' THEN p_patch->>'fingerprint' ELSE i.fingerprint END,
   proposals=CASE WHEN p_patch?'proposals' THEN nullif(p_patch->'proposals','null'::jsonb) ELSE i.proposals END,
   final_fields=CASE WHEN p_patch?'final_fields' THEN nullif(p_patch->'final_fields','null'::jsonb) ELSE i.final_fields END,
   primary_usd=CASE WHEN p_patch?'primary_usd' THEN (p_patch->>'primary_usd')::numeric ELSE i.primary_usd END,
   second_usd=CASE WHEN p_patch?'second_usd' THEN (p_patch->>'second_usd')::numeric ELSE i.second_usd END,
   error=CASE WHEN p_patch?'error' THEN left(p_patch->>'error',200) ELSE i.error END,
   job_id=CASE WHEN p_patch->>'status'='selected' THEN NULL ELSE p_job END,
   updated_at=now() WHERE episode_id=p_episode;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.patch_promo_editorial_review_item_v1(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.patch_promo_editorial_review_item_v1(uuid,uuid,uuid,text,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.patch_promo_editorial_review_items_v1(p_job uuid,p_token uuid,p_changes jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r record;n integer:=0;
BEGIN
 IF jsonb_typeof(p_changes) IS DISTINCT FROM 'array' OR jsonb_array_length(p_changes) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'bounded_patch'; END IF;
 FOR r IN SELECT * FROM jsonb_to_recordset(p_changes) AS x(episode_id uuid,expected text,patch jsonb) LOOP
  IF NOT patch_promo_editorial_review_item_v1(p_job,p_token,r.episode_id,r.expected,r.patch) THEN RAISE EXCEPTION 'batch_item_cas_lost'; END IF;
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.patch_promo_editorial_review_items_v1(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.patch_promo_editorial_review_items_v1(uuid,uuid,jsonb) TO service_role;



INSERT INTO public.app_settings(key,value) VALUES ('promo_editorial_review_controls',
 '{"enabled":false,"apply_enabled":false,"scope":"dec27_promo_review_v1","authorization_ref":null,"staging_canary_ref":null,"allow_initial_overlap":false,"verified_balance_usd":null,"allow_partial_states":false,"allow_prior_automated_restore":false,"max_items_per_job":500,"max_open_jobs":32}')
ON CONFLICT(key) DO NOTHING;

-- Account-wide exclusivity: the original $5 and new $185 grants may
-- overlap only under explicitly staged canary authorization. Other generic
-- active grants or unresolved reservations always block both lanes.
CREATE OR REPLACE FUNCTION public.promo_unified_account_ok_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT NOT EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE provider LIKE 'openai%' AND NOT ((id='openai_legacy_editorial_review_2026_12_27' AND provider='openai_legacy_editorial_review') OR (id='openai_promo_editorial_review_2026_12_27' AND provider='openai_promo_editorial_review')) AND status='active' AND now() BETWEEN starts_at AND expires_at)
 AND NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND grant_id NOT IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27'))
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released'),0)<=5
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND status<>'released'),0)<=185
 AND coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27') AND status<>'released'),0)<=190
$$;
REVOKE ALL ON FUNCTION public.promo_unified_account_ok_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_unified_account_ok_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.promo_editorial_review_allowed_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM app_settings WHERE key='background_jobs' AND value->>'enabled'='true' AND coalesce(value->>'incident_mode','false')='false')
 AND EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'enabled'='true' AND value->>'scope'='dec27_promo_review_v1'
   AND nullif(btrim(coalesce(value->>'authorization_ref','')),'') IS NOT NULL AND nullif(btrim(coalesce(value->>'staging_canary_ref','')),'') IS NOT NULL
   AND value->>'verified_balance_usd' ~ '^[0-9]+(\.[0-9]+)?$' AND (value->>'verified_balance_usd')::numeric>=190
   AND (value->>'allow_initial_overlap'='true' OR (
      EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_controls' AND value->>'enabled'='false')
      AND NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE status NOT IN('ingested','aborted')))))
 AND promo_unified_account_ok_v1()
 AND NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE actual_cost_usd>reserved_cost_usd)
 AND NOT EXISTS(SELECT 1 FROM promo_editorial_review_jobs WHERE (status NOT IN('ingested','aborted') AND last_error LIKE 'provider_rejected:%') OR last_error='account_over_reservation')
$$;
REVOKE ALL ON FUNCTION public.promo_editorial_review_allowed_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_review_allowed_v1() TO service_role;

-- Exact-source reader independent of initial queue. No transcript content
-- ever leaves the database. Prior restore is admitted only by exact current proof.
CREATE OR REPLACE FUNCTION public.promo_editorial_review_input_v1(p_episode uuid,p_after_edit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE x jsonb; ctl jsonb; kind text;
BEGIN
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=p_episode
   AND ((NOT EXISTS(SELECT 1 FROM promo_editorial_review_items p WHERE p.episode_id=p_episode) AND (EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_controls' AND value->>'enabled'='true')
    OR EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE status NOT IN('ingested','aborted')))) OR coalesce(primary_usd,0)>0 OR coalesce(second_usd,0)>0 OR fingerprint IS NOT NULL OR status NOT IN('selected','source_needed','stale')))
 OR EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND kind='seo_episode' AND status NOT IN('done','failed')) THEN
  RETURN jsonb_build_object('episode_id',p_episode,'source_complete',false,'protected_reason','prior_review_or_pending');
 END IF;
 x:=legacy_editorial_review_input_base_v1(p_episode);
 IF x->>'source_complete'='true' THEN RETURN x||jsonb_build_object('extension_kind','strict_current'); END IF;
 x:=legacy_editorial_review_input_extended_v1(p_episode,true); kind:=x->>'extension_kind';
 IF x->>'source_complete' IS DISTINCT FROM 'true' THEN RETURN x; END IF;
 IF NOT p_after_edit THEN
  SELECT value INTO ctl FROM app_settings WHERE key='promo_editorial_review_controls';
  IF (kind='prior_automated_restore' AND (ctl->>'allow_prior_automated_restore' IS DISTINCT FROM 'true' OR
      legacy_editorial_prior_restore_proof_v1(p_episode)->>'exact_current' IS DISTINCT FROM 'true'))
    OR (kind='partial_state' AND ctl->>'allow_partial_states' IS DISTINCT FROM 'true') THEN
   RETURN jsonb_build_object('episode_id',p_episode,'source_complete',false,'protected_reason','extension_disabled'); END IF;
 END IF;
 RETURN x;
END $$;
REVOKE ALL ON FUNCTION public.promo_editorial_review_input_v1(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_review_input_v1(uuid,boolean) TO service_role;

-- Admission only for explicit owner-scope IDs. Priority 1 exact top GSC URLs;
-- 2 independently revalidated source cohort; 3 remaining approved RSS,
-- ordered by deterministic defect/traffic rank in the operator manifest.
-- Deduplicated at DB primary key. Nothing is paid or published here.
CREATE OR REPLACE FUNCTION public.admit_promo_editorial_review_v1(p_ids uuid[],p_priority integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE id uuid; x jsonb; ctl jsonb; added integer:=0; skipped integer:=0;
BEGIN
 IF cardinality(coalesce(p_ids,'{}')) NOT BETWEEN 1 AND 250 OR p_priority NOT BETWEEN 1 AND 3 THEN RAISE EXCEPTION 'bounded_admission'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('legacy_editorial_review'));
 IF NOT promo_editorial_review_allowed_v1() THEN RETURN jsonb_build_object('blocked','campaign_disabled'); END IF;
 SELECT value INTO ctl FROM app_settings WHERE key='promo_editorial_review_controls';
 FOR id IN SELECT k FROM unnest(p_ids) WITH ORDINALITY AS keys(k,ix) GROUP BY k ORDER BY min(ix) LOOP
  IF EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE episode_id=id) THEN skipped:=skipped+1;CONTINUE; END IF;
  x:=promo_editorial_review_input_v1(id,false);
  IF x->>'source_complete' IS DISTINCT FROM 'true' OR x->>'summary_source' IS DISTINCT FROM 'description' OR nullif(x->>'clean_hash','') IS NULL OR nullif(x->>'fingerprint','') IS NULL THEN skipped:=skipped+1;CONTINUE; END IF;
  INSERT INTO promo_editorial_review_items(episode_id,priority,admitted_fingerprint,admission_ref,expected_clean_hash,expected_summary_source,fingerprint,signals)
  VALUES(id,p_priority,x->>'fingerprint',ctl->>'authorization_ref',x->>'clean_hash','description',x->>'fingerprint','{}')
  ON CONFLICT(episode_id) DO NOTHING;
  IF FOUND THEN added:=added+1; ELSE skipped:=skipped+1; END IF;
 END LOOP;
 RETURN jsonb_build_object('added',added,'skipped',skipped,'paid_calls',0);
END $$;
REVOKE ALL ON FUNCTION public.admit_promo_editorial_review_v1(uuid[],integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_promo_editorial_review_v1(uuid[],integer) TO service_role;

-- Batched exact reread for efficient preparation/ingestion; bounded response.
CREATE OR REPLACE FUNCTION public.promo_editorial_read_inputs_v1(p_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF cardinality(coalesce(p_ids,'{}')) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'bounded_source_read'; END IF;
 RETURN coalesce((SELECT jsonb_agg(promo_editorial_review_input_v1(i.episode_id,false)) FROM promo_editorial_review_items i WHERE i.episode_id=ANY(p_ids)),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.promo_editorial_read_inputs_v1(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_read_inputs_v1(uuid[]) TO service_role;

-- Initial lane remains byte-for-byte scope/cap-compatible except the
-- explicit two-grant account gate. No other grant is permitted. If overlap
-- is not explicitly canary-authorized, it refuses new initial submissions
-- while the promo grant is active.
ALTER FUNCTION public.legacy_editorial_review_allowed_v1() RENAME TO legacy_editorial_review_allowed_initial_v1;
CREATE OR REPLACE FUNCTION public.legacy_editorial_review_allowed_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT legacy_editorial_review_allowed_initial_v1() AND promo_unified_account_ok_v1() AND (
  NOT EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE id='openai_promo_editorial_review_2026_12_27' AND status='active' AND now() BETWEEN starts_at AND expires_at)
  OR EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'enabled'='true' AND value->>'allow_initial_overlap'='true'
    AND value->>'scope'='dec27_promo_review_v1' AND nullif(btrim(coalesce(value->>'authorization_ref','')),'') IS NOT NULL
    AND nullif(btrim(coalesce(value->>'staging_canary_ref','')),'') IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_allowed_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_allowed_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_legacy_editorial_review_job_v1()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j legacy_editorial_review_jobs; tok uuid:=gen_random_uuid(); lim integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('legacy_editorial_review'));
 -- Existing paid jobs may be polled and cleaned even while new submissions are
 -- paused; a worker never starts fresh jobs while the controls are off.
 SELECT * INTO j FROM legacy_editorial_review_jobs
 WHERE status NOT IN('ingested','aborted') AND (lease_until IS NULL OR lease_until<=now()) AND next_poll_at<=now()
 ORDER BY CASE WHEN status IN('cleanup','prepare_second','primary_submitting','second_submitting') THEN 0
   WHEN status IN('primary_submitted','second_submitted') THEN 1 ELSE 2 END,created_at
 LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN
  -- Provider jobs may take 24h. Do not block all other canary inputs behind
  -- one pending batch; bounded independent cohorts share the exact ledger.
  IF (SELECT count(*) FROM legacy_editorial_review_jobs WHERE status NOT IN('ingested','aborted'))>=4 THEN RETURN jsonb_build_object('blocked','max_open_jobs'); END IF;
  IF NOT legacy_editorial_review_allowed_v1() THEN RETURN jsonb_build_object('blocked','disabled'); END IF;
  IF NOT EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE id='openai_legacy_editorial_review_2026_12_27' AND provider='openai_legacy_editorial_review' AND status='active' AND now()>=starts_at AND now()+interval '48 hours'<expires_at) THEN RETURN jsonb_build_object('blocked','grant_unavailable'); END IF;
  IF EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE provider='openai' AND status='active' AND now() BETWEEN starts_at AND expires_at) OR NOT promo_unified_account_ok_v1() THEN RETURN jsonb_build_object('blocked','account_scope_conflict'); END IF;
  IF NOT EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE status='selected' AND NOT EXISTS(SELECT 1 FROM promo_editorial_review_items p WHERE p.episode_id=legacy_editorial_review_items.episode_id)) THEN RETURN jsonb_build_object('blocked','no_selected'); END IF;
  SELECT least(greatest(coalesce((value->>'max_items_per_job')::int,40),1),100) INTO lim FROM app_settings WHERE key='legacy_editorial_review_controls';
  INSERT INTO legacy_editorial_review_jobs DEFAULT VALUES RETURNING * INTO j;
  UPDATE legacy_editorial_review_items SET job_id=j.id,status='prepared' WHERE episode_id IN
   (SELECT episode_id FROM legacy_editorial_review_items WHERE status='selected' AND NOT EXISTS(SELECT 1 FROM promo_editorial_review_items p WHERE p.episode_id=legacy_editorial_review_items.episode_id) ORDER BY ordinal LIMIT lim FOR UPDATE SKIP LOCKED);
 END IF;
 UPDATE legacy_editorial_review_jobs SET lease_token=tok,lease_until=now()+interval '5 minutes',updated_at=now() WHERE id=j.id RETURNING * INTO j;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.claim_legacy_editorial_review_job_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_legacy_editorial_review_job_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_legacy_editorial_review_v1(p_job uuid,p_token uuid,p_amount numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j legacy_editorial_review_jobs; g external_ai_budget_grants; total numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM legacy_editorial_review_jobs WHERE id=p_job AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF NOT FOUND OR j.status<>'preparing' THEN RAISE EXCEPTION 'lease_or_stage'; END IF;
 IF NOT legacy_editorial_review_allowed_v1() OR p_amount IS NULL OR p_amount<=0 THEN RETURN false; END IF;
 SELECT * INTO g FROM external_ai_budget_grants WHERE id='openai_legacy_editorial_review_2026_12_27' AND provider='openai_legacy_editorial_review'
 AND status='active' AND now()>=starts_at AND now()+interval '48 hours'<expires_at;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE provider='openai' AND status='active' AND now() BETWEEN starts_at AND expires_at)
 OR NOT promo_unified_account_ok_v1() THEN RETURN false; END IF;
 IF j.reserved_cost_usd>0 THEN RETURN j.reserved_cost_usd=p_amount AND EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref='legacy_editorial_review:'||p_job::text AND grant_id=g.id AND status='reserved' AND reserved_usd=p_amount); END IF;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO total FROM external_ai_budget_ledger WHERE grant_id=g.id AND status<>'released';
 IF total+p_amount>least(5,g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd,g.daily_cap_usd) OR total+p_amount+coalesce((SELECT sum(greatest(reserved_usd,coalesce(actual_usd,0))) FROM external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND status<>'released'),0)>190 THEN RETURN false; END IF;
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('legacy_editorial_review:'||p_job::text,g.id,'legacy',p_amount,'reserved');
 UPDATE legacy_editorial_review_jobs SET reserved_cost_usd=p_amount,updated_at=now() WHERE id=p_job;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_legacy_editorial_review_v1(uuid,uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_legacy_editorial_review_v1(uuid,uuid,numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.legacy_editorial_review_may_submit_v1(p_job uuid,p_token uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT legacy_editorial_review_allowed_v1() AND EXISTS(
 SELECT 1 FROM legacy_editorial_review_jobs j JOIN external_ai_budget_ledger l ON l.ref='legacy_editorial_review:'||j.id::text
 JOIN external_ai_budget_grants g ON g.id=l.grant_id
 WHERE j.id=p_job AND j.lease_token=p_token AND j.lease_until>now() AND j.status IN ('preparing','primary_submitting','prepare_second','second_submitting')
 AND j.reserved_cost_usd>0 AND l.status='reserved' AND l.reserved_usd=j.reserved_cost_usd
 AND g.id='openai_legacy_editorial_review_2026_12_27' AND g.provider='openai_legacy_editorial_review'
 AND g.status='active' AND now()>=g.starts_at AND now()+CASE WHEN j.status IN ('preparing','primary_submitting') THEN interval '48 hours' ELSE interval '24 hours' END<g.expires_at
 AND NOT EXISTS(SELECT 1 FROM external_ai_budget_grants other WHERE other.provider='openai' AND other.status='active' AND now() BETWEEN other.starts_at AND other.expires_at)
 AND promo_unified_account_ok_v1())
$$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_may_submit_v1(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_may_submit_v1(uuid,uuid) TO service_role;

-- Original extension requeue must not acquire any ID already admitted by
-- promo. Acquire same admission/initial-claim lock before filtering.
ALTER FUNCTION public.requeue_legacy_editorial_extension_v1(uuid[]) RENAME TO requeue_legacy_editorial_extension_base_v1;
CREATE OR REPLACE FUNCTION public.requeue_legacy_editorial_extension_v1(p_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE ids uuid[];
BEGIN
 IF cardinality(coalesce(p_ids,'{}')) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'bounded_extension_ids'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('legacy_editorial_review'));
 SELECT array_agg(k) INTO ids FROM unnest(p_ids) keys(k) WHERE NOT EXISTS(SELECT 1 FROM promo_editorial_review_items p WHERE p.episode_id=k);
 IF cardinality(coalesce(ids,'{}'))=0 THEN RETURN jsonb_build_object('requeued',0,'paid_calls',0); END IF;
 RETURN requeue_legacy_editorial_extension_base_v1(ids);
END $$;
REVOKE ALL ON FUNCTION public.requeue_legacy_editorial_extension_v1(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_legacy_editorial_extension_v1(uuid[]) TO service_role;

-- Conservative absolute expiry: if dashboard only says Dec30, never assume
-- end-of-day. The grant's own timestamp may be even earlier.
CREATE OR REPLACE FUNCTION public.promo_editorial_expiry_v1()
RETURNS timestamptz LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT least(expires_at,'2026-12-30 00:00:00+00'::timestamptz) FROM external_ai_budget_grants
 WHERE id='openai_promo_editorial_review_2026_12_27' AND provider='openai_promo_editorial_review' AND status='active' AND now()>=starts_at
$$;
REVOKE ALL ON FUNCTION public.promo_editorial_expiry_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_expiry_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_promo_editorial_review_job_v1()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j promo_editorial_review_jobs; lim integer; max_open integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('promo_editorial_review'));
 SELECT * INTO j FROM promo_editorial_review_jobs WHERE status NOT IN('ingested','aborted') AND (lease_until IS NULL OR lease_until<=now()) AND next_poll_at<=now()
 ORDER BY CASE WHEN status IN('cleanup','prepare_second','primary_submitting','second_submitting') THEN 0 WHEN status IN('primary_submitted','second_submitted') THEN 1 ELSE 2 END,created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN
  IF NOT promo_editorial_review_allowed_v1() THEN RETURN jsonb_build_object('blocked','disabled'); END IF;
  IF now()+interval '50 hours'>=promo_editorial_expiry_v1() OR promo_editorial_expiry_v1() IS NULL THEN RETURN jsonb_build_object('blocked','expiry'); END IF;
  SELECT least(greatest(coalesce((value->>'max_items_per_job')::int,500),1),500),least(greatest(coalesce((value->>'max_open_jobs')::int,32),1),32)
   INTO lim,max_open FROM app_settings WHERE key='promo_editorial_review_controls';
  IF (SELECT count(*) FROM promo_editorial_review_jobs WHERE status NOT IN('ingested','aborted'))>=max_open THEN RETURN jsonb_build_object('blocked','max_open_jobs'); END IF;
  IF NOT EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE status='selected') THEN RETURN jsonb_build_object('blocked','no_selected'); END IF;
  INSERT INTO promo_editorial_review_jobs DEFAULT VALUES RETURNING * INTO j;
  UPDATE promo_editorial_review_items SET job_id=j.id,status='prepared' WHERE episode_id IN
   (SELECT episode_id FROM promo_editorial_review_items WHERE status='selected' ORDER BY priority,ordinal LIMIT lim FOR UPDATE SKIP LOCKED);
 END IF;
 UPDATE promo_editorial_review_jobs SET lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',updated_at=now() WHERE id=j.id RETURNING * INTO j;
 RETURN to_jsonb(j);
END $$;
REVOKE ALL ON FUNCTION public.claim_promo_editorial_review_job_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_promo_editorial_review_job_v1() TO service_role;

-- Both lanes use existing account-wide advisory lock and ledger. Primary
-- cheap-review ceiling $65 leaves $120 next-campaign money for conditional
-- independent verification. Total credit ceiling $190 includes all initial
-- actual/reserved up to $5. Do not revive any other grant.
CREATE OR REPLACE FUNCTION public.reserve_promo_editorial_review_v1(p_job uuid,p_token uuid,p_amount numeric,p_second numeric,p_stage text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j promo_editorial_review_jobs;g external_ai_budget_grants;total numeric;initial_total numeric;primary_total numeric;actual_primary numeric;next_reserve numeric;next_second numeric;gid constant text:='openai_promo_editorial_review_2026_12_27';
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM promo_editorial_review_jobs WHERE id=p_job AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'lease_lost'; END IF;
 IF NOT promo_editorial_review_allowed_v1() OR p_amount IS NULL OR p_amount<=0 OR p_second IS NULL OR p_second<0 OR p_stage NOT IN('primary','second') THEN RETURN false; END IF;
 IF p_stage='primary' AND (j.status<>'preparing' OR p_second<=0) OR p_stage='second' AND (j.status<>'prepare_second' OR p_second<>0) THEN RETURN false; END IF;
 IF promo_editorial_expiry_v1() IS NULL OR now()+(CASE WHEN p_stage='primary' THEN interval '50 hours' ELSE interval '25 hours' END)>=promo_editorial_expiry_v1() THEN RETURN false; END IF;
 SELECT * INTO g FROM external_ai_budget_grants WHERE id=gid AND provider='openai_promo_editorial_review' AND status='active' AND now()>=starts_at AND now()<expires_at;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO total FROM external_ai_budget_ledger WHERE grant_id=gid AND status<>'released' AND ref<>'promo_editorial_review:'||p_job::text;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO initial_total FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released';
 IF initial_total>5 THEN RETURN false; END IF;
 IF p_stage='primary' THEN
  IF j.reserved_cost_usd>0 THEN RETURN p_amount<=j.primary_accounted_usd AND p_second<=j.second_reserved_usd AND NOT j.second_prepared AND EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref='promo_editorial_review:'||p_job::text AND grant_id=gid AND status='reserved' AND reserved_usd=j.reserved_cost_usd); END IF;
  SELECT coalesce(sum(primary_accounted_usd),0) INTO primary_total FROM promo_editorial_review_jobs WHERE id<>p_job;
  IF primary_total+p_amount>65 THEN RETURN false; END IF;
  next_second:=p_second;next_reserve:=p_amount+p_second;actual_primary:=p_amount;
 ELSE
  -- SECOND IS PRE-FUNDED. Never increase either held amount. Only release
  -- excess once exact primary output usage is available.
  IF p_amount>j.second_reserved_usd THEN RAISE EXCEPTION 'verifier_hold_invariant'; END IF;
  IF j.second_prepared THEN RETURN EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref='promo_editorial_review:'||p_job::text AND grant_id=gid AND status='reserved' AND reserved_usd=j.reserved_cost_usd); END IF;
  SELECT coalesce(sum(primary_usd),0) INTO actual_primary FROM promo_editorial_review_items WHERE job_id=p_job;
  IF EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE job_id=p_job AND primary_usd IS NULL) THEN actual_primary:=greatest(actual_primary,j.primary_accounted_usd); END IF;
  IF actual_primary>j.primary_accounted_usd THEN RAISE EXCEPTION 'primary_over_reservation'; END IF;
  next_second:=p_amount;next_reserve:=actual_primary+p_amount;
 END IF;
 IF total+next_reserve>least(185,g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd,g.daily_cap_usd,190-initial_total) THEN RETURN false; END IF;
 IF p_stage='primary' THEN
  INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('promo_editorial_review:'||p_job::text,gid,'legacy',next_reserve,'reserved');
 ELSE
  UPDATE external_ai_budget_ledger SET reserved_usd=next_reserve,updated_at=now() WHERE ref='promo_editorial_review:'||p_job::text AND grant_id=gid AND status='reserved' AND reserved_usd=j.reserved_cost_usd;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger_absent'; END IF;
 END IF;
 UPDATE promo_editorial_review_jobs SET reserved_cost_usd=next_reserve,primary_accounted_usd=actual_primary,second_reserved_usd=next_second,second_prepared=(p_stage='second'),updated_at=now() WHERE id=p_job;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_promo_editorial_review_v1(uuid,uuid,numeric,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_promo_editorial_review_v1(uuid,uuid,numeric,numeric,text) TO service_role;

CREATE OR REPLACE FUNCTION public.promo_editorial_review_may_submit_v1(p_job uuid,p_token uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT promo_editorial_review_allowed_v1() AND EXISTS(
 SELECT 1 FROM promo_editorial_review_jobs j JOIN external_ai_budget_ledger l ON l.ref='promo_editorial_review:'||j.id::text
 WHERE j.id=p_job AND j.lease_token=p_token AND j.lease_until>now() AND j.status IN ('preparing','primary_submitting','prepare_second','second_submitting')
 AND (SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) FROM external_ai_budget_ledger WHERE grant_id IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27') AND status<>'released')<=190
 AND j.reserved_cost_usd>0 AND l.status='reserved' AND l.reserved_usd=j.reserved_cost_usd AND l.grant_id='openai_promo_editorial_review_2026_12_27'
 AND ((j.status IN('preparing','primary_submitting') AND j.second_reserved_usd>0 AND NOT j.second_prepared AND now()+interval '50 hours'<promo_editorial_expiry_v1())
   OR (j.status IN('prepare_second','second_submitting') AND j.second_reserved_usd>0 AND j.second_prepared AND now()+interval '25 hours'<promo_editorial_expiry_v1())))
$$;
REVOKE ALL ON FUNCTION public.promo_editorial_review_may_submit_v1(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_review_may_submit_v1(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.settle_promo_editorial_review_v1(p_job uuid,p_token uuid,p_cost numeric,p_complete boolean)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j promo_editorial_review_jobs; amount numeric; primary_cost numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM promo_editorial_review_jobs WHERE id=p_job AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF NOT FOUND OR j.status<>'cleanup' THEN RAISE EXCEPTION 'lease_or_stage'; END IF;
 amount:=CASE WHEN p_complete AND p_cost IS NOT NULL AND p_cost>=0 THEN p_cost ELSE greatest(coalesce(p_cost,0),j.reserved_cost_usd) END;
 SELECT coalesce(sum(primary_usd),0) INTO primary_cost FROM promo_editorial_review_items WHERE job_id=p_job;
 IF EXISTS(SELECT 1 FROM promo_editorial_review_items WHERE job_id=p_job AND primary_usd IS NULL) THEN primary_cost:=greatest(primary_cost,j.primary_accounted_usd); END IF;
 UPDATE external_ai_budget_ledger SET actual_usd=amount,reserved_usd=amount,status='settled',updated_at=now() WHERE ref='promo_editorial_review:'||p_job::text AND status='reserved';
 IF j.reserved_cost_usd>0 AND NOT FOUND THEN RAISE EXCEPTION 'ledger_absent'; END IF;
 UPDATE promo_editorial_review_jobs SET actual_cost_usd=amount,primary_accounted_usd=primary_cost,status='ingested',lease_token=NULL,lease_until=NULL,updated_at=now(),last_error=CASE WHEN amount>j.reserved_cost_usd THEN 'account_over_reservation' ELSE last_error END WHERE id=p_job;
 RETURN amount;
END $$;
REVOKE ALL ON FUNCTION public.settle_promo_editorial_review_v1(uuid,uuid,numeric,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_promo_editorial_review_v1(uuid,uuid,numeric,boolean) TO service_role;

-- Apply via PR27's field-local writer even for current rows: preserve every
-- unrelated field and existing aggregate state. Prior proof and exact before/
-- after fingerprint guard both paths. Only explicit approved replacements.
CREATE OR REPLACE FUNCTION public.apply_promo_editorial_review_v1(p_episode uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i promo_editorial_review_items; live jsonb; after_input jsonb; oldf jsonb; newf jsonb; w jsonb; kind text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'enabled'='true' AND value->>'apply_enabled'='true' AND value->>'scope'='dec27_promo_review_v1')
 OR NOT EXISTS(SELECT 1 FROM app_settings WHERE key='background_jobs' AND value->>'enabled'='true' AND coalesce(value->>'incident_mode','false')='false')
 THEN RETURN 'apply_disabled'; END IF;
 SELECT * INTO i FROM promo_editorial_review_items WHERE episode_id=p_episode FOR UPDATE;
 IF NOT FOUND OR i.status<>'reviewed' OR i.primary_usd IS NULL OR i.second_usd IS NULL OR i.final_fields IS NULL OR i.final_fields='{}'::jsonb OR NOT EXISTS(SELECT 1 FROM promo_editorial_review_jobs WHERE id=i.job_id AND status='ingested') THEN RETURN 'no_settled_reviewed_replacement'; END IF;
 IF EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=p_episode) THEN RETURN 'already_applied'; END IF;
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RETURN 'missing_source'; END IF;
 live:=promo_editorial_review_input_v1(p_episode,false);kind:=live->>'extension_kind';
 IF live->>'source_complete' IS DISTINCT FROM 'true' OR live->>'fingerprint' IS DISTINCT FROM i.fingerprint OR i.admitted_fingerprint IS DISTINCT FROM i.fingerprint OR live->>'clean_hash' IS DISTINCT FROM i.expected_clean_hash THEN RETURN 'source_or_old_fields_changed'; END IF;
 IF jsonb_typeof(i.final_fields) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_each(i.final_fields) kv WHERE kv.key NOT IN ('ai_summary','seo_title','seo_description')
   OR jsonb_typeof(kv.value)<>'string' OR length(btrim(kv.value#>>'{}'))=0 OR octet_length(kv.value#>>'{}')>3000
   OR (kv.value#>>'{}') ~* '(<[^>]+>|https?://)' OR is_hungarianish_public_ai_text(kv.value#>>'{}') IS DISTINCT FROM true) THEN RETURN 'replacement_guard'; END IF;
 oldf:=(live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source');newf:=oldf||i.final_fields;
 IF newf=oldf THEN RETURN 'unchanged'; END IF;
 w:=legacy_editorial_write_fields_preserving_state_v1(p_episode,i.expected_clean_hash,oldf,newf);
 after_input:=promo_editorial_review_input_v1(p_episode,true);
 IF after_input->>'source_complete' IS DISTINCT FROM 'true' OR after_input->>'extension_kind' IS DISTINCT FROM kind OR after_input->>'prior_restore_digest' IS DISTINCT FROM live->>'prior_restore_digest'
 OR ((after_input->'fields')||jsonb_build_object('ai_summary_source',after_input->>'summary_source')) IS DISTINCT FROM newf THEN RAISE EXCEPTION 'promo_apply_readback'; END IF;
 INSERT INTO promo_editorial_review_apply_log(episode_id,job_id,before_fields,after_fields,after_fingerprint,clean_hash,before_seo_state,after_seo_state,source_kind,prior_restore_digest,state_existed,original_ai_enriched_at)
 VALUES(p_episode,i.job_id,oldf,newf,after_input->>'fingerprint',i.expected_clean_hash,w->'state',w->'state',kind,live->>'prior_restore_digest',(w->>'state_existed')::boolean,(w->>'original_ai_enriched_at')::timestamptz);
 UPDATE promo_editorial_review_items SET status='applied',updated_at=now() WHERE episode_id=p_episode;
 RETURN 'applied_field_local_preserved';
END $$;
REVOKE ALL ON FUNCTION public.apply_promo_editorial_review_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_promo_editorial_review_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rollback_promo_editorial_review_v1(p_episode uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE b promo_editorial_review_apply_log; live jsonb; w jsonb;
BEGIN
 PERFORM 1 FROM promo_editorial_review_items WHERE episode_id=p_episode FOR UPDATE;
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RETURN 'missing_source'; END IF;
 SELECT * INTO b FROM promo_editorial_review_apply_log WHERE episode_id=p_episode AND rolled_back_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN 'no_apply_log'; END IF;
 live:=promo_editorial_review_input_v1(p_episode,true);
 IF live->>'source_complete' IS DISTINCT FROM 'true' OR live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint OR live->>'clean_hash' IS DISTINCT FROM b.clean_hash
 OR live->>'extension_kind' IS DISTINCT FROM b.source_kind OR live->>'prior_restore_digest' IS DISTINCT FROM b.prior_restore_digest
 OR ((live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source')) IS DISTINCT FROM b.after_fields THEN RETURN 'later_edit_or_source_preserved'; END IF;
 w:=legacy_editorial_write_fields_preserving_state_v1(p_episode,b.clean_hash,b.after_fields,b.before_fields);
 IF (w->>'state_existed')::boolean IS DISTINCT FROM b.state_existed OR w->'state' IS DISTINCT FROM b.after_seo_state OR (w->>'original_ai_enriched_at')::timestamptz IS DISTINCT FROM b.original_ai_enriched_at THEN RAISE EXCEPTION 'promo_rollback_state_mismatch'; END IF;
 UPDATE promo_editorial_review_apply_log SET rolled_back_at=now() WHERE episode_id=p_episode;
 UPDATE promo_editorial_review_items SET status='rolled_back',updated_at=now() WHERE episode_id=p_episode;
 RETURN 'rolled_back_field_local';
END $$;
REVOKE ALL ON FUNCTION public.rollback_promo_editorial_review_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_promo_editorial_review_v1(uuid) TO service_role;

-- Keep the old restoration guard aware of both editorial lanes.
CREATE OR REPLACE FUNCTION public.undo_ai_summary_restore_v1(p_episode_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM episode_clean_text WHERE episode_id=p_episode_id FOR SHARE;
 PERFORM 1 FROM episode_derivation_state WHERE episode_id=p_episode_id FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL)
 OR EXISTS(SELECT 1 FROM promo_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL) THEN RETURN 'skip_newer_editorial_repair'; END IF;
 RETURN undo_ai_summary_restore_unstacked_v1(p_episode_id);
END $$;

CREATE OR REPLACE FUNCTION public.promo_editorial_status_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('controls',(SELECT value FROM app_settings WHERE key='promo_editorial_review_controls'),
  'counts',(SELECT coalesce(jsonb_object_agg(status,n),'{}'::jsonb) FROM (SELECT status,count(*) n FROM promo_editorial_review_items GROUP BY status) c),
  'groups',(SELECT coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) FROM (SELECT priority,status,count(*) n FROM promo_editorial_review_items GROUP BY priority,status ORDER BY priority,status)c),
  'accounted',(SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) FROM external_ai_budget_ledger WHERE grant_id IN('openai_legacy_editorial_review_2026_12_27','openai_promo_editorial_review_2026_12_27') AND status<>'released'),
  'open_jobs',(SELECT count(*) FROM promo_editorial_review_jobs WHERE status NOT IN('ingested','aborted')),
  'primary_accounted',(SELECT coalesce(sum(primary_accounted_usd),0) FROM promo_editorial_review_jobs),
  'expiry',promo_editorial_expiry_v1())
$$;
REVOKE ALL ON FUNCTION public.promo_editorial_status_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_status_v1() TO service_role;
