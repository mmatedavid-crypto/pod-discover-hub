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
