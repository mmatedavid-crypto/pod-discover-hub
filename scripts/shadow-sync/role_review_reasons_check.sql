-- Re-evaluate the latest scheduled slice with current evidence. Earlier states are
-- not recoverable from counters. A pair mismatch and a later check can both count.
-- Treat ambiguous receipts, caps, truncation or changed population as inconclusive.
WITH history AS MATERIALIZED (
  SELECT jobid,runid,start_time,end_time,status FROM cron.job_run_details ORDER BY runid DESC LIMIT 3000
), dispatch AS (
  SELECT h.* FROM history h JOIN cron.job j ON j.jobid=h.jobid
  WHERE j.jobname='podiverzum-shadow-roles-v5' AND j.username=current_user AND j.database=current_database()
  ORDER BY h.runid DESC LIMIT 1
), receipts AS MATERIALIZED (
  SELECT r.started_at,(r.summary->>'role_review')::int AS reviews,
    (r.summary->>'role_slot')::int AS slot,(r.summary->>'role_seen')::int AS seen,
    (r.summary->>'role_at_limit')::boolean AS capped
  FROM dispatch h JOIN podiverzum_design.runs r ON r.run_type='shadow_roles_v5' AND r.started_at>=h.start_time
    AND r.finished_at BETWEEN r.started_at AND h.end_time AND coalesce(r.summary->>'trigger','cron')='cron'
  WHERE h.status='succeeded' AND r.summary ? 'role_slot'
  LIMIT 2
), receipt AS (
  SELECT * FROM receipts WHERE (SELECT count(*) FROM receipts)=1 AND slot BETWEEN 0 AND 511
), src AS MATERIALIZED (
  SELECT m.* FROM receipt r CROSS JOIN LATERAL (
    SELECT m.* FROM public.person_episode_mentions m
    WHERE m.created_at<=r.started_at AND (m.ai_judged_at IS NULL OR m.ai_judged_at<=r.started_at)
      AND (m.created_at>=r.started_at-interval '36 hours' OR m.ai_judged_at>=r.started_at-interval '36 hours'
        OR m.id BETWEEN (lpad(to_hex(r.slot*8),3,'0')||repeat('0',29))::uuid
          AND (lpad(to_hex(r.slot*8+7),3,'0')||repeat('f',29))::uuid)
    LIMIT 5001
  ) m
), eligible AS MATERIALIZED (
  SELECT m.*,
    CASE WHEN m.role_type='participant' AND m.mention_type IN ('host','guest','speaker','archival_source','interviewee') THEN m.mention_type
      WHEN m.role_type IN ('participant','mention','subject','production_credit') THEN m.role_type
      WHEN m.mention_type IN ('host','guest','speaker','archival_source','interviewee','subject') THEN m.mention_type
      ELSE 'mention' END AS role_new,
    coalesce(nullif(btrim(m.validation_source),''),'unknown') AS actor_new,
    jsonb_build_object('relevance_status',m.relevance_status,'validation_source',m.validation_source,
      'role_type',m.role_type,'role_confidence',m.role_confidence,'role_reason',m.role_reason,
      'ai_identity_match',m.ai_identity_match,'ai_judged_at',m.ai_judged_at AT TIME ZONE 'UTC') AS detail_new,
    jsonb_build_object('source_evidence',m.source_evidence,'ai_evidence_phrases',m.ai_evidence_phrases) AS evidence_new
  FROM src m JOIN podiverzum_design.episodes ep ON ep.id=m.episode_id AND ep.show_id=m.podcast_id
  JOIN podiverzum_design.people p ON p.id=m.person_id
  JOIN public.episodes e ON e.id=m.episode_id AND e.podcast_id=m.podcast_id
  JOIN public.podcasts sh ON sh.id=m.podcast_id AND sh.language_decision IS DISTINCT FROM 'reject_foreign'
  WHERE NOT EXISTS (SELECT FROM podiverzum_design.exclusions ex
    WHERE ex.key_kind='rss_url_key' AND ex.match_key IN (sh.rss_url_norm, sh.rss_url))
    AND NOT EXISTS (SELECT FROM podiverzum_design.catalog c
      WHERE c.id IN (m.person_id,m.podcast_id,m.episode_id) AND c.retired_at IS NOT NULL)
), linked AS MATERIALIZED (
  SELECT x.*,
    r.id IS NULL AS missing_relation,
    r.id IS NOT NULL AND ((r.subject_id,r.object_id,r.role,r.scope_key) IS DISTINCT FROM
      (x.episode_id,x.person_id,x.role_new,'person_episode_mentions:'||x.mention_type)
      OR r.valid_from IS NOT NULL OR r.valid_to IS NOT NULL) AS role_conflict,
    r.role IS DISTINCT FROM x.role_new AS role_kind_changed,
    d.id AS decision_id,d.outcome,d.locked,d.actor,d.policy_version,d.confidence AS old_confidence,
    d.reason,d.model,d.detail,d.made_at,
    coalesce(d.id,md5('person_episode_mentions:publication:'||x.id)::uuid) AS did,
    CASE WHEN d.previous_id IS NULL THEN md5('person_episode_mentions:evidence:'||x.id)::uuid
         ELSE md5('person_episode_mentions:evidence:rev:'||d.id)::uuid END AS eid,
    x.actor_new ~* '^(manual|human)($|[_:])' AS locked_new,
    CASE WHEN x.relevance_status='accepted' AND (x.actor_new='unknown' OR a.disposition IS NULL) THEN 'needs_review'
         WHEN x.relevance_status='accepted' AND x.role_type='production_credit' THEN 'blocked'
         ELSE x.relevance_status END AS original_outcome,
    a.disposition,v.outcome AS shadow_outcome,v.detail->>'disposition' AS shadow_disposition,
    jsonb_build_array(x.mention_type,x.source,x.evidence,x.confidence,x.evidence_new,
      x.ai_reason,x.ai_model,x.actor_new,x.detail_new)::text AS payload
  FROM eligible x LEFT JOIN podiverzum_design.relations r ON r.id=x.id
  LEFT JOIN podiverzum_design.decisions d ON d.relation_id=x.id AND d.question='publication' AND d.closed_at IS NULL
  LEFT JOIN public.person_pair_dispositions a ON a.person_id=x.person_id AND a.episode_id=x.episode_id
  LEFT JOIN podiverzum_design.relations pair ON pair.subject_id=x.episode_id AND pair.object_id=x.person_id
    AND pair.role='*' AND pair.scope_key='global' AND pair.valid_from IS NULL AND pair.valid_to IS NULL
  LEFT JOIN podiverzum_design.decisions v ON v.relation_id=pair.id AND v.question='publication' AND v.closed_at IS NULL
), flags AS (
  SELECT x.*,
    original_outcome='accepted' AND (disposition IS DISTINCT FROM 'decided_accepted'
      OR shadow_outcome IS DISTINCT FROM 'accepted' OR shadow_disposition IS DISTINCT FROM disposition) AS pair_issue,
    outcome='accepted' AND shadow_outcome IN ('rejected','blocked','needs_review')
      AND shadow_disposition=disposition AS veto,
    payload ~* '(://[^/?#[:space:]]+@|[?&#](access_token|api[_-]?key|auth|authorization|bearer|credential|key|pass(word)?|secret|sig(nature)?|token|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))=)'
      OR payload ~* '(bearer[[:space:]]|sk-[[:alnum:]_-]{12}|eyJ[[:alnum:]_-]+[.]|"(authorization|password|api[_-]?key|secret|access_token)"[[:space:]]*:)' AS sensitive
  FROM linked x
), current_state AS MATERIALIZED (
  SELECT f.*,
    ev.id IS NULL AS missing_evidence,
    ev.id IS NOT NULL AND (ev.item_id,ev.relation_id,ev.decision_id,ev.evidence_kind)
      IS DISTINCT FROM (f.podcast_id,f.id,f.did,'person_episode_mentions') AS evidence_conflict,
    (f.outcome,f.old_confidence,f.reason,f.actor,f.model,f.locked,f.detail) IS NOT DISTINCT FROM
      (CASE WHEN f.pair_issue THEN 'needs_review' ELSE f.original_outcome END,
        f.final_relevance_score,f.ai_reason,f.actor_new,f.ai_model,f.locked_new,f.detail_new) AS same_decision,
    (ev.raw_label,ev.source_ref,ev.excerpt,ev.confidence,ev.captured_at,ev.data) IS NOT DISTINCT FROM
      (f.mention_type,f.source,f.evidence,f.confidence,f.created_at,f.evidence_new) AS same_evidence,
    ev.id IS NOT NULL AND f.outcome='pending' AND f.actor='unknown' AND NOT f.locked AND NOT f.locked_new
      AND f.ai_judged_at IS NULL AND (ev.raw_label,ev.source_ref,ev.confidence,ev.captured_at,ev.data->'ai_evidence_phrases')
        IS NOT DISTINCT FROM (f.mention_type,f.source,f.confidence,f.created_at,f.evidence_new->'ai_evidence_phrases')
      AND ((ev.excerpt,ev.data) IS DISTINCT FROM (f.evidence,f.evidence_new) OR o.id IS NOT NULL) AS observation_lane,
    o.id IS NOT NULL AND ((o.item_id,o.relation_id,o.raw_label,o.source_ref,o.confidence,o.data->>'base_evidence_id')
      IS DISTINCT FROM (f.podcast_id,f.id,f.mention_type,f.source,f.confidence,ev.id::text)
      OR coalesce(o.ordinal,0)<1) AS observation_conflict,
    ev.source_ref IS DISTINCT FROM f.source AS source_changed,
    f.detail->'role_confidence' IS DISTINCT FROM f.detail_new->'role_confidence' AS score_changed
  FROM flags f LEFT JOIN podiverzum_design.evidence ev ON ev.id=f.eid
  LEFT JOIN LATERAL (
    SELECT o.* FROM podiverzum_design.evidence o
    WHERE f.outcome='pending' AND f.actor='unknown' AND NOT f.locked AND NOT f.locked_new
      AND f.ai_judged_at IS NULL AND o.decision_id=f.did AND o.evidence_kind='person_episode_mentions:observation'
    ORDER BY o.ordinal DESC NULLS LAST,o.id DESC LIMIT 1
  ) o ON true
), reasons AS MATERIALIZED (
  SELECT x.*,
    CASE WHEN role_conflict THEN CASE WHEN role_kind_changed THEN 'relation_role_changed' ELSE 'relation_key_or_dates' END
      WHEN pair_issue AND veto THEN 'accepted_pair_veto'
      WHEN sensitive THEN 'sensitive_input'
      WHEN evidence_conflict THEN 'evidence_key_or_owner'
      WHEN decision_id IS NULL THEN
        CASE WHEN NOT missing_evidence OR EXISTS (SELECT FROM podiverzum_design.decisions d WHERE d.id=x.did)
          THEN 'initial_key_collision'
          WHEN missing_relation AND EXISTS (SELECT FROM podiverzum_design.relations r
            WHERE r.subject_id=x.episode_id AND r.object_id=x.person_id AND r.role=x.role_new
              AND r.scope_key='person_episode_mentions:'||x.mention_type) THEN 'duplicate_relation' END
      WHEN policy_version IS DISTINCT FROM 'legacy:person_episode_mentions' THEN 'protected_policy'
      WHEN observation_lane AND same_decision THEN CASE WHEN observation_conflict THEN 'observation_key_or_owner' END
      WHEN same_decision AND (missing_evidence OR same_evidence) THEN
        CASE WHEN missing_evidence AND (locked OR actor ~* '^(manual|human)($|[_:])') THEN 'protected_missing_evidence' END
      WHEN locked OR locked_new THEN 'protected_decision'
      WHEN missing_evidence THEN 'missing_baseline'
      WHEN actor !~ '^(unknown$|ai$|person_openai_|deterministic_)' THEN 'earlier_actor_protected'
      WHEN actor_new !~ '^(ai$|person_openai_|deterministic_)' OR ai_judged_at IS NULL THEN
        CASE WHEN actor_new='unknown' AND outcome='pending' AND source_changed AND score_changed THEN 'pending_source_and_score'
          WHEN actor_new='unknown' AND outcome='pending' AND score_changed THEN 'pending_score'
          WHEN actor_new='unknown' AND outcome='pending' AND source_changed THEN 'pending_source'
          WHEN actor_new='unknown' AND outcome='pending' THEN 'pending_other'
          ELSE 'undated_or_nonmachine' END
      WHEN ai_judged_at<=made_at THEN 'no_newer_judgement'
    END AS reason_code,
    NOT role_conflict AND pair_issue AND veto IS NOT TRUE AS extra_pair
  FROM current_state x
), events AS (
  SELECT reason_code AS label,did FROM reasons WHERE reason_code IS NOT NULL
  UNION ALL SELECT 'unconfirmed_pair',did FROM reasons WHERE extra_pair
), grouped AS (
  SELECT e.label,count(*) AS events,
    count(*) FILTER(WHERE EXISTS(SELECT FROM podiverzum_design.evidence o WHERE o.decision_id=e.did
      AND o.evidence_kind='person_episode_mentions:pending_source')) AS with_pending_snapshot
  FROM events e GROUP BY e.label
)
SELECT (SELECT count(*) FROM receipt)=1 AS one_receipt,
  (SELECT capped FROM receipt) AS capped,(SELECT count(*) FROM src)>5000 AS truncated,
  (SELECT seen FROM receipt) AS receipt_seen,(SELECT count(*) FROM eligible) AS current_scope,
  (SELECT reviews FROM receipt) AS receipt_reviews,(SELECT count(*) FROM events) AS estimated_reviews,
  (SELECT count(*) FROM reasons WHERE reason_code IS NOT NULL OR extra_pair) AS distinct_mentions,
  coalesce((SELECT jsonb_agg(jsonb_build_object('reason',label,'events',events,'with_pending_snapshot',with_pending_snapshot)
    ORDER BY label) FROM grouped),'[]'::jsonb) AS by_cause;
