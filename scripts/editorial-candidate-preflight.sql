-- Read-only second pass on focused candidates. Replace JSON with a bounded list
-- (<=100 ids) from the full-scan export. Never emit source/transcript text.
-- Recomputes risk signals. A literal year match is NOT semantic verification.
WITH requested AS MATERIALIZED (
  SELECT episode_id, clean_hash AS scanned_clean_hash, seo_hash AS scanned_seo_hash
  FROM jsonb_to_recordset('[]'::jsonb) AS j(episode_id uuid,clean_hash text,seo_hash text)
  ORDER BY episode_id LIMIT 100
), src AS MATERIALIZED (
  SELECT r.episode_id, e.ai_summary_source,
         nullif(btrim(e.ai_summary),'') IS NOT NULL AS has_summary,
         e.is_prefetch_placeholder IS TRUE OR e.entity_extraction_evidence->>'source'='editorial_literary_author_v1'
           OR (e.ai_summary_source IS NOT NULL AND e.ai_summary_source NOT IN ('description','transcript')) AS special,
         ds.seo_status, ds.clean_hash, ds.seo_hash,
         (r.scanned_clean_hash IS DISTINCT FROM ds.clean_hash OR r.scanned_seo_hash IS DISTINCT FROM ds.seo_hash) AS hash_changed,
         (c.quality_status IN ('valid','valid_short') AND c.cleaner_method LIKE 'deterministic_v4%') IS TRUE AS approved_clean,
         CASE WHEN c.quality_status IN ('valid','valid_short') AND c.cleaner_method LIKE 'deterministic_v4%' THEN c.cleaned_text ELSE NULL END AS clean_text,
         concat_ws(' ',e.title,e.display_title,e.description,extract(year FROM e.published_at)::text) AS rss_title_date,
         concat_ws(' ',left(e.ai_summary,1600),left(e.seo_title,400),left(e.seo_description,600)) AS derived,
         btrim(lower(regexp_replace(btrim(coalesce(e.display_title,e.title,'')),'[^[:alnum:]]+',' ','g'))) AS norm_title,
         btrim(lower(regexp_replace(btrim(coalesce(e.ai_summary,'')),'[^[:alnum:]]+',' ','g'))) AS norm_summary,
         btrim(lower(regexp_replace(btrim(coalesce(e.description,'')),'[^[:alnum:]]+',' ','g'))) AS norm_rss,
         coalesce(cardinality(e.people),0)+coalesce(cardinality(e.mentioned),0) AS person_count,
         coalesce(e.display_title,e.title,'') AS title
  FROM requested r JOIN public.episodes e ON e.id=r.episode_id
  LEFT JOIN public.episode_derivation_state ds ON ds.episode_id=e.id
  LEFT JOIN public.episode_clean_text c ON c.episode_id=e.id
), year_risk AS MATERIALIZED (
  SELECT s.episode_id, array_agg(DISTINCT (y.v)[1]) AS years
  FROM src s CROSS JOIN LATERAL regexp_matches(s.derived,'\m(19[0-9]{2}|20[0-9]{2})\M','g') AS y(v)
  WHERE position((y.v)[1] IN s.rss_title_date)=0
    AND position((y.v)[1] IN coalesce(s.clean_text,''))=0
    AND NOT EXISTS (
      SELECT 1 FROM public.episode_transcripts t
      WHERE t.episode_id=s.episode_id AND t.status='ok'
        AND position((y.v)[1] IN coalesce(t.transcript,''))>0
    )
  GROUP BY s.episode_id
)
SELECT s.episode_id, s.ai_summary_source, s.has_summary, s.approved_clean, s.clean_hash, s.seo_hash,
       s.hash_changed,
       CASE WHEN s.special IS TRUE THEN 'protected_special'
            WHEN s.seo_status='blocked' OR s.seo_status='not_applicable' THEN 'protected_status'
            WHEN s.ai_summary_source IS NULL OR s.ai_summary_source NOT IN ('description','transcript') THEN 'unlabeled_or_unverified'
            WHEN s.hash_changed THEN 'refresh_required'
            ELSE 'review_only' END AS gate,
       coalesce(y.years,ARRAY[]::text[]) AS unsupported_year_literals,
       (s.has_summary AND s.norm_summary<>'' AND s.norm_summary=s.norm_title) AS exact_title_repeat,
       (s.has_summary AND s.norm_rss<>'' AND s.norm_summary=s.norm_rss) AS exact_rss_repeat,
       (s.person_count=0 AND s.title ~* '\m(vendégünk|vendég|vendégem|guest|vendége)\M') AS guest_title_no_person_signal
FROM src s LEFT JOIN year_risk y ON y.episode_id=s.episode_id ORDER BY s.episode_id;
