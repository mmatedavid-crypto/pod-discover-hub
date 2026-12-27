-- Fix PL/pgSQL name/column ambiguity found by actual read-only invocation.
-- No data mutations, no controls or budget changes. Retain existing grants.
CREATE OR REPLACE FUNCTION public.legacy_editorial_review_input_extended_v1(p_episode uuid,p_after_edit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE e episodes; c record; origin record; s episode_derivation_state; p record; t record; v jsonb; h text; proof jsonb; v_kind text;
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
 IF EXISTS(SELECT 1 FROM ai_enrichment_jobs j WHERE j.target_type='episode' AND j.target_id=p_episode AND j.kind='seo_episode' AND j.status NOT IN('done','failed')) THEN
  RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','seo_work_pending','source_complete',false); END IF;
 proof:=legacy_editorial_prior_restore_proof_v1(p_episode);
 IF proof IS NOT NULL THEN
  IF proof->>'safe_static' IS DISTINCT FROM 'true' OR (NOT p_after_edit AND proof->>'exact_current' IS DISTINCT FROM 'true') OR NOT state_present
  OR s.seo_status IS DISTINCT FROM 'current' OR s.seo_hash IS DISTINCT FROM h THEN RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','prior_restore_unproven','source_complete',false); END IF;
  v_kind:='prior_automated_restore';
 ELSIF NOT state_present OR s.seo_status IN('stale','awaiting_initial') THEN
  v_kind:='partial_state';
 ELSE
  RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','not_extension_candidate','source_complete',false);
 END IF;
 IF NOT p_after_edit AND NOT legacy_editorial_extension_allowed_v1(v_kind,false) THEN
  RETURN jsonb_build_object('episode_id',p_episode,'protected_reason','extension_disabled','source_complete',false);
 END IF;
 v:=jsonb_build_object('episode_id',p_episode,'clean_hash',h,'summary_source',e.ai_summary_source,
   'protected_reason',NULL,'source_complete',true,'extension_kind',v_kind,'prior_restore_digest',proof->>'digest','state_present',state_present,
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

CREATE OR REPLACE FUNCTION public.promo_editorial_review_input_v1(p_episode uuid,p_after_edit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE x jsonb; ctl jsonb; v_kind text;
BEGIN
 IF EXISTS(SELECT 1 FROM legacy_editorial_review_apply_log WHERE episode_id=p_episode)
 OR EXISTS(SELECT 1 FROM legacy_editorial_review_items WHERE episode_id=p_episode
   AND ((NOT EXISTS(SELECT 1 FROM promo_editorial_review_items p WHERE p.episode_id=p_episode) AND (EXISTS(SELECT 1 FROM app_settings WHERE key='legacy_editorial_review_controls' AND value->>'enabled'='true')
    OR EXISTS(SELECT 1 FROM legacy_editorial_review_jobs WHERE status NOT IN('ingested','aborted')))) OR coalesce(primary_usd,0)>0 OR coalesce(second_usd,0)>0 OR fingerprint IS NOT NULL OR status NOT IN('selected','source_needed','stale')))
 OR EXISTS(SELECT 1 FROM ai_enrichment_jobs j WHERE j.target_type='episode' AND j.target_id=p_episode AND j.kind='seo_episode' AND j.status NOT IN('done','failed')) THEN
  RETURN jsonb_build_object('episode_id',p_episode,'source_complete',false,'protected_reason','prior_review_or_pending');
 END IF;
 x:=legacy_editorial_review_input_base_v1(p_episode);
 IF x->>'source_complete'='true' THEN RETURN x||jsonb_build_object('extension_kind','strict_current'); END IF;
 x:=legacy_editorial_review_input_extended_v1(p_episode,true); v_kind:=x->>'extension_kind';
 IF x->>'source_complete' IS DISTINCT FROM 'true' THEN RETURN x; END IF;
 IF NOT p_after_edit THEN
  SELECT value INTO ctl FROM app_settings WHERE key='promo_editorial_review_controls';
  IF (v_kind='prior_automated_restore' AND (ctl->>'allow_prior_automated_restore' IS DISTINCT FROM 'true' OR
      legacy_editorial_prior_restore_proof_v1(p_episode)->>'exact_current' IS DISTINCT FROM 'true'))
    OR (v_kind='partial_state' AND ctl->>'allow_partial_states' IS DISTINCT FROM 'true') THEN
   RETURN jsonb_build_object('episode_id',p_episode,'source_complete',false,'protected_reason','extension_disabled'); END IF;
 END IF;
 RETURN x;
END $$;
REVOKE ALL ON FUNCTION public.promo_editorial_review_input_v1(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_editorial_review_input_v1(uuid,boolean) TO service_role;
