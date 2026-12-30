WITH prop AS MATERIALIZED(
SELECT i.target_id eid,i.job_id,i.fingerprint,i.snapshot,i.result,a.value c FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id AND j.status='ingested' CROSS JOIN LATERAL jsonb_array_elements(i.result->'corrections') a WHERE i.lane='episode' AND i.status='proposed' AND a.value->>'field'='organization' AND a.value->>'action'='add'
), matches AS MATERIALIZED(
SELECT b.*,o.id oid,o.name,o.org_type,o.wikipedia_match_status,o.manually_seeded,e.title,e.description,e.podcast_id,e.companies
FROM prop b JOIN organizations o ON o.normalized_name=person_text_fold_v1(b.c->>'replacement') JOIN episodes e ON e.id=b.eid JOIN podcasts p ON p.id=e.podcast_id AND p.language_decision='accept_hungarian' AND p.rss_status='active'
WHERE o.is_public AND o.is_indexable AND o.ai_duplicate_of_organization_id IS NULL AND NOT o.is_podcast_internal AND o.quality_hold_at IS NULL AND coalesce(o.ai_recommended_action,'') NOT IN ('hide','reject','merge') AND coalesce(o.ai_review_status,'') NOT IN ('needs_human_review','duplicate_candidate')
AND NOT EXISTS(SELECT 1 FROM organizations z WHERE z.normalized_name=o.normalized_name AND z.id<>o.id AND z.ai_duplicate_of_organization_id IS NULL)
AND e.title=b.snapshot->'source'->>'title' AND nullif(b.c->>'evidence','') IS NOT NULL
AND NOT EXISTS(SELECT 1 FROM episode_organization_map m WHERE m.episode_id=e.id AND m.organization_id=o.id)
), exact AS MATERIALIZED(
SELECT b.*,public.person_text_fold_v1(b.name) norm,public.person_text_fold_v1(b.c->>'evidence') fq FROM matches b WHERE wikipedia_match_status='verified' AND org_type IN('university','institution','research','company','sport_team','ngo','sport_league') AND person_text_fold_v1(name)~'^[a-z0-9 -]{7,100}$'
AND person_text_fold_v1(c->>'evidence')~('(^|[^a-z0-9])'||person_text_fold_v1(name)||'($|[^a-z0-9])')
AND position(person_text_fold_v1(c->>'evidence') in person_text_fold_v1(CASE c->>'evidence_field' WHEN 'title' THEN title ELSE description END))>0
AND person_text_fold_v1(c->>'evidence')!~'(tamogato|szponzor|sponsor|hirdetes|reklam|partnerunk|kupon|kedvezmenykod|iratkozz|kovess|honlapunk|weboldalunk|kapcsolatfelvetel)'
AND length(person_text_fold_v1(c->>'evidence'))>=20
AND NOT EXISTS(SELECT 1 FROM app_settings s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value->'items')='array' THEN s.value->'items' ELSE '[]'::jsonb END) x WHERE s.key LIKE 'rss_wave2_reviewed_entity_direct_%_audit' AND s.value->>'state'='applied_atomic' AND x->>'id'=b.eid::text)
), shaped AS MATERIALIZED(
SELECT x.*,e.organizations,e.entity_extraction_evidence,e.ai_entities_version FROM exact x JOIN episodes e ON e.id=x.eid
WHERE e.ai_entities_version=5 AND jsonb_typeof(e.organizations)='array' AND e.entity_extraction_evidence->'organizations'=e.organizations
AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(e.organizations) z WHERE person_text_fold_v1(z->>'name')=x.norm)
AND NOT EXISTS(SELECT 1 FROM unnest(coalesce(e.companies,'{}')) z WHERE person_text_fold_v1(z)=x.norm)
AND NOT EXISTS(SELECT 1 FROM episode_article_candidates a WHERE a.episode_id=e.id)
AND EXISTS(SELECT 1 FROM episode_cards c WHERE c.episode_id=e.id)
AND (SELECT count(*) FROM (SELECT 1 FROM episodes y WHERE y.podcast_id=e.podcast_id AND y.id<>e.id AND position(x.fq in person_text_fold_v1(CASE x.c->>'evidence_field' WHEN 'title' THEN y.title ELSE y.description END))>0 LIMIT 3) repeated)<=1
), current AS MATERIALIZED(
SELECT s.*,rss_wave2_input_v1('episode',eid) live FROM shaped s
)
 , ranked AS (
SELECT c.*,row_number() over(partition by c.eid ORDER BY o.gated_episode_count DESC,c.norm) rn,o.gated_episode_count,e.published_at FROM current c JOIN organizations o ON o.id=c.oid JOIN episodes e ON e.id=c.eid
WHERE c.live->'source'=c.snapshot->'source' AND c.live->'context'=c.snapshot->'context' AND c.live->'current'=c.snapshot->'current'
AND NOT EXISTS(SELECT 1 FROM episode_derivation_state d JOIN episode_clean_text ct ON ct.episode_id=d.episode_id WHERE d.episode_id=e.id AND (coalesce(d.entity_status,'') NOT IN ('','awaiting_initial','current','not_applicable','blocked') OR coalesce(d.topic_status,'') NOT IN ('','awaiting_initial','current','not_applicable','blocked') OR (d.entity_status='current' AND d.entity_hash IS DISTINCT FROM clean_text_content_hash(ct.cleaned_text)) OR (d.topic_status='current' AND d.topic_hash IS DISTINCT FROM clean_text_content_hash(ct.cleaned_text))))
)
SELECT 'organization' lane,r.eid id,r.podcast_id,r.oid target,r.name label,r.org_type, r.c->>'evidence' quote,r.c->>'evidence_field' field,r.fingerprint,encode(sha256(convert_to(r.result::text,'UTF8')),'hex') result_sha,r.job_id,clean_text_content_hash(ct.cleaned_text) clean_hash,md5((to_jsonb(e)-ARRAY['updated_at','search_text','search_tsv','ai_summary','seo_title','seo_description','ai_enriched_at'])::text) protected_hash,r.title FROM ranked r JOIN episodes e ON e.id=r.eid JOIN episode_clean_text ct ON ct.episode_id=e.id WHERE rn=1 ORDER BY r.gated_episode_count DESC,r.published_at DESC NULLS LAST,r.eid LIMIT 100