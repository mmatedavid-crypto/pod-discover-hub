-- Annual page RPC used by React and prerender. These three SEO controls have no
-- episode exclusions. Any newly scoped exclusion invalidates the corresponding
-- control rather than letting an unverified shadow projection pass.
WITH probes(slug,yr) AS (
  VALUES ('friderikusz-podcast',2026),('aputest-podcast',2026),
         ('biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval',2026),
         ('friderikusz-podcast',2000)
), shows AS MATERIALIZED (
  SELECT p.slug,p.yr,s.id,make_timestamptz(p.yr,1,1,0,0,0,'UTC') lo,
         make_timestamptz(p.yr+1,1,1,0,0,0,'UTC') hi,
         (s.id IS NOT NULL AND s.language_state='accept_hungarian' AND s.status IS DISTINCT FROM 'inactive'
          AND EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.item_id=s.id AND r.route_type='canonical'
            AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p.slug)
          AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.scope_key=s.id::text)
          AND NOT EXISTS (SELECT FROM public.episode_ingest_exclusions x WHERE x.podcast_id=s.id)) ok
  FROM probes p LEFT JOIN podiverzum_design.shows s ON s.slug=p.slug
), ranked AS MATERIALIZED (
  SELECT s.slug,s.yr,e.id,e.slug episode_slug,e.title,e.published_at,CASE WHEN r.route_type='canonical' AND r.status_code=200 THEN r.path END path,
    row_number() OVER (PARTITION BY s.slug,s.yr ORDER BY e.published_at DESC,e.id DESC) pos
  FROM shows s CROSS JOIN LATERAL (
    SELECT d.id,d.slug,d.title,d.published_at FROM podiverzum_design.episodes d
    WHERE d.show_id=s.id AND d.published_at>=s.lo AND d.published_at<s.hi
      AND d.published_at<=now() AND d.is_placeholder IS NOT TRUE OFFSET 0
  ) e
  LEFT JOIN LATERAL (
    SELECT a.path,a.route_type,a.status_code FROM podiverzum_design.routes a
    WHERE a.path='/podcast/'||s.slug||'/'||e.slug AND a.until_at IS NULL
      AND (a.item_id=e.id OR a.from_item=e.id) LIMIT 1
  ) r ON true
  WHERE s.ok AND r.route_type IS DISTINCT FROM 'redirect'
), counts AS (
  SELECT s.slug,s.yr,count(e.id)::int n FROM shows s LEFT JOIN ranked e USING(slug,yr)
  WHERE s.ok GROUP BY 1,2
), requests AS MATERIALIZED (
  SELECT DISTINCT y.*,p.pg,(y.n+99)/100 pages
  FROM counts y CROSS JOIN LATERAL (VALUES (1),(2),(3),((y.n+99)/100),((y.n+99)/100+1)) p(pg)
  WHERE p.pg BETWEEN 1 AND CASE WHEN y.n<3 THEN 1 ELSE (y.n+99)/100+1 END
), actual AS MATERIALIZED (
  SELECT q.*,public.get_podcast_year_archive_page_v1(q.slug,q.yr,q.pg,100) payload FROM requests q
), page_stats AS (
  SELECT count(*) calls,count(*) FILTER(WHERE pg>1 AND pg<=pages) later_pages,
    count(*) FILTER(WHERE n<3 OR pg>pages) negative_cases,
    count(*) FILTER(WHERE (payload->>'found')::boolean IS DISTINCT FROM (n>=3 AND pg<=pages)
       OR (payload->>'total_count')::int IS DISTINCT FROM n
       OR (n<3 AND payload->>'reason' IS DISTINCT FROM 'below_min_episodes')
       OR (n>=3 AND pg>pages AND payload->>'reason' IS DISTINCT FROM 'page_out_of_range')
       OR (n>=3 AND pg<=pages AND ((payload->'podcast'->>'id')::uuid,payload->'podcast'->>'slug',
            (payload->>'year')::int,(payload->>'page')::int,(payload->>'total_pages')::int,
            (payload->>'page_size')::int) IS DISTINCT FROM (s.id,a.slug,a.yr,pg,pages,100))) page_drift
  FROM actual a JOIN shows s USING(slug,yr)
), items AS (
  SELECT a.slug,a.yr,(a.pg-1)*100+j.ord pos,(j.val->>'id')::uuid id,j.val->>'slug' episode_slug,
    (j.val->>'published_at')::timestamptz published_at,j.val->>'title' title
  FROM actual a CROSS JOIN LATERAL jsonb_array_elements(a.payload->'episodes') WITH ORDINALITY j(val,ord)
), expected AS (
  SELECT e.* FROM ranked e JOIN requests q ON q.slug=e.slug AND q.yr=e.yr AND q.pg=1+(e.pos-1)/100 AND q.n>=3
), item_stats AS (
  SELECT count(i.id) live_items,count(e.id) shadow_items,
    count(*) FILTER(WHERE (i.id,i.episode_slug,i.published_at,i.title)
      IS DISTINCT FROM (e.id,e.episode_slug,e.published_at,e.title)) item_drift,
    count(*) FILTER(WHERE e.id IS NOT NULL AND e.path IS DISTINCT FROM '/podcast/'||e.slug||'/'||e.episode_slug) path_drift
  FROM expected e FULL JOIN items i USING(slug,yr,pos)
)
SELECT now() checked_at,(SELECT count(*) FROM shows WHERE ok IS NOT TRUE) invalid_controls,
  (SELECT count(*) FROM counts WHERE yr=2026 AND n>=3) seo_controls,page_stats.*,item_stats.*
FROM page_stats CROSS JOIN item_stats;
