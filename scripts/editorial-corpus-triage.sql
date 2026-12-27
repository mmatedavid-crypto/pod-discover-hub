-- Read-only, bounded keyset page. Run in the managed project's SQL console/connector,
-- not via a direct Supabase connection. Replace the cursor literal and page size.
-- The high-water id is a convenience boundary, not a transaction snapshot;
-- writes between pages may change results. Repeat incremental changed-row scans.
-- No source/summary text is emitted; review signals are not edit instructions.
WITH args AS (
  SELECT '00000000-0000-0000-0000-000000000000'::uuid AS after_id, 1000::integer AS page_size, false::boolean AS emit_candidates
), page AS MATERIALIZED (
  SELECT e.id, e.title, e.display_title, e.description, e.ai_summary, e.ai_summary_source,
         e.seo_title, e.seo_description, e.published_at, e.is_prefetch_placeholder,
         e.people, e.mentioned, e.entity_extraction_evidence
  FROM public.episodes e
  WHERE e.id > (SELECT after_id FROM args)
  ORDER BY e.id
  LIMIT (SELECT least(greatest(page_size,1),5000) FROM args)
), inputs AS MATERIALIZED (
  SELECT p.id, p.ai_summary_source, nullif(btrim(p.ai_summary),'') IS NOT NULL AS has_summary,
         p.is_prefetch_placeholder IS TRUE AS placeholder,
         CASE WHEN p.entity_extraction_evidence->>'source' = 'editorial_literary_author_v1' THEN true ELSE false END AS special_evidence,
         d.seo_status, d.clean_hash, d.seo_hash, d.clean_usable, d.entity_status, d.entity_hash, d.topic_status, d.topic_hash,
         lower(regexp_replace(btrim(coalesce(p.display_title,p.title,'')), '[^[:alnum:]]+', ' ', 'g')) AS norm_title,
         lower(regexp_replace(btrim(coalesce(p.ai_summary,'')), '[^[:alnum:]]+', ' ', 'g')) AS norm_summary,
         lower(regexp_replace(btrim(left(coalesce(p.description,''),12000)), '[^[:alnum:]]+', ' ', 'g')) AS norm_rss,
         length(coalesce(p.description,'')) > 12000 AS rss_truncated,
         concat_ws(' ',p.title,p.display_title,left(p.description,12000),extract(year FROM p.published_at)::text) AS rss_title_and_date,
         concat_ws(' ',left(p.ai_summary,1600),left(p.seo_title,400),left(p.seo_description,600)) AS derived,
         coalesce(cardinality(p.people),0)+coalesce(cardinality(p.mentioned),0) AS person_count,
         coalesce(p.display_title,p.title,'') AS title_for_flag
  FROM page p
  LEFT JOIN public.episode_derivation_state d ON d.episode_id=p.id
), flags AS MATERIALIZED (
  SELECT id, ai_summary_source, has_summary, seo_status, clean_hash, seo_hash,
    CASE
      WHEN placeholder THEN 'protected_placeholder'
      WHEN special_evidence OR (ai_summary_source IS NOT NULL AND ai_summary_source NOT IN ('description','transcript')) THEN 'protected_special'
      WHEN seo_status='blocked' THEN 'blocked_no_retry'
      WHEN seo_status='not_applicable' AND clean_hash IS NOT NULL AND seo_hash=clean_hash THEN 'settled_not_applicable'
      WHEN ai_summary_source IS NULL AND has_summary THEN 'unlabeled_summary_provenance'
      WHEN seo_status IS NULL THEN 'no_derivation'
      WHEN seo_status='current' AND clean_hash IS NOT NULL AND seo_hash=clean_hash THEN 'current_same_hash'
      ELSE 'unsettled_or_stale'
    END AS lane,
    (has_summary AND length(btrim(norm_summary))>0 AND btrim(norm_summary)=btrim(norm_title)) AS exact_title_repeat,
    (has_summary AND NOT rss_truncated AND length(btrim(norm_rss))>0 AND btrim(norm_summary)=btrim(norm_rss)) AS exact_rss_repeat,
    -- A candidate, NOT a false statement: approved clean text or transcript
    -- may substantiate a year not present in the original RSS/title.
    (NOT placeholder AND NOT rss_truncated AND EXISTS (
      SELECT 1 FROM regexp_matches(derived,'\m(19[0-9]{2}|20[0-9]{2})\M','g') AS y(v)
      WHERE position((y.v)[1] IN rss_title_and_date)=0
    )) AS year_outside_rss_title_date,
    (NOT placeholder AND person_count=0 AND title_for_flag ~* '\m(vendégünk|vendég|vendégem|guest|vendége)\M') AS guest_title_no_person_signal,
    (has_summary AND length(btrim(norm_rss))=0) AS summary_without_rss_text,
    rss_truncated,
    (clean_hash IS NOT NULL AND entity_hash=clean_hash AND entity_status IN ('not_applicable','blocked')) AS settled_entity_no_retry,
    (clean_hash IS NOT NULL AND topic_hash=clean_hash AND topic_status IN ('not_applicable','blocked')) AS settled_topic_no_retry
  FROM inputs
), grouped AS (
 SELECT lane,count(*) AS n FROM flags GROUP BY lane
)
SELECT count(*) AS scanned, max(id::text) AS next_cursor,
       coalesce((SELECT jsonb_object_agg(lane,n) FROM grouped), '{}'::jsonb) AS lanes,
       count(*) FILTER(WHERE exact_title_repeat) AS exact_title_repeat,
       count(*) FILTER(WHERE exact_rss_repeat) AS exact_rss_repeat,
       count(*) FILTER(WHERE year_outside_rss_title_date) AS year_outside_rss_title_date,
       count(*) FILTER(WHERE guest_title_no_person_signal) AS guest_title_no_person_signal,
       count(*) FILTER(WHERE summary_without_rss_text) AS summary_without_rss_text,
       count(*) FILTER(WHERE rss_truncated) AS rss_truncated,
       count(*) FILTER(WHERE settled_entity_no_retry) AS settled_entity_no_retry,
       count(*) FILTER(WHERE settled_topic_no_retry) AS settled_topic_no_retry,
       count(*) FILTER(WHERE lane IN ('no_derivation','unsettled_or_stale','current_same_hash') AND ai_summary_source IN ('description','transcript') AND (exact_title_repeat OR exact_rss_repeat OR year_outside_rss_title_date OR guest_title_no_person_signal OR summary_without_rss_text)) AS labeled_signal_candidates,
       count(*) FILTER(WHERE exact_title_repeat OR exact_rss_repeat OR year_outside_rss_title_date OR guest_title_no_person_signal) AS focused_signal_candidates,
       count(*) FILTER(WHERE lane IN ('no_derivation','unsettled_or_stale','current_same_hash') AND ai_summary_source IN ('description','transcript') AND (exact_title_repeat OR exact_rss_repeat OR year_outside_rss_title_date OR guest_title_no_person_signal)) AS labeled_focused_candidates,
       count(*) FILTER(WHERE exact_title_repeat OR exact_rss_repeat OR year_outside_rss_title_date OR guest_title_no_person_signal OR summary_without_rss_text) AS any_signal_candidates
 ,
       CASE WHEN (SELECT emit_candidates FROM args) THEN (
         SELECT coalesce(jsonb_agg(jsonb_build_object(
           'episode_id', id, 'lane', lane, 'summary_source', ai_summary_source,
           'clean_hash', clean_hash, 'seo_hash', seo_hash,
           'signals', array_remove(ARRAY[
             CASE WHEN exact_title_repeat THEN 'title_repeat' END,
             CASE WHEN exact_rss_repeat THEN 'rss_repeat' END,
             CASE WHEN year_outside_rss_title_date THEN 'year_outside_rss_title_date' END,
             CASE WHEN guest_title_no_person_signal THEN 'guest_title_no_person_signal' END
           ],NULL)
         ) ORDER BY id), '[]'::jsonb)
         FROM flags WHERE exact_title_repeat OR exact_rss_repeat OR year_outside_rss_title_date OR guest_title_no_person_signal
       ) ELSE '[]'::jsonb END AS candidates
FROM flags;
