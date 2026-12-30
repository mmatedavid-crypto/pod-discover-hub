-- Server-side projection for crawler HTML. No browser grants or changes to public rows.
-- Park on the anonymous queries whenever the catalog, time or visibility contract changes.
SET LOCAL lock_timeout='2s';
CREATE FUNCTION podiverzum_design.prerender_catalog_v1(
  p_show_slug text,p_episode_slug text,p_cutoff timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp SET lock_timeout='120ms'
AS $read$
DECLARE
  v_id uuid;
  v_pod jsonb;
  v_ep jsonb;
  v_total integer;
  v_ids uuid[];
  v_unique integer;
BEGIN
  IF p_show_slug IS NULL OR length(p_show_slug) NOT BETWEEN 1 AND 400 OR length(p_episode_slug)>400
    OR p_cutoff IS NULL OR p_cutoff NOT BETWEEN now()-interval '30 seconds' AND now()+interval '1 second'
    OR podiverzum_design.recent_catalog_ready_v1() IS NOT TRUE THEN RETURN NULL; END IF;
  -- Mirror the anonymous policies below. Invalidate this privileged reader on a policy/ACL change.
  IF (SELECT md5(string_agg(concat_ws('|',c.relname,c.relrowsecurity,c.relforcerowsecurity,has_table_privilege('anon',c.oid,'select'),p.polname,p.polcmd,p.polpermissive,p.polroles::text,pg_get_expr(p.polqual,p.polrelid)),E'\n' ORDER BY c.relname COLLATE "C",p.polname COLLATE "C")) FROM pg_class c LEFT JOIN pg_policy p ON p.polrelid=c.oid AND p.polcmd IN ('*','r') WHERE c.oid IN ('public.podcasts'::regclass,'public.episodes'::regclass,'public.episode_canonical_mappings'::regclass)) IS DISTINCT FROM '78d2f862c6329ec2366ff244e9a852bb' THEN RETURN NULL; END IF;

  SELECT p.id, CASE WHEN p_episode_slug IS NULL THEN jsonb_build_object(
    'id',s.id,'title',s.title,'display_title',p.display_title,'slug',s.slug,'description',p.description,
    'summary',p.summary,'image_url',p.image_url,'website_url',p.website_url,'rss_url',p.rss_url,
    'seo_title',p.seo_title,'seo_description',p.seo_description,'language',p.language,'category',p.category,
    'language_decision',p.language_decision,'rss_status',p.rss_status,'hosts',p.hosts)
  ELSE jsonb_build_object('id',s.id,'title',s.title,'display_title',p.display_title,'slug',s.slug,
    'image_url',p.image_url,'language',p.language,'language_decision',p.language_decision,
    'rss_status',p.rss_status,'rss_url',p.rss_url) END
  INTO v_id,v_pod
  FROM public.podcasts p
  JOIN podiverzum_design.shows s ON s.id=p.id AND s.slug=p.slug AND s.title=p.title
  JOIN podiverzum_design.catalog c ON c.id=p.id AND c.kind='show'
  WHERE p.slug=p_show_slug AND p.is_hungarian IS TRUE AND p.language_decision='accept_hungarian'
    AND p.rss_status IS DISTINCT FROM 'inactive' AND s.language_state='accept_hungarian'
    AND s.status IS DISTINCT FROM 'inactive' AND c.retired_at IS NULL
    AND c.visibility='private' AND c.indexable IS FALSE
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m
      WHERE m.alias_podcast_id=p.id AND m.status='active')
    AND NOT EXISTS (SELECT FROM public.episode_ingest_exclusions h WHERE h.podcast_id=p.id)
    AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.scope_key=p.id::text
      OR (x.key_kind='rss_url_key' AND x.match_key IN (p.rss_url_norm,p.rss_url)))
    AND EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.item_id=p.id AND r.route_type='canonical'
      AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p.slug);
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF p_episode_slug IS NOT NULL THEN
    SELECT to_jsonb(t) INTO v_ep FROM (
      SELECT d.id,d.show_id AS podcast_id,d.title,e.display_title,d.slug,d.published_at,e.audio_url,
        e.audio_health_status,e.audio_manual_override,e.episode_url,e.spotify_url,e.apple_url,
        e.youtube_url,e.youtube_video_id,d.duration_seconds,e.image_url,e.ai_summary,e.summary,
        e.description,e.seo_title,e.seo_description,e.ai_summary_source,e.is_prefetch_placeholder,
        e.topics,e.people,e.companies,e.tickers,e.ingredients
      FROM podiverzum_design.episodes d
      JOIN public.episodes e ON e.id=d.id AND e.podcast_id=d.show_id AND e.slug=d.slug
        AND e.title=d.title AND e.published_at=d.published_at
        AND e.duration_seconds IS NOT DISTINCT FROM d.duration_seconds
      JOIN podiverzum_design.routes r ON r.item_id=d.id AND r.route_type='canonical'
        AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p_show_slug||'/'||d.slug
      WHERE d.show_id=v_id AND d.slug=p_episode_slug AND d.is_placeholder IS NOT TRUE
        AND e.is_prefetch_placeholder IS FALSE AND d.published_at<=least(now(),p_cutoff)
        AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
          WHERE m.alias_episode_id=d.id AND m.status='active')
    ) t;
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('pod',v_pod,'episode',v_ep);
  END IF;

  -- No assumption about undated rows or equal-date ordering in the anonymous result.
  IF EXISTS (SELECT FROM public.episodes e WHERE e.podcast_id=v_id AND
       (e.published_at IS NULL OR e.is_prefetch_placeholder=true)) THEN RETURN NULL; END IF;
  WITH live AS MATERIALIZED (
    SELECT e.id,e.published_at FROM public.episodes e
      WHERE e.podcast_id=v_id AND e.published_at<=p_cutoff
        AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
          WHERE m.alias_episode_id=e.id AND m.status='active')
  ), candidate AS MATERIALIZED (
    SELECT d.id,d.published_at FROM podiverzum_design.episodes d
      WHERE d.show_id=v_id AND d.published_at<=least(p_cutoff,now()) AND d.is_placeholder IS NOT TRUE
        AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings m
          WHERE m.alias_episode_id=d.id AND m.status='active')
  ), sample AS (
    SELECT d.id,d.published_at FROM candidate d ORDER BY d.published_at DESC,d.id DESC LIMIT 51
  )
  SELECT (SELECT count(*)::int FROM candidate),(array_agg(x.id ORDER BY x.published_at DESC,x.id DESC))[1:50]
  INTO v_total,v_ids FROM sample x
  HAVING count(*)>0 AND count(*)=count(DISTINCT x.published_at)
     AND NOT EXISTS (SELECT FROM live l FULL JOIN candidate c USING(id,published_at)
                     WHERE l.id IS NULL OR c.id IS NULL);
  IF NOT FOUND OR cardinality(v_ids) IS DISTINCT FROM least(50,v_total) THEN RETURN NULL; END IF;

  SELECT jsonb_agg(to_jsonb(t)-'position_no' ORDER BY t.position_no),count(DISTINCT t.id)::integer
  INTO v_ep,v_unique FROM (
    SELECT k.position_no,d.id,d.title,e.display_title,d.slug,d.published_at,e.ai_summary,e.summary,
      e.description,e.companies,e.people,e.topics
    FROM unnest(v_ids) WITH ORDINALITY AS k(id,position_no)
    JOIN podiverzum_design.episodes d ON d.id=k.id AND d.show_id=v_id
    JOIN public.episodes e ON e.id=d.id AND e.podcast_id=v_id AND e.slug=d.slug
      AND e.title=d.title AND e.published_at=d.published_at AND e.is_prefetch_placeholder IS NOT TRUE
    JOIN podiverzum_design.routes r ON r.item_id=d.id AND r.route_type='canonical'
      AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p_show_slug||'/'||d.slug
  ) t;
  IF v_unique<>least(v_total,50) OR jsonb_array_length(v_ep) IS DISTINCT FROM v_unique THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('pod',v_pod,'episodes',v_ep,'total',v_total);
END;
$read$;
REVOKE ALL ON FUNCTION podiverzum_design.prerender_catalog_v1(text,text,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec;

CREATE FUNCTION public.get_checked_prerender_v1(p_show_slug text,p_episode_slug text,p_cutoff timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp SET lock_timeout='120ms'
AS $gate$
BEGIN
  IF NOT EXISTS (SELECT FROM public.app_settings a WHERE a.key='catalog_prerender_checked_v1'
      AND (a.value='{"shows":true,"episodes":true}'::jsonb
        OR (p_episode_slug IS NULL AND a.value='{"shows":true,"episodes":false}'::jsonb))) THEN
    RETURN NULL;
  END IF;
  RETURN podiverzum_design.prerender_catalog_v1(p_show_slug,p_episode_slug,p_cutoff);
END;
$gate$;
REVOKE ALL ON FUNCTION public.get_checked_prerender_v1(text,text,timestamptz)
  FROM PUBLIC,anon,authenticated,readonly_codex,sandbox_exec;
GRANT EXECUTE ON FUNCTION public.get_checked_prerender_v1(text,text,timestamptz) TO service_role;
