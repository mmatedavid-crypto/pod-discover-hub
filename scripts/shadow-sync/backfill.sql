-- One-off bounded selection of recent video links. Keep the ID list transaction-local.
-- Only the number of eligible IDs is returned. Normal cron never runs this query.
WITH gaps AS MATERIALIZED (
  SELECT y.id,y.episode_id,y.podcast_id,y.status,y.created_at FROM public.episode_youtube_links y
  WHERE y.created_at>=now()-interval '1 day'
    AND NOT EXISTS (SELECT FROM podiverzum_design.source_links l WHERE l.id=y.id)
), picked AS MATERIALIZED (
  SELECT y.id FROM gaps y JOIN podiverzum_design.episodes d ON d.id=y.episode_id AND d.show_id=y.podcast_id
  ORDER BY (y.status='confirmed') DESC,y.created_at,y.id LIMIT 360
)
SELECT cardinality(set_config('podcheck.platform_ids',ARRAY(SELECT id FROM picked)::text,true)::uuid[]) AS candidates;
