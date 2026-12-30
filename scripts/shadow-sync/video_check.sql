-- Verify recent video relationships against the current source, not a row count alone.
WITH fresh AS MATERIALIZED (
  SELECT y.id,y.episode_id,y.podcast_id,y.youtube_video_id,y.status
  FROM public.episode_youtube_links y
  WHERE y.created_at>=now()-interval '1 day'
), expected AS MATERIALIZED (
  SELECT y.*,md5('sources:youtube:video:'||y.youtube_video_id)::uuid sid
  FROM fresh y JOIN podiverzum_design.episodes e ON e.id=y.episode_id AND e.show_id=y.podcast_id
)
SELECT y.status,count(*) expected,
  count(*) FILTER(WHERE l.id IS NULL) missing,
  count(*) FILTER(WHERE d.policy_version='platform_shadow_v1') copied_v5,
  count(*) FILTER(WHERE l.id IS NOT NULL AND (l.source_id,l.item_id) IS DISTINCT FROM (y.sid,y.episode_id)) remapped,
  count(*) FILTER(WHERE l.id IS NOT NULL AND (d.id IS NULL OR d.locked IS DISTINCT FROM l.manual_lock
      OR l.is_primary IS DISTINCT FROM (d.outcome='accepted'))) inconsistent,
  count(*) FILTER(WHERE d.policy_version='platform_shadow_v1' AND
     (v.id IS NULL OR ev.item_id IS DISTINCT FROM y.episode_id)) missing_origin,
  count(*) FILTER(WHERE y.status<>'confirmed' AND (l.is_primary OR d.outcome='accepted')) unsafe,
  count(*) FILTER(WHERE d.policy_version='platform_shadow_v1' AND d.outcome='needs_review') review,
  count(*) FILTER(WHERE d.policy_version='platform_shadow_v1' AND d.outcome='accepted') accepted
FROM expected y
LEFT JOIN podiverzum_design.source_links l ON l.id=y.id AND l.valid_to IS NULL
LEFT JOIN podiverzum_design.decisions d ON d.link_id=l.id AND d.question='match' AND d.closed_at IS NULL
LEFT JOIN podiverzum_design.evidence ev ON ev.id=md5('evidence:youtube:video:'||y.id)::uuid AND ev.decision_id=d.id
LEFT JOIN podiverzum_design.source_versions v ON v.id=ev.version_id AND v.source_id=y.sid
GROUP BY y.status ORDER BY y.status;
