WITH prop AS MATERIALIZED (
SELECT i.target_id eid,i.job_id,i.fingerprint,i.snapshot,i.result,a.value c FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id AND j.status='ingested' CROSS JOIN LATERAL jsonb_array_elements(i.result->'corrections') a WHERE i.lane='episode' AND i.status='proposed' AND a.value->>'field'='topic' AND a.value->>'action'='add'
), eligible AS MATERIALIZED (
SELECT b.*,e.title,e.description,e.podcast_id,e.topics current_topics,person_text_fold_v1(b.c->>'replacement') norm
FROM prop b JOIN episodes e ON e.id=b.eid JOIN podcasts p ON p.id=e.podcast_id AND p.language_decision='accept_hungarian' AND p.rss_status='active'
WHERE b.snapshot->'source'->>'title'=e.title AND nullif(b.c->>'evidence','') IS NOT NULL AND position(person_text_fold_v1(b.c->>'evidence') in person_text_fold_v1(CASE b.c->>'evidence_field' WHEN 'title' THEN e.title ELSE e.description END))>0
AND person_text_fold_v1(b.c->>'replacement') ~ '^[a-z0-9 -]{5,60}$'
AND person_text_fold_v1(e.title) ~ ('(^|[^a-z0-9])'||person_text_fold_v1(b.c->>'replacement')||'($|[^a-z0-9])')
AND b.snapshot->'current'->'topics'=coalesce(to_jsonb(e.topics),'[]'::jsonb)
AND NOT EXISTS(SELECT 1 FROM unnest(coalesce(e.topics,'{}')) a WHERE person_text_fold_v1(a)=person_text_fold_v1(b.c->>'replacement'))
AND NOT EXISTS(SELECT 1 FROM people p WHERE p.normalized_name=person_text_fold_v1(b.c->>'replacement'))
AND NOT EXISTS(SELECT 1 FROM organizations o WHERE o.normalized_name=person_text_fold_v1(b.c->>'replacement'))
), shaped AS MATERIALIZED (
SELECT x.* FROM eligible x JOIN episodes e ON e.id=x.eid
WHERE e.ai_entities_version=5 AND length(norm) BETWEEN 6 AND 55 AND norm~'^[a-z -]+$' AND cardinality(regexp_split_to_array(norm,'\s+')) BETWEEN 1 AND 4
AND (position(' ' in norm)>0 OR length(norm)>=8)
AND norm<>person_text_fold_v1(x.title) AND length(norm)<length(person_text_fold_v1(x.title))
AND person_text_fold_v1(x.c->>'evidence')~('(^|[^a-z0-9])'||norm||'($|[^a-z0-9])')
AND norm !~ '(^| )(podcast|beszelgetes|interju|elozetes|uj adas|uj resz|epizod|hirlevel|hirado|temak|tortenetek|mindennapok|erzesek|gondolatok|kerdesek|valaszok|tapasztalatok|erdekessegek|programajanlo|ajanlo|tartalom|sorozat|magazin|musor|eloadas|unnep|vendeg|vendegunk|kozpont|alapitvany|egyesulet|egyetem|iskola|kft|zrt)( |$)'
AND NOT EXISTS(SELECT 1 FROM v_canonical_topic_aliases a WHERE a.normalized_alias=x.norm)
AND NOT EXISTS(SELECT 1 FROM episode_article_candidates a WHERE a.episode_id=e.id)
AND EXISTS(SELECT 1 FROM episode_cards c WHERE c.episode_id=e.id)
AND NOT EXISTS(SELECT 1 FROM app_settings s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value->'items')='array' THEN s.value->'items' ELSE '[]'::jsonb END) z WHERE s.key LIKE 'rss_wave2_reviewed_entity_direct_%_audit' AND s.value->>'state'='applied_atomic' AND z->>'id'=e.id::text)
), current AS MATERIALIZED(
SELECT s.*,rss_wave2_input_v1('episode',eid) live FROM shaped s
)
SELECT (SELECT count(*) FROM eligible) title_literal,(SELECT count(*) FROM shaped) shape_count,count(*) FILTER(WHERE live->'source'=snapshot->'source' AND live->'context'=snapshot->'context' AND live->'current'=snapshot->'current') full_current,count(DISTINCT eid) FILTER(WHERE live->'source'=snapshot->'source' AND live->'context'=snapshot->'context' AND live->'current'=snapshot->'current') episodes FROM current