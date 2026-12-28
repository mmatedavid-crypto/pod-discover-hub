-- TEMPORARY rehearsal (rss wave2 review-only). Always ends in a deliberate exception: nothing is kept.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='100s';
CREATE TEMP TABLE rh15(k text primary key, v jsonb) ON COMMIT DROP;
CREATE FUNCTION pg_temp.rh_snap() RETURNS jsonb LANGUAGE sql AS $h$
 SELECT jsonb_build_object(
  'otherfn',(SELECT md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc)||coalesce(p.proacl::text,''),'|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname NOT LIKE 'rss\_wave2\_%'),
  'rels',(SELECT md5(string_agg(c.relname||c.relkind::text||coalesce(c.relacl::text,'')||c.relrowsecurity::text,'|' ORDER BY c.relname)) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relname NOT LIKE 'rss\_wave2\_%'),
  'wave_acl',(SELECT md5(string_agg(p.oid::regprocedure::text||coalesce(p.proacl::text,'')||p.prosecdef::text||p.provolatile::text||coalesce(p.proconfig::text,'')||pg_get_userbyid(p.proowner)||p.prorettype::regtype::text,'|' ORDER BY p.oid::regprocedure::text)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'rss\_wave2\_%')
     ||(SELECT md5(string_agg(c.relname||c.relkind::text||coalesce(c.relacl::text,'')||c.relrowsecurity::text||(SELECT count(*) FROM pg_policy pl WHERE pl.polrelid=c.oid)::text,'|' ORDER BY c.relname)) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relname LIKE 'rss\_wave2\_%'),
  'wave_cols',(SELECT md5(string_agg(table_name||column_name||data_type||is_nullable||coalesce(column_default,''),'|' ORDER BY table_name,ordinal_position)) FROM information_schema.columns WHERE table_schema='public' AND table_name LIKE 'rss\_wave2\_%'),
  'wave_rows',(SELECT count(*) FROM public.rss_wave2_jobs)+(SELECT count(*) FROM public.rss_wave2_items),
  'policies',(SELECT count(*) FROM pg_policies WHERE schemaname='public'),
  'views',(SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('v','m')),
  'triggers',(SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal),
  'legacy_jobs',(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM public.legacy_editorial_review_jobs t),
  'promo_jobs',(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM public.promo_editorial_review_jobs t),
  'legacy_items',(SELECT count(*) FROM public.legacy_editorial_review_items),
  'promo_items',(SELECT count(*) FROM public.promo_editorial_review_items),
  'ledger',(SELECT md5(string_agg(t::text,'|' ORDER BY t.ref)) FROM public.external_ai_budget_ledger t WHERE t.ref NOT LIKE 'rss_wave2:%' AND t.ref NOT LIKE 'rh15%'),
  'grants',(SELECT md5(string_agg(t::text,'|' ORDER BY t.id)) FROM public.external_ai_budget_grants t),
  'ctl',(SELECT md5(string_agg(key||value::text,'|' ORDER BY key)) FROM public.app_settings WHERE key IN ('promo_editorial_review_controls','background_jobs')))$h$;
CREATE FUNCTION pg_temp.rh_try(q text, r text DEFAULT 'service_role') RETURNS text LANGUAGE plpgsql AS $h$
DECLARE o text; BEGIN
 BEGIN
  EXECUTE format('SET LOCAL ROLE %I', r);
  EXECUTE q INTO o;
  RESET ROLE; RETURN coalesce(o,'NULL');
 EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END;
END $h$;
CREATE FUNCTION pg_temp.rh_line(s jsonb, tamper jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql AS $h$
DECLARE b jsonb; BEGIN
 b := jsonb_build_object('model','gpt-6.2-sol','store',false,'reasoning',jsonb_build_object('effort','none'),'max_output_tokens',800,'instructions','','input','','text',jsonb_build_object('format',jsonb_build_object('type','json_schema','name','rss_editorial_review','strict',true)));
 b := b || jsonb_build_object('instructions',repeat('x',greatest(0,3317-octet_length(b::text))),'input',s::text) || tamper;
 RETURN jsonb_build_object('custom_id','dec28_rss_review_only_v1|'||(s->>'lane')||'|'||(s->>'id')||'|'||(s->>'fingerprint'),'method','POST','url','/v1/responses','body',b);
END $h$;
CREATE FUNCTION pg_temp.rh_lock() RETURNS boolean LANGUAGE sql AS $h$
 SELECT EXISTS(SELECT 1 FROM pg_locks l WHERE l.locktype='advisory' AND l.pid=pg_backend_pid() AND l.granted AND l.objsubid=1
   AND ((l.classid::bigint<<32)|l.objid::bigint)=hashtextextended('external_ai_budget',0))$h$;
CREATE FUNCTION pg_temp.rh_state() RETURNS text LANGUAGE sql VOLATILE AS $h$
 SELECT md5(coalesce((SELECT string_agg(j::text,'|' ORDER BY j.id) FROM public.rss_wave2_jobs j),''))||md5(coalesce((SELECT string_agg(i::text,'|' ORDER BY i.custom_id) FROM public.rss_wave2_items i),''))
   ||md5(coalesce((SELECT string_agg(l::text,'|' ORDER BY l.ref) FROM public.external_ai_budget_ledger l WHERE l.ref LIKE 'rss_wave2:%'),''))$h$;
CREATE FUNCTION pg_temp.rh_deny(tag text, q text, expect text DEFAULT 'false') RETURNS text LANGUAGE plpgsql AS $h$
DECLARE s0 text; s1 text; o text; BEGIN
 s0 := pg_temp.rh_state(); o := pg_temp.rh_try(q); s1 := pg_temp.rh_state();
 RETURN CASE WHEN o NOT LIKE expect THEN tag||' got '||left(o,60) WHEN s0 IS DISTINCT FROM s1 THEN tag||' changed state' ELSE NULL END;
END $h$;
CREATE FUNCTION pg_temp.rh_tq(job uuid, org text, f text, t text, file text DEFAULT NULL, batch text DEFAULT NULL) RETURNS text LANGUAGE sql AS $h$
 SELECT format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L,%L,%L)',job,org,f,t,file,batch)$h$;
CREATE FUNCTION pg_temp.rh_iq(job uuid, custom text, result text, status text, cost text) RETURNS text LANGUAGE sql AS $h$
 SELECT format('SELECT public.rss_wave2_import_v1(%L,%L,%L,%L,%L)',job,custom,result,status,cost)$h$;
DO $pre$ BEGIN INSERT INTO rh15 VALUES('snap',pg_temp.rh_snap()); END $pre$;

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

DO $post$
DECLARE res jsonb:='{}'; fails text[]:='{}'; findings text[]:='{}'; adv int:=0; held text; ok int:=0; t0 timestamptz:=clock_timestamp(); t1 timestamptz;
 s0 jsonb; s1 jsonb; kk text; r record; role_ text; q text; n int; n2 int; n3 int; txt text; vid uuid;
 org text; cand uuid[]; allsn jsonb[]:='{}'; eps uuid[]:='{}'; sn jsonb[]:='{}'; s jsonb; lines jsonb; exp numeric; amt numeric;
 show_id uuid; show_s jsonb; showpos int:=0; showchk int:=0; sep text:=E'\n\n---RSS-EPISODE---\n\n';
 j1 uuid:=gen_random_uuid(); j2 uuid:=gen_random_uuid(); j3 uuid:=gen_random_uuid(); j4 uuid:=gen_random_uuid(); jx uuid:=gen_random_uuid();
 ctl jsonb; pub0 text; pub1 text; promo_sum numeric; den jsonb:='{}'; neg jsonb:='{}'; gate jsonb:='{}'; cap jsonb:='{}'; rsv jsonb:='{}'; trn jsonb:='{}'; imp jsonb:='{}';
 qs text[]:=ARRAY['SELECT count(*) FROM public.rss_wave2_jobs','SELECT count(*) FROM public.rss_wave2_items',
  $$INSERT INTO public.rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd) VALUES(gen_random_uuid(),'episode','reserved','org-x','gpt-6.2-sol',1)$$,
  $$UPDATE public.rss_wave2_jobs SET status='ingested'$$,'DELETE FROM public.rss_wave2_items',$$UPDATE public.rss_wave2_items SET status='proposed'$$,
  $$SELECT public.rss_wave2_input_v1('episode',gen_random_uuid())$$,$$SELECT count(*) FROM public.rss_wave2_inputs_v1('episode',ARRAY[gen_random_uuid()])$$,
  $$SELECT public.rss_wave2_allowed_v1('org-x')$$,$$SELECT public.rss_wave2_reserve_v1(gen_random_uuid(),'episode','org-x','[]')$$,
  $$SELECT public.rss_wave2_transition_v1(gen_random_uuid(),'org-x','reserved','uploading')$$,$$SELECT public.rss_wave2_import_v1(gen_random_uuid(),'x',NULL,'invalid',0)$$,
  $$SELECT public.rss_wave2_settle_v1(gen_random_uuid())$$,'SELECT public.rss_wave2_status_v1()'];
BEGIN
 s0 := (SELECT t.v FROM rh15 t WHERE t.k='snap');
 -- 1) catalog
 res := res || jsonb_build_object('tables',(SELECT jsonb_object_agg(c.relname, jsonb_build_object('rls',c.relrowsecurity,'acl',c.relacl::text,'policies',(SELECT count(*) FROM pg_policy pl WHERE pl.polrelid=c.oid))) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname LIKE 'rss\_wave2\_%'),
  'fns',(SELECT jsonb_object_agg(p.proname, p.proacl::text||' secdef='||p.prosecdef) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'rss\_wave2\_%'));
 SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname LIKE 'rss\_wave2\_%' AND c.relrowsecurity AND NOT EXISTS(SELECT 1 FROM pg_policy pl WHERE pl.polrelid=c.oid);
 IF n<>2 THEN fails := fails || ('tables rls/policies n='||n); ELSE ok:=ok+1; END IF;
 SELECT count(*), count(*) FILTER (WHERE p.prosecdef OR p.proacl IS NULL OR p.proacl::text ~ '[{,]=X' OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR NOT has_function_privilege('service_role',p.oid,'EXECUTE')) INTO n,n2 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'rss\_wave2\_%';
 IF n<>8 OR n2<>0 THEN fails := fails || ('function acl n='||n||' bad='||n2); ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('tbl_priv',(SELECT jsonb_object_agg(ro||':'||tb, coalesce((SELECT string_agg(pr,',') FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) pr WHERE has_table_privilege(ro,'public.'||tb,pr)),'')) FROM unnest(ARRAY['anon','authenticated','readonly_codex','service_role']) ro, unnest(ARRAY['rss_wave2_jobs','rss_wave2_items']) tb),
  'readonly_codex_fn_exec',(SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'rss\_wave2\_%' AND has_function_privilege('readonly_codex',p.oid,'EXECUTE')));
 IF EXISTS(SELECT 1 FROM jsonb_each_text(res->'tbl_priv') x WHERE (x.key LIKE 'anon:%' OR x.key LIKE 'authenticated:%') AND x.value<>'') THEN fails := fails || 'anon/auth table privilege'::text; ELSE ok:=ok+1; END IF;
 -- 2) real role execution
 FOREACH role_ IN ARRAY ARRAY['anon','authenticated','readonly_codex'] LOOP
   n:=0; n2:=0; n3:=0;
   FOREACH q IN ARRAY qs LOOP
     BEGIN
       EXECUTE format('SET LOCAL ROLE %I',role_); EXECUTE q; RESET ROLE; n2:=n2+1;
       IF role_<>'readonly_codex' THEN fails := fails || ('not denied: '||role_||' '||left(q,60)); END IF;
     EXCEPTION WHEN insufficient_privilege THEN RESET ROLE; n:=n+1;
       WHEN OTHERS THEN RESET ROLE; n3:=n3+1; IF role_<>'readonly_codex' THEN fails := fails || ('role '||role_||' '||SQLSTATE||' '||left(q,50)); END IF; END;
   END LOOP;
   den := den || jsonb_build_object(role_, jsonb_build_object('denied_42501',n,'ran',n2,'other_error',n3));
 END LOOP;
 res := res || jsonb_build_object('role_exec',den);
 -- 3) real sources
 SELECT value->>'verified_organization_id' INTO org FROM public.app_settings WHERE key='promo_editorial_review_controls';
 cand := ARRAY(SELECT e.id FROM public.episodes e JOIN public.podcasts p ON p.id=e.podcast_id JOIN public.episode_clean_text c ON c.episode_id=e.id
   WHERE p.language_decision='accept_hungarian' AND p.rss_status='active' AND e.published_at>now()-interval '45 days' AND e.published_at<=now()
     AND c.source_type='rss' AND c.quality_status='valid' AND c.cleaner_method LIKE 'deterministic_v4%' AND e.ai_summary_source='description' AND e.is_prefetch_placeholder=false
     AND octet_length(c.cleaned_text) BETWEEN 300 AND 3500
   ORDER BY e.published_at DESC NULLS LAST, e.id LIMIT 120);
 t1 := clock_timestamp();
 SET LOCAL ROLE service_role;
 FOREACH vid IN ARRAY cand LOOP s := public.rss_wave2_input_v1('episode',vid); IF s IS NOT NULL THEN allsn := allsn || s; END IF; END LOOP;
 RESET ROLE;
 res := res || jsonb_build_object('episode_prefilter',coalesce(array_length(cand,1),0),'episode_admitted',coalesce(array_length(allsn,1),0),'episode_scan_ms',round(extract(epoch from clock_timestamp()-t1)*1000));
 FOREACH s IN ARRAY allsn LOOP
   IF coalesce(array_length(eps,1),0)<7 AND octet_length((pg_temp.rh_line(s)->'body')::text)+1024<=16000 THEN eps := eps || (s->>'id')::uuid; sn := sn || s; END IF;
 END LOOP;
 IF coalesce(array_length(eps,1),0)<7 THEN RAISE EXCEPTION 'ROLLED_BACK_REHEARSAL not enough admitted fixtures: % res=%', coalesce(array_length(eps,1),0), res; END IF;
 FOR n IN 1..3 LOOP
   s := sn[n];
   SELECT count(*) INTO n2 FROM public.episodes e JOIN public.episode_clean_text c ON c.episode_id=e.id JOIN public.podcasts p ON p.id=e.podcast_id
    WHERE e.id=eps[n] AND s->'source'->>'description'=c.cleaned_text AND s->'source'->>'title'=e.title
      AND c.source_hash IN (encode(sha256(convert_to(c.cleaner_method||'::'||btrim(coalesce(e.description,'')),'UTF8')),'hex'),encode(sha256(convert_to(c.cleaner_method||'::rss::'||btrim(coalesce(e.description,'')),'UTF8')),'hex'))
      AND (coalesce(e.audio_url,'')~'^https?://' OR coalesce(e.youtube_url,'')~'^https?://' OR coalesce(e.spotify_url,'')~'^https?://' OR coalesce(e.apple_url,'')~'^https?://')
      AND p.language_decision='accept_hungarian' AND e.ai_summary_source='description';
   IF n2<>1 OR s->>'fingerprint' !~ '^[a-f0-9]{64}$' OR s IS DISTINCT FROM public.rss_wave2_input_v1('episode',eps[n])
      OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(s) k)<>ARRAY['context','current','fingerprint','id','lane','source']
      OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(s->'source') k)<>ARRAY['description','title']
      OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(s->'current') k)<>ARRAY['ai_summary','companies','people','seo_description','seo_title','topics']
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(s->'context') k WHERE k NOT IN ('published_at','show_title'))
   THEN fails := fails || ('positive source check '||n||' n2='||n2); ELSE ok:=ok+1; END IF;
 END LOOP;
 res := res || jsonb_build_object('fixture_distinct_shows',(SELECT count(DISTINCT podcast_id) FROM public.episodes WHERE id=ANY(eps)));
 -- 3b) exclusions on one admitted episode, each undone immediately
 FOR r IN SELECT * FROM (VALUES
   ('no_media',format('UPDATE public.episodes SET audio_url=NULL,youtube_url=NULL,spotify_url=NULL,apple_url=NULL WHERE id=%L',eps[7])),
   ('transcript_summary',format($$UPDATE public.episodes SET ai_summary_source='transcript' WHERE id=%L$$,eps[7])),
   ('source_drift',format($$UPDATE public.episodes SET description=description||' rh15' WHERE id=%L$$,eps[7])),
   ('placeholder',format('UPDATE public.episodes SET is_prefetch_placeholder=true WHERE id=%L',eps[7])),
   ('language_rejected',format($$UPDATE public.podcasts SET language_decision='reject_foreign' WHERE id=(SELECT podcast_id FROM public.episodes WHERE id=%L)$$,eps[7])),
   ('feed_inactive',format($$UPDATE public.podcasts SET rss_status='dead' WHERE id=(SELECT podcast_id FROM public.episodes WHERE id=%L)$$,eps[7])),
   ('clean_text_not_rss',format($$UPDATE public.episode_clean_text SET source_type='youtube' WHERE episode_id=%L$$,eps[7])),
   ('clean_text_invalid',format($$UPDATE public.episode_clean_text SET quality_status='pending' WHERE episode_id=%L$$,eps[7])),
   ('pending_generic_job',format($$INSERT INTO public.ai_enrichment_jobs(kind,target_type,target_id,priority,input_hash) VALUES('rh15_probe','episode',%L,0,'rh15')$$,eps[7]))
  ) x(tag,stmt) LOOP
   txt := NULL;
   BEGIN
     EXECUTE r.stmt; GET DIAGNOSTICS n=ROW_COUNT;
     txt := CASE WHEN n<>1 THEN 'rows='||n WHEN public.rss_wave2_input_v1('episode',eps[7]) IS NULL THEN 'excluded' ELSE 'STILL_ADMITTED' END;
     RAISE EXCEPTION 'rh15_undo';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN txt := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
   neg := neg || jsonb_build_object(r.tag,txt);
   IF txt='excluded' THEN ok:=ok+1; ELSIF txt='STILL_ADMITTED' OR txt LIKE 'rows=%' THEN fails := fails || ('exclusion '||r.tag||' '||txt); END IF;
 END LOOP;
 IF public.rss_wave2_input_v1('episode',eps[7]) IS DISTINCT FROM sn[7] THEN fails := fails || 'exclusion undo failed'::text; ELSE ok:=ok+1; END IF;
 SELECT count(*), count(public.rss_wave2_input_v1('episode',z.episode_id)) INTO n,n2 FROM (SELECT DISTINCT episode_id FROM public.promo_editorial_review_items LIMIT 40) z;
 SELECT count(*), count(public.rss_wave2_input_v1('episode',z.episode_id)) INTO n3,showchk FROM (SELECT DISTINCT episode_id FROM public.legacy_editorial_review_items LIMIT 40) z;
 neg := neg || jsonb_build_object('prior_promo_rows',n||' checked, '||n2||' admitted','prior_legacy_rows',n3||' checked, '||showchk||' admitted','unknown_id',public.rss_wave2_input_v1('episode',gen_random_uuid()) IS NULL,'unknown_lane',public.rss_wave2_input_v1('other',eps[1]) IS NULL);
 IF n=0 OR n2<>0 OR n3=0 OR showchk<>0 OR NOT (neg->>'unknown_id')::boolean OR NOT (neg->>'unknown_lane')::boolean THEN fails := fails || 'prior rows / unknown id admitted'::text; ELSE ok:=ok+1; END IF;
 -- 3c) show lane
 showchk:=0; t1 := clock_timestamp();
 FOR r IN SELECT id FROM public.podcasts WHERE language_decision='accept_hungarian' AND rss_status='active' AND ai_category_needs_review ORDER BY id LIMIT 40 LOOP
   showchk:=showchk+1; s := public.rss_wave2_input_v1('show',r.id);
   IF s IS NOT NULL THEN showpos:=showpos+1; IF show_s IS NULL AND octet_length((pg_temp.rh_line(s)->'body')::text)+1024<=16000 THEN show_s:=s; show_id:=r.id; END IF; END IF;
 END LOOP;
 res := res || jsonb_build_object('show_checked',showchk,'show_admitted',showpos,'show_scan_ms',round(extract(epoch from clock_timestamp()-t1)*1000));
 IF show_s IS NULL THEN fails := fails || 'no admitted show fixture'::text;
 ELSE
   SELECT count(DISTINCT seg), count(DISTINCT e2.id), count(*) FILTER (WHERE octet_length(c2.cleaned_text)>1800) INTO n,n2,n3
   FROM unnest(string_to_array(show_s->'source'->>'description',sep)) seg JOIN public.episodes e2 ON e2.podcast_id=show_id JOIN public.episode_clean_text c2 ON c2.episode_id=e2.id
   WHERE e2.title||E'\n'||c2.cleaned_text=seg AND c2.source_type='rss' AND c2.quality_status='valid' AND e2.is_prefetch_placeholder=false
     AND c2.source_hash IN (encode(sha256(convert_to(c2.cleaner_method||'::'||btrim(coalesce(e2.description,'')),'UTF8')),'hex'),encode(sha256(convert_to(c2.cleaner_method||'::rss::'||btrim(coalesce(e2.description,'')),'UTF8')),'hex'))
     AND (coalesce(e2.audio_url,'')~'^https?://' OR coalesce(e2.youtube_url,'')~'^https?://' OR coalesce(e2.spotify_url,'')~'^https?://' OR coalesce(e2.apple_url,'')~'^https?://');
   res := res || jsonb_build_object('show_segments',array_length(string_to_array(show_s->'source'->>'description',sep),1),'show_segments_verified',n,'show_matching_episodes',n2,
     'show_uses_stored_show_description',(SELECT length(coalesce(p.description,''))>=60 AND position(p.description in show_s->'source'->>'description')>0 FROM public.podcasts p WHERE p.id=show_id),
     'show_current_keys',(SELECT jsonb_agg(k) FROM jsonb_object_keys(show_s->'current') k),'show_stable',show_s IS NOT DISTINCT FROM public.rss_wave2_input_v1('show',show_id));
   IF n<>3 OR n2<3 OR n3<>0 OR array_length(string_to_array(show_s->'source'->>'description',sep),1)<>3 OR (res->>'show_uses_stored_show_description')::boolean OR res->'show_current_keys'<>'["category"]'::jsonb OR NOT (res->>'show_stable')::boolean
     OR (SELECT count(DISTINCT seg) FROM unnest(string_to_array(show_s->'source'->>'description',sep)) seg)<>3 THEN fails := fails || 'show three-source check'::text; ELSE ok:=ok+1; END IF;
   SELECT id INTO vid FROM public.podcasts WHERE language_decision='accept_hungarian' AND rss_status='active' AND ai_category_needs_review IS NOT TRUE ORDER BY id LIMIT 1;
   txt := NULL;
   BEGIN UPDATE public.podcasts SET ai_category_needs_review=false WHERE id=show_id;
     txt := CASE WHEN public.rss_wave2_input_v1('show',show_id) IS NULL THEN 'excluded' ELSE 'STILL_ADMITTED' END; RAISE EXCEPTION 'rh15_undo';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN txt := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
   neg := neg || jsonb_build_object('show_not_flagged',public.rss_wave2_input_v1('show',vid) IS NULL,'show_flag_cleared',txt);
   IF (neg->>'show_not_flagged')::boolean IS NOT TRUE OR txt IS DISTINCT FROM 'excluded' THEN fails := fails || 'show exclusion'::text; ELSE ok:=ok+1; END IF;
 END IF;
 res := res || jsonb_build_object('exclusions',neg);
 -- 4) lane disabled (no controls)
 lines := (SELECT jsonb_agg(pg_temp.rh_line(x)) FROM unnest(sn[1:5]) x);
 exp := (SELECT sum(octet_length((l->'body')::text)+1024+4000)::numeric/1000000 FROM jsonb_array_elements(lines) l);
 gate := jsonb_build_object('controls_rows',(SELECT count(*) FROM public.app_settings WHERE key='rss_wave2_review_controls'),'allowed_without_controls',pg_temp.rh_try(format('SELECT public.rss_wave2_allowed_v1(%L)',org)),
   'reserve_without_controls',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,lines)),
   'status_disabled',pg_temp.rh_try('SELECT (public.rss_wave2_status_v1()-''expiry'')::text'),
   'account_ok',public.promo_unified_account_ok_v1(),'hours_to_expiry',round(extract(epoch from public.promo_editorial_expiry_v1()-now())/3600,2));
 IF gate->>'allowed_without_controls' IS DISTINCT FROM 'false' OR coalesce(gate->>'reserve_without_controls','') NOT LIKE '%wave_gate%' OR pg_temp.rh_lock() THEN fails := fails || 'lane not disabled by default'::text; ELSE ok:=ok+1; END IF;
 -- 5) rollback-only controls and guards
 ctl := jsonb_build_object('enabled',true,'scope','dec28_rss_review_only_v1','organization_id',org,'authorization_ref','rh15-rollback-only','balance_ref','rh15','rate_ref','rh15','model','gpt-6.2-sol','batch_input_usd_per_m',1,'batch_output_usd_per_m',5,
   'verified_balance_at',now(),'available_promo_credit_usd',197.19,'authorized_cap_usd',120,'model_queue_verified_at',now(),'available_batch_input_tokens',100000000);
 INSERT INTO public.app_settings(key,value) VALUES('rss_wave2_review_controls',ctl);
 gate := gate || jsonb_build_object('allowed_with_controls',pg_temp.rh_try(format('SELECT public.rss_wave2_allowed_v1(%L)',org)),'allowed_other_org',pg_temp.rh_try('SELECT public.rss_wave2_allowed_v1(''org-rh15other'')'));
 IF gate->>'allowed_with_controls' IS DISTINCT FROM 'true' OR gate->>'allowed_other_org' IS DISTINCT FROM 'false' THEN fails := fails || 'gate with controls'::text; ELSE ok:=ok+1; END IF;
 FOR r IN SELECT * FROM (VALUES ('model','{"model":"gpt-6.2-luna"}'::jsonb),('cap_over_120','{"authorized_cap_usd":120.01}'),('org_mismatch','{"organization_id":"org-rh15other"}'),('scope','{"scope":"other"}'),('disabled','{"enabled":false}'),
   ('balance_stale',jsonb_build_object('verified_balance_at',now()-interval '3 hours')),('balance_future',jsonb_build_object('verified_balance_at',now()+interval '1 hour')),('queue_stale',jsonb_build_object('model_queue_verified_at',now()-interval '3 hours')),
   ('queue_headroom_low','{"available_batch_input_tokens":9999}'),('input_rate','{"batch_input_usd_per_m":2}'),('output_rate','{"batch_output_usd_per_m":4}'),('no_authorization_ref','{"authorization_ref":" "}'),('no_balance_ref','{"balance_ref":""}'),('credit_nan','{"available_promo_credit_usd":"NaN"}'),('credit_infinity','{"available_promo_credit_usd":"Infinity"}'),('credit_negative','{"available_promo_credit_usd":-5}'),('credit_null','{"available_promo_credit_usd":null}'),('cap_nan','{"authorized_cap_usd":"NaN"}')) x(tag,patch) LOOP
   UPDATE public.app_settings SET value=ctl||r.patch WHERE key='rss_wave2_review_controls';
   txt := pg_temp.rh_try(format('SELECT public.rss_wave2_allowed_v1(%L)',org));
   gate := gate || jsonb_build_object('g_'||r.tag,txt);
   IF txt IS DISTINCT FROM 'false' THEN fails := fails || ('guard open: '||r.tag||' '||txt); ELSE ok:=ok+1; END IF;
 END LOOP;
 UPDATE public.app_settings SET value=ctl WHERE key='rss_wave2_review_controls';
 txt := NULL;
 BEGIN UPDATE public.external_ai_budget_grants SET expires_at=now()+interval '24 hours' WHERE id='openai_promo_editorial_review_2026_12_27';
   txt := pg_temp.rh_try(format('SELECT public.rss_wave2_allowed_v1(%L)',org)); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN txt := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 gate := gate || jsonb_build_object('g_expiry_within_25h',txt);
 IF txt IS DISTINCT FROM 'false' THEN fails := fails || ('guard open: expiry '||coalesce(txt,'NULL')); ELSE ok:=ok+1; END IF;
 txt := NULL;
 BEGIN INSERT INTO public.external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('rh15_pad','openai_promo_editorial_review_2026_12_27','legacy',2,'reserved');
   UPDATE public.app_settings SET value=ctl||'{"available_promo_credit_usd":1}' WHERE key='rss_wave2_review_controls';
   txt := pg_temp.rh_try(format('SELECT public.rss_wave2_allowed_v1(%L)',org)); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN txt := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 gate := gate || jsonb_build_object('g_credit_below_outstanding',txt);
 IF txt IS DISTINCT FROM 'false' THEN fails := fails || ('guard open: credit '||coalesce(txt,'NULL')); ELSE ok:=ok+1; END IF;
 gate := gate || jsonb_build_object('g_null_org',pg_temp.rh_try('SELECT public.rss_wave2_allowed_v1(NULL)'));
 IF gate->>'g_null_org' IS DISTINCT FROM 'false' THEN fails := fails || 'guard open: null org'::text; ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('gate',gate);
 -- 5b) caps on the shared ledger (each pad undone immediately)
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO promo_sum FROM public.external_ai_budget_ledger WHERE grant_id='openai_promo_editorial_review_2026_12_27' AND status<>'released';
 FOR r IN SELECT * FROM (VALUES ('wave_120','rss_wave2:rh15pad','openai_promo_editorial_review_2026_12_27',119.995::numeric),('promo_185','rh15_pad','openai_promo_editorial_review_2026_12_27',185-promo_sum-0.004),('initial_over_5_of_190','rh15_pad','openai_legacy_editorial_review_2026_12_27',5::numeric)) x(tag,ref,g,usd) LOOP
   txt := NULL;
   BEGIN INSERT INTO public.external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES(r.ref,r.g,'legacy',r.usd,'reserved');
     txt := pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,lines)); RAISE EXCEPTION 'rh15_undo';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN txt := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
   cap := cap || jsonb_build_object(r.tag,txt);
   IF coalesce(txt,'') NOT LIKE '%wave_budget_cap%' AND coalesce(txt,'') NOT LIKE '%wave_gate%' THEN fails := fails || ('cap open: '||r.tag||' '||txt); ELSE ok:=ok+1; END IF;
 END LOOP;
 UPDATE public.app_settings SET value=ctl||'{"available_batch_input_tokens":20000}' WHERE key='rss_wave2_review_controls';
 cap := cap || jsonb_build_object('queue_tokens',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,lines)));
 UPDATE public.app_settings SET value=ctl||'{"authorized_cap_usd":0.02}' WHERE key='rss_wave2_review_controls';
 cap := cap || jsonb_build_object('owner_cap_below_request',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,lines)));
 UPDATE public.app_settings SET value=ctl WHERE key='rss_wave2_review_controls';
 IF coalesce(cap->>'queue_tokens','') NOT LIKE '%wave_model_queue_cap%' OR coalesce(cap->>'owner_cap_below_request','') NOT LIKE '%wave_budget_cap%' THEN fails := fails || 'queue/owner cap'::text; ELSE ok:=ok+1; END IF;
 cap := cap || jsonb_build_object('promo_grant_accounted_before',promo_sum,'lock_free_before_canary',NOT pg_temp.rh_lock(),'jobs_before_canary',(SELECT count(*) FROM public.rss_wave2_jobs));
 IF pg_temp.rh_lock() OR (SELECT count(*) FROM public.rss_wave2_jobs)<>0 OR EXISTS(SELECT 1 FROM public.external_ai_budget_ledger WHERE ref LIKE 'rss_wave2:%' OR ref LIKE 'rh15%') THEN fails := fails || 'refused attempts left state'::text; ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('caps',cap);
 -- 6) canary (rollback only)
 SELECT md5(string_agg(to_jsonb(e)::text,'|' ORDER BY e.id)) INTO pub0 FROM public.episodes e WHERE e.id IN (eps[1],eps[2],eps[3],eps[5]);
 pub0 := pub0||(SELECT md5(to_jsonb(p)::text) FROM public.podcasts p WHERE p.id=show_id);
 t1 := clock_timestamp();
 FOR r IN SELECT * FROM (VALUES ('model',pg_temp.rh_line(sn[6],'{"model":"gpt-6.2-luna"}')),('max_output',pg_temp.rh_line(sn[6],'{"max_output_tokens":801}')),('tools',pg_temp.rh_line(sn[6],'{"tools":[]}')),('store',pg_temp.rh_line(sn[6],'{"store":true}')),
   ('previous_response',pg_temp.rh_line(sn[6],'{"previous_response_id":"x"}')),('reasoning',pg_temp.rh_line(sn[6],'{"reasoning":{"effort":"high"}}')),
   ('fingerprint',pg_temp.rh_line(sn[6]||jsonb_build_object('fingerprint',repeat('0',64)))),('edited_source',pg_temp.rh_line(jsonb_set(sn[6],'{source,description}','"edited"'))),
   ('custom_id',pg_temp.rh_line(sn[6])||'{"custom_id":"x"}'),('url',pg_temp.rh_line(sn[6])||'{"url":"/v1/chat/completions"}'),('oversize',pg_temp.rh_line(sn[6],jsonb_build_object('instructions',repeat('x',16000))))) x(tag,ln) LOOP
   txt := pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,jsonb_build_array(r.ln)));
   rsv := rsv || jsonb_build_object('bad_'||r.tag,txt);
   IF coalesce(txt,'') NOT LIKE '%invalid_or_stale_input%' THEN fails := fails || ('reserve accepted bad line: '||r.tag||' '||txt); ELSE ok:=ok+1; END IF;
 END LOOP;
 rsv := rsv || jsonb_build_object('lane_mismatch',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'show',org,lines)),'empty',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,'[]')),
   'wrong_org',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode','org-rh15other',lines)),
   'over_250',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,(SELECT jsonb_agg(lines->0) FROM generate_series(1,251)))),
   'inputs_over_250',pg_temp.rh_try(format('SELECT count(*) FROM public.rss_wave2_inputs_v1(%L,%L)','episode',(SELECT array_agg(eps[1]) FROM generate_series(1,251)))),
   'inputs_before',pg_temp.rh_try(format('SELECT count(*) FROM public.rss_wave2_inputs_v1(%L,%L)','episode',eps)));
 FOR r IN SELECT * FROM (VALUES
   ('reserve null job',format('SELECT public.rss_wave2_reserve_v1(NULL,%L,%L,%L)','episode',org,lines)),
   ('reserve null lane',format('SELECT public.rss_wave2_reserve_v1(%L,NULL,%L,%L)',jx,org,lines)),
   ('reserve null org',format('SELECT public.rss_wave2_reserve_v1(%L,%L,NULL,%L)',jx,'episode',lines)),
   ('reserve null lines',format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,NULL)',jx,'episode',org)),
   ('reserve object lines',format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,'{}')),
   ('reserve scalar input',format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,jsonb_build_array(pg_temp.rh_line(sn[6],'{"input":"\"x\""}')))),
   ('reserve array input',format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,jsonb_build_array(pg_temp.rh_line(sn[6],'{"input":"[]"}')))),
   ('reserve null body',format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,'[{"custom_id":"x"}]'))) x(tag,q) LOOP
   adv:=adv+1; txt := pg_temp.rh_deny(r.tag,r.q,'ERR:%'); IF txt IS NOT NULL THEN fails := fails || txt; END IF;
 END LOOP;
 txt := pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',j1,'episode',org,lines));
 rsv := rsv || jsonb_build_object('canary_reserve',txt,'expected_usd',exp,'lock_held_after_reserve',pg_temp.rh_lock(),'reserve_ms',round(extract(epoch from clock_timestamp()-t1)*1000),
   'inputs_after',pg_temp.rh_try(format('SELECT count(*) FROM public.rss_wave2_inputs_v1(%L,%L)','episode',eps)),
   'same_job',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',j1,'episode',org,jsonb_build_array(pg_temp.rh_line(sn[6])))),
   'same_targets',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',jx,'episode',org,lines)),
   'shared_lock_string_in_existing_fns',(SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname NOT LIKE 'rss\_wave2\_%' AND p.prosrc LIKE '%hashtextextended(''external_ai_budget''%'));
 IF txt LIKE 'ERR:%' THEN RAISE EXCEPTION 'ROLLED_BACK_REHEARSAL canary reserve failed fails=% res=% rsv=%', to_jsonb(fails), res, rsv; END IF;
 amt := txt::numeric;
 SELECT count(*) INTO n FROM public.rss_wave2_jobs j JOIN public.external_ai_budget_ledger l ON l.ref='rss_wave2:'||j.id WHERE j.id=j1 AND j.status='reserved' AND j.lane='episode' AND j.organization_id=org AND j.model='gpt-6.2-sol' AND j.reserved_usd=amt AND j.actual_usd IS NULL
   AND l.grant_id='openai_promo_editorial_review_2026_12_27' AND l.lane='legacy' AND l.status='reserved' AND l.reserved_usd=amt AND l.actual_usd IS NULL;
 SELECT count(*) INTO n2 FROM public.rss_wave2_items i WHERE i.job_id=j1 AND i.status='pending' AND i.result IS NULL AND i.actual_usd IS NULL AND i.target_id=ANY(eps[1:5]) AND i.custom_id='dec28_rss_review_only_v1|episode|'||i.target_id||'|'||i.fingerprint AND i.snapshot=public.rss_wave2_input_v1('episode',i.target_id);
 IF n<>1 OR n2<>5 OR amt<>exp OR amt>5*0.02 OR NOT (rsv->>'lock_held_after_reserve')::boolean OR rsv->>'inputs_before' IS DISTINCT FROM '7' OR rsv->>'inputs_after' IS DISTINCT FROM '2' OR rsv->>'inputs_over_250' IS DISTINCT FROM '0'
   OR coalesce(rsv->>'same_job','') NOT LIKE '%job_exists%' OR coalesce(rsv->>'same_targets','') NOT LIKE '%invalid_or_stale_input%' OR coalesce(rsv->>'lane_mismatch','') NOT LIKE '%invalid_or_stale_input%' OR coalesce(rsv->>'empty','') NOT LIKE '%wave_gate%' OR coalesce(rsv->>'wrong_org','') NOT LIKE '%wave_gate%' OR coalesce(rsv->>'over_250','') NOT LIKE '%wave_gate%'
 THEN fails := fails || ('canary reserve state n='||n||' items='||n2); ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('reserve',rsv);
 -- transitions: each adverse call must return false and leave jobs/items/ledger byte-identical
 FOR r IN SELECT * FROM (VALUES
   ('R skip to submitting',pg_temp.rh_tq(j1,org,'reserved','submitting','file-rh15a')),('R skip to submitted',pg_temp.rh_tq(j1,org,'reserved','submitted',NULL,'batch_rh15a')),
   ('R wrong org',pg_temp.rh_tq(j1,'org-rh15other','reserved','uploading')),('R null org',pg_temp.rh_tq(j1,NULL,'reserved','uploading')),('R null from',pg_temp.rh_tq(j1,org,NULL,'uploading')),
   ('R null to',pg_temp.rh_tq(j1,org,'reserved',NULL)),('R null job',pg_temp.rh_tq(NULL,org,'reserved','uploading')),('R misplaced file',pg_temp.rh_tq(j1,org,'reserved','uploading','file-rh15a')),
   ('R misplaced batch',pg_temp.rh_tq(j1,org,'reserved','uploading',NULL,'batch_rh15a')),('R to ingested',pg_temp.rh_tq(j1,org,'reserved','ingested')),('R same state',pg_temp.rh_tq(j1,org,'reserved','reserved')),
   ('R settle',format('SELECT public.rss_wave2_settle_v1(%L)',j1)||'--ERR'),('R import',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'invalid','0'))) x(tag,q) LOOP
   adv:=adv+1; txt := CASE WHEN r.q LIKE '%--ERR' THEN pg_temp.rh_deny(r.tag,r.q,'ERR:%incomplete_import%') ELSE pg_temp.rh_deny(r.tag,r.q) END; IF txt IS NOT NULL THEN fails := fails || txt; END IF;
 END LOOP;
 held := NULL;
 BEGIN UPDATE public.external_ai_budget_grants SET expires_at=now()+interval '24 hours' WHERE id='openai_promo_editorial_review_2026_12_27';
   held := coalesce(pg_temp.rh_deny('R expiry within 25h',pg_temp.rh_tq(j1,org,'reserved','uploading')),'ok'); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'R expiry null'); END IF;
 FOR r IN SELECT * FROM (VALUES ('released',$$status='released'$$),('settled',$$status='settled',actual_usd=reserved_usd$$),('amount',$$reserved_usd=reserved_usd+0.01$$),('grant',$$grant_id='openai_legacy_editorial_review_2026_12_27'$$)) x(tag,setc) LOOP
   held := NULL;
   BEGIN EXECUTE format('UPDATE public.external_ai_budget_ledger SET %s WHERE ref=%L',r.setc,'rss_wave2:'||j1);
     held := coalesce(pg_temp.rh_deny('R ledger '||r.tag,pg_temp.rh_tq(j1,org,'reserved','uploading')),'ok'); RAISE EXCEPTION 'rh15_undo';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
   adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'R ledger null'); END IF;
 END LOOP;
 trn := jsonb_build_object('to_uploading',pg_temp.rh_try(pg_temp.rh_tq(j1,org,'reserved','uploading')));
 FOR r IN SELECT * FROM (VALUES
   ('U repeat upload',pg_temp.rh_tq(j1,org,'reserved','uploading')),('U null file',pg_temp.rh_tq(j1,org,'uploading','submitting')),('U bad file',pg_temp.rh_tq(j1,org,'uploading','submitting','bad id')),
   ('U empty file',pg_temp.rh_tq(j1,org,'uploading','submitting','')),('U prefix only',pg_temp.rh_tq(j1,org,'uploading','submitting','file-')),('U file plus batch',pg_temp.rh_tq(j1,org,'uploading','submitting','file-rh15a','batch_rh15a')),
   ('U batch as file',pg_temp.rh_tq(j1,org,'uploading','submitting','batch_rh15a')),('U skip to submitted',pg_temp.rh_tq(j1,org,'uploading','submitted',NULL,'batch_rh15a')),('U skip with file',pg_temp.rh_tq(j1,org,'uploading','submitted','file-rh15a','batch_rh15a')),
   ('U backwards',pg_temp.rh_tq(j1,org,'uploading','reserved')),('U wrong org',pg_temp.rh_tq(j1,'org-rh15other','uploading','submitting','file-rh15a')),('U null org',pg_temp.rh_tq(j1,NULL,'uploading','submitting','file-rh15a'))) x(tag,q) LOOP
   adv:=adv+1; txt := pg_temp.rh_deny(r.tag,r.q); IF txt IS NOT NULL THEN fails := fails || txt; END IF;
 END LOOP;
 held := NULL;
 BEGIN UPDATE public.external_ai_budget_grants SET expires_at=now()+interval '24 hours' WHERE id='openai_promo_editorial_review_2026_12_27';
   held := coalesce(pg_temp.rh_deny('U expiry within 25h',pg_temp.rh_tq(j1,org,'uploading','submitting','file-rh15a')),'ok'); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'U expiry null'); END IF;
 held := NULL;
 BEGIN UPDATE public.external_ai_budget_ledger SET status='released' WHERE ref='rss_wave2:'||j1;
   held := coalesce(pg_temp.rh_deny('U ledger released',pg_temp.rh_tq(j1,org,'uploading','submitting','file-rh15a')),'ok'); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'U ledger null'); END IF;
 held := NULL;
 BEGIN UPDATE public.app_settings SET value=ctl||'{"enabled":false}' WHERE key='rss_wave2_review_controls';
   held := coalesce(pg_temp.rh_deny('U controls disabled',pg_temp.rh_tq(j1,org,'uploading','submitting','file-rh15a')),'ok'); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'U controls null'); END IF;
 trn := trn || jsonb_build_object('to_submitting',pg_temp.rh_try(pg_temp.rh_tq(j1,org,'uploading','submitting','file-rh15a')));
 FOR r IN SELECT * FROM (VALUES
   ('S null batch',pg_temp.rh_tq(j1,org,'submitting','submitted')),('S bad batch',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'bad id')),('S empty batch',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'')),
   ('S prefix only',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'batch_')),('S file as batch',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'file-rh15a')),('S batch plus file',pg_temp.rh_tq(j1,org,'submitting','submitted','file-rh15b','batch_rh15a')),
   ('S same file again',pg_temp.rh_tq(j1,org,'submitting','submitted','file-rh15a','batch_rh15a')),('S re-submit',pg_temp.rh_tq(j1,org,'uploading','submitting','file-rh15b')),('S replace file',pg_temp.rh_tq(j1,org,'submitting','submitting','file-rh15b')),
   ('S backwards',pg_temp.rh_tq(j1,org,'submitting','uploading')),('S wrong org',pg_temp.rh_tq(j1,'org-rh15other','submitting','submitted',NULL,'batch_rh15a')),
   ('S settle',format('SELECT public.rss_wave2_settle_v1(%L)',j1)||'--ERR'),('S import',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'invalid','0'))) x(tag,q) LOOP
   adv:=adv+1; txt := CASE WHEN r.q LIKE '%--ERR' THEN pg_temp.rh_deny(r.tag,r.q,'ERR:%incomplete_import%') ELSE pg_temp.rh_deny(r.tag,r.q) END; IF txt IS NOT NULL THEN fails := fails || txt; END IF;
 END LOOP;
 held := NULL;
 BEGIN UPDATE public.external_ai_budget_ledger SET status='released' WHERE ref='rss_wave2:'||j1;
   held := coalesce(pg_temp.rh_deny('S ledger released',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'batch_rh15a')),'ok'); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'S ledger null'); END IF;
 held := NULL;
 BEGIN UPDATE public.rss_wave2_jobs SET input_file=NULL WHERE id=j1;
   held := coalesce(pg_temp.rh_deny('S job without file',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'batch_rh15a')),'ok'); RAISE EXCEPTION 'rh15_undo';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rh15_undo' THEN held := 'ERR:'||SQLSTATE||':'||left(SQLERRM,90); END IF; END;
 adv:=adv+1; IF held IS DISTINCT FROM 'ok' THEN fails := fails || coalesce(held,'S nofile null'); END IF;
 trn := trn || jsonb_build_object('to_submitted',pg_temp.rh_try(pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'batch_rh15a')));
 FOR r IN SELECT * FROM (VALUES
   ('D backwards',pg_temp.rh_tq(j1,org,'submitted','uploading')),('D replace batch',pg_temp.rh_tq(j1,org,'submitted','submitted',NULL,'batch_other')),('D resubmit',pg_temp.rh_tq(j1,org,'submitting','submitted',NULL,'batch_other')),
   ('D to submitting',pg_temp.rh_tq(j1,org,'submitted','submitting','file-rh15b')),('D to ingested',pg_temp.rh_tq(j1,org,'submitted','ingested'))) x(tag,q) LOOP
   adv:=adv+1; txt := pg_temp.rh_deny(r.tag,r.q); IF txt IS NOT NULL THEN fails := fails || txt; END IF;
 END LOOP;
 trn := trn || jsonb_build_object('job_row',(SELECT status||'/'||coalesce(input_file,'NULL')||'/'||coalesce(batch_id,'NULL') FROM public.rss_wave2_jobs WHERE id=j1),
   'ledger_row',(SELECT status||'/'||(reserved_usd=amt)||'/'||(actual_usd IS NULL) FROM public.external_ai_budget_ledger WHERE ref='rss_wave2:'||j1));
 IF trn->>'to_uploading' IS DISTINCT FROM 'true' OR trn->>'to_submitting' IS DISTINCT FROM 'true' OR trn->>'to_submitted' IS DISTINCT FROM 'true' OR trn->>'job_row' IS DISTINCT FROM 'submitted/file-rh15a/batch_rh15a' OR trn->>'ledger_row' IS DISTINCT FROM 'reserved/true/true'
 THEN fails := fails || 'normal transition chain'::text; ELSE ok:=ok+1; END IF;
 -- stale before upload (job 2) and after upload (job 4)
 trn := trn || jsonb_build_object('j2_reserve',left(pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',j2,'episode',org,jsonb_build_array(pg_temp.rh_line(sn[6])))),12),
  'j4_reserve',left(pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',j4,'episode',org,jsonb_build_array(pg_temp.rh_line(sn[7])))),12));
 UPDATE public.episodes SET description=description||' rh15 drift' WHERE id=eps[6];
 trn := trn || jsonb_build_object('j2_upload_after_source_drift',pg_temp.rh_try(format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L)',j2,org,'reserved','uploading')),
  'j4_upload',pg_temp.rh_try(format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L)',j4,org,'reserved','uploading')));
 UPDATE public.episodes SET ai_summary=coalesce(ai_summary,'')||' rh15 edit' WHERE id=eps[7];
 trn := trn || jsonb_build_object('j4_submit_after_field_edit',pg_temp.rh_try(format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L,%L,NULL)',j4,org,'uploading','submitting','file-rh15d')));
 trn := trn || jsonb_build_object('held_jobs',(SELECT string_agg(j.status||':'||l.status,',' ORDER BY j.status) FROM public.rss_wave2_jobs j JOIN public.external_ai_budget_ledger l ON l.ref='rss_wave2:'||j.id WHERE j.id IN (j2,j4)));
 IF coalesce(trn->>'j2_reserve','ERR') LIKE 'ERR%' OR coalesce(trn->>'j4_reserve','ERR') LIKE 'ERR%' OR trn->>'j2_upload_after_source_drift' IS DISTINCT FROM 'false' OR trn->>'j4_upload' IS DISTINCT FROM 'true' OR trn->>'j4_submit_after_field_edit' IS DISTINCT FROM 'false' OR trn->>'held_jobs' IS DISTINCT FROM 'reserved:reserved,uploading:reserved'
 THEN fails := fails || 'stale source CAS before provider call'::text; ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('transition',trn);
 -- 7) import fixtures on job 1
 FOR r IN SELECT * FROM (VALUES
   ('I cost NaN',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'invalid','NaN')),('I cost Infinity',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'invalid','Infinity')),('I cost -Infinity',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'invalid','-Infinity')),
   ('I cost negative',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'invalid','-0.01')),('I null status',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,NULL,'0')),('I status applied',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'applied','0')),
   ('I status stale',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'stale','0')),('I status pending',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'pending','0')),
   ('I proposed null result',pg_temp.rh_iq(j1,lines->0->>'custom_id',NULL,'proposed','0.001')),('I proposed array',pg_temp.rh_iq(j1,lines->0->>'custom_id','[]','proposed','0.001')),
   ('I proposed no_change',pg_temp.rh_iq(j1,lines->0->>'custom_id','{"decision":"no_change","corrections":[{"field":"seo_title"}]}','proposed','0.001')),
   ('I proposed empty',pg_temp.rh_iq(j1,lines->0->>'custom_id','{"decision":"review_needed","corrections":[]}','proposed','0.001')),
   ('I proposed five',pg_temp.rh_iq(j1,lines->0->>'custom_id','{"decision":"review_needed","corrections":[1,2,3,4,5]}','proposed','0.001')),
   ('I proposed scalar corrections',pg_temp.rh_iq(j1,lines->0->>'custom_id','{"decision":"review_needed","corrections":"x"}','proposed','0.001')),
   ('I proposed no corrections key',pg_temp.rh_iq(j1,lines->0->>'custom_id','{"decision":"review_needed"}','proposed','0.001')),
   ('I unknown custom',pg_temp.rh_iq(j1,'dec28_rss_review_only_v1|episode|x|y',NULL,'invalid','0')),('I null custom',pg_temp.rh_iq(j1,NULL,NULL,'invalid','0')),('I null job',pg_temp.rh_iq(NULL,lines->0->>'custom_id',NULL,'invalid','0')),
   ('I other job item',pg_temp.rh_iq(j4,lines->0->>'custom_id',NULL,'invalid','0')),('I unsubmitted job',pg_temp.rh_iq(j4,pg_temp.rh_line(sn[7])->>'custom_id',NULL,'invalid','0'))) x(tag,q) LOOP
   adv:=adv+1; txt := pg_temp.rh_deny(r.tag,r.q); IF txt IS NOT NULL THEN fails := fails || txt; END IF;
 END LOOP;
 UPDATE public.episodes SET seo_title=coalesce(seo_title,'')||' rh15 edit' WHERE id=eps[4];
 imp := jsonb_build_object(
  'accepted',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,%L,%L,%L)',j1,lines->0->>'custom_id','{"decision":"review_needed","corrections":[{"field":"seo_title"}]}','proposed',0.0021)),
  'nochange',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,%L,%L,%L)',j1,lines->1->>'custom_id','{"decision":"no_change","corrections":[]}','no_change',0.0019)),
  'invalid',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,NULL)',j1,lines->2->>'custom_id','invalid')),
  'settle_while_pending',pg_temp.rh_try(format('SELECT public.rss_wave2_settle_v1(%L)',j1)),
  'stale',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,%L,%L,%L)',j1,lines->3->>'custom_id','{"decision":"review_needed","corrections":[{"field":"seo_title"}]}','proposed',0.0020)),
  'missing',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,NULL)',j1,lines->4->>'custom_id','missing_output')),
  'unknown_custom_id',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,0)',j1,'dec28_rss_review_only_v1|episode|x|y','invalid')),
  'status_applied',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,0)',j1,lines->0->>'custom_id','applied')),
  'negative_cost',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,-1)',j1,lines->0->>'custom_id','invalid')),
  'replay_other_value',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,9)',j1,lines->0->>'custom_id','no_change')),
  'other_job_not_submitted',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,0)',j4,pg_temp.rh_line(sn[7])->>'custom_id','invalid')));
 imp := imp || jsonb_build_object('item_rows',(SELECT jsonb_agg(i.status||'|'||(i.result IS NOT NULL)||'|'||coalesce(i.actual_usd::text,'NULL') ORDER BY array_position(eps,i.target_id)) FROM public.rss_wave2_items i WHERE i.job_id=j1),
  'settle',pg_temp.rh_try(format('SELECT public.rss_wave2_settle_v1(%L)',j1)),'settle_again',pg_temp.rh_try(format('SELECT public.rss_wave2_settle_v1(%L)',j1)),
  'import_after_settle',pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,0)',j1,lines->0->>'custom_id','invalid')),'reserved_usd',amt);
 SELECT count(*) INTO n FROM public.rss_wave2_jobs j JOIN public.external_ai_budget_ledger l ON l.ref='rss_wave2:'||j.id WHERE j.id=j1 AND j.status='ingested' AND j.actual_usd=amt AND l.status='settled' AND l.actual_usd=amt AND l.reserved_usd=amt;
 IF imp->>'accepted' IS DISTINCT FROM 'true' OR imp->>'nochange' IS DISTINCT FROM 'true' OR imp->>'invalid' IS DISTINCT FROM 'true' OR imp->>'stale' IS DISTINCT FROM 'true' OR imp->>'missing' IS DISTINCT FROM 'true' OR coalesce(imp->>'settle_while_pending','') NOT LIKE '%incomplete_import%'
   OR imp->>'unknown_custom_id' IS DISTINCT FROM 'false' OR imp->>'status_applied' IS DISTINCT FROM 'false' OR imp->>'negative_cost' IS DISTINCT FROM 'false' OR imp->>'replay_other_value' IS DISTINCT FROM 'true' OR imp->>'other_job_not_submitted' IS DISTINCT FROM 'false' OR imp->>'import_after_settle' IS DISTINCT FROM 'false'
   OR imp->'item_rows'<>'["proposed|true|0.0021","no_change|false|0.0019","invalid|false|NULL","stale|false|0.0020","missing_output|false|NULL"]'::jsonb
   OR (imp->>'settle')::numeric<>amt OR (imp->>'settle_again')::numeric<>amt OR n<>1
 THEN fails := fails || ('import/conservative settlement n='||n); ELSE ok:=ok+1; END IF;
 -- 7b) show job with fully known usage settles at actual
 IF show_s IS NOT NULL THEN
  txt := pg_temp.rh_line(show_s)->>'custom_id';
  imp := imp || jsonb_build_object('show_reserve',pg_temp.rh_try(format('SELECT public.rss_wave2_reserve_v1(%L,%L,%L,%L)',j3,'show',org,jsonb_build_array(pg_temp.rh_line(show_s)))),
   'show_chain',concat_ws(',',pg_temp.rh_try(format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L)',j3,org,'reserved','uploading')),pg_temp.rh_try(format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L,%L,NULL)',j3,org,'uploading','submitting','file-rh15c')),
     pg_temp.rh_try(format('SELECT public.rss_wave2_transition_v1(%L,%L,%L,%L,NULL,%L)',j3,org,'submitting','submitted','batch_rh15c')),pg_temp.rh_try(format('SELECT public.rss_wave2_import_v1(%L,%L,NULL,%L,%L)',j3,txt,'no_change',0.0012))),
   'show_settle',pg_temp.rh_try(format('SELECT public.rss_wave2_settle_v1(%L)',j3)));
  imp := imp || jsonb_build_object('show_ledger',(SELECT l.status||'|'||l.reserved_usd||'|'||coalesce(l.actual_usd::text,'NULL')||'|'||j.status FROM public.external_ai_budget_ledger l JOIN public.rss_wave2_jobs j ON j.id=j3 WHERE l.ref='rss_wave2:'||j3));
  IF coalesce(imp->>'show_reserve','ERR') LIKE 'ERR%' OR imp->>'show_chain' IS DISTINCT FROM 'true,true,true,true' OR (imp->>'show_settle')::numeric<>0.0012 OR imp->>'show_ledger' IS DISTINCT FROM 'settled|0.0012|0.0012|ingested' THEN fails := fails || 'show job settlement at actual'::text; ELSE ok:=ok+1; END IF;
 END IF;
 imp := imp || jsonb_build_object('status',pg_temp.rh_try('SELECT (public.rss_wave2_status_v1()-''expiry''-''jobs''-''item_counts'')::text'),'allowed_after',pg_temp.rh_try(format('SELECT public.rss_wave2_allowed_v1(%L)',org)));
 IF (imp->>'status')::jsonb->>'applied' IS DISTINCT FROM '0' OR (imp->>'status')::jsonb->>'independently_validated' IS DISTINCT FROM '0' THEN fails := fails || 'status claims apply'::text; ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('import',imp);
 -- 8) nothing else moved
 SELECT md5(string_agg(to_jsonb(e)::text,'|' ORDER BY e.id)) INTO pub1 FROM public.episodes e WHERE e.id IN (eps[1],eps[2],eps[3],eps[5]);
 pub1 := pub1||(SELECT md5(to_jsonb(p)::text) FROM public.podcasts p WHERE p.id=show_id);
 IF pub0 IS DISTINCT FROM pub1 THEN fails := fails || 'public rows of reviewed fixtures changed'::text; ELSE ok:=ok+1; END IF;
 s1 := pg_temp.rh_snap();
 FOR kk IN SELECT jsonb_object_keys(s0) LOOP IF kk<>'wave_rows' AND s0->kk IS DISTINCT FROM s1->kk THEN fails := fails || ('snapshot changed: '||kk); END IF; END LOOP;
 IF s0->>'wave_rows' IS DISTINCT FROM '0' THEN fails := fails || 'live wave rows before trial'::text; ELSE ok:=ok+1; END IF;
 res := res || jsonb_build_object('snapshot_keys_compared',(SELECT count(*) FROM jsonb_object_keys(s0)),'wave_ledger_rows',(SELECT count(*) FROM public.external_ai_budget_ledger WHERE ref LIKE 'rss_wave2:%'));
 res := (res - 'fns' - 'tables' - 'gate' - 'reserve') || jsonb_build_object(
   'fn_acls',(SELECT jsonb_agg(DISTINCT x.value) FROM jsonb_each_text(res->'fns') x),'table_acls',(SELECT jsonb_agg(DISTINCT x.value->>'acl') FROM jsonb_each(res->'tables') x),
   'gate_guards_closed',(SELECT count(*) FROM jsonb_each_text(res->'gate') x WHERE x.key LIKE 'g\_%' AND x.value='false'),'gate_other',(SELECT jsonb_object_agg(x.key,x.value) FROM jsonb_each_text(res->'gate') x WHERE x.key NOT LIKE 'g\_%' OR x.value<>'false'),
   'reserve_bad_lines_refused',(SELECT count(*) FROM jsonb_each_text(res->'reserve') x WHERE x.key LIKE 'bad\_%' AND x.value LIKE '%invalid_or_stale_input%'),'reserve_other',(SELECT jsonb_object_agg(x.key,x.value) FROM jsonb_each_text(res->'reserve') x WHERE x.key NOT LIKE 'bad\_%'));
 res := (res - 'tbl_priv' - 'exclusions' - 'caps' - 'reserve_other') || jsonb_build_object('exclusions_ok',(SELECT count(*) FROM jsonb_each_text(res->'exclusions') x WHERE x.value IN ('excluded','true')),'exclusions_other',(SELECT jsonb_object_agg(x.key,x.value) FROM jsonb_each_text(res->'exclusions') x WHERE x.value NOT IN ('excluded','true')),'caps',(res->'caps')-'promo_grant_accounted_before','canary_reserve',res->'reserve_other'->>'canary_reserve','lock_held',res->'reserve_other'->>'lock_held_after_reserve');
 RAISE EXCEPTION 'ROLLED_BACK_REHEARSAL fails=% findings_count=% adverse_denied_with_identical_state=%/% ok=% ms=% res=%', to_jsonb(fails), coalesce(array_length(findings,1),0), adv-(SELECT count(*) FROM unnest(fails) f WHERE f ~ '^(R|U|S|D|I|reserve) '), adv, ok, round(extract(epoch from clock_timestamp()-t0)*1000), res;
END $post$;
