-- READ ONLY. Change lane ('person' | 'topic'), cursor and page_size. Use first call with zero UUID.
-- This exports candidate identities and exact old-field snapshots only, NOT source text.
-- Group person candidates by episode, to avoid paying multiple times for the same source.
-- At actual review preparation, fetch raw episode title/RSS and verified source state using the
-- existing managed backend. Compare expected_old to current values; don't commit these rows.
WITH settings AS (
  SELECT 'person'::text lane, '00000000-0000-0000-0000-000000000000'::uuid cursor, 100::int page_size
),
person_page AS MATERIALIZED (
  SELECT m.episode_id
  FROM person_episode_mentions m JOIN people p ON p.id=m.person_id CROSS JOIN settings s
  WHERE s.lane='person' AND m.episode_id>s.cursor AND p.is_public IS TRUE
    AND m.relevance_status='accepted' AND m.source='ai_summary'
    AND m.validation_source IN ('ai','person_openai_batch_v1','person_openai_escalation_v1')
  GROUP BY m.episode_id ORDER BY m.episode_id
  LIMIT (SELECT least(200,greatest(1,page_size)) FROM settings)
),
health_id AS (SELECT id FROM topics WHERE slug='egeszseg' AND is_public IS TRUE),
topic_candidates AS MATERIALIZED (
  SELECT m.episode_id FROM episode_topic_map m
  JOIN health_id t ON t.id=m.topic_id JOIN episodes e ON e.id=m.episode_id CROSS JOIN settings s
  WHERE s.lane='topic' AND m.episode_id>s.cursor AND e.topics @> ARRAY['gyógyulás']::text[]
    AND m.source IN ('title_match','ai_topic','keyword_seed_2026_08','episode-rich-v1')
  UNION
  SELECT e.id FROM episodes e CROSS JOIN settings s
  WHERE s.lane='topic' AND e.id>s.cursor AND e.topics @> ARRAY['választások 2024']::text[]
    AND extract(year from e.published_at)>2024 AND position('2024' IN concat_ws(' ',e.title,e.description))=0
),
topic_page AS MATERIALIZED (
  SELECT episode_id FROM topic_candidates ORDER BY episode_id LIMIT (SELECT least(200,greatest(1,page_size)) FROM settings)
),
candidates AS (
 SELECT m.episode_id, jsonb_build_object(
   'id',m.id,'kind','person','name',p.name,'role',m.role_type,
   -- Protection means no model review of risky identity/manual decisions. It does NOT imply
   -- other accepted rows may be auto-overwritten (they cannot).
   'protected', coalesce(p.manually_seeded,false) OR coalesce(p.manual_approved,false)
      OR coalesce(p.identity_ambiguous,false) OR coalesce(p.needs_human_review_identity,false)
      OR coalesce(p.ai_review_status,'') IN ('needs_human_review','duplicate_candidate'),
   'expected_old',jsonb_build_object('person_id',m.person_id,'episode_id',m.episode_id,'role_type',m.role_type,
     'mention_type',m.mention_type,'source',m.source,'validation_source',m.validation_source,'relevance_status',m.relevance_status,
     'confidence',m.confidence,'ai_judged_at',m.ai_judged_at,'ai_evidence_phrases',m.ai_evidence_phrases,
     'source_evidence',m.source_evidence,'person_updated_at',p.updated_at)
 ) proposal
 FROM person_page x JOIN person_episode_mentions m ON m.episode_id=x.episode_id JOIN people p ON p.id=m.person_id
 WHERE p.is_public IS TRUE AND m.relevance_status='accepted' AND m.source='ai_summary'
   AND m.validation_source IN ('ai','person_openai_batch_v1','person_openai_escalation_v1')
 UNION ALL
 SELECT m.episode_id, jsonb_build_object(
   'id','topic:'||m.topic_id::text,'kind','topic','name','Egészség','role','unknown',
   'protected', EXISTS(SELECT 1 FROM episode_topic_relevance_reviews r WHERE r.episode_id=m.episode_id AND r.topic_id=m.topic_id
      AND (r.status='rejected' OR coalesce(r.reviewed_by,'') NOT IN ('ai','rule'))),
   'expected_old',jsonb_build_object('episode_id',m.episode_id,'topic_id',m.topic_id,'source',m.source,'confidence',m.confidence,'created_at',m.created_at)
 )
 FROM topic_page x JOIN episode_topic_map m ON m.episode_id=x.episode_id
 JOIN episodes e ON e.id=m.episode_id WHERE e.topics @> ARRAY['gyógyulás']::text[]
   AND m.topic_id IN (SELECT id FROM health_id) AND m.source IN ('title_match','ai_topic','keyword_seed_2026_08','episode-rich-v1')
 UNION ALL
 SELECT e.id, jsonb_build_object(
   'id','raw-topic:'||e.id::text, 'kind','topic','name','választások 2024','role','unknown',
   'protected', true, -- no public-safe raw array per-label CAS; manual/source review only
   'expected_old',jsonb_build_object('episode_id',e.id,'topics',e.topics,'published_at',e.published_at)
 )
 FROM topic_page x JOIN episodes e ON e.id=x.episode_id
 WHERE e.topics @> ARRAY['választások 2024']::text[] AND extract(year from e.published_at)>2024
   AND position('2024' IN concat_ws(' ',e.title,e.description))=0
)
-- Raw publisher title/RSS only; use no derived summaries, no unverified clean state.
-- Pager retains all candidate rows; client splits groups >8 without losing candidates.
SELECT e.id AS episode_id,e.title,e.description AS rss_description,
 jsonb_agg(jsonb_set(c.proposal,'{expected_old,db_guard}',jsonb_build_object(
 'mention_hash',md5(to_jsonb(m)::text),'person_hash',md5(to_jsonb(p)::text),
 'source_hash',md5(jsonb_build_object('title',e.title,'description',e.description)::text),
 'disposition_hash',(SELECT md5(to_jsonb(d)::text) FROM person_pair_dispositions d WHERE d.person_id=m.person_id AND d.episode_id=m.episode_id),
 'pair_hash',(SELECT md5(jsonb_agg(to_jsonb(x) ORDER BY x.id)::text) FROM person_episode_mentions x WHERE x.person_id=m.person_id AND x.episode_id=m.episode_id)
 ),true) ORDER BY c.proposal->>'id') AS candidates
FROM candidates c JOIN episodes e ON e.id=c.episode_id
JOIN person_episode_mentions m ON m.id=(CASE WHEN c.proposal->>'kind'='person' THEN c.proposal->>'id' END)::uuid
JOIN people p ON p.id=m.person_id
WHERE c.proposal->>'kind'='person'
GROUP BY e.id,e.title,e.description ORDER BY e.id;
