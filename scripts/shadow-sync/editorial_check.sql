-- Most recent six hours, including still-open placeholders. No text leaves the database.
WITH recent AS MATERIALIZED (
  SELECT e.id,e.updated_at,e.title,e.description,e.published_at,e.duration_seconds,e.detected_language,
    e.display_title,e.summary,e.ai_summary,e.seo_title,e.seo_description
  FROM podiverzum_design.episodes d JOIN public.episodes e ON e.id=d.id AND e.podcast_id=d.show_id
  WHERE d.source_changed_at>=now()-interval '6 hours' AND d.source_changed_at=e.updated_at
), sources AS (
  SELECT count(*) episodes, count(*) FILTER(WHERE v.id IS NULL OR
    (e.title,e.description,e.published_at,e.detected_language,CASE WHEN e.duration_seconds>0 THEN e.duration_seconds::bigint*1000 END)
    IS DISTINCT FROM (v.title,v.description,v.published_at,v.language,v.duration_ms)) source_drift
  FROM recent e LEFT JOIN LATERAL (
    SELECT * FROM podiverzum_design.source_versions s WHERE s.source_id=md5('sources:rss:item:'||e.id)::uuid
    ORDER BY revision_no DESC LIMIT 1
  ) v ON true
), copies AS (
  SELECT count(*) FILTER(WHERE f.body IS NOT NULL) expected_texts,
    count(*) FILTER(WHERE f.body IS NOT NULL AND t.id IS NULL) missing,
    count(*) FILTER(WHERE t.id IS NOT NULL AND t.body IS DISTINCT FROM f.body) changed,
    count(*) FILTER(WHERE t.id IS NOT NULL AND (t.active OR t.can_index OR t.can_display OR t.rights<>'legacy_private')) exposed
  FROM recent e CROSS JOIN LATERAL (VALUES ('summary',e.summary),('display_title',e.display_title),
    ('seo_title',e.seo_title),('seo_description',e.seo_description),('ai_summary',e.ai_summary)) f(k,body)
  LEFT JOIN LATERAL (
    SELECT * FROM podiverzum_design.texts u WHERE u.item_id=e.id AND u.text_kind=f.k AND u.slot='main'
      AND u.lang=coalesce(nullif(btrim(e.detected_language),''),'und') ORDER BY u.revision_no DESC LIMIT 1
  ) t ON true
)
SELECT now() checked_at,* FROM sources CROSS JOIN copies;
