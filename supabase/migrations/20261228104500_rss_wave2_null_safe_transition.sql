-- Follow-up to 20261228100500: fail closed on nullable SQL conditions.
-- No data migration, existing reservations/jobs untouched, old controls/deadlines unchanged.
-- CREATE OR REPLACE retains the original service-role-only function ACLs.
CREATE OR REPLACE FUNCTION public.rss_wave2_input_v1(p_lane text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE e episodes; p podcasts; c episode_clean_text; s jsonb; proof jsonb; raw_text text; samples jsonb; show_text text;
BEGIN
 IF p_lane='episode' THEN
  SELECT * INTO e FROM episodes WHERE id=p_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO p FROM podcasts WHERE id=e.podcast_id;
  SELECT * INTO c FROM episode_clean_text WHERE episode_id=p_id;
  raw_text:=btrim(coalesce(e.description,''));
  IF p.language_decision IS DISTINCT FROM 'accept_hungarian' OR p.rss_status IS DISTINCT FROM 'active'
   OR e.is_prefetch_placeholder IS DISTINCT FROM false
   OR episode_ingest_excluded_v1(to_jsonb(e)) IS DISTINCT FROM false
   OR NOT (coalesce(e.audio_url,'') ~ '^https?://' OR coalesce(e.youtube_url,'') ~ '^https?://' OR coalesce(e.spotify_url,'') ~ '^https?://' OR coalesce(e.apple_url,'') ~ '^https?://')
   OR c.source_type IS DISTINCT FROM 'rss' OR c.quality_status IS DISTINCT FROM 'valid'
   OR coalesce(c.cleaner_method,'') NOT LIKE 'deterministic_v4%'
   OR c.source_hash IS NULL OR c.source_hash NOT IN
      (encode(sha256(convert_to(c.cleaner_method||'::'||raw_text,'UTF8')),'hex'),encode(sha256(convert_to(c.cleaner_method||'::rss::'||raw_text,'UTF8')),'hex'))
   OR char_length(btrim(coalesce(c.cleaned_text,'')))<150 OR raw_text=''
   OR octet_length(raw_text)>12000 OR octet_length(coalesce(c.cleaned_text,''))>12000
   OR (SELECT count(*) FROM (SELECT 1 FROM episodes other WHERE other.podcast_id=e.podcast_id AND other.description=e.description LIMIT 3) same_show)>=3
   OR coalesce(e.entity_extraction_evidence->>'source','') ~* '(manual|human|editorial|literary|external_review)'
   OR EXISTS(SELECT 1 FROM legacy_editorial_review_items i WHERE i.episode_id=e.id)
   OR EXISTS(SELECT 1 FROM promo_editorial_review_items i WHERE i.episode_id=e.id)
   OR EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log i WHERE i.episode_id=e.id)
   OR EXISTS(SELECT 1 FROM ai_enrichment_jobs j WHERE j.target_type='episode' AND j.target_id=e.id AND j.status NOT IN('done','failed'))
   -- Never transfer transcript-derived review reference text.
   OR e.ai_summary_source IS DISTINCT FROM 'description'
  THEN RETURN NULL; END IF;
  s:=jsonb_build_object('lane','episode','id',p_id,
    'source',jsonb_build_object('title',coalesce(e.title,''),'description',c.cleaned_text),
    'current',jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'people',coalesce(to_jsonb(e.people),'[]'::jsonb),'companies',coalesce(to_jsonb(e.companies),'[]'::jsonb),'topics',coalesce(to_jsonb(e.topics),'[]'::jsonb)),
    'context',jsonb_build_object('published_at',e.published_at,'show_title',p.title));
  proof:=jsonb_build_object('raw_description',e.description,'source_hash',c.source_hash,'cleaner_method',c.cleaner_method,'quality_version',c.quality_version,'podcast_id',p.id,
    'source_url',e.episode_url,'published_at',e.published_at,'summary_source',e.ai_summary_source,'entity_evidence',e.entity_extraction_evidence,
    'derivation_state',(SELECT to_jsonb(d) FROM episode_derivation_state d WHERE d.episode_id=e.id));
 ELSIF p_lane='show' THEN
  SELECT * INTO p FROM podcasts WHERE id=p_id;
  IF NOT FOUND OR p.language_decision IS DISTINCT FROM 'accept_hungarian' OR p.rss_status IS DISTINCT FROM 'active'
   OR p.ai_category_needs_review IS DISTINCT FROM true OR coalesce(p.rss_url,'') !~ '^https?://'
  THEN RETURN NULL; END IF;
  -- Stored show.description can contain scout-generated fallback text.
  -- Use three distinct current verified RSS episodes instead, never that text.
  SELECT jsonb_agg(to_jsonb(z) ORDER BY z.published_at DESC NULLS LAST,z.episode_id) INTO samples
  FROM (SELECT * FROM (
    SELECT DISTINCT ON (e2.description) e2.id AS episode_id,e2.title, c2.cleaned_text AS description,
      e2.published_at,c2.source_hash,c2.cleaner_method,c2.quality_version
    FROM episodes e2 JOIN episode_clean_text c2 ON c2.episode_id=e2.id
    WHERE e2.podcast_id=p.id AND e2.is_prefetch_placeholder=false AND NOT episode_ingest_excluded_v1(to_jsonb(e2))
      AND (coalesce(e2.audio_url,'') ~ '^https?://' OR coalesce(e2.youtube_url,'') ~ '^https?://' OR coalesce(e2.spotify_url,'') ~ '^https?://' OR coalesce(e2.apple_url,'') ~ '^https?://')
      AND c2.source_type='rss' AND c2.quality_status='valid' AND c2.cleaner_method LIKE 'deterministic_v4%'
      AND c2.source_hash IN (encode(sha256(convert_to(c2.cleaner_method||'::'||btrim(coalesce(e2.description,'')),'UTF8')),'hex'),encode(sha256(convert_to(c2.cleaner_method||'::rss::'||btrim(coalesce(e2.description,'')),'UTF8')),'hex'))
      AND char_length(btrim(coalesce(c2.cleaned_text,'')))>=150 AND octet_length(coalesce(c2.cleaned_text,''))<=1800 AND octet_length(coalesce(e2.title,''))<=300
    ORDER BY e2.description,e2.published_at DESC NULLS LAST,e2.id
   ) unique_sources ORDER BY published_at DESC NULLS LAST,episode_id LIMIT 3) z;
  IF coalesce(jsonb_array_length(samples),0)<>3 THEN RETURN NULL; END IF;
  SELECT string_agg((srow->>'title')||E'\n'||(srow->>'description'),E'\n\n---RSS-EPISODE---\n\n' ORDER BY ord) INTO show_text FROM jsonb_array_elements(samples) WITH ORDINALITY t(srow,ord);
  s:=jsonb_build_object('lane','show','id',p_id,'source',jsonb_build_object('title',coalesce(p.title,''),'description',show_text),
    'current',jsonb_build_object('category',p.category),'context',jsonb_build_object('source_kind','three_recent_verified_rss_episodes'));
  proof:=jsonb_build_object('rss_url',p.rss_url,'category_at',p.ai_category_at,'category_model',p.ai_category_model,'sample_proof',samples);
 ELSE RETURN NULL; END IF;
 IF s->'source'->>'title'='' THEN RETURN NULL; END IF;
 RETURN s||jsonb_build_object('fingerprint',encode(sha256(convert_to((s||proof)::text,'UTF8')),'hex'));
END $$;

CREATE OR REPLACE FUNCTION public.rss_wave2_allowed_v1(p_org text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT coalesce((promo_unified_account_ok_v1()
 AND now()+interval '25 hours'<promo_editorial_expiry_v1()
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

CREATE OR REPLACE FUNCTION public.rss_wave2_reserve_v1(p_job uuid,p_lane text,p_org text,p_lines jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE l jsonb; b jsonb; s jsonb; v_id uuid; amount numeric:=0; ga external_ai_budget_grants; ctl jsonb;
 existing numeric; wave numeric; initial numeric; pending numeric; tokens bigint:=0; queued_tokens bigint;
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
   OR b->>'model' IS DISTINCT FROM 'gpt-6.2-sol' OR b->>'max_output_tokens' IS DISTINCT FROM '800'
   OR b->>'store' IS DISTINCT FROM 'false' OR b->'reasoning'->>'effort' IS DISTINCT FROM 'none'
   OR b ? 'tools' OR b ? 'previous_response_id' OR octet_length(b::text)+1024>16000
   OR s IS DISTINCT FROM rss_wave2_input_v1(p_lane,v_id)
   OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.lane=p_lane AND i.target_id=v_id)
  THEN RAISE EXCEPTION 'invalid_or_stale_input'; END IF;
  tokens:=tokens+octet_length(b::text)+1024;
  amount:=amount+(octet_length(b::text)+1024+800*5)::numeric/1000000;
 END LOOP;
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO existing FROM external_ai_budget_ledger WHERE grant_id=ga.id AND status<>'released';
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO initial FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released';
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO wave FROM external_ai_budget_ledger WHERE grant_id=ga.id AND ref LIKE 'rss_wave2:%' AND status<>'released';
 -- Fresh balance check counts all currently unsettled work AND all spend settled since verified snapshot (may double-count conservatively).
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO pending FROM external_ai_budget_ledger
 WHERE grant_id IN (ga.id,'openai_legacy_editorial_review_2026_12_27') AND (status='reserved' OR (status='settled' AND updated_at>=(ctl->>'verified_balance_at')::timestamptz));
 SELECT coalesce(sum(octet_length((i.request_line->'body')::text)+1024),0) INTO queued_tokens FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id WHERE j.status<>'ingested';
 IF queued_tokens+tokens>(ctl->>'available_batch_input_tokens')::bigint THEN RAISE EXCEPTION 'wave_model_queue_cap'; END IF;
 IF initial>5 OR amount+existing>least(185,ga.total_cap_usd,ga.legacy_cap_usd,ga.account_ceiling_usd,ga.daily_cap_usd,190-initial)
 OR wave+amount>least(120,(ctl->>'authorized_cap_usd')::numeric)
 OR pending+amount>(ctl->>'available_promo_credit_usd')::numeric THEN RAISE EXCEPTION 'wave_budget_cap'; END IF;
 INSERT INTO rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(p_job,p_lane,'reserved',p_org,'gpt-6.2-sol',amount);
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('rss_wave2:'||p_job,ga.id,'legacy',amount,'reserved');
 FOR l IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  s:=(l->'body'->>'input')::jsonb;
  INSERT INTO rss_wave2_items(job_id,lane,target_id,fingerprint,snapshot,request_line,custom_id)
  VALUES(p_job,p_lane,(s->>'id')::uuid,s->>'fingerprint',s,l,l->>'custom_id');
 END LOOP;
 RETURN amount;
END $$;

CREATE OR REPLACE FUNCTION public.rss_wave2_transition_v1(p_job uuid,p_org text,p_from text,p_to text,p_file text DEFAULT NULL,p_batch text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j rss_wave2_jobs;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=p_job AND organization_id=p_org AND status=p_from FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Unknown SQL booleans must never authorize a state transition. IDs can
 -- only be attached at their exact phase; a conflicting or NULL provider ID
 -- must not advance the job or alter its held reservation.
 IF ((p_from='reserved' AND p_to='uploading' AND p_file IS NULL AND p_batch IS NULL AND j.input_file IS NULL AND j.batch_id IS NULL)
 OR (p_from='uploading' AND p_to='submitting' AND p_file ~ '^file-[A-Za-z0-9_-]+$' AND p_batch IS NULL AND j.input_file IS NULL AND j.batch_id IS NULL)
 OR (p_from='submitting' AND p_to='submitted' AND p_file IS NULL AND p_batch ~ '^batch_[A-Za-z0-9_-]+$' AND j.input_file ~ '^file-[A-Za-z0-9_-]+$' AND j.batch_id IS NULL)) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM external_ai_budget_ledger WHERE ref='rss_wave2:'||p_job AND grant_id='openai_promo_editorial_review_2026_12_27' AND status='reserved' AND reserved_usd=j.reserved_usd) THEN RETURN false; END IF;
 IF p_to IN('uploading','submitting') THEN
  IF rss_wave2_allowed_v1(p_org) IS DISTINCT FROM true
  OR EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=p_job AND i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) THEN RETURN false; END IF;
 END IF;
 UPDATE rss_wave2_jobs SET status=p_to,input_file=coalesce(p_file,input_file),batch_id=coalesce(p_batch,batch_id),updated_at=now() WHERE id=p_job;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.rss_wave2_import_v1(p_job uuid,p_custom text,p_result jsonb,p_status text,p_cost numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i rss_wave2_items; live jsonb;
BEGIN
 IF p_status IS NULL OR p_status NOT IN('proposed','no_change','insufficient_source','invalid','provider_error','missing_output') OR (p_cost IS NOT NULL AND (p_cost<0 OR p_cost::text IN('NaN','Infinity','-Infinity'))) OR NOT EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE id=p_job AND status='submitted') THEN RETURN false; END IF;
 IF p_status='proposed' THEN
  IF jsonb_typeof(p_result) IS DISTINCT FROM 'object' OR p_result->>'decision' IS DISTINCT FROM 'review_needed' OR jsonb_typeof(p_result->'corrections') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_result->'corrections') NOT BETWEEN 1 AND 4 THEN RETURN false; END IF;
 END IF;
 SELECT * INTO i FROM rss_wave2_items WHERE job_id=p_job AND custom_id=p_custom FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF i.status<>'pending' THEN RETURN true; END IF;
 live:=rss_wave2_input_v1(i.lane,i.target_id);
 IF live IS DISTINCT FROM i.snapshot THEN p_status:='stale';p_result:=NULL; END IF;
 UPDATE rss_wave2_items SET status=p_status,result=CASE WHEN p_status='proposed' THEN p_result ELSE NULL END,actual_usd=p_cost WHERE job_id=p_job AND custom_id=p_custom;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.rss_wave2_settle_v1(p_job uuid)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE j rss_wave2_jobs; n numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('external_ai_budget',0));
 SELECT * INTO j FROM rss_wave2_jobs WHERE id=p_job FOR UPDATE;
 IF j.status='ingested' THEN RETURN j.actual_usd; END IF;
 IF j.status IS DISTINCT FROM 'submitted' OR EXISTS(SELECT 1 FROM rss_wave2_items WHERE job_id=p_job AND status='pending') THEN RAISE EXCEPTION 'incomplete_import'; END IF;
 SELECT coalesce(sum(actual_usd),0) INTO n FROM rss_wave2_items WHERE job_id=p_job;
 IF EXISTS(SELECT 1 FROM rss_wave2_items WHERE job_id=p_job AND actual_usd IS NULL) THEN n:=greatest(n,j.reserved_usd); END IF;
 UPDATE external_ai_budget_ledger SET actual_usd=n,reserved_usd=n,status='settled',updated_at=now() WHERE ref='rss_wave2:'||p_job AND grant_id='openai_promo_editorial_review_2026_12_27' AND status='reserved' AND reserved_usd=j.reserved_usd;
 IF NOT FOUND THEN RAISE EXCEPTION 'missing_ledger'; END IF;
 UPDATE rss_wave2_jobs SET actual_usd=n,status='ingested',updated_at=now() WHERE id=p_job;
 RETURN n;
END $$;
