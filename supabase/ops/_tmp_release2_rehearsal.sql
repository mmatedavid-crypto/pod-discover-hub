-- TEMPORARY rehearsal: compiles the six migrations and checks them, then ALWAYS fails so nothing is saved.
CREATE TEMP TABLE _reh(k text PRIMARY KEY, v text) ON COMMIT DROP;
INSERT INTO _reh SELECT 'grants', md5(string_agg(to_jsonb(g)::text,'|' ORDER BY id)) FROM external_ai_budget_grants g;
INSERT INTO _reh SELECT 'ledger', count(*)||'/'||md5(string_agg(to_jsonb(l)::text,'|' ORDER BY ref)) FROM external_ai_budget_ledger l;
INSERT INTO _reh SELECT 'jobs', count(*)||'/'||md5(string_agg(to_jsonb(j)::text,'|' ORDER BY id)) FROM legacy_editorial_review_jobs j;
INSERT INTO _reh SELECT 'items', count(*)||'/'||md5(string_agg(to_jsonb(i)::text,'|' ORDER BY episode_id)) FROM legacy_editorial_review_items i;
INSERT INTO _reh SELECT 'ctl', value::text FROM app_settings WHERE key='legacy_editorial_review_controls';
INSERT INTO _reh SELECT 'allowed0', legacy_editorial_review_allowed_v1()::text;

-- >>> 20261227085000_legacy_editorial_field_local_extension
-- Future extension stacked AFTER the initial legacy editorial review migration.
-- Migration pending: needs Lovable agent to apply via supabase--migration.
-- No scope/grant enlargement, paid calls, requeue or public field writes here.
-- Both extension review and apply are independently disabled until authorized.
INSERT INTO public.app_settings(key,value) VALUES ('legacy_editorial_review_extension_controls',
 '{"enabled":false,"apply_enabled":false,"scope":"dec27_review_861_extension","allow_partial_states":false,"allow_prior_automated_restore":false,"authorization_ref":null}')
ON CONFLICT(key) DO NOTHING;

ALTER TABLE public.legacy_editorial_review_apply_log ADD COLUMN extension_kind text;
ALTER TABLE public.legacy_editorial_review_apply_log ADD COLUMN prior_restore_digest text;
ALTER TABLE public.legacy_editorial_review_apply_log ADD COLUMN state_existed boolean;
ALTER TABLE public.legacy_editorial_review_apply_log ADD COLUMN original_ai_enriched_at timestamptz;
CREATE TABLE public.legacy_editorial_review_extension_requeues (
 episode_id uuid PRIMARY KEY REFERENCES public.legacy_editorial_review_items(episode_id),
 previous_job_id uuid REFERENCES public.legacy_editorial_review_jobs(id),
 previous_status text NOT NULL, previous_clean_hash text, next_clean_hash text NOT NULL,
 source_fingerprint text NOT NULL, authorization_ref text NOT NULL,
 requeued_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.legacy_editorial_review_extension_requeues FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.legacy_editorial_review_extension_requeues TO service_role;
ALTER TABLE public.legacy_editorial_review_extension_requeues ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.legacy_editorial_extension_allowed_v1(p_kind text,p_apply boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_extension_controls'
 AND value->>'enabled'='true' AND value->>'scope'='dec27_review_861_extension'
 AND nullif(btrim(coalesce(value->>'authorization_ref','')),'') IS NOT NULL
 AND (NOT p_apply OR value->>'apply_enabled'='true')
 AND CASE p_kind WHEN 'partial_state' THEN value->>'allow_partial_states'='true'
 WHEN 'prior_automated_restore' THEN value->>'allow_prior_automated_restore'='true' ELSE false END)
$$;
REVOKE ALL ON FUNCTION public.legacy_editorial_extension_allowed_v1(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_extension_allowed_v1(text,boolean) TO service_role;

-- Read-only proof of an automated exact restoration, not proof that its
-- summary was semantically correct. Bind the original completed machine job,
-- exact full model output, exact legacy truncation, old fields and source.
-- The static digest supports LIFO rollback after a later accepted edit; the
-- exact_current bit is mandatory before reviewing or applying a new edit.
CREATE OR REPLACE FUNCTION public.legacy_editorial_prior_restore_proof_v1(p_episode uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE b episode_ai_summary_restore_backup; j ai_enrichment_jobs; e episodes; s episode_derivation_state; h text; d text; exact_now boolean;
BEGIN
 SELECT * INTO b FROM episode_ai_summary_restore_backup WHERE episode_id=p_episode AND undone_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF b.tier IS DISTINCT FROM 'hash_verified' OR b.apply_result IS DISTINCT FROM 'applied_current' THEN RETURN jsonb_build_object('safe_static',false); END IF;
 SELECT * INTO e FROM episodes WHERE id=p_episode;
 IF NOT FOUND THEN RETURN jsonb_build_object('safe_static',false); END IF;
 SELECT * INTO s FROM episode_derivation_state WHERE episode_id=p_episode;
 SELECT clean_text_content_hash(c.cleaned_text) INTO h FROM episode_clean_text c WHERE c.episode_id=p_episode;
 SELECT * INTO j FROM ai_enrichment_jobs WHERE id=b.job_id AND target_id=p_episode AND target_type='episode' AND kind='seo_episode' AND status='done';
 IF NOT FOUND OR h IS NULL OR b.before_state->>'live_hash' IS DISTINCT FROM h OR b.before_state->>'seo_hash' IS DISTINCT FROM h
 OR b.before_state->>'seo_status' IS DISTINCT FROM 'current'
 OR j.result#>>'{input_provenance,clean_hash}' IS DISTINCT FROM h
 OR js_normalize_ws_v1(j.result#>>'{parsed,ai_summary}') IS DISTINCT FROM b.after_summary
 OR seo_legacy_trim_280_v2(b.after_summary) IS DISTINCT FROM b.before_summary
 THEN RETURN jsonb_build_object('safe_static',false); END IF;
 exact_now:= b.after_summary IS NOT DISTINCT FROM e.ai_summary
   AND s.seo_status IS NOT DISTINCT FROM 'current' AND s.seo_hash IS NOT DISTINCT FROM h
   AND b.before_state->>'seo_title' IS NOT DISTINCT FROM e.seo_title
   AND b.before_state->>'seo_description' IS NOT DISTINCT FROM e.seo_description
   AND b.before_state->>'ai_summary_source' IS NOT DISTINCT FROM e.ai_summary_source
   AND coalesce(b.before_state->'ai_enriched_at','null'::jsonb)=coalesce(to_jsonb(e.ai_enriched_at),'null'::jsonb);
 d:=encode(extensions.digest(jsonb_build_object('backup',to_jsonb(b),'completed_job_id',j.id,'completed_job_result',j.result,'clean_hash',h)::text,'sha256'),'hex');
 RETURN jsonb_build_object('safe_static',true,'exact_current',exact_now,'digest',d);
END $$;
REVOKE ALL ON FUNCTION public.legacy_editorial_prior_restore_proof_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_prior_restore_proof_v1(uuid) TO service_role;

-- Preserve the strict PR24 source reader byte-for-byte when no extension is
-- applicable. This avoids invalidating fingerprints of its existing paid
-- jobs and already applied/rollback records.
ALTER FUNCTION public.legacy_editorial_review_input_v1(uuid) RENAME TO legacy_editorial_review_input_base_v1;

CREATE OR REPLACE FUNCTION public.legacy_editorial_review_input_extended_v1(p_episode uuid,p_after_edit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE e episodes; c record; origin record; s episode_derivation_state; p record; t record; v jsonb; h text; proof jsonb; kind text;
 state_present boolean; desc_text text; raw_text text; source_fingerprint text;
BEGIN
 SELECT * INTO e FROM episodes WHERE id=p_episode;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT title,display_title,language_decision INTO p FROM podcasts WHERE id=e.podcast_id;
 SELECT * INTO c FROM get_episode_derivation_inputs_v1(ARRAY[p_episode]);
 SELECT source_type,source_hash INTO origin FROM episode_clean_text WHERE episode_id=p_episode;
 SELECT * INTO s FROM episode_derivation_state WHERE episode_id=p_episode;
 state_present:=FOUND;
 SELECT id,content_hash,rights_status INTO t FROM episode_transcripts WHERE episode_id=p_episode AND status='ok' ORDER BY created_at DESC,id DESC LIMIT 1;
 desc_text:=coalesce(c.cleaned_text,''); raw_text:=btrim(coalesce(e.description,'')); h:=c.clean_hash;
 -- Identical source/rights/manual constraints as strict initial reader.
 IF e.ai_summary_source IS DISTINCT FROM 'description' OR coalesce(e.is_prefetch_placeholder,false)
 OR episode_ingest_excluded_v1(to_jsonb(e)) OR coalesce(e.entity_extraction_evidence->>'source','') ~* '(manual|human|editorial|literary|external_review)'
 OR p.language_decision IS DISTINCT FROM 'accept_hungarian'
 OR h IS NULL OR coalesce(c.cleaner_method,'') NOT LIKE 'deterministic_v4%' OR coalesce(c.quality_status,'') NOT IN ('valid','valid_short')
 OR origin.source_type IS DISTINCT FROM 'rss' OR raw_text='' OR origin.source_hash IS NULL OR origin.source_hash NOT IN
   (encode(sha256(convert_to(c.cleaner_method||'::'||raw_text,'UTF8')),'hex'),encode(sha256(convert_to(c.cleaner_method||'::rss::'||raw_text,'UTF8')),'hex'))
 OR (SELECT count(*) FROM (SELECT 1 FROM episodes other WHERE other.podcast_id=e.podcast_id AND other.description=e.description LIMIT 3) same_show)>=3
 OR octet_length(desc_text)>12000 OR octet_length(raw_text)>12000 OR nullif(btrim(desc_text),'') IS NULL
 THEN RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','extension_source_or_manual_guard','source_complete',false); END IF;
 -- No pending/queued SEO or other protected state. A partial correction must
 -- not race an existing derived writer. The full state is fingerprinted.
 IF state_present AND coalesce(s.seo_status,'') NOT IN('current','stale','awaiting_initial') THEN RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','protected_state','source_complete',false); END IF;
 IF EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND kind='seo_episode' AND status NOT IN('done','failed')) THEN
  RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','seo_work_pending','source_complete',false); END IF;
 proof:=legacy_editorial_prior_restore_proof_v1(p_episode);
 IF proof IS NOT NULL THEN
  IF proof->>'safe_static' IS DISTINCT FROM 'true' OR (NOT p_after_edit AND proof->>'exact_current' IS DISTINCT FROM 'true') OR NOT state_present
  OR s.seo_status IS DISTINCT FROM 'current' OR s.seo_hash IS DISTINCT FROM h THEN RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','prior_restore_unproven','source_complete',false); END IF;
  kind:='prior_automated_restore';
 ELSIF NOT state_present OR s.seo_status IN('stale','awaiting_initial') THEN
  kind:='partial_state';
 ELSE
  RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','not_extension_candidate','source_complete',false);
 END IF;
 IF NOT p_after_edit AND NOT legacy_editorial_extension_allowed_v1(kind,false) THEN
  RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','extension_disabled','source_complete',false);
 END IF;
 v:=jsonb_build_object('episode_id',p_episode,'clean_hash',h,'summary_source',e.ai_summary_source,
   'protected_reason',NULL,'source_complete',true,'extension_kind',kind,'prior_restore_digest',proof->>'digest','state_present',state_present,
   'published_at',e.published_at,'facts',jsonb_build_object('title',coalesce(e.title,''),'show',coalesce(p.title,''),'description',desc_text,'transcript',''),
   'fields',jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description),'signals','[]'::jsonb);
 source_fingerprint:=encode(extensions.digest((v||jsonb_build_object('raw_title',e.title,'raw_description',e.description,'episode_url',e.episode_url,'podcast_id',e.podcast_id,
 'clean_method',c.cleaner_method,'clean_quality',c.quality_status,'rss_source_hash',origin.source_hash,'rss_source_type',origin.source_type,
 'transcript_id',t.id,'transcript_hash',t.content_hash,'transcript_rights',t.rights_status,
 'protection_evidence',e.entity_extraction_evidence,'derivation_state',CASE WHEN state_present THEN to_jsonb(s) ELSE 'null'::jsonb END,
 'ai_enriched_at',e.ai_enriched_at))::text,'sha256'),'hex');
 RETURN v||jsonb_build_object('fingerprint',source_fingerprint);
END $$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_input_extended_v1(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_input_extended_v1(uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.legacy_editorial_review_input_v1(p_episode uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE b jsonb; x jsonb;
BEGIN
 b:=legacy_editorial_review_input_base_v1(p_episode);
 IF b->>'source_complete'='true' THEN RETURN b; END IF;
 IF legacy_editorial_extension_allowed_v1('partial_state',false) OR legacy_editorial_extension_allowed_v1('prior_automated_restore',false) THEN
  x:=legacy_editorial_review_input_extended_v1(p_episode,false);
  IF x->>'source_complete'='true' AND EXISTS(SELECT 1 FROM legacy_editorial_review_extension_requeues r WHERE r.episode_id=p_episode AND r.source_fingerprint=x->>'fingerprint') THEN RETURN x; END IF;
 END IF;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.legacy_editorial_review_input_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_review_input_v1(uuid) TO service_role;

-- Explicit, once-per-episode requeue only inside the original admitted 861.
-- Deferred pre-paid records may gain an exact current clean hash after
-- source metadata revalidation. Never reset a paid, submitted, reviewed,
-- failed/ambiguous, applied or rolled-back item.
CREATE OR REPLACE FUNCTION public.requeue_legacy_editorial_extension_v1(p_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i legacy_editorial_review_items; live jsonb; ctl jsonb; n integer:=0;
BEGIN
 IF cardinality(coalesce(p_ids,'{}')) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'bounded_extension_ids'; END IF;
 IF NOT (legacy_editorial_extension_allowed_v1('partial_state',false) OR legacy_editorial_extension_allowed_v1('prior_automated_restore',false)) THEN RETURN jsonb_build_object('blocked','extension_disabled'); END IF;
 PERFORM pg_advisory_xact_lock(hashtext('legacy_editorial_review'));
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE status NOT IN('ingested','aborted')) THEN RETURN jsonb_build_object('blocked','existing_jobs_open'); END IF;
 SELECT value INTO ctl FROM app_settings WHERE key='legacy_editorial_review_extension_controls';
 FOR i IN SELECT * FROM legacy_editorial_review_items WHERE episode_id=ANY(p_ids)
   AND status IN('selected','source_needed','stale') AND coalesce(primary_usd,0)=0 AND coalesce(second_usd,0)=0
   AND proposals IS NULL AND final_fields IS NULL AND fingerprint IS NULL
   AND (job_id IS NULL OR EXISTS(SELECT 1 FROM legacy_editorial_review_jobs j WHERE j.id=legacy_editorial_review_items.job_id AND j.status='ingested'))
   AND NOT EXISTS(SELECT 1 FROM legacy_editorial_review_extension_requeues l WHERE l.episode_id=legacy_editorial_review_items.episode_id)
   ORDER BY ordinal FOR UPDATE LOOP
  live:=legacy_editorial_review_input_extended_v1(i.episode_id,false);
  IF live->>'source_complete' IS DISTINCT FROM 'true' OR live->>'summary_source' IS DISTINCT FROM i.expected_summary_source
     OR (i.expected_clean_hash IS NOT NULL AND i.expected_clean_hash IS DISTINCT FROM live->>'clean_hash') THEN CONTINUE; END IF;
  INSERT INTO legacy_editorial_review_extension_requeues(episode_id,previous_job_id,previous_status,previous_clean_hash,next_clean_hash,source_fingerprint,authorization_ref)
  VALUES(i.episode_id,i.job_id,i.status,i.expected_clean_hash,live->>'clean_hash',live->>'fingerprint',ctl->>'authorization_ref');
  UPDATE legacy_editorial_review_items SET status='selected',job_id=NULL,expected_clean_hash=live->>'clean_hash',fingerprint=live->>'fingerprint',primary_usd=NULL,second_usd=NULL,error=NULL,updated_at=now() WHERE episode_id=i.episode_id;
  n:=n+1;
 END LOOP;
 RETURN jsonb_build_object('requeued',n,'paid_calls',0);
END $$;
REVOKE ALL ON FUNCTION public.requeue_legacy_editorial_extension_v1(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_legacy_editorial_extension_v1(uuid[]) TO service_role;

-- Acquire existing derivation lock order plus the proof rows before entering
-- the snapshot/write transaction. Other source writers use NOWAIT or the
-- same clean→state→episode order. No later accepted proof can be overwritten.
CREATE OR REPLACE FUNCTION public.lock_legacy_editorial_extension_v1(p_episode uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM episode_clean_text WHERE episode_id=p_episode FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM episode_derivation_state WHERE episode_id=p_episode FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM podcasts p JOIN episodes e ON e.podcast_id=p.id WHERE e.id=p_episode FOR SHARE OF p;
 PERFORM 1 FROM episode_transcripts WHERE episode_id=p_episode AND status='ok' ORDER BY created_at DESC,id DESC LIMIT 1 FOR SHARE;
 PERFORM 1 FROM episode_ai_summary_restore_backup WHERE episode_id=p_episode AND undone_at IS NULL FOR SHARE;
 PERFORM 1 FROM ai_enrichment_jobs j JOIN episode_ai_summary_restore_backup b ON b.job_id=j.id WHERE b.episode_id=p_episode AND b.undone_at IS NULL FOR SHARE OF j;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.lock_legacy_editorial_extension_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lock_legacy_editorial_extension_v1(uuid) TO service_role;

-- Field-local repair follows existing ai_summary_replace_preserving_v1
-- pattern. It invokes only canonical apply_episode_seo_result_v1, then
-- restores aggregate derivation status and enrichment timestamp inside the
-- same transaction. The exact source hash is recorded in extension audit,
-- not represented as a fresh full SEO derivation. No-state uses canonical
-- untracked result and asserts it remains absent. This helper is server-only.
CREATE OR REPLACE FUNCTION public.legacy_editorial_write_fields_preserving_state_v1(p_episode uuid,p_clean_hash text,p_expected jsonb,p_new jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE e episodes; a episodes; d episode_derivation_state; after_state episode_derivation_state; state_present boolean; after_present boolean;
 h text; fields jsonb; outcome text; expected_search text; p record;
BEGIN
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RAISE EXCEPTION 'missing_source_or_episode'; END IF;
 SELECT * INTO e FROM episodes WHERE id=p_episode;
 SELECT * INTO d FROM episode_derivation_state WHERE episode_id=p_episode; state_present:=FOUND;
 SELECT clean_text_content_hash(c.cleaned_text) INTO h FROM episode_clean_text c WHERE c.episode_id=p_episode;
 fields:=jsonb_build_object('ai_summary',e.ai_summary,'seo_title',e.seo_title,'seo_description',e.seo_description,'ai_summary_source',e.ai_summary_source);
 IF h IS NULL OR h IS DISTINCT FROM p_clean_hash OR fields IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'field_local_cas_lost'; END IF;
 IF e.ai_summary_source IS DISTINCT FROM 'description' OR episode_ingest_excluded_v1(to_jsonb(e)) OR coalesce(e.entity_extraction_evidence->>'source','') ~* '(manual|human|editorial|literary|external_review)'
 OR (state_present AND coalesce(d.seo_status,'') NOT IN ('current','awaiting_initial','stale'))
 OR (state_present AND d.seo_status='current' AND d.seo_hash IS DISTINCT FROM h)
 OR jsonb_typeof(p_new) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(p_new))<>4
 OR NOT (p_new ?& ARRAY['ai_summary','seo_title','seo_description','ai_summary_source'])
 OR p_new->>'ai_summary_source' IS DISTINCT FROM e.ai_summary_source
 OR EXISTS(SELECT 1 FROM jsonb_each(p_new) kv WHERE jsonb_typeof(kv.value) NOT IN ('string','null'))
 THEN RAISE EXCEPTION 'field_local_guard'; END IF;
 IF EXISTS(SELECT 1 FROM ai_enrichment_jobs WHERE target_type='episode' AND target_id=p_episode AND kind='seo_episode' AND status NOT IN('done','failed')) THEN RAISE EXCEPTION 'seo_work_pending'; END IF;
 -- No aggregate derivation state: call the existing untracked path without
 -- asserting clean provenance to the aggregate. Audit below retains h.
 outcome:=apply_episode_seo_result_v1(p_episode,CASE WHEN state_present THEN h ELSE NULL END,'description',p_new);
 IF outcome IS DISTINCT FROM (CASE WHEN state_present THEN 'applied_current' ELSE 'untracked' END) THEN
  RAISE EXCEPTION 'field_local_unexpected_apply:%',outcome; END IF;
 UPDATE episodes SET ai_enriched_at=e.ai_enriched_at WHERE id=p_episode;
 IF state_present THEN
  UPDATE episode_derivation_state SET seo_status=d.seo_status,seo_hash=d.seo_hash,seo_at=d.seo_at,
    seo_block_reason=d.seo_block_reason,updated_at=d.updated_at WHERE episode_id=p_episode;
 END IF;
 SELECT * INTO after_state FROM episode_derivation_state WHERE episode_id=p_episode; after_present:=FOUND;
 IF after_present IS DISTINCT FROM state_present OR (state_present AND to_jsonb(after_state) IS DISTINCT FROM to_jsonb(d)) THEN RAISE EXCEPTION 'field_local_derivation_changed'; END IF;
 SELECT * INTO a FROM episodes WHERE id=p_episode;
 IF jsonb_build_object('ai_summary',a.ai_summary,'seo_title',a.seo_title,'seo_description',a.seo_description,'ai_summary_source',a.ai_summary_source) IS DISTINCT FROM p_new
 OR (to_jsonb(a)-ARRAY['ai_summary','seo_title','seo_description','updated_at','search_text','search_tsv'])
 IS DISTINCT FROM (to_jsonb(e)-ARRAY['ai_summary','seo_title','seo_description','updated_at','search_text','search_tsv'])
 THEN RAISE EXCEPTION 'field_local_unexpected_episode_change'; END IF;
 -- The two existing UPDATE OF ai_summary triggers deterministically rebuild
 -- these search fields. These are allowed derived effects, not a bypass:
 -- verify the exact production trigger formula and vector.
 SELECT coalesce(display_title,title,'') AS title,coalesce(category,'') AS cat INTO p FROM podcasts WHERE id=a.podcast_id;
 expected_search:=lower(public.unaccent(coalesce(a.display_title,a.title,'')||' '||coalesce(a.ai_summary,'')||' '||
 coalesce(a.summary,'')||' '||coalesce(array_to_string(a.topics,' '),'')||' '||coalesce(array_to_string(a.people,' '),'')||' '||
 coalesce(array_to_string(a.companies,' '),'')||' '||coalesce(array_to_string(a.ingredients,' '),'')||' '||
 coalesce(array_to_string(a.tickers,' '),'')||' '||coalesce(p.title,'')||' '||coalesce(p.cat,'')));
 IF a.search_text IS DISTINCT FROM expected_search OR a.search_tsv IS DISTINCT FROM to_tsvector('simple',expected_search) THEN RAISE EXCEPTION 'field_local_search_trigger_mismatch'; END IF;
 RETURN jsonb_build_object('outcome','field_local_preserved','clean_hash',h,
 'state_existed',state_present,'state',CASE WHEN state_present THEN to_jsonb(d) ELSE 'null'::jsonb END,
 'original_ai_enriched_at',e.ai_enriched_at);
END $$;
REVOKE ALL ON FUNCTION public.legacy_editorial_write_fields_preserving_state_v1(uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_editorial_write_fields_preserving_state_v1(uuid,text,jsonb,jsonb) TO service_role;

ALTER FUNCTION public.apply_legacy_editorial_review_v1(uuid) RENAME TO apply_legacy_editorial_review_base_v1;
ALTER FUNCTION public.rollback_legacy_editorial_review_v1(uuid) RENAME TO rollback_legacy_editorial_review_base_v1;

CREATE OR REPLACE FUNCTION public.apply_legacy_editorial_review_v1(p_episode uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE i legacy_editorial_review_items; b jsonb; live jsonb; after_input jsonb; oldf jsonb; newf jsonb; w jsonb; kind text;
BEGIN
 -- Dispatch existing strict fingerprints to the original audited apply.
 SELECT * INTO i FROM legacy_editorial_review_items WHERE episode_id=p_episode FOR UPDATE;
 IF NOT FOUND OR i.status<>'reviewed' THEN RETURN 'no_reviewed_replacement'; END IF;
 b:=legacy_editorial_review_input_base_v1(p_episode);
 IF b->>'source_complete'='true' AND b->>'fingerprint'=i.fingerprint THEN
  RETURN apply_legacy_editorial_review_base_v1(p_episode);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_controls' AND value->>'apply_enabled'='true' AND value->>'scope'='dec27_review_861')
 OR NOT EXISTS(SELECT 1 FROM app_settings WHERE key='background_jobs' AND value->>'enabled'='true' AND coalesce(value->>'incident_mode','false')='false')
 THEN RETURN 'apply_disabled'; END IF;
 IF i.final_fields IS NULL OR i.final_fields='{}'::jsonb OR NOT EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE id=i.job_id AND status='ingested') THEN RETURN 'no_settled_reviewed_replacement'; END IF;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode) THEN RETURN 'already_applied'; END IF;
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RETURN 'missing_source'; END IF;
 live:=legacy_editorial_review_input_extended_v1(p_episode,false); kind:=live->>'extension_kind';
 IF live->>'source_complete' IS DISTINCT FROM 'true' OR live->>'fingerprint' IS DISTINCT FROM i.fingerprint
 OR live->>'clean_hash' IS DISTINCT FROM i.expected_clean_hash OR NOT legacy_editorial_extension_allowed_v1(kind,true)
 OR NOT EXISTS(SELECT 1 FROM legacy_editorial_review_extension_requeues r WHERE r.episode_id=p_episode AND r.source_fingerprint=i.fingerprint)
 THEN RETURN 'extension_source_or_old_fields_changed'; END IF;
 IF jsonb_typeof(i.final_fields) IS DISTINCT FROM 'object' OR
 EXISTS(SELECT 1 FROM jsonb_each(i.final_fields) kv WHERE kv.key NOT IN ('ai_summary','seo_title','seo_description')
  OR jsonb_typeof(kv.value)<>'string' OR length(btrim(kv.value#>>'{}'))=0 OR octet_length(kv.value#>>'{}')>3000
  OR (kv.value#>>'{}') ~* '(<[^>]+>|https?://)' OR is_hungarianish_public_ai_text(kv.value#>>'{}') IS DISTINCT FROM true) THEN RETURN 'replacement_guard'; END IF;
 oldf:=(live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source'); newf:=oldf||i.final_fields;
 IF newf=oldf THEN RETURN 'unchanged'; END IF;
 w:=legacy_editorial_write_fields_preserving_state_v1(p_episode,i.expected_clean_hash,oldf,newf);
 after_input:=legacy_editorial_review_input_extended_v1(p_episode,true);
 IF after_input->>'source_complete' IS DISTINCT FROM 'true' OR after_input->>'extension_kind' IS DISTINCT FROM kind
 OR after_input->>'prior_restore_digest' IS DISTINCT FROM live->>'prior_restore_digest'
 OR ((after_input->'fields')||jsonb_build_object('ai_summary_source',after_input->>'summary_source')) IS DISTINCT FROM newf
 THEN RAISE EXCEPTION 'extension_readback_mismatch'; END IF;
 INSERT INTO legacy_editorial_review_apply_log(episode_id,job_id,before_fields,after_fields,after_fingerprint,clean_hash,before_seo_state,after_seo_state,extension_kind,prior_restore_digest,state_existed,original_ai_enriched_at)
 VALUES(p_episode,i.job_id,oldf,newf,after_input->>'fingerprint',i.expected_clean_hash,w->'state',w->'state',kind,live->>'prior_restore_digest',(w->>'state_existed')::boolean,(w->>'original_ai_enriched_at')::timestamptz);
 UPDATE legacy_editorial_review_items SET status='applied',updated_at=now() WHERE episode_id=p_episode;
 RETURN 'applied_field_local_preserved';
END $$;
REVOKE ALL ON FUNCTION public.apply_legacy_editorial_review_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_legacy_editorial_review_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rollback_legacy_editorial_review_v1(p_episode uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE b legacy_editorial_review_apply_log; live jsonb; w jsonb;
BEGIN
 PERFORM 1 FROM legacy_editorial_review_items WHERE episode_id=p_episode FOR UPDATE;
 SELECT * INTO b FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode AND rolled_back_at IS NULL;
 IF NOT FOUND THEN RETURN 'no_apply_log'; END IF;
 IF b.extension_kind IS NULL THEN RETURN rollback_legacy_editorial_review_base_v1(p_episode); END IF;
 IF NOT lock_legacy_editorial_extension_v1(p_episode) THEN RETURN 'missing_source'; END IF;
 SELECT * INTO b FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode AND rolled_back_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN 'no_apply_log'; END IF;
 -- Rollback does not need the future flag still enabled; exact post-edit
 -- snapshot and stored static proof are its authorization boundary.
 live:=legacy_editorial_review_input_extended_v1(p_episode,true);
 IF live->>'source_complete' IS DISTINCT FROM 'true' OR live->>'fingerprint' IS DISTINCT FROM b.after_fingerprint
 OR live->>'clean_hash' IS DISTINCT FROM b.clean_hash OR live->>'extension_kind' IS DISTINCT FROM b.extension_kind
 OR live->>'prior_restore_digest' IS DISTINCT FROM b.prior_restore_digest
 OR ((live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source')) IS DISTINCT FROM b.after_fields
 THEN RETURN 'later_edit_or_source_preserved'; END IF;
 w:=legacy_editorial_write_fields_preserving_state_v1(p_episode,b.clean_hash,b.after_fields,b.before_fields);
 IF (w->>'state_existed')::boolean IS DISTINCT FROM b.state_existed OR w->'state' IS DISTINCT FROM b.after_seo_state
 OR (w->>'original_ai_enriched_at')::timestamptz IS DISTINCT FROM b.original_ai_enriched_at THEN RAISE EXCEPTION 'extension_rollback_state_mismatch'; END IF;
 live:=legacy_editorial_review_input_extended_v1(p_episode,true);
 IF ((live->'fields')||jsonb_build_object('ai_summary_source',live->>'summary_source')) IS DISTINCT FROM b.before_fields THEN RAISE EXCEPTION 'extension_rollback_readback_mismatch'; END IF;
 UPDATE legacy_editorial_review_apply_log SET rolled_back_at=now() WHERE episode_id=p_episode;
 UPDATE legacy_editorial_review_items SET status='rolled_back',updated_at=now() WHERE episode_id=p_episode;
 RETURN 'rolled_back_field_local';
END $$;
REVOKE ALL ON FUNCTION public.rollback_legacy_editorial_review_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_legacy_editorial_review_v1(uuid) TO service_role;

-- Older restore undo originally checked only ai_summary. An SEO-only new
-- correction could therefore bypass its CAS. Make the rollback order LIFO
-- for BOTH summary and SEO corrections. Retain the old implementation with
-- owner-only permission, call it only through the guarded exported RPC.
ALTER FUNCTION public.undo_ai_summary_restore_v1(uuid) RENAME TO undo_ai_summary_restore_unstacked_v1;
REVOKE ALL ON FUNCTION public.undo_ai_summary_restore_unstacked_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
CREATE OR REPLACE FUNCTION public.undo_ai_summary_restore_v1(p_episode_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM episode_clean_text WHERE episode_id=p_episode_id FOR SHARE;
 PERFORM 1 FROM episode_derivation_state WHERE episode_id=p_episode_id FOR UPDATE;
 PERFORM 1 FROM episodes WHERE id=p_episode_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode_id AND rolled_back_at IS NULL) THEN
  RETURN 'skip_newer_editorial_repair';
 END IF;
 RETURN undo_ai_summary_restore_unstacked_v1(p_episode_id);
END $$;
REVOKE ALL ON FUNCTION public.undo_ai_summary_restore_v1(uuid) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.undo_ai_summary_restore_v1(uuid) TO service_role;


-- >>> 20261227095000_promo_editorial_campaign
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


-- >>> 20261227095500_award_topic_fixture_corrections
-- Fixed 185 source-reviewed corrections. Migration only defines functions/table, does NOT apply data.
-- All existing map rows are preserved; public topic_episodes excludes rejected review pairs.
CREATE TABLE IF NOT EXISTS public.award_topic_fixture_audit (
 id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
 run_id uuid NOT NULL, action_key text NOT NULL, episode_id uuid NOT NULL, topic_id uuid,
 source_hash text NOT NULL, map_hash text, reason_code text NOT NULL, source_url text,
 before_topics text[], after_topics text[], review_after jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), undone_at timestamptz,
 UNIQUE(run_id,action_key)
);
ALTER TABLE public.award_topic_fixture_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.award_topic_fixture_audit FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.award_topic_fixture_manifest_v1()
RETURNS TABLE(action_key text,episode_id uuid,topic_id uuid,source_hash text,map_hash text,topic_hash text,old_tag text,new_tag text,reason_code text,official_url text)
LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT * FROM (VALUES
('year:648cb473-dcde-43cf-a455-e95797964e83','648cb473-dcde-43cf-a455-e95797964e83'::uuid,NULL::uuid,'9aa7e3089efa7dbddf133b26c72ad1ba',NULL,'e71332fad044d8f838b5662551a51d42','választások 2024','2026-os választások','year_2026','https://444.hu/2026/12/21/kartyavarkent-omlott-ossze-a-rendszer-amit-mozdithatatlannak-hittunk'),
('spiritual:c3d85bd0-1f43-4a0b-be6c-65760126aa07','c3d85bd0-1f43-4a0b-be6c-65760126aa07'::uuid,'42ab2710-8aca-42a1-a433-d9842f61904a'::uuid,'c9fb32d19b47cb2a577f5986206964c8','02ac85ca2d88067c2d2708a48165a5a0','13cb56fee4e81c0c83133a3989d64bf2','gyógyulás','lelki gyógyulás','spiritual_healing','https://zarandok.ma/a-mi-harcunk-nem-test-es-ver-ellen-van-mijo-barada-a-zarandok-podcastben/'),
('catholic:035bcfaf-4418-48a4-ac50-857b2776c904','035bcfaf-4418-48a4-ac50-857b2776c904'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c2c86449cfb58e17dd737a38ec2f7d6e','5b911b752e09c0aa8cf4978ec9f4fc98',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:0828989d-4709-47c6-b75c-229842364d08','0828989d-4709-47c6-b75c-229842364d08'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'df6f8960cc03c2637425e7cdb9dd3f2d','8af21e74522caec7cfd12f33ca04aeeb',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:0a3d1b0e-7697-42fb-8b15-f12aca87f837','0a3d1b0e-7697-42fb-8b15-f12aca87f837'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8e97022da20cd68b030486eadf3cc0f4','c85dac05d3136793f3ac620c04de7f8d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:0f9ccc97-2d19-43e3-ba6b-7b17dce4a2d6','0f9ccc97-2d19-43e3-ba6b-7b17dce4a2d6'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8edea3d766a7c899a9bcc16957f133b1','c7700010f11a3d96de6e68a90d2153ae',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:13d6842c-7a06-431e-997c-2ee163a3c9d9','13d6842c-7a06-431e-997c-2ee163a3c9d9'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'0fdef23121542864dd4293581f895ba1','c2c473f2ff0f83d87bd62688c40fabb2',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:13d95d4a-1a7e-455f-90a3-e9f3debbb61d','13d95d4a-1a7e-455f-90a3-e9f3debbb61d'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'58d29a6aa5293d285825a103d6ebb92f','4930e339ae7330693f22fac0493d25a5',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:15503199-b620-4760-9d33-f11fd67d6160','15503199-b620-4760-9d33-f11fd67d6160'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'14e8ac219aa8974ff3fda86c62debaed','269c5722dae88df6cb4883acb599bd59',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:1552e585-1d1a-473e-bb77-594b36df1c42','1552e585-1d1a-473e-bb77-594b36df1c42'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1e11acc07ce0a1c26939a362ecfe125d','2aefb0ffde13b5f67b5c8f9d7910162f',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:161788df-103c-4e2a-9617-3911aa050a50','161788df-103c-4e2a-9617-3911aa050a50'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8b2077e804188adf5893ea030b69cfd0','a98ecd322f2c7dca64f14c320c477588',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:164f9d22-27e9-4672-a118-6618f56a186e','164f9d22-27e9-4672-a118-6618f56a186e'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'97f76c63ef9f5c4f46f05bbd6ad301e5','7f91ca265d11f8e24a8d75330bf838d3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:17bfdf99-af11-4f53-8dbe-d34b5aba09af','17bfdf99-af11-4f53-8dbe-d34b5aba09af'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c8328227fdc5b305374bd9e21ebd4eb0','5d22e5fd9ba752b43d40387b3109a04b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:1a26647f-e32d-4c2e-9847-9988d29ee8a6','1a26647f-e32d-4c2e-9847-9988d29ee8a6'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a505f7757979e231b209c69e29d51033','9397ece302ed763e6ae8aa5458351da5',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:1cfd3ead-6467-41c2-9ce9-a2f3a15172ef','1cfd3ead-6467-41c2-9ce9-a2f3a15172ef'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'920f237b7fbdfd740f798cc4c2b096d4','0393ba327657a4068c56679d13cff1e4',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:1e4bd8f9-b084-4cff-8bac-c90e0851ac53','1e4bd8f9-b084-4cff-8bac-c90e0851ac53'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'780a2ca508e9e23848c46fe4b498f8df','25df0eba06f59b57fee60cbd28be4503',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:2057a138-79ad-4c3a-881c-a8a42a84d339','2057a138-79ad-4c3a-881c-a8a42a84d339'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8efeaac96846eb3afacf643c5bd8d560','7393ef27597f014ed47354d321364e82',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:20f5f74e-d5d3-4365-9e84-180e24fe0f11','20f5f74e-d5d3-4365-9e84-180e24fe0f11'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'2383846dcf9432a1b43e70f5debcae0f','4134b452afebaa87b242179e8dfa1643',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:273342ac-add8-40bf-bcdf-f2111bd7f330','273342ac-add8-40bf-bcdf-f2111bd7f330'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'b4a6094eebd0e2d17ae7b0164544bf93','afc717bcc88d7ba118c46cf310f85768',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:27b0831f-2bbd-48af-8d3a-b321a19f088f','27b0831f-2bbd-48af-8d3a-b321a19f088f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'5edd096cf13c7b9abd3933ae270e0c88','82b0b04e44c7195a27e4ecab7288e647',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:280bfc09-76a7-4864-8800-a7b1a930b41b','280bfc09-76a7-4864-8800-a7b1a930b41b'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'e5029982bdcf8f9502fa118c4d58e669','e5bb8d59ecfc710fee729b47b5ecf2f8',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:28730b7f-c66c-43fe-a080-996d326bd1e6','28730b7f-c66c-43fe-a080-996d326bd1e6'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c607604d494c7a8b8c4d643614772b3a','dd73e012e709bf9831563491de8efa95',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:2a1801c4-caee-486a-b597-9a6458b3cf1a','2a1801c4-caee-486a-b597-9a6458b3cf1a'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'fdc7f7d2fc7e497d89375b178e6bff7d','2bfea4cab5fcf15cde29fe3eedb8dec9',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:2a29ce17-b75a-4530-b298-66c682b6f8d7','2a29ce17-b75a-4530-b298-66c682b6f8d7'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'9340867833be69053b89d531303b4275','39ba5046daad8c186c37312d8fef8041',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:2c1c1925-6d64-4e69-a861-150b99092541','2c1c1925-6d64-4e69-a861-150b99092541'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8984f3aff66c9759dc0f86858fe73fa6','9b02dc049d89c6519dd8583277bb4056',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:3490ec40-9ccc-4bc9-8a9f-ea445e2306c9','3490ec40-9ccc-4bc9-8a9f-ea445e2306c9'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a6214336ca6886977a50d56c04cd153c','d1b270df5742c7fa362edf4043fd5def',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:35d0781c-93fb-44b3-a37a-2b3f44951b0f','35d0781c-93fb-44b3-a37a-2b3f44951b0f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'09250f71c3862f8871cbcc002051340d','dcf6fe603758eea9db17af25f7a1851d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:37699f87-6c5d-4791-944c-5210476e88df','37699f87-6c5d-4791-944c-5210476e88df'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'516e178ba50b4506fd1929437c7505b4','16e144c9ebbd63e0ea6a07f76c353149',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:37b4a9a0-9798-4b26-9d71-847cf1107112','37b4a9a0-9798-4b26-9d71-847cf1107112'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'54d0c8eca4a000d5ed7f0070c6d2a983','6f3f8b32e0af60563ad226bfb1868ef3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:39d56c0b-ac54-465d-9e0a-6276e25a3925','39d56c0b-ac54-465d-9e0a-6276e25a3925'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'b5fdece713f91eb07bcf11cfb552f6cc','e0320be57bf07ede13f8a8d9a5f76969',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:3a49eb54-ed5a-4bb9-b6ea-6dac0c421427','3a49eb54-ed5a-4bb9-b6ea-6dac0c421427'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'077b8d095f37adf50c7bbba04a82f215','5c1e3492978e64437a4af922a718ee32',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:3d954d34-397f-4512-88bf-beea6f970bad','3d954d34-397f-4512-88bf-beea6f970bad'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'6b60ffbab7724e0d139611076525a7c6','d0801a04681a1082a39ac2fd51d1374b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:40bb819c-4e38-4686-8323-5fdb61cda39a','40bb819c-4e38-4686-8323-5fdb61cda39a'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'d13c174c2d2ddf491f2c202bd5b3eacc','80c18f1d073a57d53a92fe8eedfd5ef4',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:412adc43-3d53-453f-8ae6-75c9ce53e1be','412adc43-3d53-453f-8ae6-75c9ce53e1be'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'e718b3aba1943c52b15ba2ea1444b41f','f7d262fdff25b680f562047ffce6ca8d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:427010e9-26b9-47c7-95c3-44aa7b51bee8','427010e9-26b9-47c7-95c3-44aa7b51bee8'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ed2e11482ea1535c2ea2246fdb8b08b0','8d101b0a571bce1fa345af53a5d51064',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:42ef376d-cfd6-462c-bcd7-0e058c5f0a15','42ef376d-cfd6-462c-bcd7-0e058c5f0a15'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'b7342af8703e2b57f612e9c2193efb7d','cf8bb82d2f2e7c0ce368d0e31c9ba479',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:4701ad5c-c184-40e7-8333-b5f18b1dfa6f','4701ad5c-c184-40e7-8333-b5f18b1dfa6f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'fc44ea84ede26ff81d5801158fcd57eb','b97ab1b492f0ed491586623cda0c2dcd',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:4f8f55e1-2b0b-4107-b5dc-8586151b7b21','4f8f55e1-2b0b-4107-b5dc-8586151b7b21'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1f023ea78b172a66fcddb11281bd7195','f2931c350cdee8975311de422f042ef7',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:50d5825b-6d10-4684-9aa1-b4127c3a9213','50d5825b-6d10-4684-9aa1-b4127c3a9213'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'0a03cbc5f22fbc1495fa70a38b4b147a','e10cee0b1d90c4a825d30a676a9ff5cf',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:520400fa-ef5f-47b0-854a-3f893029c3ee','520400fa-ef5f-47b0-854a-3f893029c3ee'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ad8ff6d082fa8cc84dbcfb58780925f9','6f186ba690701b066e01696c0795d9eb',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:541cc29d-77ee-4d7a-8dce-a01e814f139f','541cc29d-77ee-4d7a-8dce-a01e814f139f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'9b047676d74d255c636cff5e2512e8af','b70c41de9ba7edd4cf1a2dcb5bac7acc',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:550889db-cd9c-4f2d-897f-8c09ef807289','550889db-cd9c-4f2d-897f-8c09ef807289'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'0c069f41fc9a84c700baa82c45adbcd1','2a91613c0da54de891534704a2047efc',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:55712f13-3e9e-49cc-82df-f4d42dfc927a','55712f13-3e9e-49cc-82df-f4d42dfc927a'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'4bea3b01d033c6e59cb3a1ed4fd673f3','a8adc52a22c07e7443be22c7aab465c7',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:583b9fa3-7441-49bc-a9ac-6c613f1f7b42','583b9fa3-7441-49bc-a9ac-6c613f1f7b42'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'89ce3d545220184e4c90fffff3cd94b1','b0698dc9b35c5bec74f144bf6081a03b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:587666aa-375d-4577-b73d-ad4f10029bc3','587666aa-375d-4577-b73d-ad4f10029bc3'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'662de7f73eb7d806a420475b5d56fdc9','d5fc14b6235471c1689484d433c215fd',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:594b48ab-0555-495a-bd50-af0aec0d859c','594b48ab-0555-495a-bd50-af0aec0d859c'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'7b2d3ffcd402dded2a55a78355895aad','b87b8983311b7fbc8e8694cd90b180fd',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:5cd8bbcb-1dca-4dd0-b23b-35660f25544b','5cd8bbcb-1dca-4dd0-b23b-35660f25544b'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c558b2bf9433403a99e51c2c5706ae7b','2a1c15be6f249d7cb046391a5b0786a9',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:5e92dcb5-a5d7-4a09-a4a6-41e69bc43950','5e92dcb5-a5d7-4a09-a4a6-41e69bc43950'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'aa06716aaffc20a87ae68e6cedd7f315','5f9b489483780d732a848cb6b4bb8ba2',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:5ef6f7fe-a88f-4042-9e2a-aa7a6e965ce7','5ef6f7fe-a88f-4042-9e2a-aa7a6e965ce7'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'63bda3c5d1b235d6431c5183a3a16126','6570e1dccfdd63b2cd13b0d8f5f26a29',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:5f6012f8-be0c-402a-a5b4-8619021f5e7f','5f6012f8-be0c-402a-a5b4-8619021f5e7f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'54046627310c862e7c735962cca4be68','5d1e0471918e8f9b50d021793a863d53',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:61c03eb2-03c2-46c3-a98f-4e3f232ab6c5','61c03eb2-03c2-46c3-a98f-4e3f232ab6c5'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'d33712c56d342de6a8d14449f9e52b49','06857a58fa5d3bdb590cb75ae182bfe0',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:62f6de50-bef7-4270-a5e7-80ba05e403de','62f6de50-bef7-4270-a5e7-80ba05e403de'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'bd38025e2651e157b09c15d498e312dc','ba13010d9828bc14bf3f944799933d90',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:63cf708d-1d8e-4835-aedc-288ed3f0ea65','63cf708d-1d8e-4835-aedc-288ed3f0ea65'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'f0f99f46970c18da0bfd58113123906f','29908ba432d74a83f86ae74569655bf3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:64f37f12-e98f-4252-8ecc-bc438df576e9','64f37f12-e98f-4252-8ecc-bc438df576e9'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'30ce6d27100b44bd75374cf599ba532e','ffd53faf693bc64ee28c5a1aa4173eeb',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:6bc3a2f8-8f64-4b85-98c2-7d75bbccf158','6bc3a2f8-8f64-4b85-98c2-7d75bbccf158'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a6f28e648356da8364d93bd2f93184ba','cb68dad3b1905e3dea120972ab81dad2',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:6e6ce022-55f0-45db-862b-436ffcf6d4b2','6e6ce022-55f0-45db-862b-436ffcf6d4b2'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'dfeb4e25d3486720186e5cfb31045343','1e6faf811a112ddae7dc10ae315b7586',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:6f0491da-d25c-46b7-9b06-666d027c8c48','6f0491da-d25c-46b7-9b06-666d027c8c48'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'dfb3d215f2fd9ca23caa3f1c7af54079','7001c97f522e90e082f487082c34f491',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:72f00e7a-e2aa-4f08-ad99-83af279cabdb','72f00e7a-e2aa-4f08-ad99-83af279cabdb'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'3f6f3cce0271375647a89b6d519c7223','70bcdc249a29475dc206c36d4006bffe',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:73de96c1-13b3-4a9c-86d9-9b76b456ae4f','73de96c1-13b3-4a9c-86d9-9b76b456ae4f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'4ad360403516d0e1f3bcd4a9a93407dd','760627c6f889ce454a93780cec9cc23b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:77256d7c-826a-4663-8e86-4178ae597504','77256d7c-826a-4663-8e86-4178ae597504'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'4a093b3b4ffc45ca8c11d418e0e37ad6','691847c9bf2aff25fbde216e93e22e22',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:79057063-d70b-4144-b1c4-ba21cdabda6e','79057063-d70b-4144-b1c4-ba21cdabda6e'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'37fb86f241e417529c9696867fa1748b','0bc67956fbdf061b79a516ded61ad88a',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:7917a6d5-31ce-49a8-ae2e-818dbff695cf','7917a6d5-31ce-49a8-ae2e-818dbff695cf'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'2c495bc00fd6ec6ab6fff278d4f442f5','1731dddc54fef37ec6345d3208950161',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:79d7a97b-6cb8-4d73-bf80-2a1da3e6a2f0','79d7a97b-6cb8-4d73-bf80-2a1da3e6a2f0'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'108fa7ae5d443fa700eb8e0298ab4ed5','a4de70027757617ed3d8869a50297af4',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:7a0b79d6-5b73-4281-a131-99f34cfa574e','7a0b79d6-5b73-4281-a131-99f34cfa574e'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ba847f6c2e29f369d7f7afa08c1e7825','75ff3b301ccc494ef983520a70b10385',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:7d96831e-68a8-421b-90b7-194a37f5358e','7d96831e-68a8-421b-90b7-194a37f5358e'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c99685327d008cb29a5df17563f06708','9d3582bc425140d29a4f4b95cd4623e9',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:7f1da0f2-4ce0-41e7-889a-1eed67c48ef8','7f1da0f2-4ce0-41e7-889a-1eed67c48ef8'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'9f791ebbeb47b91bb0861b3b469ad16c','f24b112075be524d6cbcba3a6a4441bf',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:817041cc-a4cb-47bc-8bc8-3eed728e59d7','817041cc-a4cb-47bc-8bc8-3eed728e59d7'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'88465f769a09252286c8bdfcee17c396','3ba35ffd4e0151b68fb7d75302d99fc2',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:8269f262-e3d6-48d3-a9c7-b0675b04ed76','8269f262-e3d6-48d3-a9c7-b0675b04ed76'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'0ee71e50eeaeeb74c1ab08ea3a3b8b44','b050f2043e7b110462b7a784df35cd12',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:85156e26-83d1-4fd6-8f47-307bf0947eb0','85156e26-83d1-4fd6-8f47-307bf0947eb0'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'f218593859049b63ffa78b09f18b273f','2fb3c64dc149dc842d0c713cdf1b43b4',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:86bbc81c-a666-49be-bd07-c7be0e028652','86bbc81c-a666-49be-bd07-c7be0e028652'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'fa15b61fc9a73ca2e9a53998e7d03f0e','3fdd4dffdd7c24cb5a5b302d0a84e61e',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:877863d0-0421-4774-ba7c-7d156bf4a315','877863d0-0421-4774-ba7c-7d156bf4a315'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'229feb42a3ca85abc6533e81857f8b39','62e75d48acb8757912fd6c96cd051678',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:87d2b4e0-61f9-4d42-b158-5b54ab4a8b45','87d2b4e0-61f9-4d42-b158-5b54ab4a8b45'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a255e9eee2bbd7d35b3fbae38cc44a42','9c42ae45bc28e29d5b297616dae6aa98',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:87d972d5-624d-48f5-9633-4f66822bad1c','87d972d5-624d-48f5-9633-4f66822bad1c'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'384bcefa5a4bf0b0374ab90133adff57','16b855b6a4d8d5f1fdedeb10087e4763',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:88b47f92-4b68-4476-ac0e-8ec0308bdf2f','88b47f92-4b68-4476-ac0e-8ec0308bdf2f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'6f19bd2d1f5a01699d61ac3919417ad2','6f2280e6f4f0b385cdfd68a0c7189d6b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:89040524-3db4-455b-bba5-7acfc7ef2704','89040524-3db4-455b-bba5-7acfc7ef2704'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'5b166554b1004eb3b708204d262ae8b8','2b67b77db7a9bfbe40dd60e152599e05',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:89bdd772-d9aa-4d25-9efe-4777daecfaeb','89bdd772-d9aa-4d25-9efe-4777daecfaeb'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'21af23df39a865d8085485da8fa889bc','732a1acd5a69db1fbcf971aaeac54cc3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:8aa66138-4f0e-40e8-aa32-e2fa5b9172c4','8aa66138-4f0e-40e8-aa32-e2fa5b9172c4'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'6b43e6ab42f9e6acd219331715afdd84','9901446ce9d346c26f80e334227dd01c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:8cde5082-b1f5-4064-a649-4afcec0a1c73','8cde5082-b1f5-4064-a649-4afcec0a1c73'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'32c3bce043cc49b57a3302c811e2ac87','87f717e4b46381afc92e43e0c380ac47',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:908235cf-6d8e-41fb-b78e-42e4e9c1a7f2','908235cf-6d8e-41fb-b78e-42e4e9c1a7f2'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'d2d4fc8512879953bb95e1caa3cfb206','5af7b4e7234e3ca0212235aad0564f5c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:93624be4-a1c4-4a36-9c4b-e9aca6ab547d','93624be4-a1c4-4a36-9c4b-e9aca6ab547d'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'54cf7714ec9f55e1036257c7c93f3434','e3541d4c6aa028a30ac667f095d139d8',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:940937a9-bd99-49ce-b973-5d35cac3fc4d','940937a9-bd99-49ce-b973-5d35cac3fc4d'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'d9263c28d2e184a4880d20a1dbac5977','2ed793e1be7646bf89e6e265fca61c29',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:95bd1ff6-11d4-44d3-ae7c-fdaa7bba574b','95bd1ff6-11d4-44d3-ae7c-fdaa7bba574b'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'688fadafb95f0b3f3163a6c0b0d5b25d','2dcb6453041039dd3b09315158cf76b3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:991c3771-bf57-410c-80fb-f33ae09169c0','991c3771-bf57-410c-80fb-f33ae09169c0'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'f56ecfb21f971830c16c4cb5633dc3d3','66dec88235374632ce13fd28f285005f',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:9978ecb2-9344-4570-8e49-481e429376dd','9978ecb2-9344-4570-8e49-481e429376dd'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'bfbbe53be2369c29fd8c6de3aef9f999','a0bee6b9ebf6d0cb8fa0c822e189136c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:9a3c348e-f25f-47fc-9167-a44a01c83c56','9a3c348e-f25f-47fc-9167-a44a01c83c56'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8aca82488dfedbcac3336a73a39c8fef','33698904284d2ee1ae88d2de60c9918b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:9e1df025-4816-4cd7-a5af-98fd0d70c57d','9e1df025-4816-4cd7-a5af-98fd0d70c57d'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'21f910c8fa9a84f4b4a7b9b2fb72c2f0','30ee3597beab7de55d14af9165988acd',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:9f023d75-3a13-422d-932e-f4c64ee16149','9f023d75-3a13-422d-932e-f4c64ee16149'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c8593ce419d811c93574562bdf3c5c23','7cea47edc4542389dcf0e78e61b57d0b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:9f9edfcc-5ecc-4380-b50d-7c16e82b55c3','9f9edfcc-5ecc-4380-b50d-7c16e82b55c3'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'79ef6b9a32a3863570bef68b9b05cb31','f447504897eab116e0b31573c0fc489c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:a0cd40c9-2734-4d51-be86-1ac3e99898bb','a0cd40c9-2734-4d51-be86-1ac3e99898bb'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'39a4150f3c9cc450b6c88bd2d8a9a089','58c5a452ca3c93aa557832d2cf3c6b7b',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:a105d029-22a8-4710-a445-e0934db5c260','a105d029-22a8-4710-a445-e0934db5c260'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'4e9576a357283cad6b45f942faa87ed7','a0616776ddb7e15cfa21d3e2c428942c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:a1ca344e-b751-4883-b7fe-5259be03e6de','a1ca344e-b751-4883-b7fe-5259be03e6de'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'475d3df02c6d6407b9f90f662ad46b67','951439aaae037665c1aeb891df9adf85',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:a2252d94-c8a6-4c8c-bad8-73cd0be0e1fb','a2252d94-c8a6-4c8c-bad8-73cd0be0e1fb'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'9d67a54650dfd8ee190c533d70152613','5d127f908e85ed6ae01e6fa60ff95ae4',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:a23c2bf8-6569-429b-999e-ff40f3584c47','a23c2bf8-6569-429b-999e-ff40f3584c47'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'0726e16062a954080375bba859ad8a37','4603d2c23aecb296c5241b704acebcb5',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:a7af0d4b-2c43-4cde-a714-99fcb7eb8ac9','a7af0d4b-2c43-4cde-a714-99fcb7eb8ac9'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'57b9f813c6e6e6711ada20eb1d1cc495','56a08d014f4fcb754a5ce9225971750d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:aa0690c1-f87f-4d6e-97ba-b1e8704bac31','aa0690c1-f87f-4d6e-97ba-b1e8704bac31'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c03d981c27a2643a1035f5c6ed0e9133','fbb9d490588233a80f08c2b4b6c82bef',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:aa9eacd6-490a-4e20-8b80-8ba963f310d1','aa9eacd6-490a-4e20-8b80-8ba963f310d1'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'60e0d10ab026d7df33c29c3c8f9d024f','dbd37ed0411c135ece5df84872932992',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:abb4116c-ea82-4410-be7f-ea6d25307143','abb4116c-ea82-4410-be7f-ea6d25307143'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'fb2a8c70327bf2b3538951754fa9cdad','6c1448c0e75c5541bb2ced03e0dc97ae',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b34bc748-f852-4450-9817-077859718886','b34bc748-f852-4450-9817-077859718886'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ff75df501bd5a68b1650f1c4fd422d25','4abe5d42b81eaa70fc6fe311ce606a13',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b3db50c3-adba-4b52-b613-6f218ebdddeb','b3db50c3-adba-4b52-b613-6f218ebdddeb'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'fa12f0106a5a2e2f44d46752b9db20ca','31568858b23c0dba3597b547c59c6af3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b45e68d4-2b2b-4ec9-b623-602f7c7d32da','b45e68d4-2b2b-4ec9-b623-602f7c7d32da'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'6aa826b9191ba78fba0a6b742f0ae20b','c395af4e6561ac78e65526171b982127',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b4c2b820-e9a4-4884-af68-1759507fa861','b4c2b820-e9a4-4884-af68-1759507fa861'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ee364a31414f5222cf3a034624f3c29a','3cc5ada1fc662ed5cd39a6bed4e20e3c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b543ad9d-6b20-449e-81c1-8aacc9a4c767','b543ad9d-6b20-449e-81c1-8aacc9a4c767'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'cce6bab4c13d499698596e8455c11b8e','3dec2321c10d028e6d18119f058762d9',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b67f3f25-7597-43db-ba59-7a0b80a70516','b67f3f25-7597-43db-ba59-7a0b80a70516'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'75d5ccb61f0c4794bce183ab87f15208','92e94f25e76da797f6049a8d511b232e',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b683950d-983f-4bb8-83f5-15886bdcaa2d','b683950d-983f-4bb8-83f5-15886bdcaa2d'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c19502a46ea9ff7c5d8bf6aa8dec11b7','1904c8b3c8f024b9abd69e1cce553fc6',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b79e8b16-c0b4-4519-bb9f-05356629c285','b79e8b16-c0b4-4519-bb9f-05356629c285'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'e7efde6c70d9b4e605989c31085ec94a','46024e39ff67240ede76c79a7cf44352',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b8dbbdc6-85ad-45a8-96ec-5b8a8e9ac90e','b8dbbdc6-85ad-45a8-96ec-5b8a8e9ac90e'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ea422dde852d862fc41ae11a316b618e','43a75d2728b800a3a4547e6d4edbab99',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:b9793d1f-a9f9-4eda-8a0e-89d733cb6f5c','b9793d1f-a9f9-4eda-8a0e-89d733cb6f5c'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'13f7b6436f8e57acd308010084a920d4','33a381d00d3c907fbc2782a921145e2d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:bc125e80-8524-40aa-a6dd-6c64ed502dc0','bc125e80-8524-40aa-a6dd-6c64ed502dc0'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'b1872546e102c9dc152dbcd26accded5','f3dfef295633b323f9cdefddc700000a',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:bc1e8e27-68d6-4883-9417-b012a0f73eab','bc1e8e27-68d6-4883-9417-b012a0f73eab'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'ec8b54e8aa5444cbd326f868348b5fa4','7a855e3ee93aefe6298e650e193329db',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:be6ebfe5-6bba-4ae9-95c1-c8eb3385f3f2','be6ebfe5-6bba-4ae9-95c1-c8eb3385f3f2'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1fa80a089ab24e426dbe3ae4f86e7ca3','6eb0074379ab84c04ba55d2c1b0679cd',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c1e47535-3c97-4e22-811c-9d93689a2513','c1e47535-3c97-4e22-811c-9d93689a2513'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'62eda804696350a3dc9e2490017fd0b2','51784e6a2b862a524a49997ebcbcd05e',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c306394d-e358-4ad6-a2e5-e375901bc1a8','c306394d-e358-4ad6-a2e5-e375901bc1a8'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'9e71996d3313b2906cca5616c788feaf','1f194724173fc431693a78fd8ea8a4b0',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c4659105-1cca-470f-927e-d4932b878757','c4659105-1cca-470f-927e-d4932b878757'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'363d10a7905725be4ae1d8ece686548c','15c0906a475cba6458c4b4b976ee4e3c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c4ec8390-ece9-426f-b7da-d1d1540429fe','c4ec8390-ece9-426f-b7da-d1d1540429fe'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1bd7f003a13b19bacc718111e91d3d35','c25f250fd4e2cd06a76e0d689baac191',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c57783f5-0b5b-4fad-b512-f8ff6e315a28','c57783f5-0b5b-4fad-b512-f8ff6e315a28'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'472168c16567db873b29da82db6ccd89','927e33fc4e78e6b614d59cb0186bb578',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c5df9ec7-f927-4a0c-9f5e-c8a06a026755','c5df9ec7-f927-4a0c-9f5e-c8a06a026755'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c8655fa8b8f0a8fa626ee8f899c0486c','71a0825db59d53169463e3bfbfe39477',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c696446f-698b-4ca4-9f8d-606de48dd21f','c696446f-698b-4ca4-9f8d-606de48dd21f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'58483a2e60fd72b9522cedfcd868a9e5','eef51cf486219abe952fa981da91f4ec',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c69fdb83-c944-4310-bb29-9ca2abb3f939','c69fdb83-c944-4310-bb29-9ca2abb3f939'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'3f6e95bc86c386b92561878e63bcf8a2','48657994f0ac689fd3a7f67497d84e74',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c8494a35-b0c2-4165-8503-2d49d60af08f','c8494a35-b0c2-4165-8503-2d49d60af08f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a5dc85dca6f0b9a152dc3f5fc9a33692','6ca056094d36ed9515224a2e1fddd9eb',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:c84b48d9-a441-4417-a2be-16b70e770813','c84b48d9-a441-4417-a2be-16b70e770813'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'5c02cce44d6775bd4a6e4da48c498177','57f9ec78d8eda7b738a46751d17c43c6',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:ca37af6b-3822-4875-8b74-f618d5d2154f','ca37af6b-3822-4875-8b74-f618d5d2154f'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'18f21db82de0302a1675e50dbdabc752','86bce65f0067bd2b4d5e943a289da4fd',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:cbb03dcd-7441-444b-9c16-5bfc76621b27','cbb03dcd-7441-444b-9c16-5bfc76621b27'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'650b0b653f31148b7ee007448b270113','62621d4b05dac0d33c43a5635e3df721',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:cc33d6e2-89df-4265-9ad1-5b8a1bb9a605','cc33d6e2-89df-4265-9ad1-5b8a1bb9a605'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'2e12a17ba1b3b50754afdcaa6e571926','ce271418603efc533f000ea7d00c52a3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:cf153bf7-6887-4c1d-b9e3-84199a17a629','cf153bf7-6887-4c1d-b9e3-84199a17a629'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1095d2cf2ef83133e42b46b41d8c90fb','ee97093bb26fd288217893f3fbb47bba',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:d23cbe03-ff28-4b07-bd39-036cc56b7994','d23cbe03-ff28-4b07-bd39-036cc56b7994'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'b22c6a5b1fc8d73eb92eb53c7113c10f','fe3839fb21259061aa7b97c5a3df5d6f',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:d32864c9-e1e6-4112-8839-6f8ffab2fabd','d32864c9-e1e6-4112-8839-6f8ffab2fabd'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'088e3f2b83e28b9afd7118c1b88635e3','010e0119ed28a89a3eaf4568317168fc',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:d66af57f-6840-423b-b8cd-20b5e7c9a14e','d66af57f-6840-423b-b8cd-20b5e7c9a14e'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'f4a6c3c84fde4036cf26bc1d28721f4e','e66d6d9fb4ef3cb6ef5c1f83fbd78a52',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:d6fc5d37-dbe5-443c-a45a-58f4e33396a2','d6fc5d37-dbe5-443c-a45a-58f4e33396a2'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1d38e19d0de8da5475b30fe766cf0590','f942924760fc1a7b5f3699a3fb5e153c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:d76fe727-539d-4acc-bb20-df00868c5001','d76fe727-539d-4acc-bb20-df00868c5001'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'e70d747aec772fce135dbcef34222e57','4080928d84029e254e4fe3a59b7b4e17',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:d8b97bc9-0139-4dd3-a92d-c944794496df','d8b97bc9-0139-4dd3-a92d-c944794496df'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'3a0ccc11aa01f797021eaf95c104dfea','7b9d2a22098b606306c59039e11d44fb',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:dbc2c1da-d4ea-4c5f-8502-1e6512644669','dbc2c1da-d4ea-4c5f-8502-1e6512644669'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'d01aba8487c741bd31723759c12b77e7','158442bb5aca235a9a98bc9270d8937a',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:dc495d1b-7092-4f12-9acf-48ebfe3d5427','dc495d1b-7092-4f12-9acf-48ebfe3d5427'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a50a409bbdcff5e72546e92f34f4cda4','ca529a23470905ff7c944a575195e36a',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:dd70512c-561a-4c5a-a89b-82e021f4be4d','dd70512c-561a-4c5a-a89b-82e021f4be4d'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'268a98b76d50609f35b4900c022dd7b5','57aa04abe30d561f739d3d5164a1192f',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:e2e00e07-f17b-4706-98f1-82f1f514f462','e2e00e07-f17b-4706-98f1-82f1f514f462'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'8eae1d6b805cbecbb3f83d5ef2217366','a936b9f58e8867d5bd5b9af5d5b72c0a',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:e75223cc-2475-415c-9dc9-741bde86c5fd','e75223cc-2475-415c-9dc9-741bde86c5fd'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'f6ab5a296cd1623948269d6114413ca9','5122513c3bdba90d9ef02f04575ef90a',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:eb790e4a-d326-4626-af98-88fd623c9ebd','eb790e4a-d326-4626-af98-88fd623c9ebd'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'45bd2647a19eba0bbdc8d2065a6f4b92','dae78c570ea67948cf3cb85fa930da6d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:ef094041-ba5d-4548-911d-a1a26cf4752c','ef094041-ba5d-4548-911d-a1a26cf4752c'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'f6c5683138734516f2313eab4807cf86','c369279748e5d58e73ef4953824daa6c',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f00809a5-d15d-405d-9e94-bf1ef3c2c082','f00809a5-d15d-405d-9e94-bf1ef3c2c082'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'81b6dadc2774d66884fdca1c0151d47c','42ad61533c7f3d86a40c585dc970b2b5',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f051bc73-b7f5-4fb9-8ba5-b29184244d81','f051bc73-b7f5-4fb9-8ba5-b29184244d81'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'0b20bd5895268efaf307bda169212385','8c9d41fcd1afddf64191d3377e7f1f58',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f0d184fb-7572-4ff3-b9b6-032d6f24b5fe','f0d184fb-7572-4ff3-b9b6-032d6f24b5fe'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a0aec9bc92d9d597c0b373bf730cc004','f4e5c209c6e1f8fa0ee9efeccdbc0466',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f54cae87-ca5a-4722-8f69-b51cdf76ef94','f54cae87-ca5a-4722-8f69-b51cdf76ef94'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'02395b0113cfd7bb58b976abc69c26b7','a6e6405773f1f9cd0af1faa887265a7d',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f639e5c6-e035-4cf3-a788-fd292418abe8','f639e5c6-e035-4cf3-a788-fd292418abe8'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'b80c9801d977115bfb53710c854da9a6','c01d8cb96f325e535648ee5727d5eae8',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f653b114-f121-4fea-8418-20f7e0c235d9','f653b114-f121-4fea-8418-20f7e0c235d9'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'c901b70e3aeeb9086e29246036efbabc','c1dfb61bbde367bf881d5664fc8f1ebe',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:f9910d6a-4814-4ab6-b647-b1d7a71aec11','f9910d6a-4814-4ab6-b647-b1d7a71aec11'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'1b9219e10c64bd9e01443e768dc45ce3','4e215b40bfd4b820ff4ae60abbfccec3',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('catholic:fd16c82e-81e5-4e76-a692-1d5a54acc467','fd16c82e-81e5-4e76-a692-1d5a54acc467'::uuid,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid,'a009c7d83e258695a0db3c6c8e373722','24eb2bec4a843cce0309dcee712de895',NULL,NULL,NULL,'catholic_bible_podcast','https://zarandok.ma/biblia-egy-ev-alatt/'),
('nato:00dc4359-3a34-4be8-9183-5887d8a2d939','00dc4359-3a34-4be8-9183-5887d8a2d939'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'a83ce12fc76c70d3701dc2614cd3febc','9f2557046b21e1a1091bdc4f9ae35aa2',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:12ec7a14-182e-46e0-9b77-b1c2e05e2e73','12ec7a14-182e-46e0-9b77-b1c2e05e2e73'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'85781448b8d6a763e954e8cb9db3de78','46a21d3a7170e9541efb3a74ffbca495',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:161812ac-4332-4bc5-927a-dbb16a64a83d','161812ac-4332-4bc5-927a-dbb16a64a83d'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'0623f05378d1b249c4d6d9ab722c4b6d','e6ce13404f6867df1b2c9684213eb10f',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:201e1fd5-146a-480d-8042-4f6389da6ac6','201e1fd5-146a-480d-8042-4f6389da6ac6'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'a27adc7a71bd0f95e1489b652d8db6e8','52c275da7d473cd41f3a0dcfba215d15',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:25d0f2e6-13b3-4d0a-a21a-de79ca450a80','25d0f2e6-13b3-4d0a-a21a-de79ca450a80'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'78fae76096e28d440730e96a3ed8a295','a287530debfba57a4d47baa6c6b757cd',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:2ce51a4d-bc42-4c0d-9eb2-ee46ee3a9d5c','2ce51a4d-bc42-4c0d-9eb2-ee46ee3a9d5c'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'75f94ddc5aa552f86a3e362e3ef3cb39','73709a7db3a06c5a37d1949904af9659',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:311da72c-28ea-4cda-a235-b9322d1e9cf5','311da72c-28ea-4cda-a235-b9322d1e9cf5'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'778cf7ef301663e60eb0b1d5d80eb13b','803e13eabca32712fc7f3d1f21738393',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:38747cdc-accf-406c-b3e9-f59cb77975b1','38747cdc-accf-406c-b3e9-f59cb77975b1'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'d00edbaf23258187311a666ec9f6888d','410244f2d8d93e73846789962c3e3554',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:3cafffbe-7ba4-4f20-b561-4257cd471090','3cafffbe-7ba4-4f20-b561-4257cd471090'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'840980b57b428fd202b2ab8c1c6e2bfb','2214551dc9c15e29333fe3f3122d92ea',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:3cd4d59d-3e3b-48e3-9de5-e8ddbd18cf7c','3cd4d59d-3e3b-48e3-9de5-e8ddbd18cf7c'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'bbfc7e8f995d6fea1380f96ac7785e00','63659215c6619a6f451ffd01ff5da95a',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:460b6c7f-ca0e-4ba1-8537-a1a75dd78896','460b6c7f-ca0e-4ba1-8537-a1a75dd78896'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'e871a5b255870e99e05c1256f5075c7a','ddb69385c798e0cfea5d57256670beb1',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:47a7c762-14a5-4d7f-9cf0-c1e9893c4f83','47a7c762-14a5-4d7f-9cf0-c1e9893c4f83'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'61b7330fa48fc66252355099acf7a6d7','e3958fa21e87b1bdfbe508fc4b2443ea',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:4991a875-bb7e-412b-a134-e6568c7d3ce5','4991a875-bb7e-412b-a134-e6568c7d3ce5'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'5b1abc20bfa10612b9665d015cc620bb','b572ffc79a1f10b057387a62554f71e6',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:52afa8f3-01bf-40df-9365-ba9893131ba7','52afa8f3-01bf-40df-9365-ba9893131ba7'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'a83f9d33053355deb358895875ae606a','8f72e45de9d8c33587b4256b7b85b6da',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:5849d265-ee82-4840-a373-82d0ff4d8503','5849d265-ee82-4840-a373-82d0ff4d8503'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'36cf1252510331edf3149b3b185b907e','2cc2413196b68d13fa410f83333fcb75',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:62e17e37-4269-4f43-b904-4c81d43c6c22','62e17e37-4269-4f43-b904-4c81d43c6c22'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'bc804c65bf06f06af41ea605a4fb3b61','0d2154531724dda2c980d7927d1237ee',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:6bc3a2f8-8f64-4b85-98c2-7d75bbccf158','6bc3a2f8-8f64-4b85-98c2-7d75bbccf158'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'a6f28e648356da8364d93bd2f93184ba','98a1bb6da4135f69be9a4723fbc900c9',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:7d74b08e-0340-4611-b0a7-693be294ac28','7d74b08e-0340-4611-b0a7-693be294ac28'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'ffef1b9bccda454553b9891c9a50e902','154303ba813329331bf5ffeefe77fb2c',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:83e18a1d-cc8f-4ba6-9be2-6a51bfa839ca','83e18a1d-cc8f-4ba6-9be2-6a51bfa839ca'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'7b3c81474cdfe4c572063c5459ac64a6','fb78fd78da2be634f90275a8882e1268',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:88b47f92-4b68-4476-ac0e-8ec0308bdf2f','88b47f92-4b68-4476-ac0e-8ec0308bdf2f'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'6f19bd2d1f5a01699d61ac3919417ad2','9bb3499e23e1e422ff56fd54fcb36a0c',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:8c609b87-cb97-46d9-a195-d7935454bddc','8c609b87-cb97-46d9-a195-d7935454bddc'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'08d88a38048fe00194fa629a5621a279','f39acd034da4ba6d5f41728883931d24',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:8d6c52ee-2654-4d6a-ab70-a692bae99879','8d6c52ee-2654-4d6a-ab70-a692bae99879'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'2d3a8dd4a8a0f392e4c8b9537caecf15','9da8a1e2d073a4dfe6a5220aa7135ec0',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:9a3bad8a-46af-4418-ae75-c97debc1dbe7','9a3bad8a-46af-4418-ae75-c97debc1dbe7'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'e821024e70e0927353f649b820aeab81','68ebf2245f3066dccec62d25752e1c23',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:9bf10c0e-c5b7-486e-803e-8475b481e143','9bf10c0e-c5b7-486e-803e-8475b481e143'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'69b0995ae700ae00f9c4eecd1adcc110','6a0f2bfeafd566db608f748bfe3a4de4',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:a0ce3499-6623-4602-892a-b375fdcd4e54','a0ce3499-6623-4602-892a-b375fdcd4e54'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'35c71eac21a397acee786417c71cdaa4','e98193ad4777e5e6a0b605bbd5a944fa',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:a442a2d2-09dd-4a63-bfb6-7ac00effa82b','a442a2d2-09dd-4a63-bfb6-7ac00effa82b'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'ae434f3c5739f4fae68d1637b8190600','3cbab27a16b45f353e2bb95492d60ce3',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:ac96be3a-c98a-487a-b0d7-700dbfa1fa49','ac96be3a-c98a-487a-b0d7-700dbfa1fa49'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'f12d42ac263c37fb817e7ec2ec23915b','e60d6cdb7c508b790f35e822e428f7f7',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:af76f458-366e-4faa-81cc-9472cb7c643d','af76f458-366e-4faa-81cc-9472cb7c643d'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'2ec5ccbc1e66cfea9ead44ebcaaf39c9','1c888c98d8a8d371ee29913a04118511',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:b15688c8-9d8b-41fa-bc98-30617cb22db2','b15688c8-9d8b-41fa-bc98-30617cb22db2'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'69b4e88ebab6b5aa1a4d0af4456c78e5','a9b607a3182e53973b3baba1571ebc84',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:bd9bf239-8544-407e-bdd9-45935e167c2a','bd9bf239-8544-407e-bdd9-45935e167c2a'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'d1041e8d76839dbd24390f5d5218c8d9','9c35bb1c29b29b86b27c822fb0e6354a',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:c5df9ec7-f927-4a0c-9f5e-c8a06a026755','c5df9ec7-f927-4a0c-9f5e-c8a06a026755'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'c8655fa8b8f0a8fa626ee8f899c0486c','97ef5356018f5bfede4c8cddc1ec588d',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:c845674d-cb1d-44a4-91d1-102eced795e8','c845674d-cb1d-44a4-91d1-102eced795e8'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'76c63188a58e92089e0d4356ff0d9230','8de408267721ca77c2c7e139fed739d7',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:de89d900-1817-4000-a879-5f20c46997c7','de89d900-1817-4000-a879-5f20c46997c7'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'ced39b43fa4f9dac042fb1dcfe73a7a2','e95dd1e334a52f57d3dbfc52d3f2b50d',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:e61f5383-5773-4d6f-852e-ced06f2650c2','e61f5383-5773-4d6f-852e-ced06f2650c2'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'332d4f2eddc62a4d2469327367f803b8','be3dda4858a8bd785b411105105af804',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:e709ff99-b488-4790-8807-456c6bf91921','e709ff99-b488-4790-8807-456c6bf91921'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'ae1300928fd179f1eff9905e19bdd85e','8badaeff9c4b95e6bc0904d5ab5aa787',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:e852314e-00e9-4fb5-9130-e9fc97470bbb','e852314e-00e9-4fb5-9130-e9fc97470bbb'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'89a3af3dbed277abcb94a22795d64350','6ab394536c6244ba140a2f4aeb05646e',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:ee9a32bf-2a5a-499b-b3b6-773c843026eb','ee9a32bf-2a5a-499b-b3b6-773c843026eb'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'09d18938bbeb512b70a50f4577f4e331','5f110a24a9045e64eff97b69bf88505f',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:f2c29aa7-5c9b-44d5-9c4f-09504f77f976','f2c29aa7-5c9b-44d5-9c4f-09504f77f976'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'29deb4f85158969f29b9c66772ad6567','f03dc1fae12ece19db554187793fac6a',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:fcff8a73-375b-401c-b556-563a052924e5','fcff8a73-375b-401c-b556-563a052924e5'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'54e957c993f505416c99c5bbca4db51e','20bd174c4de52a8e4cc9d4253921439d',NULL,NULL,NULL,'non_military_alliance',NULL),
('nato:fd16c82e-81e5-4e76-a692-1d5a54acc467','fd16c82e-81e5-4e76-a692-1d5a54acc467'::uuid,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid,'a009c7d83e258695a0db3c6c8e373722','11971a141e68a387d135e24874afecb1',NULL,NULL,NULL,'non_military_alliance',NULL)
 ) c(action_key,episode_id,topic_id,source_hash,map_hash,topic_hash,old_tag,new_tag,reason_code,official_url)
$$;

CREATE OR REPLACE FUNCTION public.award_topic_fixture_status_v1(_action_key text)
RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN e.id IS NULL OR md5(jsonb_build_object('title',e.title,'description',e.description,'episode_url',e.episode_url,'published_at',e.published_at)::text) IS DISTINCT FROM c.source_hash THEN 'source_changed'
 WHEN c.topic_hash IS NOT NULL AND md5(to_jsonb(e.topics)::text) IS DISTINCT FROM c.topic_hash THEN 'tags_changed'
 WHEN c.old_tag IS NOT NULL AND ((SELECT count(*) FROM unnest(e.topics) x WHERE x=c.old_tag)<>1 OR c.new_tag=ANY(e.topics)) THEN 'tags_conflict'
 WHEN c.topic_id IS NOT NULL AND (m.source IS DISTINCT FROM 'title_match' OR md5(to_jsonb(m)::text) IS DISTINCT FROM c.map_hash OR t.is_public IS DISTINCT FROM true) THEN 'map_changed'
 WHEN c.topic_id IS NOT NULL AND r.id IS NOT NULL THEN 'already_reviewed'
 WHEN c.reason_code='catholic_bible_podcast' AND (e.podcast_id IS DISTINCT FROM 'b9b62713-d314-4da2-a69a-0b0dd2749df3'::uuid OR e.title !~* 'F[áa]bry Korn[ée]l p[üu]sp[öo]k' OR concat_ws(' ',e.title,e.description) ~* '(reform[áa]tus|evang[ée]likus|baptista|protest[áa]ns|p[üu]nk[öo]sdi|adventista|[öo]kumen)' OR coalesce(e.description,'') NOT LIKE '%zarandok.ma/biblia-egy-ev-alatt%' OR NOT EXISTS(SELECT 1 FROM episode_topic_map b WHERE b.episode_id=e.id AND b.topic_id='1983c774-078c-4813-b873-4064bbd382a4')) THEN 'context_changed'
 WHEN c.reason_code='non_military_alliance' AND (e.title !~* 'sz[öo]vets[eé]g' OR concat_ws(' ',e.title,e.description) ~* '\m(NATO|Észak-atlanti|North Atlantic|atlanti szövetség)\M' OR concat_ws(' ',e.title,e.description) !~* '(biblia|[óo]sz[öo]vets[eé]g|[úu]jsz[öo]vets[eé]g|labdar[uú]g|sport|k[ée]zilabda|kos[áa]rlabda|sz[őo]vets[eé]gi kapit[áa]ny|[uú]sz[áa]s|tenisz)') THEN 'context_changed'
 WHEN c.reason_code='spiritual_healing' AND NOT EXISTS(SELECT 1 FROM episode_topic_map b WHERE b.episode_id=e.id AND b.topic_id='0cae8f51-bd94-4672-932f-b2b98925897c') THEN 'context_changed'
 ELSE 'ready' END
 FROM public.award_topic_fixture_manifest_v1() c
 LEFT JOIN episodes e ON e.id=c.episode_id
 LEFT JOIN episode_topic_map m ON m.episode_id=c.episode_id AND m.topic_id=c.topic_id
 LEFT JOIN topics t ON t.id=c.topic_id
 LEFT JOIN episode_topic_relevance_reviews r ON r.episode_id=c.episode_id AND r.topic_id=c.topic_id
 WHERE c.action_key=_action_key
$$;

-- Dry-run only report: full fixed cohort, no locks, no updates.
CREATE OR REPLACE FUNCTION public.award_topic_fixture_preflight_v1()
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_agg(jsonb_build_object('reason_code',reason_code,'status',status,'count',n) ORDER BY reason_code,status)
 FROM (SELECT c.reason_code,public.award_topic_fixture_status_v1(c.action_key) status,count(*) n
       FROM public.award_topic_fixture_manifest_v1() c GROUP BY 1,2) x
$$;

CREATE OR REPLACE FUNCTION public.apply_award_topic_fixture_v1(_run_id uuid,_action_keys text[],_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='120s' AS $$
DECLARE c record; e public.episodes; r public.episode_topic_relevance_reviews; old_tags text[]; new_tags text[];
 status text; review_json jsonb; out jsonb:='[]'; audit_id bigint; explanation text;
BEGIN
 IF _run_id IS NULL OR _dry_run IS NULL OR _action_keys IS NULL OR cardinality(_action_keys) NOT BETWEEN 1 AND 25
 OR cardinality(_action_keys)<>(SELECT count(DISTINCT k) FROM unnest(_action_keys) k)
 OR cardinality(_action_keys)<>(SELECT count(*) FROM public.award_topic_fixture_manifest_v1() m WHERE m.action_key=ANY(_action_keys))
 THEN RAISE EXCEPTION 'explicit distinct known action keys, max25'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('award_topic_fixture_v1',0));
 FOR c IN SELECT * FROM public.award_topic_fixture_manifest_v1() m WHERE m.action_key=ANY(_action_keys) ORDER BY m.episode_id,m.action_key LOOP
   old_tags:=NULL; new_tags:=NULL; review_json:=NULL;
   IF EXISTS(SELECT 1 FROM award_topic_fixture_audit a WHERE a.run_id=_run_id AND a.action_key=c.action_key) THEN
     out:=out||jsonb_build_object('action_key',c.action_key,'status','already_audited'); CONTINUE;
   END IF;
   SELECT * INTO e FROM episodes WHERE id=c.episode_id FOR UPDATE;
   IF NOT FOUND THEN out:=out||jsonb_build_object('action_key',c.action_key,'status','source_changed'); CONTINUE; END IF;
   -- FK inserts for the same episode also serialize with its locked row; lock any existing pair.
   IF c.topic_id IS NOT NULL THEN
     PERFORM 1 FROM topics WHERE id=c.topic_id FOR SHARE;
     PERFORM 1 FROM episode_topic_map WHERE episode_id=c.episode_id AND topic_id=c.topic_id FOR UPDATE;
     PERFORM 1 FROM episode_topic_relevance_reviews WHERE episode_id=c.episode_id AND topic_id=c.topic_id FOR UPDATE;
   END IF;
   status:=public.award_topic_fixture_status_v1(c.action_key);
   IF status IS DISTINCT FROM 'ready' THEN out:=out||jsonb_build_object('action_key',c.action_key,'status',status); CONTINUE; END IF;
   IF _dry_run THEN out:=out||jsonb_build_object('action_key',c.action_key,'status','ready'); CONTINUE; END IF;
   IF c.old_tag IS NOT NULL THEN
     old_tags:=e.topics;
     new_tags:=array_replace(e.topics,c.old_tag,c.new_tag);
     UPDATE episodes SET topics=new_tags WHERE id=e.id
       AND md5(to_jsonb(topics)::text)=c.topic_hash
       AND md5(jsonb_build_object('title',title,'description',description,'episode_url',episode_url,'published_at',published_at)::text)=c.source_hash;
     IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM episodes ep JOIN episode_cards ec ON ec.episode_id=ep.id
       WHERE ep.id=e.id AND ep.topics IS NOT DISTINCT FROM new_tags AND ec.topics IS NOT DISTINCT FROM new_tags
       AND md5(jsonb_build_object('title',ep.title,'description',ep.description,'episode_url',ep.episode_url,'published_at',ep.published_at)::text)=c.source_hash)
     THEN RAISE EXCEPTION 'topic_tag_or_public_card_sync_failed'; END IF;
   END IF;
   IF c.topic_id IS NOT NULL THEN
     explanation:=CASE c.reason_code
      WHEN 'spiritual_healing' THEN 'A kiadói leírásban szereplő lelki gyógyulás megtéréshez és lelkigyakorlathoz kapcsolódik, nem egészségügyi témakörhöz.'
      WHEN 'catholic_bible_podcast' THEN 'A kiadó hivatalos sorozatleírása és az epizód címe/leírása katolikus bibliaolvasási programot igazol; a püspök szó nem protestáns felekezeti bizonyíték.'
      ELSE 'A kiadói cím és leírás a szövetség kifejezést bibliai szövetségre, sportszövetségre/kapitányra vagy szakmai együttműködésre használja, nem az Észak-atlanti Szerződés Szervezetére.' END;
     INSERT INTO episode_topic_relevance_reviews(episode_id,topic_id,candidate_source,status,confidence,reason_hu,
       suggested_topic_ids,reviewed_by,source_hash,model_version,reviewed_at)
     VALUES(e.id,c.topic_id,'title_match','rejected',0.99,explanation,
       CASE WHEN c.reason_code='spiritual_healing' THEN ARRAY['0cae8f51-bd94-4672-932f-b2b98925897c'::uuid] ELSE '{}'::uuid[] END,
       'source_verified',c.source_hash,'deterministic_award_topic_fixture_v1',now())
     ON CONFLICT(episode_id,topic_id) DO NOTHING RETURNING * INTO r;
     IF NOT FOUND THEN RAISE EXCEPTION 'topic_review_conflict'; END IF;
     review_json:=to_jsonb(r);
     -- Canonical topic_episodes rejection condition: exact rejected pair exists; original map unchanged.
     IF r.status IS DISTINCT FROM 'rejected' OR NOT EXISTS(SELECT 1 FROM episode_topic_relevance_reviews q
        WHERE q.id=r.id AND q.episode_id=e.id AND q.topic_id=c.topic_id AND q.status='rejected')
       OR NOT EXISTS(SELECT 1 FROM episode_topic_map q WHERE q.episode_id=e.id AND q.topic_id=c.topic_id AND md5(to_jsonb(q)::text)=c.map_hash)
     THEN RAISE EXCEPTION 'topic_review_gate_or_map_failed'; END IF;
   END IF;
   INSERT INTO award_topic_fixture_audit(run_id,action_key,episode_id,topic_id,source_hash,map_hash,reason_code,source_url,before_topics,after_topics,review_after)
    VALUES(_run_id,c.action_key,e.id,c.topic_id,c.source_hash,c.map_hash,c.reason_code,coalesce(c.official_url,e.episode_url),old_tags,new_tags,review_json)
    RETURNING id INTO audit_id;
   out:=out||jsonb_build_object('action_key',c.action_key,'status','applied','audit_id',audit_id);
 END LOOP;
 RETURN out;
END $$;

CREATE OR REPLACE FUNCTION public.undo_award_topic_fixture_v1(_run_id uuid,_audit_ids bigint[],_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='120s' AS $$
DECLARE a public.award_topic_fixture_audit; e public.episodes; r public.episode_topic_relevance_reviews;
 out jsonb:='[]';
BEGIN
 IF _run_id IS NULL OR _dry_run IS NULL OR _audit_ids IS NULL OR cardinality(_audit_ids) NOT BETWEEN 1 AND 25 THEN RAISE EXCEPTION 'explicit rollback IDs max25'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('award_topic_fixture_v1',0));
 FOR a IN SELECT * FROM award_topic_fixture_audit WHERE run_id=_run_id AND id=ANY(_audit_ids) AND undone_at IS NULL ORDER BY id DESC FOR UPDATE LOOP
   SELECT * INTO e FROM episodes WHERE id=a.episode_id FOR UPDATE;
   IF NOT FOUND OR md5(jsonb_build_object('title',e.title,'description',e.description,'episode_url',e.episode_url,'published_at',e.published_at)::text) IS DISTINCT FROM a.source_hash
     OR (a.after_topics IS NOT NULL AND e.topics IS DISTINCT FROM a.after_topics)
   THEN out:=out||jsonb_build_object('audit_id',a.id,'status','stale_source_or_tag_skip'); CONTINUE; END IF;
   IF a.topic_id IS NOT NULL THEN
     PERFORM 1 FROM episode_topic_map WHERE episode_id=e.id AND topic_id=a.topic_id FOR UPDATE;
     SELECT * INTO r FROM episode_topic_relevance_reviews WHERE episode_id=e.id AND topic_id=a.topic_id FOR UPDATE;
     IF NOT FOUND OR to_jsonb(r) IS DISTINCT FROM a.review_after OR NOT EXISTS(SELECT 1 FROM episode_topic_map m
       WHERE m.episode_id=e.id AND m.topic_id=a.topic_id AND md5(to_jsonb(m)::text)=a.map_hash)
     THEN out:=out||jsonb_build_object('audit_id',a.id,'status','stale_review_or_map_skip'); CONTINUE; END IF;
   END IF;
   IF _dry_run THEN out:=out||jsonb_build_object('audit_id',a.id,'status','ready_restore'); CONTINUE; END IF;
   IF a.after_topics IS NOT NULL THEN
     UPDATE episodes SET topics=a.before_topics WHERE id=e.id AND topics IS NOT DISTINCT FROM a.after_topics;
     IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM episodes ep JOIN episode_cards ec ON ec.episode_id=ep.id
       WHERE ep.id=e.id AND ep.topics IS NOT DISTINCT FROM a.before_topics AND ec.topics IS NOT DISTINCT FROM a.before_topics)
     THEN RAISE EXCEPTION 'topic_rollback_tag_sync_failed'; END IF;
   END IF;
   -- Delete only this exact newly inserted review as rollback (there was no prior review).
   IF a.topic_id IS NOT NULL THEN
     DELETE FROM episode_topic_relevance_reviews q WHERE q.id=r.id AND to_jsonb(q)=a.review_after;
     IF NOT FOUND THEN RAISE EXCEPTION 'topic_rollback_review_failed'; END IF;
   END IF;
   UPDATE award_topic_fixture_audit SET undone_at=now() WHERE id=a.id;
   out:=out||jsonb_build_object('audit_id',a.id,'status','restored');
 END LOOP;
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.award_topic_fixture_manifest_v1(),public.award_topic_fixture_status_v1(text),public.award_topic_fixture_preflight_v1(),
 public.apply_award_topic_fixture_v1(uuid,text[],boolean),public.undo_award_topic_fixture_v1(uuid,bigint[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_topic_fixture_manifest_v1(),public.award_topic_fixture_status_v1(text),public.award_topic_fixture_preflight_v1(),
 public.apply_award_topic_fixture_v1(uuid,text[],boolean),public.undo_award_topic_fixture_v1(uuid,bigint[],boolean) TO service_role;


-- >>> 20261227095700_award_org_identity_holds
-- Scoped, optional migration: exactly nine additional externally verified non-organization profiles.
-- No data writes on migration. RPC execution defaults dry run. service_role only.
CREATE OR REPLACE FUNCTION public.award_org_identity_hold_v2(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c record; o public.organizations; p public.people; before_org jsonb; after_org jsonb; sh text; n bigint;
  out jsonb := '[]'::jsonb;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR c IN SELECT * FROM (VALUES
    ('982f8b50-833f-4671-a669-c225c43bb319'::uuid,'David Lynch','other','04b0ccb6caebf24399b634c6cceedbaf','2251d76384fb5ecf0b70a128831bda61',3,'https://www.oscars.org/governors-awards/2019/david-lynch','247e604c-432d-4f9d-bfa7-31d69d766dc8'::uuid,'b098586ac3bc600c788f429045203c07','Q2071',false),
    ('8b715afb-7e34-4f51-af39-604c2849c1c5'::uuid,'Dobrev Klára','party','0f0204a955ac084dc5c674d488483056','ba8ac0ac9b151acdd9a2423c8dfa5ba6',1,'https://www.europarl.europa.eu/meps/hu/197579/KLARA_DOBREV/cv','f3626937-fadd-4dea-ac0a-22fb6b6c71b7'::uuid,'2cdd754c7ac17441036a2abb6afca92b','Q716486',true),
    ('d5bec96e-c4d0-4463-9989-baebf44c5d5a'::uuid,'Guy Ritchie','other','fb6c5ecc7b08e7c6f5fea470827ac2d1','6394fbc25ee336d2b95b1e5d00539f34',3,'https://www.screenuk.org/profile/guy-ritchie/','e1364a00-c781-4d21-9d67-7176221d3700'::uuid,'cc61e72f0d6a90df4adfe04650e03ff0','Q192990',false),
    ('522165c6-e22d-4a6d-bc7f-431063e06b45'::uuid,'Gyöngyösi Márton','party','0244de1f571e11fab5a971f479c222ad','b88a990e5047e5234dc7f78a6c5c659e',1,'https://www.europarl.europa.eu/meps/hu/198063/MARTON_GYONGYOSI/history/9','b37a14f5-7b5c-45e3-a859-8bc700bd4971'::uuid,'a875704bb548b32f4102a06be8e482bc','Q172301',false),
    ('5534abde-3d41-4036-b687-d8535068e723'::uuid,'James Clear','other','38621b186ea145cc468991798b41188d','7cd569d4c12e475f3a90d0b0dff3f683',4,'https://jamesclear.com/about','6dd21a1f-f086-48f9-9d89-24d2161b723a'::uuid,'f3897ac5226d16e0289c24002d08f425','Q98178306',false),
    ('4dfcc568-0a1a-4f33-82b1-d2a0aa51d1ef'::uuid,'Jászi Oszkár','party','2423fb8da18b11467480a56a676ad277','8bcef480c509510885477e0ef045e6d0',1,'https://www.nekb.gov.hu/nemzeti-sirkert/budapest/farkasreti-temeto/jaszi-oszkar-1881-ig-jakubovits-oszkar','3e7c4549-9d0e-44be-98e0-10ee2d860095'::uuid,'6d4021576c255be6293705e9bd653c03','Q139980',false),
    ('1fcd2f03-91f9-45c4-9d09-e04299470b75'::uuid,'Kéri László','other','88df6be2ebf1a0825b5edf1059956ac0','54630a2aabe2176a27f3383c74e12f7a',5,'https://kontroll.hu/szerzo/keri-laszlo','0906da9d-6c9f-4c15-88dc-fef13fd74bd8'::uuid,'2750af5e8d534c1108ffd06ee5da3597','Q56391686',true),
    ('c6dc4aa9-c697-4625-8e6b-e6b284c76239'::uuid,'Toroczkai László','party','6337db8de42595314c1f90a281862ef5','08744e55912d1c6e6f1c3e4a3b3459d6',1,'https://vtr.valasztas.hu/ogy2026/jelolo-szervezetek/jeloltek/7931647','d714bc1c-7895-44c0-ab37-919e1a1bad3f'::uuid,'7a50b7bd6c7a865ec629e1901bfdb314','Q832910',true),
    ('91ce306e-e205-4810-8164-952f2cbdea6d'::uuid,'Valcz Péter','other','4e8ab9ff5d7403d51377305f5165aa00','04c99760e5875971100fe855106fdf90',3,'https://jokaiszinhaz.hu/hu/tarsulat/valcz-peter--6747.html','e99bbcad-0a89-4c46-b74d-ce307af13545'::uuid,'139b2ae1d66c1088298db8e2cbf33f52','Q97195393',false)
  ) v(id,name,kind,old_hash,source_hash,links,official_url,person_id,person_hash,wikidata_id,expected_human_flag) ORDER BY id LOOP
    SELECT * INTO o FROM organizations WHERE id=c.id FOR UPDATE;
    IF NOT FOUND OR o.name IS DISTINCT FROM c.name OR o.org_type IS DISTINCT FROM c.kind
      OR o.manually_seeded IS DISTINCT FROM false OR o.editorial_priority IS DISTINCT FROM false
      OR o.quality_hold_at IS NOT NULL OR o.quality_hold_released_at IS NOT NULL
      OR o.astra_verdict IS NOT NULL OR NOT(o.is_public AND o.is_indexable AND o.is_browsable_in_hub)
      OR md5(to_jsonb(o)::text) IS DISTINCT FROM c.old_hash THEN
      out := out || jsonb_build_object('id',c.id,'outcome','stale_or_protected'); CONTINUE;
    END IF;
    -- Separately verified person record and exact role in all original episode sources.
    -- Three person profiles have a human identity flag; source and official biographies independently
    -- establish these organization links are people. Never modify, merge or release a person profile.
    SELECT * INTO p FROM people WHERE id=c.person_id FOR SHARE;
    IF NOT FOUND OR md5(to_jsonb(p)::text) IS DISTINCT FROM c.person_hash
      OR p.name IS DISTINCT FROM c.name OR p.wikidata_id IS DISTINCT FROM c.wikidata_id
      OR p.wikipedia_match_status IS DISTINCT FROM 'verified' OR p.is_public IS DISTINCT FROM true
      OR coalesce(p.identity_ambiguous,false) OR coalesce(p.duplicate_candidate,false)
      OR coalesce(p.needs_human_review_identity,false) IS DISTINCT FROM c.expected_human_flag
      OR person_canonical_identity_id_v1(p.id) IS DISTINCT FROM p.id
    THEN out:=out||jsonb_build_object('id',c.id,'outcome','person_evidence_changed'); CONTINUE; END IF;
    -- Serialize with row edits; FK referencing the locked org prevents new links while running.
    PERFORM m.id FROM episode_organization_map m WHERE m.organization_id=c.id ORDER BY m.id FOR UPDATE;
    PERFORM e.id FROM episodes e JOIN episode_organization_map m ON m.episode_id=e.id
      WHERE m.organization_id=c.id ORDER BY e.id FOR SHARE OF e;
    SELECT count(*),md5(coalesce(jsonb_agg(jsonb_build_object('map',to_jsonb(m),'title',e.title,'description',e.description) ORDER BY m.id),'[]'::jsonb)::text)
      INTO n,sh FROM episode_organization_map m JOIN episodes e ON e.id=m.episode_id WHERE m.organization_id=c.id;
    IF sh IS DISTINCT FROM c.source_hash OR n IS DISTINCT FROM c.links::bigint THEN
      out := out || jsonb_build_object('id',c.id,'outcome','source_changed'); CONTINUE;
    END IF;
    IF _dry_run THEN
      out := out || jsonb_build_object('id',c.id,'outcome','ready_hold','links_preserved',n); CONTINUE;
    END IF;
    before_org := to_jsonb(o);
    UPDATE organizations SET quality_hold_at=now(), quality_hold_reason='verified_person_not_organization',
      is_indexable=false,is_browsable_in_hub=false,browsable_reason='quality_hold',updated_at=now()
      WHERE id=c.id AND md5(to_jsonb(organizations)::text)=c.old_hash RETURNING to_jsonb(organizations) INTO after_org;
    IF NOT FOUND OR (after_org->>'is_indexable')::boolean IS DISTINCT FROM false
      OR (after_org->>'is_browsable_in_hub')::boolean IS DISTINCT FROM false
      OR (after_org-ARRAY['quality_hold_at','quality_hold_reason','is_indexable','is_browsable_in_hub','browsable_reason','updated_at']) IS DISTINCT FROM (before_org-ARRAY['quality_hold_at','quality_hold_reason','is_indexable','is_browsable_in_hub','browsable_reason','updated_at']) THEN
       RAISE EXCEPTION 'classification_hold_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(c.id,'hold','verified_person_not_organization',jsonb_build_object('policy','award_org_identity_hold_v2',
       'official_url',c.official_url,'person_id',c.person_id,'person_hash',c.person_hash,'wikidata_id',c.wikidata_id,'person_human_review_flag_preserved',c.expected_human_flag,'source_hash',sh,'links_preserved',n,'old_hash',c.old_hash,'after_hash',md5(after_org::text)),
       before_org,_run_id);
    out := out || jsonb_build_object('id',c.id,'outcome','held','links_preserved',n);
  END LOOP;
  RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.award_org_identity_undo_v2(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record; o public.organizations; p public.people; b jsonb; result jsonb := '[]'::jsonb; restored jsonb; sh text; n bigint;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR a IN SELECT l.* FROM organization_quality_hold_log l WHERE l.run_id=_run_id AND l.action='hold'
    AND l.evidence->>'policy'='award_org_identity_hold_v2' ORDER BY l.organization_id LOOP
    SELECT * INTO o FROM organizations WHERE id=a.organization_id FOR UPDATE;
    IF NOT FOUND OR md5(to_jsonb(o)::text) IS DISTINCT FROM a.evidence->>'after_hash'
      OR o.quality_hold_reason IS DISTINCT FROM 'verified_person_not_organization'
      OR EXISTS(SELECT 1 FROM organization_quality_hold_log z WHERE z.organization_id=o.id AND z.id>a.id)
    THEN result:=result||jsonb_build_object('id',a.organization_id,'outcome','stale_skip'); CONTINUE; END IF;
    SELECT * INTO p FROM people WHERE id=(a.evidence->>'person_id')::uuid FOR SHARE;
    IF NOT FOUND OR md5(to_jsonb(p)::text) IS DISTINCT FROM a.evidence->>'person_hash' THEN
      result:=result||jsonb_build_object('id',o.id,'outcome','person_evidence_changed'); CONTINUE; END IF;
    PERFORM m.id FROM episode_organization_map m WHERE m.organization_id=o.id ORDER BY m.id FOR UPDATE;
    PERFORM e.id FROM episodes e JOIN episode_organization_map m ON m.episode_id=e.id WHERE m.organization_id=o.id ORDER BY e.id FOR SHARE OF e;
    SELECT count(*),md5(coalesce(jsonb_agg(jsonb_build_object('map',to_jsonb(m),'title',e.title,'description',e.description) ORDER BY m.id),'[]'::jsonb)::text)
      INTO n,sh FROM episode_organization_map m JOIN episodes e ON e.id=m.episode_id WHERE m.organization_id=o.id;
    IF sh IS DISTINCT FROM a.evidence->>'source_hash' OR n IS DISTINCT FROM (a.evidence->>'links_preserved')::bigint THEN
      result:=result||jsonb_build_object('id',o.id,'outcome','source_changed'); CONTINUE; END IF;
    IF _dry_run THEN result:=result||jsonb_build_object('id',o.id,'outcome','ready_restore'); CONTINUE; END IF;
    b:=a.before_state;
    UPDATE organizations SET quality_hold_at=(b->>'quality_hold_at')::timestamptz,
      quality_hold_reason=b->>'quality_hold_reason', quality_hold_released_at=(b->>'quality_hold_released_at')::timestamptz,
      is_indexable=(b->>'is_indexable')::boolean,is_browsable_in_hub=(b->>'is_browsable_in_hub')::boolean,
      browsable_reason=b->>'browsable_reason',updated_at=now()
      WHERE id=o.id AND md5(to_jsonb(organizations)::text)=a.evidence->>'after_hash' RETURNING to_jsonb(organizations) INTO restored;
    IF NOT FOUND OR (restored - 'updated_at') IS DISTINCT FROM (b - 'updated_at') THEN
      RAISE EXCEPTION 'classification_rollback_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(o.id,'release','award_exact_rollback',jsonb_build_object('policy','award_org_identity_hold_v2','undo_of',a.id),to_jsonb(o),_run_id);
    result:=result||jsonb_build_object('id',o.id,'outcome','restored');
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.award_org_identity_hold_v2(uuid,boolean),public.award_org_identity_undo_v2(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_org_identity_hold_v2(uuid,boolean),public.award_org_identity_undo_v2(uuid,boolean) TO service_role;


-- >>> 20261227095800_award_org_type_holds
-- Scoped, optional migration: exactly two externally verified non-organization profiles.
-- No data writes on migration. RPC execution defaults dry run. service_role only.
CREATE OR REPLACE FUNCTION public.award_org_type_hold_v1(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c record; o public.organizations; before_org jsonb; after_org jsonb; sh text; n bigint;
  out jsonb := '[]'::jsonb;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR c IN SELECT * FROM (VALUES
    ('2a53a43e-5064-4871-86e9-d71d5534b2c9'::uuid,'Elon Musk','company','e8b34dc7855dc749b079cfac495bc6bd','7ddb28cdd9bb3cb81c87648a11d48356',5,'https://www.tesla.com/elon-musk'),
    ('dcc560d2-ecb8-485d-838f-33698daa0be0'::uuid,'Agatha Christie','other','9980581b5e3e806e14735737091e0315','20d5a8096b088373d80bd8ce2abe0e9a',9,'https://www.agathachristie.com/about-christie')
  ) v(id,name,kind,old_hash,source_hash,links,official_url) ORDER BY id LOOP
    SELECT * INTO o FROM organizations WHERE id=c.id FOR UPDATE;
    IF NOT FOUND OR o.name IS DISTINCT FROM c.name OR o.org_type IS DISTINCT FROM c.kind
      OR o.manually_seeded IS DISTINCT FROM false OR o.editorial_priority IS DISTINCT FROM false
      OR o.quality_hold_at IS NOT NULL OR o.quality_hold_released_at IS NOT NULL
      OR o.astra_verdict IS NOT NULL OR NOT(o.is_public AND o.is_indexable AND o.is_browsable_in_hub)
      OR md5(to_jsonb(o)::text) IS DISTINCT FROM c.old_hash THEN
      out := out || jsonb_build_object('id',c.id,'outcome','stale_or_protected'); CONTINUE;
    END IF;
    -- Serialize with row edits; FK referencing the locked org prevents new links while running.
    PERFORM m.id FROM episode_organization_map m WHERE m.organization_id=c.id ORDER BY m.id FOR UPDATE;
    PERFORM e.id FROM episodes e JOIN episode_organization_map m ON m.episode_id=e.id
      WHERE m.organization_id=c.id ORDER BY e.id FOR SHARE OF e;
    SELECT count(*),md5(coalesce(jsonb_agg(jsonb_build_object('map',to_jsonb(m),'title',e.title,'description',e.description) ORDER BY m.id),'[]'::jsonb)::text)
      INTO n,sh FROM episode_organization_map m JOIN episodes e ON e.id=m.episode_id WHERE m.organization_id=c.id;
    IF sh IS DISTINCT FROM c.source_hash OR n IS DISTINCT FROM c.links::bigint THEN
      out := out || jsonb_build_object('id',c.id,'outcome','source_changed'); CONTINUE;
    END IF;
    IF _dry_run THEN
      out := out || jsonb_build_object('id',c.id,'outcome','ready_hold','links_preserved',n); CONTINUE;
    END IF;
    before_org := to_jsonb(o);
    UPDATE organizations SET quality_hold_at=now(), quality_hold_reason='verified_person_not_organization',
      is_indexable=false,is_browsable_in_hub=false,browsable_reason='quality_hold',updated_at=now()
      WHERE id=c.id AND md5(to_jsonb(organizations)::text)=c.old_hash RETURNING to_jsonb(organizations) INTO after_org;
    IF NOT FOUND OR (after_org->>'is_indexable')::boolean IS DISTINCT FROM false
      OR (after_org->>'is_browsable_in_hub')::boolean IS DISTINCT FROM false THEN
       RAISE EXCEPTION 'classification_hold_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(c.id,'hold','verified_person_not_organization',jsonb_build_object('policy','award_org_type_hold_v1',
       'official_url',c.official_url,'source_hash',sh,'links_preserved',n,'old_hash',c.old_hash,'after_hash',md5(after_org::text)),
       before_org,_run_id);
    out := out || jsonb_build_object('id',c.id,'outcome','held','links_preserved',n);
  END LOOP;
  RETURN out;
END $$;
CREATE OR REPLACE FUNCTION public.award_org_type_undo_v1(_run_id uuid, _dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record; o public.organizations; b jsonb; result jsonb := '[]'::jsonb; restored jsonb;
BEGIN
  IF _run_id IS NULL OR _dry_run IS NULL THEN RAISE EXCEPTION 'explicit run id and dry-run required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('award_org_type_hold_v1',0));
  FOR a IN SELECT l.* FROM organization_quality_hold_log l WHERE l.run_id=_run_id AND l.action='hold'
    AND l.evidence->>'policy'='award_org_type_hold_v1' ORDER BY l.organization_id LOOP
    SELECT * INTO o FROM organizations WHERE id=a.organization_id FOR UPDATE;
    IF NOT FOUND OR md5(to_jsonb(o)::text) IS DISTINCT FROM a.evidence->>'after_hash'
      OR o.quality_hold_reason IS DISTINCT FROM 'verified_person_not_organization'
      OR EXISTS(SELECT 1 FROM organization_quality_hold_log z WHERE z.organization_id=o.id AND z.id>a.id)
    THEN result:=result||jsonb_build_object('id',a.organization_id,'outcome','stale_skip'); CONTINUE; END IF;
    IF _dry_run THEN result:=result||jsonb_build_object('id',o.id,'outcome','ready_restore'); CONTINUE; END IF;
    b:=a.before_state;
    UPDATE organizations SET quality_hold_at=(b->>'quality_hold_at')::timestamptz,
      quality_hold_reason=b->>'quality_hold_reason', quality_hold_released_at=(b->>'quality_hold_released_at')::timestamptz,
      is_indexable=(b->>'is_indexable')::boolean,is_browsable_in_hub=(b->>'is_browsable_in_hub')::boolean,
      browsable_reason=b->>'browsable_reason',updated_at=now()
      WHERE id=o.id AND md5(to_jsonb(organizations)::text)=a.evidence->>'after_hash' RETURNING to_jsonb(organizations) INTO restored;
    IF NOT FOUND OR (restored - 'updated_at') IS DISTINCT FROM (b - 'updated_at') THEN
      RAISE EXCEPTION 'classification_rollback_verification_failed';
    END IF;
    INSERT INTO organization_quality_hold_log(organization_id,action,reason,evidence,before_state,run_id)
      VALUES(o.id,'release','award_exact_rollback',jsonb_build_object('policy','award_org_type_hold_v1','undo_of',a.id),to_jsonb(o),_run_id);
    result:=result||jsonb_build_object('id',o.id,'outcome','restored');
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.award_org_type_hold_v1(uuid,boolean),public.award_org_type_undo_v1(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.award_org_type_hold_v1(uuid,boolean),public.award_org_type_undo_v1(uuid,boolean) TO service_role;


-- >>> 20261227101000_existing_rss_quality_backfill
-- Durable, zero-cost quality metadata revalidation. No scheduler or active run is created by migration.
-- Uses existing v1 inputs/validator/CAS/rollback. No raw text, transcript, SEO or queue writes in new tables.
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_backfill_runs (
 id uuid PRIMARY KEY, mode text NOT NULL CHECK(mode IN('dry_run','apply')),
 state text NOT NULL CHECK(state IN('running','paused','complete','capped')),
 phase text NOT NULL DEFAULT 'priority' CHECK(phase IN('priority','catalog')),
 priority_cursor integer NOT NULL DEFAULT 0, catalog_cursor uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
 max_rows integer NOT NULL CHECK(max_rows BETWEEN 1 AND 70000),
 processed integer NOT NULL DEFAULT 0, applied integer NOT NULL DEFAULT 0,
 approved_dry_run integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0,
 last_error text, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_rss_quality_backfill_open ON public.existing_rss_quality_backfill_runs((1))
 WHERE state IN('running','paused');
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_backfill_priority (
 run_id uuid NOT NULL REFERENCES public.existing_rss_quality_backfill_runs(id),
 ordinal integer NOT NULL, episode_id uuid NOT NULL, priority_lane text NOT NULL,
 impressions bigint, PRIMARY KEY(run_id,ordinal), UNIQUE(run_id,episode_id)
);
CREATE TABLE IF NOT EXISTS public.existing_rss_quality_backfill_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES public.existing_rss_quality_backfill_runs(id),
 phase text NOT NULL CHECK(phase IN('priority','catalog')), status text NOT NULL DEFAULT 'claimed' CHECK(status IN('claimed','done')),
 episode_ids uuid[] NOT NULL CHECK(cardinality(episode_ids) BETWEEN 1 AND 40),
 end_ordinal integer,end_cursor uuid, lease_token uuid NOT NULL, lease_until timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 1,outcomes jsonb,applied integer,approved_dry_run integer,skipped integer,
 created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS only_one_rss_quality_batch_claimed ON public.existing_rss_quality_backfill_batches(run_id) WHERE status='claimed';
ALTER TABLE public.existing_rss_quality_backfill_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.existing_rss_quality_backfill_priority ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.existing_rss_quality_backfill_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.existing_rss_quality_backfill_runs,public.existing_rss_quality_backfill_priority,public.existing_rss_quality_backfill_batches FROM PUBLIC,anon,authenticated;

-- Exact SHA and source protection prefilter, NOT approval. v1 pure validation and CAS remain mandatory.
CREATE OR REPLACE FUNCTION public.existing_rss_backfill_candidate_v1(e public.episodes,c public.episode_clean_text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT (c).cleaner_method='deterministic_v4' AND (c).quality_status IS NULL
 AND (e).ai_summary_source='description' AND ((c).source_type IS NULL OR (c).source_type='rss')
 AND octet_length(coalesce((e).description,''))<=12000 AND octet_length(coalesce((c).cleaned_text,''))<=12000
 AND btrim(coalesce((e).description,''))<>'' AND length(btrim(coalesce((c).cleaned_text,'')))>=40
 AND (c).source_hash IN(encode(sha256(convert_to('deterministic_v4::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'),
                      encode(sha256(convert_to('deterministic_v4::rss::'||btrim(coalesce((e).description,'')),'UTF8')),'hex'))
 AND NOT coalesce((e).is_prefetch_placeholder,false)
 AND coalesce((e).entity_extraction_evidence->>'source','')<>'editorial_literary_author_v1'
 AND coalesce((e).clean_text_status,'') NOT IN('pending','error')
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=(e).id AND q.resolved_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM episode_clean_text_repair_backups b WHERE b.episode_id=(e).id AND b.rolled_back_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM existing_rss_quality_revalidation_log l WHERE l.episode_id=(e).id AND l.rolled_back_at IS NULL)
$$;

CREATE OR REPLACE FUNCTION public.existing_rss_backfill_background_allowed_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT (value->>'enabled')='true' AND coalesce(value->>'incident_mode','false')='false'
                  FROM app_settings WHERE key='background_jobs'),false)
$$;

CREATE OR REPLACE FUNCTION public.start_existing_rss_backfill_v1(_run_id uuid,_mode text,_max_rows integer,_confirm text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='30s' AS $$
DECLARE n integer;
BEGIN
 IF _run_id IS NULL OR coalesce(_mode,'') NOT IN('dry_run','apply') OR _max_rows IS NULL OR _max_rows NOT BETWEEN 1 AND 70000
 OR _confirm IS DISTINCT FROM 'revalidate_existing_rss_quality_only' THEN RAISE EXCEPTION 'explicit bounded quality-only run required'; END IF;
 IF NOT public.existing_rss_backfill_background_allowed_v1() THEN RAISE EXCEPTION 'background jobs blocked'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('existing_rss_quality_backfill_v1',0));
 INSERT INTO existing_rss_quality_backfill_runs(id,mode,state,max_rows) VALUES(_run_id,_mode,'running',_max_rows);
 -- Freeze top 200 actual canonical episode routes by 28-day GSC impressions,
 -- then existing bounded 861 review manifest IDs. Never enqueue editorial work.
 WITH pages AS MATERIALIZED(
 SELECT split_part(page,'/',5) podcast_slug,split_part(page,'/',6) episode_slug,sum(impressions) impressions
 FROM gsc_query_daily WHERE date>=current_date-28 AND page ~ '^https://podiverzum\.hu/podcast/[^/?#]+/[^/?#]+/?$'
 GROUP BY 1,2 ORDER BY impressions DESC,podcast_slug,episode_slug LIMIT 200
 ), gsc AS (
 SELECT e.id,max(pages.impressions)::bigint impressions FROM pages JOIN podcasts p ON p.slug=pages.podcast_slug
 JOIN episodes e ON e.podcast_id=p.id AND e.slug=pages.episode_slug GROUP BY e.id
 ), editorial AS (
 SELECT episode_id,min(ordinal) ordinal FROM legacy_editorial_review_items GROUP BY episode_id ORDER BY min(ordinal),episode_id LIMIT 861
 ), combined AS (
 SELECT id,1 lane,impressions,0 editorial_order FROM gsc
 UNION ALL SELECT episode_id,2,NULL::bigint,ordinal FROM editorial l WHERE NOT EXISTS(SELECT 1 FROM gsc g WHERE g.id=l.episode_id)
 ) INSERT INTO existing_rss_quality_backfill_priority(run_id,ordinal,episode_id,priority_lane,impressions)
 SELECT _run_id,row_number() OVER(ORDER BY lane,impressions DESC NULLS LAST,editorial_order,id)::int,id,
 CASE lane WHEN 1 THEN 'gsc_top_200_28d' ELSE 'legacy_editorial_861' END,impressions FROM combined;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('run_id',_run_id,'state','running','mode',_mode,'priority_count',n,'max_rows',_max_rows);
END $$;

CREATE OR REPLACE FUNCTION public.claim_existing_rss_backfill_batch_v1(_run_id uuid,_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='30s' AS $$
DECLARE r public.existing_rss_quality_backfill_runs; b public.existing_rss_quality_backfill_batches;
 ids uuid[]; last_ord integer; last_uuid uuid; window_end uuid; lim integer;
BEGIN
 IF _run_id IS NULL OR _token IS NULL THEN RAISE EXCEPTION 'run/token required'; END IF;
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run not found'; END IF;
 IF r.state<>'running' THEN RETURN jsonb_build_object('status',r.state); END IF;
 IF NOT public.existing_rss_backfill_background_allowed_v1() THEN RETURN jsonb_build_object('status','background_blocked'); END IF;
 -- Recover the exact previously claimed batch after lease expiry; never advance cursor on uncertainty.
 SELECT * INTO b FROM existing_rss_quality_backfill_batches WHERE run_id=r.id AND status='claimed' FOR UPDATE;
 IF FOUND THEN
   IF b.lease_until>now() THEN RETURN jsonb_build_object('status','busy'); END IF;
   IF b.attempts>=3 THEN
     UPDATE existing_rss_quality_backfill_runs SET state='paused',last_error='three_expired_claims',updated_at=now() WHERE id=r.id;
     RETURN jsonb_build_object('status','paused','reason','three_expired_claims','batch_id',b.id);
   END IF;
   UPDATE existing_rss_quality_backfill_batches SET lease_token=_token,lease_until=now()+interval '3 minutes',attempts=attempts+1
     WHERE id=b.id RETURNING * INTO b;
   RETURN jsonb_build_object('status','claimed','batch_id',b.id,'ids',b.episode_ids,'mode',r.mode,'phase',b.phase,'attempt',b.attempts);
 END IF;
 IF r.processed>=r.max_rows THEN
    UPDATE existing_rss_quality_backfill_runs SET state='capped',updated_at=now() WHERE id=r.id; RETURN jsonb_build_object('status','capped');
 END IF;
 lim:=least(40,r.max_rows-r.processed);
 IF r.phase='priority' THEN
   SELECT array_agg(x.id ORDER BY x.ordinal),max(x.ordinal) INTO ids,last_ord FROM (
    SELECT p.episode_id id,p.ordinal FROM existing_rss_quality_backfill_priority p
    JOIN episodes e ON e.id=p.episode_id JOIN episode_clean_text c ON c.episode_id=e.id
    WHERE p.run_id=r.id AND p.ordinal>r.priority_cursor
      AND c.cleaner_method='deterministic_v4' AND c.quality_status IS NULL AND e.ai_summary_source='description'
      AND public.existing_rss_backfill_candidate_v1(e,c)
    ORDER BY p.ordinal LIMIT lim) x;
   IF ids IS NULL THEN
     UPDATE existing_rss_quality_backfill_runs SET phase='catalog',updated_at=now() WHERE id=r.id;
     r.phase:='catalog';
   END IF;
 END IF;
 IF r.phase='catalog' THEN
   -- A hard index keyset window prevents an unbounded terminal sparse scan.
   WITH key_page AS MATERIALIZED(
     SELECT episode_id FROM episode_clean_text WHERE episode_id>r.catalog_cursor ORDER BY episode_id LIMIT 400
   ), eligible AS MATERIALIZED(
     SELECT c.episode_id id FROM key_page k JOIN episode_clean_text c ON c.episode_id=k.episode_id JOIN episodes e ON e.id=c.episode_id
     WHERE c.cleaner_method='deterministic_v4' AND c.quality_status IS NULL AND e.ai_summary_source='description'
       AND public.existing_rss_backfill_candidate_v1(e,c)
       AND NOT EXISTS(SELECT 1 FROM existing_rss_quality_backfill_priority p WHERE p.run_id=r.id AND p.episode_id=c.episode_id)
     ORDER BY c.episode_id LIMIT lim
   ) SELECT array_agg(x.id ORDER BY x.id),max(x.id::text)::uuid,(SELECT max(k.episode_id::text)::uuid FROM key_page k)
     INTO ids,last_uuid,window_end FROM eligible x;
   IF window_end IS NULL THEN
     UPDATE existing_rss_quality_backfill_runs SET state='complete',updated_at=now() WHERE id=r.id;
     RETURN jsonb_build_object('status','complete');
   END IF;
   IF ids IS NULL THEN
     UPDATE existing_rss_quality_backfill_runs SET catalog_cursor=window_end,updated_at=now() WHERE id=r.id;
     RETURN jsonb_build_object('status','advanced','cursor',window_end);
   END IF;
   IF cardinality(ids)<lim THEN last_uuid:=window_end; END IF;
 END IF;
 INSERT INTO existing_rss_quality_backfill_batches(run_id,phase,episode_ids,end_ordinal,end_cursor,lease_token,lease_until)
 VALUES(r.id,r.phase,ids,last_ord,last_uuid,_token,now()+interval '3 minutes') RETURNING * INTO b;
 RETURN jsonb_build_object('status','claimed','batch_id',b.id,'ids',b.episode_ids,'mode',r.mode,'phase',b.phase,'attempt',b.attempts);
END $$;

-- Existing service-only v1 CAS is invoked under the current lease and explicit run mode.
CREATE OR REPLACE FUNCTION public.apply_existing_rss_backfill_batch_v1(_run_id uuid,_batch_id uuid,_token uuid,_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='90s' AS $$
DECLARE r public.existing_rss_quality_backfill_runs; b public.existing_rss_quality_backfill_batches;
BEGIN
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND OR r.mode<>'apply' OR r.state<>'running' OR NOT public.existing_rss_backfill_background_allowed_v1() THEN RAISE EXCEPTION 'run not authorized or paused'; END IF;
 SELECT * INTO b FROM existing_rss_quality_backfill_batches WHERE id=_batch_id AND run_id=_run_id AND status='claimed' FOR UPDATE;
 IF NOT FOUND OR b.lease_token IS DISTINCT FROM _token OR b.lease_until<=now() THEN RAISE EXCEPTION 'batch lease lost'; END IF;
 IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items)>cardinality(b.episode_ids)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(_items) x WHERE (x->>'episode_id') IS NULL OR (x->>'episode_id')::uuid<>ALL(b.episode_ids))
 OR jsonb_array_length(_items)<>(SELECT count(DISTINCT x->>'episode_id') FROM jsonb_array_elements(_items) x)
 THEN RAISE EXCEPTION 'outside or duplicate claimed IDs'; END IF;
 RETURN public.apply_existing_rss_quality_v1(b.id,_items);
END $$;

CREATE OR REPLACE FUNCTION public.finish_existing_rss_backfill_batch_v1(_run_id uuid,_batch_id uuid,_token uuid,_outcomes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET statement_timeout='30s' AS $$
DECLARE r public.existing_rss_quality_backfill_runs; b public.existing_rss_quality_backfill_batches;
 normalized jsonb; actual integer; dry_approved integer; conflict integer; v_processed integer;
BEGIN
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run missing'; END IF;
 SELECT * INTO b FROM existing_rss_quality_backfill_batches WHERE id=_batch_id AND run_id=_run_id FOR UPDATE;
 IF NOT FOUND OR b.lease_token IS DISTINCT FROM _token THEN RAISE EXCEPTION 'batch lease lost'; END IF;
 IF b.status='done' THEN RETURN jsonb_build_object('status','done','applied',b.applied,'approved_dry_run',b.approved_dry_run,'skipped',b.skipped,'already_recorded',true); END IF;
 IF b.lease_until<=now() THEN RAISE EXCEPTION 'batch lease expired'; END IF;
 v_processed:=cardinality(b.episode_ids);
 IF jsonb_typeof(_outcomes) IS DISTINCT FROM 'array' OR jsonb_array_length(_outcomes)<>v_processed
 OR (SELECT count(DISTINCT x->>'episode_id') FROM jsonb_array_elements(_outcomes) x)<>v_processed
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(_outcomes) x WHERE (x->>'episode_id') IS NULL OR (x->>'episode_id')::uuid<>ALL(b.episode_ids)
 OR coalesce(x->>'gate','') NOT IN('protected_or_changed','missing_or_oversized','possibly_show_boilerplate','hash_mismatch','quality_gate_reject',
 'historical_clean_not_reproduced','extract_gate_reject','short_review_only','reproduced_valid_source','input_missing','invalid_id'))
 THEN RAISE EXCEPTION 'missing, duplicate, or invalid outcomes'; END IF;
 -- The immutable v1 audit is the sole applied-count authority, including recovery after timeout.
 SELECT jsonb_agg(jsonb_build_object('episode_id',x->>'episode_id','gate',x->>'gate','status',
   CASE WHEN l.episode_id IS NOT NULL THEN 'applied'
    WHEN x->>'gate'='reproduced_valid_source' AND r.mode='dry_run' THEN 'approved_dry_run'
    WHEN x->>'gate'='reproduced_valid_source' AND r.mode='apply' THEN 'apply_skipped'
    ELSE 'rejected_or_changed' END) ORDER BY x->>'episode_id'),
 count(*) FILTER(WHERE l.episode_id IS NOT NULL),
 count(*) FILTER(WHERE l.episode_id IS NULL AND x->>'gate'='reproduced_valid_source' AND r.mode='dry_run'),
 count(*) FILTER(WHERE l.episode_id IS NULL AND x->>'gate'='reproduced_valid_source' AND r.mode='apply')
 INTO normalized,actual,dry_approved,conflict FROM jsonb_array_elements(_outcomes) x
 LEFT JOIN existing_rss_quality_revalidation_log l ON l.batch_id=b.id AND l.episode_id=(x->>'episode_id')::uuid AND l.rolled_back_at IS NULL;
 IF r.mode='dry_run' AND actual<>0 THEN RAISE EXCEPTION 'unexpected dry-run writes'; END IF;
 UPDATE existing_rss_quality_backfill_batches SET status='done',outcomes=normalized,applied=actual,
  approved_dry_run=dry_approved,skipped=v_processed-actual-dry_approved,completed_at=now() WHERE id=b.id;
 UPDATE existing_rss_quality_backfill_runs SET
  priority_cursor=CASE WHEN b.phase='priority' THEN b.end_ordinal ELSE r.priority_cursor END,
  catalog_cursor=CASE WHEN b.phase='catalog' THEN b.end_cursor ELSE r.catalog_cursor END,
  processed=r.processed+v_processed,applied=r.applied+actual,approved_dry_run=r.approved_dry_run+dry_approved,
  skipped=r.skipped+v_processed-actual-dry_approved,
  state=CASE WHEN conflict>0 OR r.state='paused' THEN 'paused' WHEN r.processed+v_processed>=r.max_rows THEN 'capped' ELSE 'running' END,
  last_error=CASE WHEN conflict>0 THEN 'CAS apply skipped; inspect batch before explicit resume' ELSE r.last_error END,updated_at=now()
 WHERE id=r.id;
 RETURN jsonb_build_object('status',CASE WHEN conflict>0 THEN 'paused' ELSE 'done' END,'applied',actual,'approved_dry_run',dry_approved,
   'skipped',v_processed-actual-dry_approved,'apply_conflict',conflict,'processed',v_processed);
END $$;

CREATE OR REPLACE FUNCTION public.control_existing_rss_backfill_v1(_run_id uuid,_action text,_confirm text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.existing_rss_quality_backfill_runs;
BEGIN
 IF _confirm IS DISTINCT FROM 'revalidate_existing_rss_quality_only' THEN RAISE EXCEPTION 'confirmation required'; END IF;
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run not found'; END IF;
 IF _action='pause' AND r.state='running' THEN UPDATE existing_rss_quality_backfill_runs SET state='paused',last_error='operator_pause',updated_at=now() WHERE id=r.id;
 ELSIF _action='resume' AND r.state='paused' THEN
   IF NOT public.existing_rss_backfill_background_allowed_v1() THEN RAISE EXCEPTION 'background jobs blocked'; END IF;
   IF EXISTS(SELECT 1 FROM existing_rss_quality_backfill_batches b WHERE b.run_id=r.id AND b.status='claimed' AND b.lease_until>now()) THEN RAISE EXCEPTION 'live lease; wait to resume'; END IF;
   UPDATE existing_rss_quality_backfill_batches SET attempts=0 WHERE run_id=r.id AND status='claimed';
   UPDATE existing_rss_quality_backfill_runs SET state='running',last_error=NULL,updated_at=now() WHERE id=r.id;
 ELSIF _action='close' AND r.state='paused' THEN
   IF EXISTS(SELECT 1 FROM existing_rss_quality_backfill_batches b WHERE b.run_id=r.id AND b.status='claimed') THEN RAISE EXCEPTION 'unreconciled batch remains; resume and settle first'; END IF;
   UPDATE existing_rss_quality_backfill_runs SET state='complete',last_error='operator_closed',updated_at=now() WHERE id=r.id;
 ELSE RAISE EXCEPTION 'invalid run control transition'; END IF;
 SELECT * INTO r FROM existing_rss_quality_backfill_runs WHERE id=_run_id;
 RETURN to_jsonb(r);
END $$;

CREATE OR REPLACE FUNCTION public.status_existing_rss_backfill_v1(_run_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT to_jsonb(r)||jsonb_build_object('priority_count',(SELECT count(*) FROM existing_rss_quality_backfill_priority p WHERE p.run_id=r.id),
   'pending_batch',(SELECT jsonb_build_object('id',b.id,'attempts',b.attempts,'lease_until',b.lease_until,'count',cardinality(b.episode_ids)) FROM existing_rss_quality_backfill_batches b WHERE b.run_id=r.id AND b.status='claimed'),
   'gate_counts',(SELECT coalesce(jsonb_object_agg(gate,n),'{}'::jsonb) FROM
     (SELECT x->>'gate' gate,count(*) n FROM existing_rss_quality_backfill_batches b CROSS JOIN LATERAL jsonb_array_elements(coalesce(b.outcomes,'[]'::jsonb)) x
       WHERE b.run_id=r.id GROUP BY 1) q))
 FROM existing_rss_quality_backfill_runs r WHERE r.id=_run_id
$$;

REVOKE ALL ON FUNCTION public.existing_rss_backfill_candidate_v1(public.episodes,public.episode_clean_text),public.existing_rss_backfill_background_allowed_v1(),
 public.start_existing_rss_backfill_v1(uuid,text,integer,text),public.claim_existing_rss_backfill_batch_v1(uuid,uuid),
 public.apply_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),public.finish_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),
 public.control_existing_rss_backfill_v1(uuid,text,text),public.status_existing_rss_backfill_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_existing_rss_backfill_v1(uuid,text,integer,text),public.claim_existing_rss_backfill_batch_v1(uuid,uuid),
 public.apply_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),public.finish_existing_rss_backfill_batch_v1(uuid,uuid,uuid,jsonb),
 public.control_existing_rss_backfill_v1(uuid,text,text),public.status_existing_rss_backfill_v1(uuid) TO service_role;


DO $reh$
DECLARE bad text; n int; j jsonb; jid uuid; tok uuid; total numeric; note text; x jsonb; summary jsonb; nosvc text;
 tabs text[]:=ARRAY['legacy_editorial_review_extension_requeues','promo_editorial_review_jobs','promo_editorial_review_items','promo_editorial_review_apply_log','award_topic_fixture_audit','existing_rss_quality_backfill_runs','existing_rss_quality_backfill_priority','existing_rss_quality_backfill_batches'];
 t text; rid uuid:=gen_random_uuid(); fn_total int; same_inputs int; topic jsonb; orgt jsonb; orgi jsonb;
BEGIN
 ASSERT (SELECT value->>'enabled'='false' AND value->>'apply_enabled'='false' AND value->>'allow_partial_states'='false' AND value->>'allow_prior_automated_restore'='false' AND value->>'authorization_ref' IS NULL FROM app_settings WHERE key='legacy_editorial_review_extension_controls'), 'C1 extension controls not disabled';
 ASSERT (SELECT value->>'enabled'='false' AND value->>'apply_enabled'='false' AND value->>'allow_initial_overlap'='false' AND value->>'authorization_ref' IS NULL FROM app_settings WHERE key='promo_editorial_review_controls'), 'C2 promo controls not disabled';
 ASSERT (SELECT value::text FROM app_settings WHERE key='legacy_editorial_review_controls')=(SELECT v FROM _reh WHERE k='ctl'), 'C3 legacy controls changed';
 SELECT count(*), string_agg(c.relname,',') FILTER (WHERE NOT c.relrowsecurity OR EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid)
   OR has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   OR EXISTS(SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee=0))
 INTO n,bad FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relname=ANY(tabs);
 ASSERT n=8 AND bad IS NULL, format('T1 tables found=%s exposed=%s',n,bad);
 FOREACH t IN ARRAY tabs LOOP EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n; ASSERT n=0, 'T2 not empty: '||t; END LOOP;
 SELECT count(*), string_agg(p.proname,',') FILTER (WHERE has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')),
   string_agg(p.proname,',' ORDER BY p.proname) FILTER (WHERE NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 INTO fn_total,bad,nosvc FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname ~ '(legacy_editorial|promo_editorial|promo_unified|award_|existing_rss|undo_ai_summary_restore)';
 ASSERT bad IS NULL, 'F1 functions callable by anon/authenticated: '||bad;
 ASSERT (SELECT md5(string_agg(to_jsonb(g)::text,'|' ORDER BY id)) FROM external_ai_budget_grants g)=(SELECT v FROM _reh WHERE k='grants'), 'S1 grants changed';
 ASSERT (SELECT count(*)||'/'||md5(string_agg(to_jsonb(l)::text,'|' ORDER BY ref)) FROM external_ai_budget_ledger l)=(SELECT v FROM _reh WHERE k='ledger'), 'S2 ledger changed';
 ASSERT (SELECT count(*)||'/'||md5(string_agg(to_jsonb(q)::text,'|' ORDER BY id)) FROM legacy_editorial_review_jobs q)=(SELECT v FROM _reh WHERE k='jobs'), 'S3 legacy jobs changed';
 ASSERT (SELECT count(*)||'/'||md5(string_agg(to_jsonb(i)::text,'|' ORDER BY episode_id)) FROM legacy_editorial_review_items i)=(SELECT v FROM _reh WHERE k='items'), 'S4 legacy items changed';
 -- live lane gate must be exactly as before; new lanes closed
 ASSERT legacy_editorial_review_allowed_v1()::text=(SELECT v FROM _reh WHERE k='allowed0') AND legacy_editorial_review_allowed_v1()=legacy_editorial_review_allowed_initial_v1(), 'G1 live lane gate changed';
 ASSERT promo_unified_account_ok_v1(), 'G2 account gate would block the live lane';
 ASSERT NOT promo_editorial_review_allowed_v1(), 'G3 promo allowed while disabled';
 ASSERT claim_promo_editorial_review_job_v1()->>'blocked'='disabled', 'G4 promo claim not blocked';
 ASSERT admit_promo_editorial_review_v1(ARRAY[gen_random_uuid()],1)->>'blocked'='campaign_disabled', 'G5 promo admission not blocked';
 ASSERT requeue_legacy_editorial_extension_v1(ARRAY[(SELECT episode_id FROM legacy_editorial_review_items ORDER BY ordinal LIMIT 1)])->>'blocked'='extension_disabled', 'G6 extension requeue not blocked';
 ASSERT apply_promo_editorial_review_v1(gen_random_uuid())='apply_disabled', 'G7 promo apply not disabled';
 ASSERT apply_legacy_editorial_review_v1(gen_random_uuid())='no_reviewed_replacement', 'G8 legacy apply dispatch';
 ASSERT NOT legacy_editorial_extension_allowed_v1('partial_state',false) AND NOT legacy_editorial_extension_allowed_v1('prior_automated_restore',true), 'G9 extension allowed';
 -- the live queue keeps reading exactly the same source input
 SELECT count(*) FILTER (WHERE legacy_editorial_review_input_v1(i.episode_id) IS NOT DISTINCT FROM legacy_editorial_review_input_base_v1(i.episode_id)), count(*)
 INTO same_inputs,n FROM (SELECT episode_id FROM legacy_editorial_review_items WHERE status='prepared' ORDER BY ordinal LIMIT 40) i;
 ASSERT same_inputs=n, format('I1 input reader differs for %s of %s prepared items',n-same_inputs,n);
 topic:=award_topic_fixture_preflight_v1();
 orgt:=award_org_type_hold_v1(rid,true);
 orgi:=award_org_identity_hold_v2(rid,true);
 ASSERT NOT EXISTS(SELECT 1 FROM organization_quality_hold_log WHERE run_id=rid) AND NOT EXISTS(SELECT 1 FROM award_topic_fixture_audit), 'D1 dry run wrote';
 -- replaced live-lane functions against the real grant (rolled back with everything else)
 SELECT coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0) INTO total FROM external_ai_budget_ledger WHERE grant_id='openai_legacy_editorial_review_2026_12_27' AND status<>'released';
 j:=claim_legacy_editorial_review_job_v1();
 IF j ? 'blocked' THEN note:='claim_blocked:'||(j->>'blocked');
 ELSIF j->>'status'='preparing' THEN
   jid:=(j->>'id')::uuid; tok:=(j->>'lease_token')::uuid;
   SELECT count(*) INTO n FROM legacy_editorial_review_items WHERE job_id=jid AND status='prepared';
   ASSERT n BETWEEN 1 AND 40, 'L1 claim size '||n;
   ASSERT NOT reserve_legacy_editorial_review_v1(jid,tok,5-total+0.01), 'L2 reservation above the 5 USD cap accepted';
   ASSERT reserve_legacy_editorial_review_v1(jid,tok,0.01), 'L3 in-cap reservation refused';
   ASSERT legacy_editorial_review_may_submit_v1(jid,tok), 'L4 may_submit false';
   ASSERT NOT legacy_editorial_review_may_submit_v1(jid,gen_random_uuid()), 'L5 wrong token accepted';
   note:='new_job('||n||')+over_cap_refused+reserve+may_submit';
 ELSE note:='leased_existing_'||(j->>'status');
   ASSERT NOT legacy_editorial_review_may_submit_v1((j->>'id')::uuid,gen_random_uuid()), 'L5 wrong token accepted';
 END IF;
 summary:=jsonb_build_object('functions_checked',fn_total,'not_service_callable',nosvc,'prepared_inputs_identical',same_inputs,'legacy_lane',note,'legacy_accounted_usd',total,
  'topic_preflight',topic,'org_type_dry',orgt,'org_identity_dry',(SELECT jsonb_object_agg(o,c) FROM (SELECT y->>'outcome' o,count(*) c FROM jsonb_array_elements(orgi) y GROUP BY 1) z));
 INSERT INTO _reh VALUES('summary',summary::text);
END $reh$;

DO $final$ BEGIN RAISE EXCEPTION 'DIAGNOSTIC_ONLY_WITH_ONE_LINE_PATCH %',(SELECT v FROM _reh WHERE k='summary'); END $final$;
