-- Count tombstones and route conflicts without changing any public URL or exposing paths.
WITH conflicts AS (
  SELECT 'show' kind,s.id,CASE WHEN p.id IS NULL THEN 'missing'
    WHEN p.language_decision='reject_foreign' OR EXISTS (
      SELECT FROM podiverzum_design.exclusions x WHERE x.key_kind='rss_url_key' AND x.match_key IN (p.rss_url,p.rss_url_norm))
    THEN 'excluded' WHEN s.slug IS DISTINCT FROM p.slug THEN 'renamed'
    WHEN p.rss_url IS DISTINCT FROM src.canonical_url THEN 'feed_changed' END reason
  FROM podiverzum_design.shows s LEFT JOIN public.podcasts p ON p.id=s.id
  LEFT JOIN podiverzum_design.sources src ON src.id=md5('sources:rss:feed:'||s.id)::uuid
  UNION ALL
  SELECT 'episode',d.id,CASE WHEN e.id IS NULL THEN 'missing' WHEN e.podcast_id IS DISTINCT FROM d.show_id
    THEN 'moved' WHEN e.slug IS DISTINCT FROM d.slug THEN 'renamed' END
  FROM podiverzum_design.episodes d LEFT JOIN public.episodes e ON e.id=d.id
  UNION ALL
  SELECT 'person',d.id,CASE WHEN e.id IS NULL THEN 'missing' WHEN e.slug IS DISTINCT FROM d.slug THEN 'renamed' END
  FROM podiverzum_design.people d LEFT JOIN public.people e ON e.id=d.id
  UNION ALL
  SELECT 'organization',d.id,CASE WHEN e.id IS NULL THEN 'missing' WHEN e.slug IS DISTINCT FROM d.slug THEN 'renamed' END
  FROM podiverzum_design.organizations d LEFT JOIN public.organizations e ON e.id=d.id
), affected AS MATERIALIZED (
  SELECT a.*,EXISTS(SELECT FROM podiverzum_design.routes r WHERE r.item_id=a.id AND r.route_type='canonical' AND r.until_at IS NULL) routed
  FROM conflicts a WHERE reason IS NOT NULL
), grouped AS (
  SELECT kind,reason,count(*) AS records,count(*) FILTER (WHERE routed) AS live_in_shadow
  FROM affected GROUP BY kind,reason
)
SELECT (SELECT count(*) FROM affected) AS routing_review,
  coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY kind,reason) FROM grouped g),'[]'::jsonb) AS by_cause;
