-- Source-of-truth migration. Deploy only through Lovable, disabled by default.
-- No data writes to episodes, worklist, or budget grants during migration.
CREATE TABLE IF NOT EXISTS public.legacy_editorial_review_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','primary_submitting','primary_submitted','prepare_second','second_submitting','second_submitted','cleanup','ingested','aborted')),
  lease_token uuid, lease_until timestamptz, next_poll_at timestamptz NOT NULL DEFAULT now(),
  reserved_cost_usd numeric NOT NULL DEFAULT 0 CHECK(reserved_cost_usd>=0),
  actual_cost_usd numeric CHECK(actual_cost_usd>=0),
  primary_batch_id text, second_batch_id text,
  primary_input_file_id text, second_input_file_id text,
  files text[] NOT NULL DEFAULT '{}',
  last_error text, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.legacy_editorial_review_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legacy_editorial_review_jobs TO service_role;
ALTER TABLE public.legacy_editorial_review_jobs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.legacy_editorial_review_items (
  episode_id uuid PRIMARY KEY REFERENCES public.episodes(id) ON DELETE CASCADE,
  ordinal integer NOT NULL UNIQUE,
  expected_clean_hash text, expected_summary_source text NOT NULL CHECK(expected_summary_source IN ('description','transcript')),
  signals text[] NOT NULL DEFAULT '{}',
  job_id uuid REFERENCES public.legacy_editorial_review_jobs(id),
  status text NOT NULL DEFAULT 'selected' CHECK(status IN ('selected','prepared','primary_done','reviewed','no_change','invalid','stale','source_needed','applied','rolled_back')),
  fingerprint text, proposals jsonb, final_fields jsonb,
  primary_usd numeric, second_usd numeric,
  error text, updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.legacy_editorial_review_items FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legacy_editorial_review_items TO service_role;
ALTER TABLE public.legacy_editorial_review_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS legacy_editorial_review_items_queue ON public.legacy_editorial_review_items(status,ordinal);
CREATE INDEX IF NOT EXISTS legacy_editorial_review_items_job ON public.legacy_editorial_review_items(job_id,status);

CREATE TABLE IF NOT EXISTS public.legacy_editorial_review_apply_log (
  episode_id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES public.legacy_editorial_review_jobs(id),
  before_fields jsonb NOT NULL, after_fields jsonb NOT NULL,
  after_fingerprint text NOT NULL, clean_hash text NOT NULL,
  before_seo_state jsonb NOT NULL, after_seo_state jsonb NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(), rolled_back_at timestamptz
);
REVOKE ALL ON public.legacy_editorial_review_apply_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legacy_editorial_review_apply_log TO service_role;
ALTER TABLE public.legacy_editorial_review_apply_log ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_settings(key,value) VALUES ('legacy_editorial_review_controls','{"enabled":false,"apply_enabled":false,"max_items_per_job":40,"scope":"dec27_review_861"}')
ON CONFLICT(key) DO NOTHING;

-- This lane has a dedicated provider namespace in the *existing* ledger, so
-- the old generic provider='openai' selector cannot accidentally consume it.
-- Operator separately creates the specific grant after verifying balance;
-- never revive or extend the November grant, and never embed the manifest.
-- All OpenAI grants serialize on the same advisory lock. New paid submissions
-- stop if any general OpenAI grant or other unresolved reservation exists.
CREATE OR REPLACE FUNCTION public.legacy_editorial_review_allowed_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM app_settings WHERE key='background_jobs' AND value->>'enabled'='true' AND coalesce(value->>'incident_mode','false')='false')
 AND EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_controls' AND value->>'enabled'='true' AND value->>'scope'='dec27_review_861')
 AND NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE status NOT IN('ingested','aborted') AND last_error LIKE 'provider_rejected:%')
$$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_allowed_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_allowed_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.seed_legacy_editorial_review_v1(p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE n integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('legacy_editorial_review'));
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>861 THEN RAISE EXCEPTION 'manifest_invalid'; END IF;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_jobs) THEN RAISE EXCEPTION 'manifest_frozen'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) AS r(episode_id uuid,ordinal integer,expected_clean_hash text,expected_summary_source text,signals text[]) WHERE r.ordinal NOT BETWEEN 1 AND 861 OR r.expected_summary_source NOT IN ('description','transcript')) THEN RAISE EXCEPTION 'manifest_row_invalid'; END IF;
 INSERT INTO legacy_editorial_review_items(episode_id,ordinal,expected_clean_hash,expected_summary_source,signals)
 SELECT episode_id,ordinal,expected_clean_hash,expected_summary_source,coalesce(signals,'{}')
 FROM jsonb_to_recordset(p_rows) AS r(episode_id uuid,ordinal integer,expected_clean_hash text,expected_summary_source text,signals text[])
 ON CONFLICT(episode_id) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF (SELECT count(*) FROM legacy_editorial_review_items)>861 THEN RAISE EXCEPTION 'manifest_scope_exceeded'; END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.seed_legacy_editorial_review_v1(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.seed_legacy_editorial_review_v1(jsonb) TO service_role;

-- Read only an exact, complete allowed episode evidence package. No raw
-- transcript is staged in the database queue. Long/truncated packages and
-- rejected / unknown provenance abstain, never send a silent prefix as proof.
CREATE OR REPLACE FUNCTION public.legacy_editorial_review_input_v1(p_episode uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE e public.episodes; c record; origin record; s record; p record; t record; v jsonb; why text; desc_text text; raw_text text; fh text;
BEGIN
 SELECT * INTO e FROM episodes WHERE id=p_episode;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT title,display_title,language_decision INTO p FROM podcasts WHERE id=e.podcast_id;
 SELECT * INTO c FROM get_episode_derivation_inputs_v1(ARRAY[p_episode]);
 SELECT source_type,source_hash INTO origin FROM episode_clean_text WHERE episode_id=p_episode;
 SELECT seo_status,seo_hash,seo_at,seo_block_reason INTO s FROM episode_derivation_state WHERE episode_id=p_episode;
 -- Rights metadata only, never load or send transcript text in this scope.
 SELECT id,content_hash,rights_status INTO t FROM episode_transcripts WHERE episode_id=p_episode AND status='ok' ORDER BY created_at DESC,id DESC LIMIT 1;
 desc_text:=coalesce(c.cleaned_text,''); raw_text:=btrim(coalesce(e.description,''));
 why:=CASE
 WHEN e.ai_summary_source IS NULL OR e.ai_summary_source NOT IN ('description','transcript') OR coalesce(e.is_prefetch_placeholder,false)
  OR episode_ingest_excluded_v1(to_jsonb(e)) OR EXISTS(SELECT 1 FROM episode_ai_summary_restore_backup b WHERE b.episode_id=e.id AND b.undone_at IS NULL) OR coalesce(e.entity_extraction_evidence->>'source','') ~* '(manual|human|editorial|literary|external_review)' THEN 'protected'
 WHEN p.language_decision IS DISTINCT FROM 'accept_hungarian' THEN 'language_unconfirmed'
 WHEN e.ai_summary_source IS DISTINCT FROM 'description' THEN 'transcript_external_review_permission_not_verified'
 WHEN c.clean_hash IS NULL OR coalesce(c.cleaner_method,'') NOT LIKE 'deterministic_v4%' OR coalesce(c.quality_status,'') NOT IN ('valid','valid_short') THEN 'approved_clean_source_needed'
 WHEN origin.source_type IS DISTINCT FROM 'rss' OR raw_text='' OR origin.source_hash IS NULL OR origin.source_hash NOT IN
   (encode(sha256(convert_to(c.cleaner_method||'::'||raw_text,'UTF8')),'hex'),encode(sha256(convert_to(c.cleaner_method||'::rss::'||raw_text,'UTF8')),'hex')) THEN 'rss_provenance_needed'
 WHEN (SELECT count(*) FROM (SELECT 1 FROM episodes other WHERE other.podcast_id=e.podcast_id AND other.description=e.description LIMIT 3) same_show)>=3 THEN 'possible_show_boilerplate'
 WHEN s.seo_status IN ('blocked','not_applicable') THEN 'protected_derivation_state'
 WHEN s.seo_status IS DISTINCT FROM 'current' OR s.seo_hash IS DISTINCT FROM c.clean_hash THEN 'aggregate_seo_not_current_review_deferred'
 WHEN octet_length(desc_text)>12000 OR octet_length(raw_text)>12000 THEN 'full_source_too_large'
 WHEN nullif(btrim(desc_text),'') IS NULL THEN 'empty_source'
 ELSE NULL END;
 IF why IS NOT NULL THEN RETURN jsonb_build_object('episode_id',p_episode,'protected_reason',why,'source_complete',false); END IF;
 v:=jsonb_build_object('episode_id',p_episode,'clean_hash',c.clean_hash,'summary_source',e.ai_summary_source,'protected_reason',NULL,'source_complete',true,
   'published_at',e.published_at,'facts',jsonb_build_object('title',coalesce(e.title,''),'show',coalesce(p.title,''),'description',desc_text,'transcript',''),
   'fields',jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description),'signals','[]'::jsonb);
 -- Hash additionally binds exact unnormalized originals and upstream metadata.
 fh:=encode(extensions.digest((v||jsonb_build_object('raw_title',e.title,'raw_description',e.description,'episode_url',e.episode_url,'podcast_id',e.podcast_id,
   'clean_method',c.cleaner_method,'clean_quality',c.quality_status,'rss_source_hash',origin.source_hash,'rss_source_type',origin.source_type,'transcript_id',t.id,'transcript_hash',t.content_hash,'transcript_rights',t.rights_status,
   'protection_evidence',e.entity_extraction_evidence,'seo_state',to_jsonb(s),'ai_enriched_at',e.ai_enriched_at))::text,'sha256'),'hex');
 RETURN v||jsonb_build_object('fingerprint',fh);
END $$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_input_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_input_v1(uuid) TO service_role;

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
  IF EXISTS(SELECT 1 FROM external_ai_budget_grants WHERE provider='openai' AND status='active' AND now() BETWEEN starts_at AND expires_at) OR EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND grant_id<>'openai_legacy_editorial_review_2026_12_27') THEN RETURN jsonb_build_object('blocked','account_scope_conflict'); END IF;
  IF NOT EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE status='selected') THEN RETURN jsonb_build_object('blocked','no_selected'); END IF;
  SELECT least(greatest(coalesce((value->>'max_items_per_job')::int,40),1),100) INTO lim FROM app_settings WHERE key='legacy_editorial_review_controls';
  INSERT INTO legacy_editorial_review_jobs DEFAULT VALUES RETURNING * INTO j;
  UPDATE legacy_editorial_review_items SET job_id=j.id,status='prepared' WHERE episode_id IN
   (SELECT episode_id FROM legacy_editorial_review_items WHERE status='selected' ORDER BY ordinal LIMIT lim FOR UPDATE SKIP LOCKED);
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
 OR EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE status='reserved' AND grant_id<>g.id) THEN RETURN false; END IF;
 IF j.reserved_cost_usd>0 THEN RETURN j.reserved_cost_usd=p_amount AND EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref='legacy_editorial_review:'||p_job::text AND grant_id=g.id AND status='reserved' AND reserved_usd=p_amount); END IF;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO total FROM external_ai_budget_ledger WHERE grant_id=g.id AND status<>'released';
 IF total+p_amount>least(5,g.total_cap_usd,g.legacy_cap_usd,g.account_ceiling_usd,g.daily_cap_usd) THEN RETURN false; END IF;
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
 AND NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger other WHERE other.status='reserved' AND other.grant_id<>g.id))
$$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_may_submit_v1(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_may_submit_v1(uuid,uuid) TO service_role;

-- Settlement conservatively keeps the full reserved bound if any output is
-- missing or ambiguous. Never free money based on an unconfirmed POST.
CREATE OR REPLACE FUNCTION public.settle_legacy_editorial_review_v1(p_job uuid,p_token uuid,p_cost numeric,p_complete boolean)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j legacy_editorial_review_jobs; amount numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM legacy_editorial_review_jobs WHERE id=p_job AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF NOT FOUND OR j.status<>'cleanup' THEN RAISE EXCEPTION 'lease_or_stage'; END IF;
 amount:=CASE WHEN p_complete AND p_cost IS NOT NULL AND p_cost>=0 THEN p_cost ELSE greatest(coalesce(p_cost,0),j.reserved_cost_usd) END;
 UPDATE external_ai_budget_ledger SET actual_usd=amount,reserved_usd=amount,status='settled',updated_at=now() WHERE ref='legacy_editorial_review:'||p_job::text AND status='reserved';
 IF j.reserved_cost_usd>0 AND NOT FOUND THEN RAISE EXCEPTION 'ledger_absent'; END IF;
 UPDATE legacy_editorial_review_jobs SET actual_cost_usd=amount,status='ingested',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=p_job;
 RETURN amount;
END $$;
REVOKE ALL ON FUNCTION public.settle_legacy_editorial_review_v1(uuid,uuid,numeric,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_legacy_editorial_review_v1(uuid,uuid,numeric,boolean) TO service_role;

-- Private per-item mutation serialized with the current job lease. Exact
-- state match makes output ingestion resumable without reprocessing.
CREATE OR REPLACE FUNCTION public.patch_legacy_editorial_review_item_v1(p_job uuid,p_token uuid,p_episode uuid,p_expected text,p_patch jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i legacy_editorial_review_items; j legacy_editorial_review_jobs;
BEGIN
 SELECT * INTO j FROM legacy_editorial_review_jobs WHERE id=p_job AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'lease_lost'; END IF;
 SELECT * INTO i FROM legacy_editorial_review_items WHERE episode_id=p_episode AND job_id=p_job FOR UPDATE;
 IF NOT FOUND OR i.status IS DISTINCT FROM p_expected THEN RETURN false; END IF;
 IF NOT ((p_expected='prepared' AND (p_patch->>'status') IN ('prepared','source_needed','stale','primary_done','no_change','invalid','selected')) OR
         (p_expected='primary_done' AND (p_patch->>'status') IN ('reviewed','stale','invalid'))) THEN RAISE EXCEPTION 'invalid_transition'; END IF;
 UPDATE legacy_editorial_review_items SET
   status=p_patch->>'status',fingerprint=CASE WHEN p_patch?'fingerprint' THEN p_patch->>'fingerprint' ELSE i.fingerprint END,
   proposals=CASE WHEN p_patch?'proposals' THEN nullif(p_patch->'proposals','null'::jsonb) ELSE i.proposals END,
   final_fields=CASE WHEN p_patch?'final_fields' THEN nullif(p_patch->'final_fields','null'::jsonb) ELSE i.final_fields END,
   primary_usd=CASE WHEN p_patch?'primary_usd' THEN (p_patch->>'primary_usd')::numeric ELSE i.primary_usd END,
   second_usd=CASE WHEN p_patch?'second_usd' THEN (p_patch->>'second_usd')::numeric ELSE i.second_usd END,
   error=CASE WHEN p_patch?'error' THEN left(p_patch->>'error',200) ELSE i.error END,
   job_id=CASE WHEN p_patch->>'status'='selected' THEN NULL ELSE p_job END,
   updated_at=now() WHERE episode_id=p_episode;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.patch_legacy_editorial_review_item_v1(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.patch_legacy_editorial_review_item_v1(uuid,uuid,uuid,text,jsonb) TO service_role;

-- No automatic apply. The authenticated operator enables a bounded,
-- explicitly selected canary after review. Exact original fields + full
-- provenance fingerprint + current clean hash must still match. Only these
-- three fields change using the existing canonical derivation RPC.
CREATE OR REPLACE FUNCTION public.apply_legacy_editorial_review_v1(p_episode uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i legacy_editorial_review_items; live jsonb; after_input jsonb; oldf jsonb; newf jsonb; sl jsonb; sa jsonb; h text; outcome text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_controls' AND value->>'apply_enabled'='true' AND value->>'scope'='dec27_review_861') THEN RETURN 'apply_disabled'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app_settings WHERE key='background_jobs' AND value->>'enabled'='true' AND coalesce(value->>'incident_mode','false')='false') THEN RETURN 'background_disabled'; END IF;
 SELECT * INTO i FROM legacy_editorial_review_items WHERE episode_id=p_episode FOR UPDATE;
 IF NOT FOUND OR i.status<>'reviewed' OR i.final_fields IS NULL OR i.final_fields='{}'::jsonb THEN RETURN 'no_reviewed_replacement'; END IF;
 IF NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE id=i.job_id AND status='ingested') THEN RETURN 'review_not_settled'; END IF;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode) THEN RETURN 'already_applied'; END IF;
 -- Canonical existing lock order: clean text → derivation state → episode.
 SELECT clean_text_content_hash(c.cleaned_text) INTO h FROM episode_clean_text c WHERE c.episode_id=p_episode FOR SHARE;
 SELECT jsonb_build_object('status',s.seo_status,'hash',s.seo_hash,'at',s.seo_at,'reason',s.seo_block_reason)
 INTO sl FROM episode_derivation_state s WHERE s.episode_id=p_episode FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode FOR UPDATE;
 IF h IS NULL OR h IS DISTINCT FROM i.expected_clean_hash OR sl->>'status' IS DISTINCT FROM 'current' OR sl->>'hash' IS DISTINCT FROM h THEN RETURN 'source_or_derivation_not_current'; END IF;
 -- Never race a pending SEO generation; never overwrite a queued result.
 IF EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND kind='seo_episode' AND status NOT IN ('done','failed')) THEN RETURN 'seo_work_pending'; END IF;
 PERFORM 1 FROM podcasts p JOIN episodes e ON e.podcast_id=p.id WHERE e.id=p_episode FOR SHARE OF p;
 PERFORM 1 FROM episode_transcripts WHERE episode_id=p_episode AND status='ok' ORDER BY created_at DESC,id DESC LIMIT 1 FOR SHARE;
 live:=legacy_editorial_review_input_v1(p_episode);
 IF live->>'fingerprint' IS DISTINCT FROM i.fingerprint OR (live->>'source_complete') IS DISTINCT FROM 'true' THEN RETURN 'source_or_old_fields_changed'; END IF;
 IF jsonb_typeof(i.final_fields) IS DISTINCT FROM 'object' OR
 EXISTS(SELECT 1 FROM jsonb_each(i.final_fields) kv WHERE kv.key NOT IN ('ai_summary','seo_title','seo_description')
  OR jsonb_typeof(kv.value)<>'string' OR length(btrim(kv.value#>>'{}'))=0 OR octet_length(kv.value#>>'{}')>3000
  OR (kv.value#>>'{}') ~* '(<[^>]+>|https?://)' OR is_hungarianish_public_ai_text(kv.value#>>'{}') IS DISTINCT FROM true) THEN RETURN 'replacement_guard'; END IF;
 oldf:=(live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source');
 newf:=oldf||i.final_fields;
 IF newf=oldf THEN RETURN 'unchanged'; END IF;
 outcome:=apply_episode_seo_result_v1(p_episode,h,live->>'summary_source',newf);
 IF outcome<>'applied_current' THEN RAISE EXCEPTION 'apply_outcome:%',outcome; END IF;
 after_input:=legacy_editorial_review_input_v1(p_episode);
 IF ((after_input->'fields')||jsonb_build_object('ai_summary_source',after_input->>'summary_source')) IS DISTINCT FROM newf THEN RAISE EXCEPTION 'apply_readback_mismatch'; END IF;
 SELECT jsonb_build_object('status',s.seo_status,'hash',s.seo_hash,'at',s.seo_at,'reason',s.seo_block_reason) INTO sa FROM episode_derivation_state s WHERE s.episode_id=p_episode;
 INSERT INTO legacy_editorial_review_apply_log(episode_id,job_id,before_fields,after_fields,after_fingerprint,clean_hash,before_seo_state,after_seo_state)
 VALUES(p_episode,i.job_id,oldf,newf,after_input->>'fingerprint',h,sl,sa);
 UPDATE legacy_editorial_review_items SET status='applied',updated_at=now() WHERE episode_id=p_episode;
 RETURN 'applied_current';
END $$;
REVOKE ALL ON FUNCTION public.apply_legacy_editorial_review_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_legacy_editorial_review_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rollback_legacy_editorial_review_v1(p_episode uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE b legacy_editorial_review_apply_log; live jsonb; h text; s jsonb; outcome text;
BEGIN
 PERFORM 1 FROM legacy_editorial_review_items WHERE episode_id=p_episode FOR UPDATE;
 SELECT clean_text_content_hash(c.cleaned_text) INTO h FROM episode_clean_text c WHERE c.episode_id=p_episode FOR SHARE;
 SELECT jsonb_build_object('status',d.seo_status,'hash',d.seo_hash,'at',d.seo_at,'reason',d.seo_block_reason) INTO s FROM episode_derivation_state d WHERE d.episode_id=p_episode FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode FOR UPDATE;
 SELECT * INTO b FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode AND rolled_back_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN 'no_apply_log'; END IF;
 IF h IS DISTINCT FROM b.clean_hash OR s IS DISTINCT FROM b.after_seo_state THEN RETURN 'source_or_state_changed'; END IF;
 IF EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND kind='seo_episode' AND status NOT IN ('done','failed')) THEN RETURN 'seo_work_pending'; END IF;
 PERFORM 1 FROM podcasts p JOIN episodes e ON e.podcast_id=p.id WHERE e.id=p_episode FOR SHARE OF p;
 PERFORM 1 FROM episode_transcripts WHERE episode_id=p_episode AND status='ok' ORDER BY created_at DESC,id DESC LIMIT 1 FOR SHARE;
 live:=legacy_editorial_review_input_v1(p_episode);
 IF live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint OR ((live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source')) IS DISTINCT FROM b.after_fields THEN RETURN 'later_edit_preserved'; END IF;
 outcome:=apply_episode_seo_result_v1(p_episode,h,b.before_fields->>'ai_summary_source',b.before_fields);
 IF outcome<>'applied_current' THEN RAISE EXCEPTION 'rollback_outcome:%',outcome; END IF;
 live:=legacy_editorial_review_input_v1(p_episode);
 IF ((live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source')) IS DISTINCT FROM b.before_fields THEN RAISE EXCEPTION 'rollback_readback_mismatch'; END IF;
 UPDATE legacy_editorial_review_apply_log SET rolled_back_at=now() WHERE episode_id=p_episode;
 UPDATE legacy_editorial_review_items SET status='rolled_back',updated_at=now() WHERE episode_id=p_episode;
 RETURN 'rolled_back';
END $$;
REVOKE ALL ON FUNCTION public.rollback_legacy_editorial_review_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_legacy_editorial_review_v1(uuid) TO service_role;
