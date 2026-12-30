-- Count conflicting source decisions and compare both read paths. No names or transcripts.
WITH conflicts AS MATERIALIZED (
  SELECT d.disposition,d.person_id,d.episode_id,
    bool_or(m.mention_type='subject') subject_flag,bool_or(m.mention_type='host') host_flag
  FROM public.person_pair_dispositions d
  JOIN public.person_episode_mentions m ON m.episode_id=d.episode_id AND m.person_id=d.person_id
  WHERE d.disposition IN ('resolved_show_host','resolved_feed_credit_not_episode','resolved_production_credit','decided_rejected')
    AND m.relevance_status='accepted'
  GROUP BY 1,2,3
), eligible AS MATERIALIZED (
  SELECT c.*,e.show_id,v.outcome current_outcome,v.locked,v.actor,
    v.detail->>'disposition' shadow_disposition
  FROM conflicts c JOIN podiverzum_design.episodes e ON e.id=c.episode_id
  JOIN podiverzum_design.people p ON p.id=c.person_id
  LEFT JOIN podiverzum_design.current_decisions v ON v.relation_id=md5('person_pair_dispositions:'||c.person_id||':'||c.episode_id)::uuid
    AND v.question='publication'
), audit AS MATERIALIZED (
  SELECT e.*,
    (e.disposition='resolved_show_host' AND e.shadow_disposition=e.disposition AND e.locked
      AND e.current_outcome='blocked' AND e.actor='deterministic:show_host_rule' AND e.host_flag
      AND EXISTS (
        SELECT FROM public.person_podcast_map m
        JOIN podiverzum_design.relations r ON r.id=m.id AND r.subject_id=e.show_id
          AND r.object_id=e.person_id AND r.role='host' AND r.scope_key='person_podcast_map:'||m.id
          AND r.valid_to IS NULL
        JOIN podiverzum_design.evidence ev ON ev.id=md5('person_podcast_map:evidence:'||m.id)::uuid
          AND ev.item_id=e.show_id AND ev.relation_id=m.id AND ev.evidence_kind='person_podcast_map'
        WHERE m.podcast_id=e.show_id AND m.person_id=e.person_id AND m.role='host'
      ) AND EXISTS (
        SELECT FROM public.person_show_credits sc
        JOIN podiverzum_design.relations r ON r.id=md5('person_show_credits:'||jsonb_build_array(
          sc.podcast_id,sc.person_id,sc.credit_kind,sc.source_field,sc.rule_version,sc.source_hash)::text)::uuid
          AND r.subject_id=e.show_id AND r.object_id=e.person_id AND r.role=sc.credit_kind AND r.valid_to IS NULL
        JOIN podiverzum_design.evidence ev ON ev.id=md5('person_show_credits:evidence:'||r.id)::uuid
          AND ev.item_id=e.show_id AND ev.relation_id=r.id AND ev.evidence_kind='person_show_credits'
          AND ev.data->>'show_confirmed'='true' AND ev.data->>'source_hash'=sc.source_hash
        WHERE sc.podcast_id=e.show_id AND sc.person_id=e.person_id AND sc.show_confirmed
      )) AS show_evidence,
    EXISTS(SELECT FROM public.get_episode_person_links_v1(e.episode_id) x
      WHERE x.person_id=e.person_id AND x.verified) live_verified,
    EXISTS(SELECT FROM podiverzum_design.approved_roles a WHERE a.subject_id=e.episode_id
      AND a.object_id=e.person_id AND a.scope_key LIKE 'person_episode_mentions:%') shadow_approved
  FROM eligible e
)
SELECT disposition,count(*) pairs,count(*) FILTER(WHERE locked) locked_pairs,
  count(*) FILTER(WHERE subject_flag) subject_pairs,count(*) FILTER(WHERE host_flag) host_pairs,
  count(*) FILTER(WHERE shadow_disposition IS DISTINCT FROM disposition) stale_decisions,
  count(*) FILTER(WHERE live_verified) live_verified,count(*) FILTER(WHERE shadow_approved) shadow_approved,
  count(*) FILTER(WHERE live_verified AND NOT shadow_approved) held_back,
  count(*) FILTER(WHERE live_verified AND NOT shadow_approved AND show_evidence) show_context,
  count(*) FILTER(WHERE live_verified AND NOT shadow_approved AND show_evidence IS NOT TRUE) unresolved_context
FROM audit GROUP BY disposition ORDER BY disposition;
