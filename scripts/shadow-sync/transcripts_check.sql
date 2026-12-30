-- Standalone audit outside the cron transaction. Compares every admitted source ID and
-- stored hash plus private flags, not the full transcript bodies. No user text is returned.
WITH tr AS (
  SELECT x.id,x.episode_id,x.content_hash,x.model,x.language,x.status,x.rights_status,x.public_display,x.updated_at
  FROM public.episode_transcripts x
  JOIN podiverzum_design.episodes d ON d.id=x.episode_id AND d.show_id=x.podcast_id
), shadow AS (
  SELECT id,item_id,input_hash,slot,lang,quality,rights,can_display,can_index,active
  FROM podiverzum_design.texts WHERE text_kind='transcript'
), texts_check AS (
  SELECT count(tr.id) AS source_transcripts,count(t.id) AS shadow_transcripts,
    count(*) FILTER (WHERE t.id IS NULL) AS missing_texts,
    count(*) FILTER (WHERE tr.id IS NULL) AS extra_texts,
    count(*) FILTER (WHERE t.id IS NOT NULL AND tr.id IS NOT NULL AND
      (tr.episode_id,tr.content_hash,tr.model,coalesce(nullif(btrim(tr.language),''),'und'),tr.status,tr.rights_status)
      IS DISTINCT FROM (t.item_id,t.input_hash,t.slot,t.lang,t.quality,t.rights)) AS changed_texts,
    count(*) FILTER (WHERE t.active OR t.can_display OR t.can_index OR tr.public_display OR
      tr.rights_status<>'rss_public_index_only' OR tr.status<>'ok') AS policy_review,
    count(*) FILTER (WHERE tr.id IS NOT NULL AND (ev.text_id,ev.item_id,ev.evidence_kind,ev.captured_at)
      IS DISTINCT FROM (tr.id,tr.episode_id,'transcript_origin'::text,tr.updated_at)) AS origin_review
  FROM tr FULL JOIN shadow t USING (id)
  LEFT JOIN podiverzum_design.evidence ev ON ev.id=md5('episode_transcripts:evidence:'||tr.id)::uuid
), chunks_check AS (
  SELECT count(l.transcript_id) AS source_chunks,count(u.id) AS shadow_chunks,
    count(*) FILTER (WHERE u.id IS NULL) AS missing_chunks,
    count(*) FILTER (WHERE l.transcript_id IS NULL) AS extra_chunks,
    count(*) FILTER (WHERE l.transcript_id IS NOT NULL AND u.id IS NOT NULL AND
      (u.item_id,u.text_id,u.part_no,u.input_hash,u.char_from,u.char_to,u.lexemes,u.indexed_at)
      IS DISTINCT FROM (l.episode_id,l.transcript_id,l.chunk_idx,l.transcript_content_hash,l.char_start,l.char_end,l.tsv,l.indexed_at)) AS changed_chunks,
    count(*) FILTER (WHERE u.active OR l.source_class<>'publisher_rss_transcript'
      OR l.rights_status<>'rss_public_index_only' OR x.id IS NULL OR x.content_hash IS DISTINCT FROM l.transcript_content_hash
      OR x.model NOT LIKE 'rss\_podcast\_transcript\_tag:%' OR x.status<>'ok' OR x.public_display OR x.rights_status<>l.rights_status
      OR EXISTS (SELECT FROM public.episode_transcripts newer WHERE newer.episode_id=x.episode_id
        AND (newer.updated_at,newer.id)>(x.updated_at,x.id))) AS chunk_policy_review
  FROM public.episode_transcript_lexical_chunks l
  FULL JOIN (SELECT * FROM podiverzum_design.search_units WHERE unit_type='transcript_lexical') u
    ON u.id=md5('search_units:episode_transcript_lexical_chunks:'||l.transcript_id||':'||l.chunk_idx)::uuid
  LEFT JOIN tr x ON x.id=l.transcript_id AND x.episode_id=l.episode_id
)
SELECT now() AS observed_at,texts_check.*,chunks_check.* FROM texts_check CROSS JOIN chunks_check;
