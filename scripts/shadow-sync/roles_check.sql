-- 36-hour creation/AI judgment window. Use the same eligibility rules as the private import.
WITH recent AS MATERIALIZED (
  SELECT m.* FROM public.person_episode_mentions m
  WHERE m.created_at>=now()-interval '36 hours' OR m.ai_judged_at>=now()-interval '36 hours'
), eligible AS MATERIALIZED (
  SELECT m.* FROM recent m
  JOIN podiverzum_design.episodes ep ON ep.id=m.episode_id AND ep.show_id=m.podcast_id
  JOIN podiverzum_design.people p ON p.id=m.person_id
  JOIN public.episodes e ON e.id=m.episode_id AND e.podcast_id=m.podcast_id
  JOIN public.podcasts sh ON sh.id=m.podcast_id AND sh.language_decision IS DISTINCT FROM 'reject_foreign'
  WHERE NOT EXISTS (SELECT FROM podiverzum_design.exclusions ex WHERE ex.key_kind='rss_url_key'
    AND ex.match_key IN (sh.rss_url_norm,sh.rss_url))
  AND NOT EXISTS (SELECT FROM podiverzum_design.catalog c
    WHERE c.id IN (m.person_id,m.podcast_id,m.episode_id) AND c.retired_at IS NOT NULL)
)
SELECT now() AS ts, count(*) AS eligible,
  count(*) FILTER(WHERE r.id IS NULL) AS missing_roles,
  count(*) FILTER(WHERE d.id IS NULL) AS missing_decisions,
  count(*) FILTER(WHERE ev.id IS NULL) AS missing_evidence,
  count(obs.id) AS observed_mentions,
  count(*) FILTER(WHERE ev.id IS NOT NULL AND (ev.raw_label,ev.source_ref,ev.excerpt,ev.confidence,ev.captured_at,ev.data)
    IS DISTINCT FROM (m.mention_type,m.source,m.evidence,m.confidence,m.created_at,
      jsonb_build_object('source_evidence',m.source_evidence,'ai_evidence_phrases',m.ai_evidence_phrases))) AS changed_baseline_evidence,
  count(*) FILTER(WHERE audit.changed) AS changed_evidence,
  count(*) FILTER(WHERE audit.changed AND audit.recorded IS TRUE) AS captured_unverified,
  count(*) FILTER(WHERE audit.changed AND audit.recorded IS NOT TRUE) AS changed_without_matching_snapshot,
  count(*) FILTER(WHERE d.outcome='accepted' AND (m.relevance_status<>'accepted' OR m.role_type='production_credit'
    OR nullif(btrim(m.validation_source),'') IS NULL OR src.disposition IS DISTINCT FROM 'decided_accepted'
    OR pair.outcome IS DISTINCT FROM 'accepted' OR pair.detail->>'disposition' IS DISTINCT FROM src.disposition)) AS accepted_without_confirmation
FROM eligible m
LEFT JOIN podiverzum_design.relations r ON r.id=m.id AND r.subject_id=m.episode_id AND r.object_id=m.person_id
  AND r.scope_key='person_episode_mentions:'||m.mention_type AND r.role=CASE
    WHEN m.role_type='participant' AND m.mention_type IN ('host','guest','speaker','archival_source','interviewee') THEN m.mention_type
    WHEN m.role_type IN ('participant','mention','subject','production_credit') THEN m.role_type
    WHEN m.mention_type IN ('host','guest','speaker','archival_source','interviewee','subject') THEN m.mention_type
    ELSE 'mention' END
LEFT JOIN podiverzum_design.decisions d ON d.relation_id=r.id AND d.question='publication' AND d.closed_at IS NULL
LEFT JOIN podiverzum_design.evidence ev ON ev.id=CASE WHEN d.previous_id IS NULL THEN md5('person_episode_mentions:evidence:'||m.id)::uuid
       ELSE md5('person_episode_mentions:evidence:rev:'||d.id)::uuid END
    AND ev.relation_id=m.id AND ev.item_id=m.podcast_id AND ev.decision_id=d.id AND ev.evidence_kind='person_episode_mentions'
LEFT JOIN LATERAL (
  SELECT o.id,o.excerpt,o.data FROM podiverzum_design.evidence o
  WHERE d.outcome='pending' AND d.actor='unknown' AND NOT d.locked AND ev.id IS NOT NULL
    AND o.decision_id=d.id AND o.evidence_kind='person_episode_mentions:observation'
    AND o.item_id=m.podcast_id AND o.relation_id=m.id AND o.data->>'base_evidence_id'=ev.id::text
  ORDER BY o.ordinal DESC NULLS LAST,o.id DESC LIMIT 1
) obs ON true
LEFT JOIN public.person_pair_dispositions src ON src.person_id=m.person_id AND src.episode_id=m.episode_id
LEFT JOIN podiverzum_design.relations pr ON pr.subject_id=m.episode_id AND pr.object_id=m.person_id
   AND pr.role='*' AND pr.scope_key='global' AND pr.valid_from IS NULL AND pr.valid_to IS NULL
LEFT JOIN podiverzum_design.decisions pair ON pair.relation_id=pr.id AND pair.question='publication' AND pair.closed_at IS NULL
-- Keep the original drift and confirmation tests. A stored observation is not a role decision.
LEFT JOIN podiverzum_design.evidence snap ON snap.id=md5('person_episode_mentions:pending_source:'||d.id||':'||ev.id)::uuid
  AND snap.evidence_kind='person_episode_mentions:pending_source' AND snap.item_id=m.podcast_id
  AND snap.relation_id=m.id AND snap.decision_id=d.id AND snap.data->>'base_evidence_id'=ev.id::text
CROSS JOIN LATERAL (
  SELECT ev.id IS NOT NULL AND (ev.raw_label,ev.source_ref,
      CASE WHEN obs.id IS NULL THEN ev.excerpt ELSE obs.excerpt END,ev.confidence,ev.captured_at,
      CASE WHEN obs.id IS NULL THEN ev.data ELSE obs.data->'snapshot' END)
    IS DISTINCT FROM (m.mention_type,m.source,m.evidence,m.confidence,m.created_at,
      jsonb_build_object('source_evidence',m.source_evidence,'ai_evidence_phrases',m.ai_evidence_phrases)) AS changed,
    snap.id IS NOT NULL AND obs.id IS NULL AND src.person_id IS NULL AND pr.id IS NULL
      AND d.outcome='pending' AND d.actor='unknown' AND NOT d.locked
      AND m.relevance_status='pending' AND m.ai_judged_at IS NULL
      AND coalesce(nullif(btrim(m.validation_source),''),'unknown')='unknown'
      AND snap.data->'unverified'='true'::jsonb AND snap.data->'source_updated_at'='null'::jsonb
      AND (snap.raw_label,snap.source_ref,snap.excerpt,snap.confidence,snap.data->'source_created_at',
        snap.data->'snapshot',snap.data->'role_confidence') IS NOT DISTINCT FROM
        (m.mention_type,m.source,m.evidence,m.confidence,to_jsonb(m.created_at AT TIME ZONE 'UTC'),
        jsonb_build_object('source_evidence',m.source_evidence,'ai_evidence_phrases',m.ai_evidence_phrases),
        coalesce(to_jsonb(m.role_confidence),'null'::jsonb)) AS recorded
) audit;
