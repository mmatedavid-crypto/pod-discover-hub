-- Read-only systematic triage, not automatic apply. Stable proposal identity:
-- job_id + custom_id + ordinality + original fingerprint/result_sha. Page held/ready
-- cohorts separately; second-stage exact current publisher proof and review required.
WITH prior AS MATERIALIZED (
 SELECT DISTINCT x->>'id' eid FROM app_settings s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value->'items')='array' THEN s.value->'items' ELSE '[]'::jsonb END) x
 WHERE s.key LIKE 'rss_wave2_reviewed_entity_direct_%_audit' AND s.value->>'state'='applied_atomic'
), p AS MATERIALIZED(
 SELECT i.job_id,i.custom_id,i.target_id eid,i.fingerprint,i.snapshot,a.ordinality ord,a.value c,
 a.value->>'field' lane,a.value->>'action' action,person_text_fold_v1(a.value->>'replacement') norm,person_text_fold_v1(a.value->>'evidence') quote,
 e.podcast_id,e.title,e.description,e.people,e.companies,e.topics,e.ai_entities_version,e.is_prefetch_placeholder,po.language_decision,po.rss_status,pr.eid IS NOT NULL prior_audit
 FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id AND j.status='ingested'
 JOIN episodes e ON e.id=i.target_id JOIN podcasts po ON po.id=e.podcast_id
 LEFT JOIN prior pr ON pr.eid=e.id::text
 CROSS JOIN LATERAL jsonb_array_elements(i.result->'corrections') WITH ORDINALITY a(value,ordinality)
 WHERE i.lane='episode' AND i.status='proposed' AND a.value->>'field' IN('person','organization','topic')
), pn AS MATERIALIZED(
 SELECT normalized_name,count(*) n,min(id::text)::uuid id FROM people WHERE coalesce(identity_status,'')<>'merged_into' GROUP BY 1
), onm AS MATERIALIZED(
 SELECT normalized_name,count(*) n,min(id::text)::uuid id FROM organizations WHERE ai_duplicate_of_organization_id IS NULL GROUP BY 1
), ta AS MATERIALIZED(
 SELECT normalized_alias,count(distinct topic_id) n,min(topic_id::text)::uuid id FROM v_canonical_topic_aliases GROUP BY 1
), joined AS MATERIALIZED(
 SELECT p.*, pe.id pid,pe.name pname,pe.is_public ppublic,pe.identity_status,pe.identity_ambiguous,pe.duplicate_candidate,pe.needs_human_review_identity,pn.n person_matches,
 o.id oid,o.name oname,o.org_type,o.is_public opublic,o.is_indexable oindexable,o.is_podcast_internal,o.quality_hold_at,o.wikipedia_match_status,onm.n org_matches,
 t.id tid,t.is_public tpublic,t.slug,ta.n topic_matches,
 m.relevance_status person_relation,om.id org_relation,tm.topic_id canonical_map,tr.status canonical_review,
 EXISTS(SELECT 1 FROM unnest(coalesce(p.topics,'{}')) val WHERE person_text_fold_v1(val)=p.norm) raw_topic_present
 FROM p
 LEFT JOIN pn ON p.lane='person' AND pn.normalized_name=p.norm
 LEFT JOIN people pe ON pe.id=pn.id
 LEFT JOIN LATERAL(SELECT x.relevance_status FROM person_episode_mentions x WHERE x.person_id=pe.id AND x.episode_id=p.eid ORDER BY (x.relevance_status='accepted') DESC LIMIT 1)m ON true
 LEFT JOIN onm ON p.lane='organization' AND onm.normalized_name=p.norm
 LEFT JOIN organizations o ON o.id=onm.id
 LEFT JOIN episode_organization_map om ON om.organization_id=o.id AND om.episode_id=p.eid
 LEFT JOIN ta ON p.lane='topic' AND ta.normalized_alias=p.norm
 LEFT JOIN topics t ON t.id=ta.id
 LEFT JOIN episode_topic_map tm ON tm.topic_id=t.id AND tm.episode_id=p.eid
 LEFT JOIN episode_topic_relevance_reviews tr ON tr.topic_id=t.id AND tr.episode_id=p.eid
), triage AS(
 SELECT j.*, CASE
 WHEN action<>'add' THEN 'replacement_removal_role_review'
 WHEN language_decision<>'accept_hungarian' OR rss_status<>'active' OR is_prefetch_placeholder IS DISTINCT FROM false THEN 'source_language_or_admission_hold'
 WHEN snapshot->'source'->>'title' IS DISTINCT FROM title OR quote='' OR position(quote in person_text_fold_v1(CASE c->>'evidence_field' WHEN 'title' THEN title ELSE description END))=0 THEN 'source_quote_refresh_or_recover'
 WHEN prior_audit THEN 'prior_episode_audit_chain_review'
 WHEN lane='person' AND person_matches=1 AND person_relation='accepted' THEN 'already_canonical_person_relation'
 WHEN lane='person' AND (coalesce(person_matches,0)<>1 OR NOT coalesce(ppublic,false) OR coalesce(identity_ambiguous,false) OR coalesce(duplicate_candidate,false) OR coalesce(needs_human_review_identity,false) OR coalesce(identity_status,'normal') NOT IN('normal','confirmed','context_resolved')) THEN 'person_identity_unresolved'
 WHEN lane='person' AND person_relation IN('rejected','resolved_show_host','resolved_production_credit','resolved_feed_credit_not_episode') THEN 'person_prior_decision_hold'
 WHEN lane='person' AND quote~'^vendeg(unk|eink|ek|em)?[ :,-]+' AND position(norm in quote)>0 THEN 'person_explicit_guest_to_identity_anchor_review'
 WHEN lane='person' THEN 'person_role_context_review'
 WHEN lane='organization' AND org_matches=1 AND org_relation IS NOT NULL THEN 'already_canonical_org_relation'
 WHEN lane='organization' AND (coalesce(org_matches,0)<>1 OR NOT coalesce(opublic,false) OR NOT coalesce(oindexable,false) OR coalesce(is_podcast_internal,false) OR quality_hold_at IS NOT NULL) THEN 'org_identity_unresolved'
 WHEN lane='organization' AND wikipedia_match_status='verified' AND length(norm)>=5 AND position(norm in quote)>0 THEN 'org_exact_authority_to_context_review'
 WHEN lane='organization' THEN 'org_identity_context_review'
 WHEN lane='topic' AND canonical_review='rejected' THEN 'topic_prior_rejected_hold'
 WHEN lane='topic' AND raw_topic_present AND (canonical_map IS NOT NULL OR coalesce(topic_matches,0)=0) THEN 'already_topic_projection'
 WHEN lane='topic' AND topic_matches=1 AND tpublic AND canonical_map IS NOT NULL THEN 'topic_existing_map_to_raw_tag_review'
 WHEN lane='topic' AND topic_matches=1 AND tpublic AND canonical_review IS NULL THEN 'topic_new_canonical_map_to_source_review'
 WHEN lane='topic' AND coalesce(topic_matches,0)=0 AND length(norm)>=5 AND norm~'^[a-z0-9 -]{5,60}$' AND person_text_fold_v1(title)~('(^|[^a-z0-9])'||norm||'($|[^a-z0-9])') THEN 'topic_raw_title_tag_review'
 ELSE 'topic_alias_relevance_review' END queue_state
 FROM joined j
)
SELECT lane,queue_state,count(*) proposals,count(DISTINCT eid) episodes FROM triage GROUP BY lane,queue_state ORDER BY lane,queue_state