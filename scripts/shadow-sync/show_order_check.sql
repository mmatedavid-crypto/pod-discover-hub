-- Compare the complete order for active, accepted shows. A snapshot can include
-- source edits made after the last private refresh. Recheck differences after catch-up.
WITH receipt AS (
  SELECT max(started_at) AS snapshot_start FROM podiverzum_design.runs
  WHERE run_type='shadow_catalog_v4' AND version_tag='v4' AND summary->>'trigger'='cron'
    AND finished_at BETWEEN started_at AND now() AND state='completed'
), original AS MATERIALIZED (
  SELECT p.id show_id,e.id,e.published_at,e.slug,e.title,e.updated_at,
    row_number() OVER (PARTITION BY p.id ORDER BY e.published_at DESC NULLS LAST,e.id DESC) pos
  FROM public.podcasts p JOIN public.episodes e ON e.podcast_id=p.id
  WHERE p.language_decision='accept_hungarian' AND p.rss_status IS DISTINCT FROM 'inactive'
    AND e.is_prefetch_placeholder IS NOT TRUE AND (e.published_at IS NULL OR e.published_at<=now())
    AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
      WHERE m.alias_episode_id=e.id AND m.status='active')
), shadow AS MATERIALIZED (
  SELECT p.id show_id,e.id,e.published_at,e.slug,e.title,
    row_number() OVER (PARTITION BY p.id ORDER BY e.published_at DESC NULLS LAST,e.id DESC) pos
  FROM podiverzum_design.shows p JOIN podiverzum_design.episodes e ON e.show_id=p.id
  WHERE p.language_state='accept_hungarian' AND p.status IS DISTINCT FROM 'inactive'
    AND e.is_placeholder IS NOT TRUE AND (e.published_at IS NULL OR e.published_at<=now())
    AND NOT EXISTS (SELECT FROM podiverzum_design.routes r
      WHERE r.from_item=e.id AND r.route_type='redirect' AND r.until_at IS NULL)
), differences AS (
  SELECT coalesce(o.show_id,s.show_id) show_id,o.id source_id,s.id copied_id,o.updated_at,
    o.pos source_pos,s.pos copied_pos,(o.published_at,o.slug,o.title)
      IS DISTINCT FROM (s.published_at,s.slug,s.title) changed
  FROM original o FULL JOIN shadow s USING(show_id,id)
)
SELECT now() checked_at,count(DISTINCT show_id) shows,count(source_id) original_rows,count(copied_id) private_rows,
  (SELECT snapshot_start FROM receipt) last_scheduled_start,
  count(*) FILTER(WHERE copied_id IS NULL AND updated_at>(SELECT snapshot_start FROM receipt)) missing_edited_after_start,
  count(*) FILTER(WHERE copied_id IS NULL AND (updated_at>(SELECT snapshot_start FROM receipt)) IS NOT TRUE) missing_older_or_unknown,
  count(*) FILTER(WHERE copied_id IS NULL) missing,count(*) FILTER(WHERE source_id IS NULL) extra,
  count(*) FILTER(WHERE source_id IS NOT NULL AND copied_id IS NOT NULL AND changed) metadata_drift,
  count(*) FILTER(WHERE source_pos IS DISTINCT FROM copied_pos) rank_drift,
  count(*) FILTER(WHERE source_pos IS DISTINCT FROM copied_pos AND least(source_pos,copied_pos)<=50) top50_drift,
  count(DISTINCT show_id) FILTER(WHERE source_pos IS DISTINCT FROM copied_pos OR changed) affected_shows
FROM differences;
