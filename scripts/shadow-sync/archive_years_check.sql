-- Archive years used by both PodcastDetail and prerender. Operator-only rehearsal.
-- Run the controls first. For broader coverage use OFFSET 0, 40, ... LIMIT 40.
-- It is the entire per-show answer that falls back, not individual rows.
WITH policy AS MATERIALIZED (
  SELECT md5(pg_get_functiondef('public.get_podcast_archive_years_v1(uuid,integer)'::regprocedure))
    ='4ec1944f572cd406b925744e6a52fa15' supported,
    coalesce((SELECT state='completed' AND finished_at BETWEEN now()-interval '20 minutes' AND now()
      AND (summary->>'review')::int=0 AND (summary->>'at_limit')::boolean IS FALSE
      FROM podiverzum_design.runs WHERE run_type='shadow_catalog_v4' ORDER BY started_at DESC LIMIT 1),false)
      AND EXISTS (SELECT FROM cron.job WHERE jobname='podiverzum-shadow-catalog-v4' AND active
        AND username=current_user AND database=current_database()) fresh
), eligible AS MATERIALIZED (
  SELECT p.id,p.slug FROM public.podcasts p WHERE p.language_decision='accept_hungarian'
    AND p.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.podcast_canonical_mappings m WHERE m.alias_podcast_id=p.id AND m.status='active')
), probes AS MATERIALIZED (
  SELECT p.* FROM eligible p WHERE (SELECT supported FROM policy)
  ORDER BY (p.slug IN ('aputest-podcast','friderikusz-podcast',
    'biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval')) DESC,
    EXISTS(SELECT FROM public.episode_ingest_exclusions e WHERE e.podcast_id=p.id) DESC,p.id OFFSET 0 LIMIT 40
), scoped AS MATERIALIZED (
  SELECT p.id,p.slug,
    coalesce(s.id IS NOT NULL AND s.language_state='accept_hungarian' AND s.status IS DISTINCT FROM 'inactive'
      AND c.retired_at IS NULL AND c.visibility='private' AND c.indexable IS FALSE
      AND EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.item_id=s.id AND r.route_type='canonical'
        AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p.slug)
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.scope_key=s.id::text)
      AND NOT EXISTS (SELECT FROM public.episode_ingest_exclusions x WHERE x.podcast_id=s.id),false) eligible
  FROM probes p LEFT JOIN podiverzum_design.shows s ON s.id=p.id AND s.slug=p.slug
  LEFT JOIN podiverzum_design.catalog c ON c.id=s.id AND c.kind='show'
), baseline AS MATERIALIZED (
  SELECT p.id,r.years FROM scoped p CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(jsonb_build_array(a.year,a.episode_count,a.latest_published_at)
      ORDER BY a.ordinality),'[]'::jsonb) years
    FROM public.get_podcast_archive_years_v1(p.id,3) WITH ORDINALITY a
  ) r
), projected AS MATERIALIZED (
  SELECT p.id,d.yr,count(*) n,max(d.published_at) latest,bool_and(d.routed) has_routes
  FROM scoped p CROSS JOIN LATERAL (
    SELECT extract(year FROM e.published_at AT TIME ZONE 'UTC')::int yr,e.published_at,
      EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.item_id=e.id AND r.route_type='canonical'
        AND r.until_at IS NULL AND r.status_code=200 AND r.path='/podcast/'||p.slug||'/'||e.slug) routed
    FROM podiverzum_design.episodes e
    WHERE e.show_id=p.id AND e.published_at<=now() AND e.is_placeholder IS NOT TRUE
      AND e.published_at>=timestamptz '2000-01-01 00:00+00' AND e.published_at<timestamptz '2101-01-01 00:00+00'
      AND NOT EXISTS (SELECT FROM podiverzum_design.routes r WHERE r.path='/podcast/'||p.slug||'/'||e.slug
        AND r.from_item=e.id AND r.route_type='redirect' AND r.until_at IS NULL)
    OFFSET 0
  ) d WHERE p.eligible GROUP BY p.id,d.yr HAVING count(*)>=3
), copies AS MATERIALIZED (
  SELECT p.id,p.eligible AND coalesce(bool_and(s.has_routes),true) allowed,
    coalesce(jsonb_agg(jsonb_build_array(s.yr,s.n,s.latest) ORDER BY s.yr DESC)
      FILTER(WHERE s.id IS NOT NULL),'[]'::jsonb) years
  FROM scoped p LEFT JOIN projected s USING(id) GROUP BY p.id,p.eligible
), comparison AS MATERIALIZED (
  SELECT b.id,b.years original,c.years private_years,c.allowed,policy.fresh
  FROM baseline b JOIN copies c USING(id) CROSS JOIN policy
), control AS (
  SELECT * FROM comparison WHERE allowed AND original=private_years AND jsonb_array_length(original)>0
  ORDER BY id LIMIT 1
), scenarios AS (
  SELECT 'normal' kind,original,private_years,allowed,fresh FROM comparison
  UNION ALL SELECT 'disabled',original,private_years,false,true FROM control
  UNION ALL SELECT 'stale',original,private_years,true,false FROM control
  UNION ALL SELECT 'absent',original,NULL,true,true FROM control
  UNION ALL SELECT 'partial',original,private_years-0,true,true FROM control
  UNION ALL SELECT 'changed',original,jsonb_set(private_years,'{0,1}','-1'::jsonb),true,true FROM control
), routed AS (
  SELECT *,CASE WHEN ok THEN private_years ELSE original END result
  FROM scenarios CROSS JOIN LATERAL (
    SELECT (allowed AND fresh AND private_years=original) IS TRUE ok
  ) decision
)
SELECT now() checked_at,(SELECT supported FROM policy) supported,(SELECT fresh FROM policy) fresh,
  (SELECT count(*) FROM eligible) available,count(*) FILTER(WHERE kind='normal') shows,
  sum(jsonb_array_length(original)) FILTER(WHERE kind='normal') live_years,
  count(*) FILTER(WHERE kind='normal' AND NOT allowed) excluded,
  count(*) FILTER(WHERE kind='normal' AND allowed AND private_years IS DISTINCT FROM original) drift,
  count(*) FILTER(WHERE kind='normal' AND ok) matching,
  count(*) FILTER(WHERE kind='normal' AND NOT ok) original_only,
  count(*) FILTER(WHERE kind<>'normal') controls,
  count(*) FILTER(WHERE kind<>'normal' AND NOT ok AND result=original) fallback_passes,
  count(*) FILTER(WHERE result IS DISTINCT FROM original) output_drift
FROM routed;
