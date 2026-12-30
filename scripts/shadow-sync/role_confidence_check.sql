-- Only still-pending, unjudged roles from the last 36h or the latest scanned slice.
-- Compare the original evidence with the last observation. No text or owner IDs leave this audit.
WITH recent AS (
  SELECT (summary->>'role_slot')::int AS slot
  FROM podiverzum_design.runs WHERE run_type='shadow_roles_v5' AND summary ? 'role_slot'
  ORDER BY started_at DESC LIMIT 1
), candidates AS MATERIALIZED (
  SELECT m.* FROM public.person_episode_mentions m
  WHERE m.relevance_status='pending' AND m.ai_judged_at IS NULL
    AND coalesce(nullif(btrim(m.validation_source),''),'unknown')='unknown'
    AND (m.created_at>=now()-interval '36 hours' OR m.id BETWEEN
      (SELECT (lpad(to_hex(slot*8),3,'0')||repeat('0',29))::uuid FROM recent)
      AND (SELECT (lpad(to_hex(slot*8+7),3,'0')||repeat('f',29))::uuid FROM recent))
), inputs AS MATERIALIZED (
  SELECT m.*,d.id AS decision_id,d.detail->'role_confidence' AS baseline_score,
    ev.id AS baseline_id,ev.source_ref AS base_source,ev.confidence AS base_confidence,
    ev.excerpt AS base_excerpt,ev.data AS base_data,
    jsonb_build_object('source_evidence',m.source_evidence,'ai_evidence_phrases',m.ai_evidence_phrases) AS incoming,
    coalesce(to_jsonb(m.role_confidence),'null'::jsonb) AS incoming_score,
    (d.locked IS FALSE AND d.actor='unknown' AND d.policy_version='legacy:person_episode_mentions'
      AND (d.confidence,d.model,d.reason,d.detail-'role_confidence') IS NOT DISTINCT FROM
        (m.final_relevance_score,m.ai_model,m.ai_reason,jsonb_build_object('relevance_status',m.relevance_status,
          'validation_source',m.validation_source,'role_type',m.role_type,'role_reason',m.role_reason,
          'ai_identity_match',m.ai_identity_match,'ai_judged_at',m.ai_judged_at AT TIME ZONE 'UTC'))
      AND (ev.raw_label,ev.captured_at,ev.data->'ai_evidence_phrases') IS NOT DISTINCT FROM
        (m.mention_type,m.created_at,coalesce(to_jsonb(m.ai_evidence_phrases),'null'::jsonb))
      AND NOT EXISTS (SELECT FROM public.person_pair_dispositions p
        WHERE p.episode_id=m.episode_id AND p.person_id=m.person_id)
    ) AS unchanged_decision
  FROM candidates m JOIN podiverzum_design.relations r ON r.id=m.id
    AND r.subject_id=m.episode_id AND r.object_id=m.person_id AND r.scope_key='person_episode_mentions:'||m.mention_type
    AND r.valid_from IS NULL AND r.valid_to IS NULL
  JOIN podiverzum_design.current_decisions d ON d.relation_id=m.id AND d.question='publication' AND d.outcome='pending'
  JOIN podiverzum_design.evidence ev ON ev.id=CASE WHEN d.previous_id IS NULL
    THEN md5('person_episode_mentions:evidence:'||m.id)::uuid
    ELSE md5('person_episode_mentions:evidence:rev:'||d.id)::uuid END
    AND ev.relation_id=m.id AND ev.decision_id=d.id AND ev.item_id=m.podcast_id AND ev.evidence_kind='person_episode_mentions'
), changes AS (
  SELECT x.*,
    (x.base_source,x.base_confidence,x.base_excerpt,x.base_data,x.baseline_score) IS DISTINCT FROM
      (x.source,x.confidence,x.evidence,x.incoming,x.incoming_score) AS changed,
    o.id IS NOT NULL AS has_observation,
    (o.source_ref,o.confidence,o.excerpt,o.data->'snapshot',coalesce(o.data->'role_confidence',x.baseline_score))
      IS NOT DISTINCT FROM (x.source,x.confidence,x.evidence,x.incoming,x.incoming_score) AS matches_observation
  FROM inputs x LEFT JOIN LATERAL (
    SELECT ev.id,ev.source_ref,ev.confidence,ev.excerpt,ev.data FROM podiverzum_design.evidence ev
    WHERE ev.decision_id=x.decision_id AND ev.relation_id=x.id AND ev.item_id=x.podcast_id
      AND ev.evidence_kind IN ('person_episode_mentions:observation','person_episode_mentions:pending_source') AND ev.data->>'base_evidence_id'=x.baseline_id::text
    ORDER BY ev.captured_at DESC,ev.ordinal DESC NULLS LAST,ev.id DESC LIMIT 1
  ) o ON true
)
-- Aggregate only
SELECT CASE WHEN unchanged_decision IS NOT TRUE THEN 'protected_or_other'
            WHEN has_observation AND matches_observation THEN 'already_observed'
            WHEN baseline_score IS DISTINCT FROM incoming_score THEN 'role_confidence'
            WHEN has_observation AND NOT changed THEN 'reverted'
            ELSE 'evidence_only' END AS reason,
  count(*) AS pending,
  count(*) FILTER(WHERE base_source IS DISTINCT FROM source) AS source_changed,
  count(*) FILTER(WHERE base_confidence IS DISTINCT FROM confidence) AS evidence_confidence_changed,
  count(*) FILTER(WHERE baseline_score IS DISTINCT FROM incoming_score) AS role_confidence_changed,
  count(*) FILTER(WHERE base_excerpt IS DISTINCT FROM evidence) AS excerpt_changed,
  count(*) FILTER(WHERE base_data IS DISTINCT FROM incoming) AS payload_changed,
  count(*) FILTER(WHERE NOT has_observation OR NOT matches_observation) AS unobserved
FROM changes WHERE changed OR has_observation GROUP BY 1 ORDER BY 1;
