-- The live public RPC remains the only display authority. Return only aggregate comparisons.
WITH recent AS MATERIALIZED (
  SELECT c.episode_id,c.cleaned_text,c.cleaner_method,c.source_hash,c.quality_status,c.source_type,
    coalesce(nullif(btrim(d.detected_language),''),'und') lang
  FROM public.episode_clean_text c JOIN public.episodes e ON e.id=c.episode_id AND NOT e.is_prefetch_placeholder
  JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id AND NOT d.is_placeholder
  WHERE c.updated_at>=now()-interval '12 hours'
), clean AS MATERIALIZED (
  SELECT r.*,t.id tid,t.body,t.input_hash,t.method,t.quality,t.generator_ref,t.active,t.can_index,t.can_display,
    ev.text_id origin
  FROM recent r LEFT JOIN LATERAL (
    SELECT * FROM podiverzum_design.texts u WHERE u.item_id=r.episode_id AND u.text_kind='clean_description'
       AND u.slot='main' AND u.lang=r.lang ORDER BY u.revision_no DESC LIMIT 1
  ) t ON true
  LEFT JOIN podiverzum_design.evidence ev ON ev.id=CASE WHEN t.revision_no=1
    THEN md5('episode_clean_text:evidence:'||r.episode_id)::uuid ELSE md5('description:evidence:v5:'||t.id)::uuid END
    AND ev.item_id=r.episode_id AND ev.text_id=t.id AND ev.source_ref=r.source_hash AND ev.evidence_kind='clean_text_quality'
), description_stats AS (
  SELECT count(*) expected_clean,count(*) FILTER(WHERE tid IS NULL) missing_clean,
    count(*) FILTER(WHERE tid IS NOT NULL AND (cleaned_text,cleaner_method,source_hash,quality_status,source_type)
      IS DISTINCT FROM (body,method,input_hash,quality,generator_ref)) changed_clean,
    count(*) FILTER(WHERE origin IS NULL) missing_origin,
    count(*) FILTER(WHERE active OR can_index OR can_display) enabled_clean FROM clean
), card_stats AS (
  SELECT count(*) FILTER(WHERE nullif(btrim(c.card_summary),'') IS NOT NULL) expected_cards,
    count(*) FILTER(WHERE nullif(btrim(c.card_summary),'') IS NULL) blank_cards,
    count(*) FILTER(WHERE t.id IS NULL AND nullif(btrim(c.card_summary),'') IS NOT NULL) missing_cards,
    count(*) FILTER(WHERE t.id IS NOT NULL AND c.card_summary IS DISTINCT FROM t.body) changed_cards,
    count(*) FILTER(WHERE t.active OR t.can_index OR t.can_display) enabled_cards
  FROM public.episode_cards c JOIN public.episodes e ON e.id=c.episode_id AND NOT e.is_prefetch_placeholder
    AND (c.podcast_id IS NULL OR c.podcast_id=e.podcast_id)
  JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id AND NOT d.is_placeholder
  LEFT JOIN LATERAL (SELECT u.* FROM podiverzum_design.texts u WHERE u.item_id=d.id AND u.text_kind='card_summary'
    AND u.lang=coalesce(nullif(btrim(d.detected_language),''),'und') AND u.slot='legacy'
    ORDER BY u.revision_no DESC LIMIT 1) t ON true
  WHERE c.updated_at>=now()-interval '12 hours' AND c.card_summary IS NOT NULL
    AND c.card_summary IS DISTINCT FROM e.description AND c.card_summary IS DISTINCT FROM e.summary
    AND c.card_summary IS DISTINCT FROM e.ai_summary
), sample AS MATERIALIZED (
  SELECT c.body,public.get_episode_public_clean_description_v2(c.episode_id) response
  FROM clean c ORDER BY c.episode_id LIMIT 60
), gateway AS (
  SELECT count(*) tested,count(response) shown,
    count(*) FILTER(WHERE response IS NOT NULL AND response->>'text' IS DISTINCT FROM body) displayed_drift,
    count(*) FILTER(WHERE response->>'source' IN ('internal','transcript','unverified_youtube')) forbidden
    FROM sample
)
SELECT now() ts,* FROM description_stats CROSS JOIN card_stats CROSS JOIN gateway;
