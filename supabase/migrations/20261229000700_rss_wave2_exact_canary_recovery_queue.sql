-- One exact completed 2400-token canary; no public apply or historical changes.
-- Candidates are not independently validated facts. Owner authorization is
-- required before actual queue insert; default absent, review-only and append-only.
CREATE TABLE public.rss_wave2_recovered_canary_corrections (
 job_id uuid NOT NULL REFERENCES public.rss_wave2_jobs(id),
 target_id uuid NOT NULL,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 correction_key text NOT NULL CHECK(correction_key ~ '^[a-f0-9]{64}$'),
 candidate_index integer NOT NULL CHECK(candidate_index BETWEEN 0 AND 3),
 response_sha256 text NOT NULL CHECK(response_sha256 ~ '^[a-f0-9]{64}$'),
 provider_output_file text NOT NULL CHECK(provider_output_file ~ '^file-[A-Za-z0-9_-]+$'),
 correction jsonb NOT NULL,
 recovery_proof jsonb NOT NULL,
 review_status text NOT NULL DEFAULT 'requires_independent_validation' CHECK(review_status='requires_independent_validation'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(job_id,target_id,correction_key), UNIQUE(job_id,target_id,candidate_index)
);
ALTER TABLE public.rss_wave2_recovered_canary_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rss_wave2_recovered_canary_corrections FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.rss_wave2_recovered_canary_corrections TO service_role;

-- Read-only canonical digest of exact structural candidate set. Length-prefixed
-- UTF-8 fields match the server preview; no raw values are returned.
CREATE FUNCTION public.rss_wave2_recovery_candidate_set_sha_v1(p_rows jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(coalesce(string_agg(octet_length(framed)::text||':'||framed,'' ORDER BY target_id,candidate_index),''),'UTF8')),'hex')
 FROM (SELECT r->>'target_id' target_id,(r->>'candidate_index')::int candidate_index,
  (SELECT string_agg(octet_length(v)::text||':'||v,'' ORDER BY ord) FROM unnest(ARRAY[r->>'target_id',r->>'fingerprint',r->>'candidate_index',r->>'response_sha256',r->'correction'->>'action',r->'correction'->>'evidence',r->'correction'->>'evidence_2',r->'correction'->>'evidence_3',r->'correction'->>'evidence_field',r->'correction'->>'field',r->'correction'->>'old_value',r->'correction'->>'reason',r->'correction'->>'replacement']) WITH ORDINALITY t(v,ord)) framed
  FROM jsonb_array_elements(p_rows) r) a
$$;
REVOKE ALL ON FUNCTION public.rss_wave2_recovery_candidate_set_sha_v1(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rss_wave2_recovery_candidate_set_sha_v1(jsonb) TO service_role;

CREATE FUNCTION public.rss_wave2_queue_recovered_canary_v1(p_job uuid,p_org text,p_output_file text,p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j rss_wave2_jobs; ctl jsonb; proof jsonb; manifest_sha text; n int; good int; invalid_n int; usage_total numeric; r jsonb; c jsonb; item rss_wave2_items; f text; act text; old_v text; new_v text; evidence text; ef text; prior jsonb; src text; field_limit int; idx int; k text; existing int; keys text[]:=ARRAY[]::text[];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('rss_wave2_exact_canary_recovery',0));
 IF p_job IS DISTINCT FROM '4c976af4-13d9-492c-a6f3-a1915bffffd5'::uuid OR p_org IS DISTINCT FROM 'org-XiCu9aHgxyjN0Ei1gW1Tdpt2' OR p_output_file IS NULL OR p_output_file !~ '^file-[A-Za-z0-9_-]+$' OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'recovery_scope_mismatch'; END IF;
 IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 4 OR octet_length(p_rows::text)>16000 THEN RAISE EXCEPTION 'recovery_candidate_bound'; END IF;
 SELECT value INTO ctl FROM app_settings WHERE key='rss_wave2_review_controls'; proof:=ctl->'canary_recovery_proof';
 IF ctl->>'enabled' IS DISTINCT FROM 'false' OR ctl->>'organization_id' IS DISTINCT FROM p_org OR ctl->>'scope' IS DISTINCT FROM 'dec28_rss_review_only_v1'
 OR jsonb_typeof(proof) IS DISTINCT FROM 'object' OR proof->'enabled' IS DISTINCT FROM 'true'::jsonb OR proof->>'scope' IS DISTINCT FROM 'dec28_wave2_canary_recovery_v1'
 OR proof->>'job_id' IS DISTINCT FROM p_job::text OR proof->>'batch_id' IS DISTINCT FROM 'batch_6b32de5c68bc8190921fba795cc6a74b' OR proof->>'organization_id' IS DISTINCT FROM p_org
 OR proof->>'diagnostic_ref' IS DISTINCT FROM 'actual_scheduler_diag_http200_req196498' OR nullif(btrim(coalesce(proof->>'authorization_ref','')),'') IS NULL OR length(proof->>'authorization_ref')>200
 OR proof->'expected_invalid_rows' IS DISTINCT FROM '2'::jsonb OR proof->'expected_corrections_examined' IS DISTINCT FROM '7'::jsonb OR proof->'expected_individual_pass' IS DISTINCT FROM '4'::jsonb
 OR NOT EXISTS(SELECT 1 FROM app_settings WHERE key='promo_editorial_review_controls' AND value->>'organization_verified'='true' AND value->>'verified_organization_id'=p_org AND value->>'scope'='dec27_promo_review_v1')
 THEN RAISE EXCEPTION 'recovery_requires_scoped_owner_approval_and_off'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(proof))<>13 THEN RAISE EXCEPTION 'recovery_requires_scoped_owner_approval_and_off'; END IF;
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=p_job FOR SHARE;
 IF NOT FOUND OR j.status IS DISTINCT FROM 'ingested' OR j.organization_id IS DISTINCT FROM p_org OR j.batch_id IS DISTINCT FROM 'batch_6b32de5c68bc8190921fba795cc6a74b' OR j.model IS DISTINCT FROM 'gpt-6.2-sol' OR j.actual_usd IS DISTINCT FROM 0.023517 OR j.reserved_usd<j.actual_usd
 OR NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger l WHERE l.ref='rss_wave2:'||p_job AND l.grant_id='openai_promo_editorial_review_2026_12_27' AND l.status='settled' AND l.actual_usd=j.actual_usd AND l.reserved_usd=j.actual_usd)
 THEN RAISE EXCEPTION 'recovery_job_or_ledger_mismatch'; END IF;
 SELECT count(*),count(*) FILTER(WHERE status='proposed'),count(*) FILTER(WHERE status='invalid'),coalesce(sum(actual_usd),0),
 encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'status',status,'actual_usd',actual_usd,'result_sha256',CASE WHEN result IS NULL THEN NULL ELSE encode(sha256(convert_to(result::text,'UTF8')),'hex') END) ORDER BY target_id)::text,'UTF8')),'hex')
 INTO n,good,invalid_n,usage_total,manifest_sha FROM rss_wave2_items WHERE job_id=p_job;
 IF n<>5 OR good<>3 OR invalid_n<>2 OR usage_total IS DISTINCT FROM j.actual_usd OR manifest_sha IS NULL OR proof->>'manifest_sha256' IS DISTINCT FROM manifest_sha
 OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND (i.lane IS DISTINCT FROM 'episode' OR i.actual_usd IS NULL OR i.actual_usd<0 OR i.actual_usd::text IN('NaN','Infinity','-Infinity') OR (i.status='invalid' AND i.result IS NOT NULL) OR i.request_line->'body'->'reasoning'->>'effort' IS DISTINCT FROM 'low' OR i.request_line->'body'->>'max_output_tokens' IS DISTINCT FROM '2400' OR i.request_line->'body'->>'model' IS DISTINCT FROM 'gpt-6.2-sol' OR i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)))
 THEN RAISE EXCEPTION 'recovery_manifest_or_current_source_mismatch'; END IF;
 -- Existing TypeScript validProposal is called before the RPC. Independently
 -- recheck exact structural/evidence/old-value constraints in SQL; no public
 -- mutation or claim of factual validation is possible through this queue.
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR (r->>'target_id') IS NULL OR jsonb_typeof(r->'candidate_index') IS DISTINCT FROM 'number' OR coalesce(r->>'candidate_index','') !~ '^[0-3]$' OR coalesce(r->>'response_sha256','') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'recovery_candidate_shape'; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(r))<>5 THEN RAISE EXCEPTION 'recovery_candidate_shape'; END IF;
  idx:=(r->>'candidate_index')::int;c:=r->'correction';
  SELECT * INTO item FROM rss_wave2_items WHERE job_id=p_job AND target_id=(r->>'target_id')::uuid AND status='invalid' AND result IS NULL;
  IF NOT FOUND OR item.fingerprint IS DISTINCT FROM r->>'fingerprint' OR item.snapshot IS DISTINCT FROM rss_wave2_input_v1(item.lane,item.target_id) THEN RAISE EXCEPTION 'recovery_candidate_source_cas'; END IF;
  IF jsonb_typeof(c) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'recovery_candidate_shape'; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(c))<>9 OR EXISTS(SELECT 1 FROM unnest(ARRAY['field','action','old_value','replacement','evidence_field','evidence','evidence_2','evidence_3','reason']) key WHERE jsonb_typeof(c->key) IS DISTINCT FROM 'string') THEN RAISE EXCEPTION 'recovery_candidate_shape'; END IF;
  f:=c->>'field';act:=c->>'action';old_v:=c->>'old_value';new_v:=c->>'replacement';evidence:=c->>'evidence';ef:=c->>'evidence_field';
  IF f NOT IN('ai_summary','seo_title','seo_description','person','organization','topic') OR act NOT IN('replace','add','remove','reclassify') OR ef NOT IN('title','description') OR length(old_v)>1200 OR length(evidence) NOT BETWEEN 4 AND 300 OR length(c->>'reason')>320 OR c->>'evidence_2'<>'' OR c->>'evidence_3'<>'' THEN RAISE EXCEPTION 'recovery_candidate_shape'; END IF;
  src:=item.snapshot->'source'->>ef; IF src IS NULL OR strpos(src,evidence)=0 THEN RAISE EXCEPTION 'recovery_exact_quote_required'; END IF;
  IF f IN('ai_summary','seo_title','seo_description') THEN
   field_limit:=CASE f WHEN 'ai_summary' THEN 900 WHEN 'seo_title' THEN 60 ELSE 160 END;
   IF act<>'replace' OR old_v IS DISTINCT FROM coalesce(item.snapshot->'current'->>f,'') OR btrim(new_v)='' OR new_v=old_v OR length(new_v)>field_limit THEN RAISE EXCEPTION 'recovery_scalar_contract'; END IF;
  ELSE
   prior:=item.snapshot->'current'->(CASE f WHEN 'person' THEN 'people' WHEN 'organization' THEN 'companies' ELSE 'topics' END);
   IF jsonb_typeof(prior) IS DISTINCT FROM 'array' OR length(new_v)>160 THEN RAISE EXCEPTION 'recovery_entity_contract'; END IF;
   IF act='reclassify' THEN
    IF f NOT IN('person','organization') OR new_v IS DISTINCT FROM (CASE f WHEN 'person' THEN 'organization' ELSE 'person' END) OR NOT (prior ? old_v) OR strpos(evidence,old_v)=0 THEN RAISE EXCEPTION 'recovery_entity_contract'; END IF;
   ELSIF act='add' THEN
    IF old_v<>'' OR btrim(new_v)='' OR (prior ? new_v) OR (f IN('person','organization') AND strpos(evidence,new_v)=0) THEN RAISE EXCEPTION 'recovery_entity_contract'; END IF;
   ELSE
    IF NOT (prior ? old_v) OR (act='remove' AND (new_v<>'' OR strpos(evidence,old_v)=0)) OR (act='replace' AND (btrim(new_v)='' OR new_v=old_v)) THEN RAISE EXCEPTION 'recovery_entity_contract'; END IF;
   END IF;
  END IF;
  k:=encode(sha256(convert_to(jsonb_build_array(item.target_id,f,act,old_v,new_v)::text,'UTF8')),'hex');
  IF k=ANY(keys) THEN RAISE EXCEPTION 'recovery_duplicate_candidate'; END IF; keys:=array_append(keys,k);
 END LOOP;
 -- Fail closed on overlapping scalar edits or entity name/action conflicts.
 IF EXISTS(WITH rows AS (SELECT value r,ordinality ord FROM jsonb_array_elements(p_rows) WITH ORDINALITY), pairs AS (SELECT a.r ar,b.r br FROM rows a JOIN rows b ON a.ord<b.ord AND a.r->>'target_id'=b.r->>'target_id') SELECT 1 FROM pairs WHERE
   (ar->'correction'->>'field'=br->'correction'->>'field' AND ar->'correction'->>'field' IN('ai_summary','seo_title','seo_description'))
   OR (ar->'correction'->>'field' NOT IN('ai_summary','seo_title','seo_description') AND br->'correction'->>'field' NOT IN('ai_summary','seo_title','seo_description')
    AND (CASE WHEN ar->'correction'->>'field' IN('person','organization') THEN 'entity' ELSE ar->'correction'->>'field' END)=(CASE WHEN br->'correction'->>'field' IN('person','organization') THEN 'entity' ELSE br->'correction'->>'field' END)
    AND EXISTS(SELECT 1 FROM unnest(ARRAY[ar->'correction'->>'old_value',CASE WHEN ar->'correction'->>'action'='reclassify' THEN '' ELSE ar->'correction'->>'replacement' END]) x,unnest(ARRAY[br->'correction'->>'old_value',CASE WHEN br->'correction'->>'action'='reclassify' THEN '' ELSE br->'correction'->>'replacement' END]) y WHERE btrim(x)<>'' AND btrim(y)<>'' AND lower(regexp_replace(btrim(x),'\s+',' ','g'))=lower(regexp_replace(btrim(y),'\s+',' ','g')))))
 THEN RAISE EXCEPTION 'recovery_conflicting_candidates'; END IF;
 IF proof->>'candidate_set_sha256' IS DISTINCT FROM rss_wave2_recovery_candidate_set_sha_v1(p_rows) OR proof->>'provider_output_file_sha256' IS DISTINCT FROM encode(sha256(convert_to(p_output_file,'UTF8')),'hex') THEN RAISE EXCEPTION 'recovery_preview_proof_changed'; END IF;
 SELECT count(*) INTO existing FROM rss_wave2_recovered_canary_corrections WHERE job_id=p_job;
 IF existing<>0 AND existing<>jsonb_array_length(p_rows) THEN RAISE EXCEPTION 'recovery_existing_manifest_mismatch'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  c:=r->'correction';k:=encode(sha256(convert_to(jsonb_build_array((r->>'target_id')::uuid,c->>'field',c->>'action',c->>'old_value',c->>'replacement')::text,'UTF8')),'hex');
  IF existing=0 THEN
   INSERT INTO rss_wave2_recovered_canary_corrections(job_id,target_id,fingerprint,correction_key,candidate_index,response_sha256,provider_output_file,correction,recovery_proof)
   VALUES(p_job,(r->>'target_id')::uuid,r->>'fingerprint',k,(r->>'candidate_index')::int,r->>'response_sha256',p_output_file,c,proof);
  ELSIF NOT EXISTS(SELECT 1 FROM rss_wave2_recovered_canary_corrections z WHERE z.job_id=p_job AND z.target_id=(r->>'target_id')::uuid AND z.correction_key=k AND z.fingerprint=r->>'fingerprint' AND z.candidate_index=(r->>'candidate_index')::int AND z.response_sha256=r->>'response_sha256' AND z.provider_output_file=p_output_file AND z.correction=c AND z.recovery_proof=proof) THEN RAISE EXCEPTION 'recovery_existing_manifest_mismatch'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) THEN RAISE EXCEPTION 'recovery_current_source_changed'; END IF;
 RETURN jsonb_build_object('queued',jsonb_array_length(p_rows),'already_queued',existing<>0,'independently_fact_validated',0,'applied',0);
END $$;
REVOKE ALL ON FUNCTION public.rss_wave2_queue_recovered_canary_v1(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rss_wave2_queue_recovered_canary_v1(uuid,text,text,jsonb) TO service_role;
