-- Use the private episode timestamp cursor, with a rotating older slice for late edits.
-- Only append immutable versions. Disappeared texts and non-imported rows require review.
DECLARE
  ed_ids uuid[];
  ed_time timestamptz := coalesce((v_prev->>'editorial_time')::timestamptz,now()-interval '8 hours');
  ed_last uuid := coalesce((v_prev->>'editorial_last')::uuid,repeat('0',32)::uuid);
  ed_slice int := v_slot%1024;
  ed_start uuid := (lpad(to_hex(ed_slice*4),3,'0')||repeat('0',29))::uuid;
  ed_end uuid := (lpad(to_hex(ed_slice*4+3),3,'0')||repeat('f',29))::uuid;
  ed_episodes uuid[];
  ed_shows uuid[];
  ed_rev int;
  ed_texts int;
  ed_review int;
  ed_old int;
BEGIN
  ed_ids:=array(SELECT d.id FROM podiverzum_design.episodes d
       WHERE (d.source_changed_at,d.id)>(ed_time,ed_last) AND d.source_changed_at<=now()
       ORDER BY d.source_changed_at,d.id LIMIT 180);
  IF cardinality(ed_ids)>0 THEN
    ed_last:=ed_ids[cardinality(ed_ids)];
    SELECT source_changed_at INTO ed_time FROM podiverzum_design.episodes WHERE id=ed_last;
  END IF;
  ed_episodes:=array(SELECT unnest(ed_ids) UNION SELECT d.id FROM podiverzum_design.episodes d
    WHERE d.id BETWEEN ed_start AND ed_end);
  ed_shows:=array(SELECT p.id FROM public.podcasts p JOIN podiverzum_design.shows sh ON sh.id=p.id
    WHERE sh.manual_lock IS NOT TRUE AND p.slug=sh.slug AND
      (p.updated_at>=now()-interval '3 hours' OR get_byte(uuid_send(p.id),0)%16=v_slot%16));
  WITH fresh AS MATERIALIZED (
    SELECT e.id,md5('sources:rss:item:'||e.id)::uuid sid,e.updated_at AS stamp,
      CASE WHEN e.episode_url !~* v_bad THEN e.episode_url END AS url,e.title,e.description,
      e.published_at,e.detected_language lang,CASE WHEN e.duration_seconds>0 THEN e.duration_seconds::bigint*1000 END ms,
      jsonb_build_object('apple_url',CASE WHEN e.apple_url !~* v_bad THEN e.apple_url END,
        'spotify_url',CASE WHEN e.spotify_url !~* v_bad THEN e.spotify_url END,
        'youtube_url',CASE WHEN e.youtube_url !~* v_bad THEN e.youtube_url END,
        'youtube_video_id',e.youtube_video_id,'youtube_pairing_status',e.youtube_pairing_status,
        'youtube_paired_at',e.youtube_paired_at,'youtube_match_score',e.youtube_match_score,
        'audio_probe_attempted_at',e.audio_probe_attempted_at,'audio_repaired_at',e.audio_repaired_at,
        'audio_repaired_source',e.audio_repaired_source,'duration_seconds',e.duration_seconds) AS payload,
      'item' AS purpose
    FROM public.episodes e JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id
      AND d.slug=e.slug AND d.source_changed_at=e.updated_at
    WHERE e.id=ANY(ed_episodes)
    UNION ALL
    SELECT p.id,md5('sources:rss:feed:'||p.id)::uuid,p.updated_at,
      CASE WHEN p.rss_url !~* v_bad THEN p.rss_url END,p.title,p.description,NULL,p.language,NULL,
      jsonb_build_object('source',p.source,'publisher_feed_url',CASE WHEN p.publisher_feed_url !~* v_bad THEN p.publisher_feed_url END,
        'website_url',CASE WHEN p.website_url !~* v_bad THEN p.website_url END,
        'apple_url',CASE WHEN p.apple_url !~* v_bad THEN p.apple_url END,
        'spotify_url',CASE WHEN p.spotify_url !~* v_bad THEN p.spotify_url END,
        'youtube_url',CASE WHEN p.youtube_url !~* v_bad THEN p.youtube_url END),'feed'
    FROM public.podcasts p WHERE p.id=ANY(ed_shows)
  ), diff AS MATERIALIZED (
    SELECT f.*,v.revision_no+1 rev,
      (f.stamp>=v.fetched_at AND v.parser_version IN ('podcasts:snapshot:v1','podcasts:shadow:v4',
        'episodes:snapshot:v1','rss:shadow:v5') AND NOT l.manual_lock
        AND (f.purpose='item' OR f.url IS NOT DISTINCT FROM s.canonical_url)
        AND coalesce(f.title,'') !~* v_bad AND coalesce(f.description,'') !~* v_bad) ok
    FROM fresh f
    JOIN podiverzum_design.catalog c ON c.id=f.id AND c.retired_at IS NULL
    JOIN podiverzum_design.sources s ON s.id=f.sid AND s.provider='rss' AND s.resource_kind=f.purpose
    JOIN podiverzum_design.source_links l ON l.id=md5('source_links:rss:'||f.purpose||':'||f.id)::uuid
       AND l.source_id=f.sid AND l.item_id=f.id AND l.valid_to IS NULL
    LEFT JOIN LATERAL (SELECT * FROM podiverzum_design.source_versions x
        WHERE x.source_id=f.sid ORDER BY revision_no DESC LIMIT 1) v ON true
    WHERE (f.url,f.title,f.description,f.published_at,f.lang,f.ms,f.payload-'audio_probe_attempted_at')
       IS DISTINCT FROM (v.source_url,v.title,v.description,v.published_at,v.language,v.duration_ms,
          v.raw_payload-'last_fetched_at'-'audio_probe_attempted_at')
  ), ins AS (
    INSERT INTO podiverzum_design.source_versions(id,source_id,revision_no,fetched_at,fingerprint,source_url,
      title,description,published_at,language,duration_ms,raw_payload,parser_version)
    SELECT md5('rss:shadow:v5:'||sid||':'||rev)::uuid,sid,rev,stamp,
       md5(jsonb_build_array(url,title,description,published_at,lang,ms,payload)::text),
       url,title,description,published_at,lang,ms,payload,'rss:shadow:v5'
    FROM diff WHERE ok ON CONFLICT DO NOTHING RETURNING id
  )
  SELECT (SELECT count(*) FROM ins),count(*)-(SELECT count(*) FROM ins) INTO ed_rev,ed_review FROM diff;

  WITH src AS MATERIALIZED (
    SELECT e.id,'episodes' rel,coalesce(nullif(btrim(e.detected_language),''),'und') lang,
      e.updated_at stamp,e.ai_enrich_prompt_version generator,e.ai_enrich_input_hash ih,
      f.k, f.val, CASE WHEN f.k='ai_summary' THEN coalesce(e.ai_summary_source,'episodes.ai_summary') ELSE 'episodes.'||f.k END method
    FROM public.episodes e JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id
      AND d.slug=e.slug AND d.source_changed_at=e.updated_at
    CROSS JOIN LATERAL (VALUES ('summary',e.summary),('display_title',e.display_title),('ai_summary',e.ai_summary),
      ('seo_title',e.seo_title),('seo_description',e.seo_description)) f(k,val)
    WHERE e.id=ANY(ed_episodes)
    UNION ALL
    SELECT p.id,'podcasts',coalesce(nullif(btrim(p.detected_language),''),nullif(btrim(p.language),''),'und'),
      p.updated_at,p.ai_enrich_prompt_version,p.ai_enrich_input_hash,f.k,f.val,'podcasts.'||f.k
    FROM public.podcasts p CROSS JOIN LATERAL (VALUES ('summary',p.summary),('display_title',p.display_title),
      ('seo_title',p.seo_title),('seo_description',p.seo_description)) f(k,val)
    WHERE p.id=ANY(ed_shows)
  ), diff AS MATERIALIZED (
    SELECT src.*,coalesce(t.revision_no,0)+1 rev,
      (src.val IS NOT NULL AND src.val !~* v_bad AND (t.id IS NULL OR
        (NOT t.active AND NOT t.can_display AND NOT t.can_index AND t.rights='legacy_private'
         AND t.created_at<=src.stamp AND t.id=md5(src.rel||':'||src.id||':'||src.k||
           CASE WHEN t.revision_no=1 THEN '' ELSE ':v5:'||src.lang||':'||t.revision_no END)::uuid))) ok
    FROM src JOIN podiverzum_design.catalog c ON c.id=src.id AND c.retired_at IS NULL
    LEFT JOIN LATERAL (SELECT * FROM podiverzum_design.texts u
        WHERE u.item_id=src.id AND u.text_kind=src.k AND u.lang=src.lang AND u.slot='main'
        ORDER BY u.revision_no DESC LIMIT 1) t ON true
    WHERE src.val IS DISTINCT FROM t.body
  ), ins AS (
    INSERT INTO podiverzum_design.texts(id,item_id,text_kind,lang,slot,revision_no,body,generator_ref,
        input_hash,method,rights,can_index,can_display,active,created_at)
    SELECT md5(rel||':'||id||':'||k||CASE WHEN rev=1 THEN '' ELSE ':v5:'||lang||':'||rev END)::uuid,
       id,k,lang,'main',rev,val,generator,coalesce(nullif(ih,''),'body-md5:'||md5(val)),
       method,'legacy_private',false,false,false,stamp
    FROM diff WHERE ok ON CONFLICT DO NOTHING RETURNING id
  )
  SELECT (SELECT count(*) FROM ins),count(*)-(SELECT count(*) FROM ins) INTO ed_texts,ed_old FROM diff;
  v_note:=v_note||jsonb_build_object('editorial_time',ed_time,'editorial_last',ed_last,
    'editorial_at_limit',cardinality(ed_ids)>=180,'editorial_recent',cardinality(ed_ids),
    'editorial_slice',ed_slice,'rss_versions',ed_rev,'editorial_texts',ed_texts,
    'rss_review',ed_review,'editorial_review',ed_old);
END;
