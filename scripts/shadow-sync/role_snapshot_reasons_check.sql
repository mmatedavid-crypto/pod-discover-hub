-- Fixed labels for pending source changes. The scheduled job counts review events separately.
-- Bound input to 5001 pending rows. Treat missing slot, truncation or timeout as inconclusive.
-- Only still-pending, unjudged roles from the last 36h or the latest scanned slice.
-- Compare the original evidence with the last observation. No text or owner IDs leave this audit.
WITH recent AS (
  SELECT (summary->>'role_slot')::int AS slot
  FROM podiverzum_design.runs WHERE run_type='shadow_roles_v5' AND summary ? 'role_slot'
    AND coalesce(summary->>'trigger','cron')='cron'
  ORDER BY started_at DESC LIMIT 1
), candidates AS MATERIALIZED (
  SELECT m.* FROM public.person_episode_mentions m
  WHERE m.relevance_status='pending' AND m.ai_judged_at IS NULL
    AND coalesce(nullif(btrim(m.validation_source),''),'unknown')='unknown'
    AND (m.created_at>=now()-interval '36 hours' OR m.id BETWEEN
      (SELECT (lpad(to_hex(slot*8),3,'0')||repeat('0',29))::uuid FROM recent)
      AND (SELECT (lpad(to_hex(slot*8+7),3,'0')||repeat('f',29))::uuid FROM recent))
  LIMIT 5001
), inputs AS MATERIALIZED (
  SELECT m.*,d.id AS decision_id,d.locked AS protected,d.actor AS prior_actor,d.policy_version prior_policy,
    (d.confidence,d.model,d.reason,d.detail-'role_confidence') IS DISTINCT FROM
      (m.final_relevance_score,m.ai_model,m.ai_reason,jsonb_build_object('relevance_status',m.relevance_status,
        'validation_source',m.validation_source,'role_type',m.role_type,'role_reason',m.role_reason,
        'ai_identity_match',m.ai_identity_match,'ai_judged_at',m.ai_judged_at AT TIME ZONE 'UTC')) AS decision_drift,
    (ev.raw_label,ev.captured_at,ev.data->'ai_evidence_phrases') IS DISTINCT FROM
      (m.mention_type,m.created_at,coalesce(to_jsonb(m.ai_evidence_phrases),'null'::jsonb)) AS evidence_key_drift,
    EXISTS (SELECT FROM public.person_pair_dispositions p
      WHERE p.episode_id=m.episode_id AND p.person_id=m.person_id) AS pair_decided,
    d.detail->'role_confidence' AS baseline_score,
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
), report AS MATERIALIZED (
  SELECT x.*,
    ARRAY_REMOVE(ARRAY[
      CASE WHEN x.protected IS NOT FALSE THEN 'locked' END,
      CASE WHEN x.prior_actor IS DISTINCT FROM 'unknown' THEN 'actor_protected' END,
      CASE WHEN x.prior_policy IS DISTINCT FROM 'legacy:person_episode_mentions' THEN 'policy_protected' END,
      CASE WHEN x.decision_drift THEN 'decision_fields_changed' END,
      CASE WHEN x.evidence_key_drift THEN 'evidence_key_changed' END,
      CASE WHEN x.pair_decided THEN 'existing_public_pair' END,
      CASE WHEN x.has_observation THEN 'later_change_or_reversion' END,
      CASE WHEN x.base_source IS DISTINCT FROM 'ai_summary' THEN 'different_baseline_source' END,
      CASE WHEN x.source IS DISTINCT FROM 'entity_backfill_v5' THEN 'different_incoming_source' END,
      CASE WHEN (x.created_at<=now()) IS NOT TRUE THEN 'source_time_invalid' END,
      CASE WHEN (x.confidence BETWEEN 0 AND 1) IS NOT TRUE THEN 'evidence_confidence_invalid' END,
      CASE WHEN (x.role_confidence BETWEEN 0 AND 1) IS NOT TRUE THEN 'role_confidence_invalid' END,
      CASE WHEN x.baseline_score IS NOT DISTINCT FROM x.incoming_score THEN 'role_confidence_unchanged' END,
      CASE WHEN (x.role_type IN ('mention','participant')) IS NOT TRUE THEN 'role_type_outside_scope' END,
      CASE WHEN NOT EXISTS (SELECT FROM public.episodes ep WHERE ep.id=x.episode_id AND ep.podcast_id=x.podcast_id)
        THEN 'source_episode_mismatch' END,
      CASE WHEN sh.language_decision IS DISTINCT FROM 'accept_hungarian' THEN 'show_not_accepted' END,
      CASE WHEN NOT EXISTS (SELECT FROM podiverzum_design.episodes de WHERE de.id=x.episode_id AND de.show_id=x.podcast_id)
        THEN 'shadow_episode_mismatch' END,
      CASE WHEN NOT EXISTS (SELECT FROM podiverzum_design.people pe WHERE pe.id=x.person_id)
        THEN 'shadow_person_missing' END,
      CASE WHEN EXISTS (SELECT FROM podiverzum_design.approved_roles a WHERE a.relation_id=x.id)
        THEN 'already_approved' END,
      CASE WHEN EXISTS (SELECT FROM podiverzum_design.relations pair WHERE pair.subject_id=x.episode_id
        AND pair.object_id=x.person_id AND pair.role='*' AND pair.scope_key='global' AND pair.valid_to IS NULL)
        THEN 'existing_shadow_pair' END,
      CASE WHEN EXISTS (SELECT FROM podiverzum_design.exclusions ex WHERE ex.key_kind='rss_url_key'
        AND ex.match_key IN (sh.rss_url_norm,sh.rss_url)) THEN 'show_excluded' END,
      CASE WHEN EXISTS (SELECT FROM podiverzum_design.catalog c
        WHERE c.id IN (x.episode_id,x.podcast_id,x.person_id) AND c.retired_at IS NOT NULL)
        THEN 'retired' END,
      CASE WHEN NOT x.has_observation AND EXISTS (SELECT FROM podiverzum_design.evidence e
        WHERE e.decision_id=x.decision_id AND e.evidence_kind IN
          ('person_episode_mentions:observation','person_episode_mentions:pending_source'))
        THEN 'other_observation_exists' END,
      CASE WHEN EXISTS (SELECT FROM podiverzum_design.evidence e
        WHERE e.id=md5('person_episode_mentions:pending_source:'||x.decision_id||':'||x.baseline_id)::uuid)
        THEN 'snapshot_key_in_use' END,
      CASE WHEN jsonb_build_array(x.mention_type,x.evidence,x.incoming)::text ~* '(://[^/?#[:space:]]+@|[?&#](access_token|api[_-]?key|auth|authorization|bearer|credential|key|pass(word)?|secret|sig(nature)?|token|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))=)'
        OR jsonb_build_array(x.mention_type,x.evidence,x.incoming)::text ~* '(bearer[[:space:]]|sk-[[:alnum:]_-]{12}|eyJ[[:alnum:]_-]+[.]|"(authorization|password|api[_-]?key|secret|access_token|cookie|session_id)"[[:space:]]*:)'
        THEN 'sensitive_source' END
    ],NULL) AS blockers
  FROM changes x LEFT JOIN public.podcasts sh ON sh.id=x.podcast_id
  WHERE (x.changed OR x.has_observation) AND (x.unchanged_decision IS NOT TRUE
    OR NOT x.has_observation OR x.matches_observation IS NOT TRUE)
), grouped AS (
  SELECT blockers,count(*) AS records FROM report GROUP BY blockers
)
SELECT (SELECT count(*) FROM recent WHERE slot BETWEEN 0 AND 511)=1 AS has_slot,
  (SELECT count(*) FROM candidates)>5000 AS truncated,
  (SELECT count(*) FROM report) AS outstanding,
  (SELECT count(*) FROM report WHERE cardinality(blockers)=0) AS eligible_now,
  coalesce((SELECT jsonb_agg(jsonb_build_object('reasons',blockers,'records',records)
    ORDER BY blockers) FROM grouped),'[]'::jsonb) AS by_cause;
