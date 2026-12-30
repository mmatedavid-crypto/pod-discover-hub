-- Store private copies only. Never change the live clean-text choice, cards, or display gate.
DECLARE
  ds_min uuid:=(lpad(to_hex((v_slot%1024)*4),3,'0')||repeat('0',29))::uuid;
  ds_max uuid:=(lpad(to_hex((v_slot%1024)*4+3),3,'0')||repeat('f',29))::uuid;
  ds_clean int;
  ds_cards int;
  ds_proofs int;
  ds_review int;
  ds_total int;
BEGIN
  WITH fresh AS MATERIALIZED (
    SELECT c.episode_id id,'clean_description' k,'main' slot,c.cleaned_text body,
      c.source_type generator,c.source_hash ih,c.model,c.cleaner_method method,c.quality_status quality,
      c.updated_at stamp,c.created_at born,
      jsonb_build_object('quality_version',c.quality_version,'quality_reasons',c.quality_reasons,
        'removed_categories',c.removed_categories,'cost_usd',c.cost_usd,'source_type',c.source_type) payload,
      md5('episode_clean_text:'||c.episode_id)::uuid base,
      (c.source_type IN ('rss','youtube') AND c.quality_status IN ('valid','valid_short')
        AND c.cleaner_method ~ '^deterministic_v4([+]youtube)?([+]rescue_v1)?$'
        AND e.clean_text_status='done' AND nullif(c.source_hash,'') IS NOT NULL) allowed,
      coalesce(nullif(btrim(d.detected_language),''),'und') lang
    FROM (SELECT * FROM public.episode_clean_text WHERE updated_at>=now()-interval '12 hours'
          OR episode_id BETWEEN ds_min AND ds_max OFFSET 0) c
    JOIN public.episodes e ON e.id=c.episode_id AND NOT e.is_prefetch_placeholder
    JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id AND NOT d.is_placeholder
    UNION ALL
    SELECT c.episode_id,'card_summary','legacy',c.card_summary,NULL,
      'body-md5:'||md5(c.card_summary),NULL,'episode_cards.card_summary',NULL,
      c.updated_at,c.updated_at,NULL,md5('episode_cards:'||c.episode_id||':card_summary')::uuid,true,
      coalesce(nullif(btrim(d.detected_language),''),'und')
    FROM (SELECT * FROM public.episode_cards WHERE updated_at>=now()-interval '12 hours'
          OR episode_id BETWEEN ds_min AND ds_max OFFSET 0) c
    JOIN public.episodes e ON e.id=c.episode_id AND (c.podcast_id IS NULL OR c.podcast_id=e.podcast_id)
      AND NOT e.is_prefetch_placeholder
    JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id AND NOT d.is_placeholder
    WHERE c.card_summary IS NOT NULL AND c.card_summary IS DISTINCT FROM e.description
      AND c.card_summary IS DISTINCT FROM e.summary AND c.card_summary IS DISTINCT FROM e.ai_summary
  ), diff AS MATERIALIZED (
    SELECT f.*,coalesce(t.revision_no,0)+1 rev,t.id prior,
      (f.allowed AND f.stamp<=now() AND nullif(btrim(f.body),'') IS NOT NULL AND f.body !~* v_bad
        AND coalesce(f.payload::text,'') !~* v_bad
        AND (t.id IS NULL OR (t.created_at<f.stamp AND NOT t.active AND NOT t.can_index AND NOT t.can_display
          AND t.rights='legacy_private' AND t.id=CASE WHEN t.revision_no=1 THEN f.base ELSE
            md5('description:v5:'||f.base||':'||f.lang||':'||t.revision_no)::uuid END))) ok
    FROM fresh f JOIN podiverzum_design.catalog cat ON cat.id=f.id AND cat.retired_at IS NULL
    LEFT JOIN LATERAL (SELECT u.* FROM podiverzum_design.texts u WHERE u.item_id=f.id
       AND u.text_kind=f.k AND u.lang=f.lang AND u.slot=f.slot ORDER BY u.revision_no DESC LIMIT 1) t ON true
    -- Missing and blank cards are both empty unless there is a previous version.
    WHERE (f.k<>'card_summary' OR nullif(btrim(f.body),'') IS NOT NULL OR t.id IS NOT NULL)
      AND (f.body,f.ih,f.generator,f.method,f.quality,f.model) IS DISTINCT FROM
          (t.body,t.input_hash,t.generator_ref,t.method,t.quality,t.model)
  ), batch AS MATERIALIZED (
    SELECT *,CASE WHEN rev=1 THEN base ELSE md5('description:v5:'||base||':'||lang||':'||rev)::uuid END tid
    FROM diff WHERE ok ORDER BY stamp,id,k LIMIT 60
  ), saved AS (
    INSERT INTO podiverzum_design.texts(id,item_id,text_kind,lang,slot,revision_no,body,generator_ref,
      input_hash,model,method,rights,can_index,can_display,active,quality,created_at)
    SELECT tid,id,k,lang,slot,rev,body,generator,ih,model,method,'legacy_private',false,false,false,quality,
      CASE WHEN rev=1 THEN born ELSE stamp END
    FROM batch WHERE true ON CONFLICT DO NOTHING RETURNING id,item_id,text_kind
  ), proof AS (
    INSERT INTO podiverzum_design.evidence(id,item_id,text_id,evidence_kind,source_ref,model,captured_at,data)
    SELECT CASE WHEN b.rev=1 AND b.k='clean_description' THEN md5('episode_clean_text:evidence:'||b.id)::uuid
        ELSE md5('description:evidence:v5:'||b.tid)::uuid END,
      b.id,b.tid,CASE WHEN b.k='clean_description' THEN 'clean_text_quality' ELSE 'card_summary_origin' END,
      b.ih,b.model,b.stamp,coalesce(b.payload,'{}'::jsonb)||jsonb_build_object('previous_text',b.prior)
    FROM batch b JOIN saved s ON s.id=b.tid AND s.item_id=b.id RETURNING id
  )
  SELECT count(*) FILTER(WHERE text_kind='clean_description'),count(*) FILTER(WHERE text_kind='card_summary'),
       (SELECT count(*) FROM proof),(SELECT count(*) FROM diff)-count(*),(SELECT count(*) FROM batch)
    INTO ds_clean,ds_cards,ds_proofs,ds_review,ds_total FROM saved;
  IF ds_clean+ds_cards<>ds_proofs THEN RAISE EXCEPTION 'Missing description provenance'; END IF;
  v_note:=v_note||jsonb_build_object('clean_descriptions',ds_clean,'card_summaries',ds_cards,'description_proofs',ds_proofs,
    'description_review',ds_review,'description_at_limit',ds_total>=60);
END;
