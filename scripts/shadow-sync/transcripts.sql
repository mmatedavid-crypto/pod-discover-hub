-- Private transcript intake. New IDs only. Changed IDs retain their old evidence for review.
-- The 3h fast path is augmented by a rotating UUID prefix, independent of the cron minute.
DECLARE
  tx_prefix text := lpad(to_hex(v_slot % 256),2,'0');
  tx_low uuid := (tx_prefix || repeat('0',30))::uuid;
  tx_high uuid := (tx_prefix || repeat('f',30))::uuid;
  tx_keys uuid[];
  tx_added int;
  tx_proofs int;
  tx_review int;
  tx_parts int;
  tx_part_review int;
BEGIN
  SELECT ARRAY(
    (SELECT tr.id FROM public.episode_transcripts tr
     WHERE tr.status='ok' AND tr.updated_at >= now()-interval '3 hours'
     ORDER BY tr.updated_at DESC,tr.id DESC LIMIT 128)
    UNION
    (SELECT tr.id FROM public.episode_transcripts tr
     WHERE tr.id BETWEEN tx_low AND tx_high ORDER BY tr.id LIMIT 128)
    UNION
    (SELECT l.transcript_id FROM public.episode_transcript_lexical_chunks l
     WHERE l.indexed_at >= now()-interval '3 hours'
     GROUP BY l.transcript_id ORDER BY max(l.indexed_at) DESC,l.transcript_id LIMIT 32)
  ) INTO tx_keys;

  WITH changed AS MATERIALIZED (
    SELECT tr.*,coalesce(nullif(btrim(tr.language),''),'und') AS tx_lang,
      md5('episode_transcripts:evidence:'||tr.id)::uuid AS proof_id,
      (t.id IS NULL AND ev.id IS NULL AND NOT d.is_placeholder
       AND tr.status='ok' AND tr.public_display IS FALSE AND tr.rights_status='rss_public_index_only'
       AND tr.error_reason IS NULL AND tr.content_hash ~ '^[0-9a-f]{64}$'
       AND tr.model ~ '^[A-Za-z0-9_./:-]{1,128}$' AND tr.model NOT LIKE '%://%'
       AND split_part(tr.model,':',1) IN ('supadata-youtube','rss_podcast_transcript_tag','google/gemini-2.5-flash')
       AND (tr.source IS NULL OR tr.source ~ '^[A-Za-z0-9_-]{1,64}$')
       AND (tr.language IS NULL OR tr.language ~ '^[A-Za-z_-]{0,32}$')
       AND octet_length(tr.transcript) BETWEEN 1 AND 1048576
       AND (tr.segments IS NULL OR (jsonb_typeof(tr.segments)='array' AND pg_column_size(tr.segments)<=2097152))
      ) AS admissible
    FROM public.episode_transcripts tr
    JOIN podiverzum_design.episodes d ON d.id=tr.episode_id AND d.show_id=tr.podcast_id
    LEFT JOIN podiverzum_design.texts t ON t.id=tr.id
    LEFT JOIN podiverzum_design.evidence ev ON ev.id=md5('episode_transcripts:evidence:'||tr.id)::uuid
    WHERE tr.id=ANY(tx_keys) AND
      (t.id IS NULL OR ev.id IS NULL OR tr.public_display IS NOT FALSE OR tr.status<>'ok'
       OR (t.item_id,t.text_kind,t.slot,t.lang,t.input_hash,t.rights,t.quality,t.can_index,t.can_display,t.active)
          IS DISTINCT FROM (tr.episode_id,'transcript'::text,tr.model,coalesce(nullif(btrim(tr.language),''),'und'),
             tr.content_hash,tr.rights_status,tr.status,false,false,false)
       OR (ev.item_id,ev.text_id,ev.evidence_kind,ev.captured_at)
          IS DISTINCT FROM (tr.episode_id,tr.id,'transcript_origin'::text,tr.updated_at))
  ), batch AS MATERIALIZED (
    SELECT c.* FROM changed c
    JOIN public.episodes ep ON ep.id=c.episode_id AND ep.podcast_id=c.podcast_id AND ep.is_prefetch_placeholder IS FALSE
    JOIN public.podcasts p ON p.id=ep.podcast_id
    WHERE c.admissible AND p.language_decision IS DISTINCT FROM 'reject_foreign'
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.key_kind='rss_url_key' AND x.match_key IN (p.rss_url_norm,p.rss_url))
      AND NOT EXISTS (SELECT FROM public.podcast_feed_blocklist b WHERE b.rss_url_key IN (p.rss_url_norm,p.rss_url))
    ORDER BY c.updated_at,c.id LIMIT 16
  ), written AS (
    INSERT INTO podiverzum_design.texts
      (id,item_id,text_kind,lang,slot,revision_no,body,segments,input_hash,model,method,rights,can_index,can_display,active,quality,created_at)
    SELECT id,episode_id,'transcript',tx_lang,model,1,transcript,segments,content_hash,model,source,rights_status,false,false,false,status,created_at
    FROM batch WHERE encode(sha256(convert_to(transcript,'UTF8')),'hex')=content_hash
    ON CONFLICT DO NOTHING RETURNING id
  ), origins AS (
    INSERT INTO podiverzum_design.evidence
      (id,item_id,text_id,evidence_kind,source_ref,model,captured_at,data)
    SELECT tr.proof_id,tr.episode_id,tr.id,'transcript_origin',tr.id::text,tr.model,tr.updated_at,
      jsonb_build_object('source',tr.source,'language',tr.language,'rights_status',tr.rights_status,
        'public_display',false,'status',tr.status,'error_reason',null,'content_hash',tr.content_hash,
        'duration_seconds',tr.duration_seconds,'audio_bytes',tr.audio_bytes,'input_tokens',tr.input_tokens,
        'output_tokens',tr.output_tokens,'cost_usd',tr.cost_usd,'latency_ms',tr.latency_ms)
    FROM batch tr JOIN written w ON w.id=tr.id RETURNING id
  )
  SELECT (SELECT count(*) FROM written),(SELECT count(*) FROM origins),
    (SELECT count(*) FROM changed)-(SELECT count(*) FROM written)
  INTO tx_added,tx_proofs,tx_review;
  IF tx_added<>tx_proofs THEN RAISE EXCEPTION 'transcript origin count mismatch'; END IF;

  -- Only non-displayable Hungarian publisher RSS chunks from the latest, byte-verified source.
  WITH pending AS MATERIALIZED (
    SELECT l.*,md5('search_units:episode_transcript_lexical_chunks:'||l.transcript_id||':'||l.chunk_idx)::uuid AS sid,
      u.id IS NULL AS missing
    FROM public.episode_transcript_lexical_chunks l
    LEFT JOIN podiverzum_design.search_units u
      ON u.id=md5('search_units:episode_transcript_lexical_chunks:'||l.transcript_id||':'||l.chunk_idx)::uuid
    WHERE l.transcript_id=ANY(tx_keys) AND
      (u.id IS NULL OR u.active OR (u.item_id,u.text_id,u.unit_type,u.part_no,u.input_hash,u.char_from,u.char_to,u.indexed_at)
        IS DISTINCT FROM (l.episode_id,l.transcript_id,'transcript_lexical'::text,l.chunk_idx,l.transcript_content_hash,l.char_start,l.char_end,l.indexed_at))
    ORDER BY l.transcript_id,l.chunk_idx LIMIT 128
  ), checked AS MATERIALIZED (
    SELECT tr.id,tr.episode_id,t.lang,t.input_hash,char_length(t.body) AS chars
    FROM (SELECT DISTINCT transcript_id FROM pending WHERE missing) x
    JOIN public.episode_transcripts tr ON tr.id=x.transcript_id
    JOIN podiverzum_design.episodes d ON d.id=tr.episode_id AND d.show_id=tr.podcast_id AND NOT d.is_placeholder
    JOIN public.episodes ep ON ep.id=tr.episode_id AND ep.podcast_id=tr.podcast_id AND ep.is_prefetch_placeholder IS FALSE
    JOIN public.podcasts p ON p.id=ep.podcast_id
    JOIN podiverzum_design.texts t ON t.id=tr.id AND t.item_id=tr.episode_id AND t.text_kind='transcript'
    WHERE tr.model LIKE 'rss\_podcast\_transcript\_tag:%' AND tr.status='ok' AND tr.public_display IS FALSE
      AND tr.rights_status='rss_public_index_only' AND t.rights=tr.rights_status AND t.lang IN ('hu','hu-HU')
      AND NOT t.active AND NOT t.can_display AND NOT t.can_index AND t.quality='ok' AND t.model=tr.model
      AND tr.content_hash=t.input_hash AND t.body=tr.transcript AND encode(sha256(convert_to(t.body,'UTF8')),'hex')=t.input_hash
      AND p.language_decision IS DISTINCT FROM 'reject_foreign'
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions e WHERE e.key_kind='rss_url_key' AND e.match_key IN (p.rss_url_norm,p.rss_url))
      AND NOT EXISTS (SELECT FROM public.podcast_feed_blocklist b WHERE b.rss_url_key IN (p.rss_url_norm,p.rss_url))
      AND NOT EXISTS (SELECT FROM public.episode_transcripts newer WHERE newer.episode_id=tr.episode_id AND (newer.updated_at,newer.id)>(tr.updated_at,tr.id))
  ), imported AS (
    INSERT INTO podiverzum_design.search_units
      (id,item_id,text_id,unit_type,part_no,lang,char_from,char_to,lexemes,input_hash,recipe,indexed_at,active)
    SELECT l.sid,l.episode_id,l.transcript_id,'transcript_lexical',l.chunk_idx,c.lang,l.char_start,l.char_end,
      l.tsv,l.transcript_content_hash,l.source_class||':'||l.transcript_id,l.indexed_at,false
    FROM pending l JOIN checked c ON c.id=l.transcript_id AND c.episode_id=l.episode_id AND c.input_hash=l.transcript_content_hash
    WHERE l.missing AND l.source_class='publisher_rss_transcript' AND l.rights_status='rss_public_index_only'
      AND l.chunk_idx>=0 AND l.char_start>=0 AND l.char_end>l.char_start AND l.char_end<=c.chars
    ON CONFLICT DO NOTHING RETURNING id
  )
  SELECT (SELECT count(*) FROM imported),(SELECT count(*) FROM pending)-(SELECT count(*) FROM imported)
  INTO tx_parts,tx_part_review;
  v_note := v_note || jsonb_build_object('transcripts',tx_added,'transcript_chunks',tx_parts,
    'transcript_review',tx_review+tx_part_review,
    'transcript_at_limit',tx_added>=16 OR tx_parts+tx_part_review>=128 OR cardinality(tx_keys)>=128);
END;
