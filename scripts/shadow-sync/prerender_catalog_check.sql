-- Operator-only, one snapshot. Advance by 40 while available and cohort are stable.
-- Compare the original anonymous prerender projections, omitting the empty alias embed.
WITH policy AS MATERIALIZED (
  SELECT date_trunc('milliseconds',now()) AS cutoff,current_user='postgres' AS owner_ok,
    podiverzum_design.recent_catalog_ready_v1() IS TRUE AS fresh
), eligible AS MATERIALIZED (
  SELECT p.id,p.slug FROM public.podcasts p
  WHERE p.language_decision='accept_hungarian' AND p.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id=p.id AND m.status='active')
), probes AS MATERIALIZED (
  SELECT s.id,s.slug,g.cutoff FROM eligible s CROSS JOIN policy g
  WHERE g.owner_ok AND g.fresh
  ORDER BY s.id OFFSET 0 LIMIT 40
), compared AS MATERIALIZED (
  SELECT inventory.total,detail.id IS NOT NULL AS sampled,
    result.show_data IS NULL AS show_missing,
    result.show_data=jsonb_build_object('pod',to_jsonb(show_pod),'episodes',cards.items,
      'total',inventory.total) AS show_equal,
    result.episode_data IS NULL AS episode_missing,
    result.episode_data=jsonb_build_object('pod',to_jsonb(episode_pod),'episode',to_jsonb(detail)) AS episode_equal
  FROM probes q JOIN public.podcasts p ON p.id=q.id
  CROSS JOIN LATERAL (
    SELECT p.id,p.title,p.display_title,p.slug,p.description,p.summary,p.image_url,p.website_url,p.rss_url,
      p.seo_title,p.seo_description,p.language,p.category,p.language_decision,p.rss_status,p.hosts
  ) show_pod
  CROSS JOIN LATERAL (
    SELECT p.id,p.title,p.display_title,p.slug,p.image_url,p.language,p.language_decision,p.rss_status,p.rss_url
  ) episode_pod
  -- The show query has no ID tie-break. Preserve its order and cap independently of the exact count.
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) AS items FROM (
      SELECT e.id,e.title,e.display_title,e.slug,e.published_at,e.ai_summary,e.summary,e.description,
        e.companies,e.people,e.topics
      FROM public.episodes e WHERE e.podcast_id=q.id AND e.is_prefetch_placeholder IS NOT TRUE
        AND (e.published_at IS NULL OR e.published_at<=q.cutoff)
        AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
          WHERE m.alias_episode_id=e.id AND m.status='active')
      ORDER BY e.published_at DESC NULLS LAST LIMIT 50
    ) t
  ) cards
  -- Pick a deterministic latest detail URL, including undated shows, from the public inventory.
  CROSS JOIN LATERAL (
    SELECT count(*) AS total,
      (array_agg(e.id ORDER BY e.published_at DESC NULLS LAST,e.id DESC)
        FILTER (WHERE nullif(e.slug,'') IS NOT NULL))[1] AS sample_id
    FROM public.episodes e WHERE e.podcast_id=q.id AND e.is_prefetch_placeholder IS NOT TRUE
      AND (e.published_at IS NULL OR e.published_at<=q.cutoff)
      AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
        WHERE m.alias_episode_id=e.id AND m.status='active')
  ) inventory
  LEFT JOIN LATERAL (
    SELECT e.id,e.podcast_id,e.title,e.display_title,e.slug,e.published_at,e.audio_url,e.audio_health_status,
      e.audio_manual_override,e.episode_url,e.spotify_url,e.apple_url,e.youtube_url,e.youtube_video_id,
      e.duration_seconds,e.image_url,e.ai_summary,e.summary,e.description,e.seo_title,e.seo_description,
      e.ai_summary_source,e.is_prefetch_placeholder,e.topics,e.people,e.companies,e.tickers,e.ingredients
    FROM public.episodes e WHERE e.id=inventory.sample_id AND e.podcast_id=q.id
  ) detail ON true
  CROSS JOIN LATERAL (
    SELECT nullif(podiverzum_design.prerender_catalog_v1(q.slug,NULL::text,q.cutoff),'null'::jsonb) AS show_data,
      CASE WHEN detail.id IS NOT NULL THEN
        nullif(podiverzum_design.prerender_catalog_v1(q.slug,detail.slug,q.cutoff),'null'::jsonb) END AS episode_data
    OFFSET 0
  ) result
), counts AS (
  SELECT count(*) AS shows,count(*) FILTER (WHERE total>50) AS capped_lists,
    count(*) FILTER (WHERE show_missing) AS show_nulls,
    count(*) FILTER (WHERE show_equal) AS show_matched,
    count(*) FILTER (WHERE NOT show_missing AND show_equal IS NOT TRUE) AS show_drift,
    count(*) FILTER (WHERE NOT sampled) AS no_episode,
    count(*) FILTER (WHERE sampled) AS episode_samples,
    count(*) FILTER (WHERE sampled AND episode_missing) AS episode_nulls,
    count(*) FILTER (WHERE sampled AND episode_equal) AS episode_matched,
    count(*) FILTER (WHERE sampled AND NOT episode_missing AND episode_equal IS NOT TRUE) AS episode_drift
  FROM compared
)
SELECT g.cutoff AS checked_at,g.owner_ok,g.fresh,
  (SELECT count(*) FROM eligible) AS available,
  (SELECT md5(string_agg(jsonb_build_array(id,slug)::text,',' ORDER BY id)) FROM eligible) AS cohort,
  c.*,g.owner_ok AND g.fresh AND c.show_matched>0 AND c.episode_matched>0
    AND c.show_drift=0 AND c.episode_drift=0 AS passed
FROM policy g CROSS JOIN counts c;
