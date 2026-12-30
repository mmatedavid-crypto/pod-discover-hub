-- Reconcile the last two scheduled role receipts with current evidence. A review
-- count can include other causes. Never auto-resolve or change a protected decision.
WITH history AS MATERIALIZED (
  SELECT jobid,runid,start_time,end_time,status FROM cron.job_run_details ORDER BY runid DESC LIMIT 3000
), receipts AS MATERIALIZED (
  SELECT h.runid,r.started_at,(r.summary->>'role_review')::int AS reviews,
    (r.summary->>'role_slot')::int AS slot,(r.summary->>'role_at_limit')::boolean AS capped
  FROM history h JOIN cron.job j ON j.jobid=h.jobid
    AND j.jobname='podiverzum-shadow-roles-v5' AND j.username=current_user AND j.database=current_database()
  JOIN podiverzum_design.runs r ON r.run_type='shadow_roles_v5' AND r.started_at>=h.start_time
    AND r.finished_at BETWEEN r.started_at AND h.end_time AND coalesce(r.summary->>'trigger','cron')='cron'
  WHERE h.status='succeeded' AND r.summary ? 'role_slot'
  ORDER BY h.runid DESC LIMIT 2
), candidates AS MATERIALIZED (
  SELECT r.runid,r.started_at,m.id,m.person_id,m.episode_id,m.podcast_id,m.mention_type
  FROM receipts r CROSS JOIN LATERAL (
    SELECT m.id,m.person_id,m.episode_id,m.podcast_id,m.mention_type
    FROM public.person_episode_mentions m
    WHERE m.created_at<=r.started_at AND (m.ai_judged_at IS NULL OR m.ai_judged_at<=r.started_at)
      AND (m.created_at>=r.started_at-interval '36 hours' OR m.ai_judged_at>=r.started_at-interval '36 hours'
        OR m.id BETWEEN (lpad(to_hex(r.slot*8),3,'0')||repeat('0',29))::uuid
          AND (lpad(to_hex(r.slot*8+7),3,'0')||repeat('f',29))::uuid)
      AND m.relevance_status='accepted' AND m.role_type IS DISTINCT FROM 'production_credit'
      AND coalesce(nullif(btrim(m.validation_source),''),'unknown')<>'unknown'
    OFFSET 0
  ) m
), veto AS MATERIALIZED (
  SELECT m.*,v.locked,v.actor,v.outcome,d.disposition
  FROM candidates m JOIN public.person_pair_dispositions d
    ON d.episode_id=m.episode_id AND d.person_id=m.person_id AND d.updated_at<=m.started_at
  JOIN podiverzum_design.episodes e ON e.id=m.episode_id AND e.show_id=m.podcast_id
  JOIN podiverzum_design.relations mr ON mr.id=m.id AND mr.subject_id=m.episode_id AND mr.object_id=m.person_id
    AND mr.scope_key='person_episode_mentions:'||m.mention_type AND mr.valid_from IS NULL AND mr.valid_to IS NULL
  JOIN podiverzum_design.current_decisions old ON old.relation_id=m.id AND old.question='publication'
    AND old.outcome='accepted' AND old.made_at<=m.started_at
  JOIN podiverzum_design.relations pair ON pair.subject_id=m.episode_id AND pair.object_id=m.person_id
    AND pair.role='*' AND pair.scope_key='global' AND pair.valid_from IS NULL AND pair.valid_to IS NULL
  JOIN podiverzum_design.current_decisions v ON v.relation_id=pair.id AND v.question='publication'
    AND v.outcome IN ('blocked','rejected','needs_review') AND v.detail->>'disposition'=d.disposition
    AND v.made_at<=m.started_at
), checks AS (
  SELECT v.runid,v.id,
    v.locked AND v.disposition='resolved_show_host' AND v.actor='deterministic:show_host_rule'
      AND v.outcome='blocked' AND EXISTS (
        SELECT FROM public.person_podcast_map p
        JOIN podiverzum_design.relations r ON r.id=p.id AND r.subject_id=p.podcast_id
          AND r.object_id=p.person_id AND r.role='host' AND r.valid_to IS NULL
          AND r.scope_key='person_podcast_map:'||p.id
        JOIN podiverzum_design.evidence e ON e.id=md5('person_podcast_map:evidence:'||p.id)::uuid
          AND e.relation_id=r.id AND e.item_id=p.podcast_id AND e.evidence_kind='person_podcast_map'
        WHERE p.person_id=v.person_id AND p.podcast_id=v.podcast_id AND p.role='host'
      ) AS documented_host,
    EXISTS(SELECT FROM podiverzum_design.approved_roles a WHERE a.relation_id=v.id) AS still_approved
  FROM veto v
)
SELECT r.started_at,r.slot,r.reviews,r.capped,count(c.id) AS matching_pair_vetoes,
  count(*) FILTER(WHERE c.documented_host AND NOT c.still_approved) AS protected_show_hosts,
  count(*) FILTER(WHERE c.still_approved) AS veto_not_enforced,
  r.reviews-count(c.id) AS review_delta
FROM receipts r LEFT JOIN checks c USING(runid)
GROUP BY r.runid,r.started_at,r.slot,r.reviews,r.capped ORDER BY r.runid DESC;
