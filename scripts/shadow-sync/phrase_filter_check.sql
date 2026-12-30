-- Quoted search visitor impact, companion to search_check.sql. Read-only, 12s timeout.
-- Two comparisons against the live RPC. Test UUID ordering using public metadata, then test
-- private field copies using original candidate order. No migration, no AI, no output of text or IDs.
-- Fixed complete single phrases only. SQL approximates JS Unicode word classes.
WITH phrases AS MATERIALIZED (
  SELECT id qid, btrim(regexp_replace(normalize(lower(query),NFC), '[^[:alnum:]]+', ' ', 'g')) raw_phrase
  FROM public.search_quality_items
  WHERE run_id='5b0d414f-8da3-493e-87ac-dcd033014007' AND split='holdout' AND status='done' AND kind='search'
    AND query ~ '^"[^"]+"$' AND length(query)<=300
  ORDER BY id LIMIT 26
), folded AS (
  SELECT qid,raw_phrase,regexp_replace(normalize(raw_phrase,NFKD),U&'[\0300-\036f]','','g') phrase FROM phrases
), qs AS MATERIALIZED (
  SELECT qid,phrase,websearch_to_tsquery('simple','"'||phrase||'"') tsq,
    '('||replace(raw_phrase,' ',' <-> ')||')' ||
      CASE WHEN raw_phrase<>phrase
           THEN ' | ('||replace(phrase,' ',' <-> ')||')' ELSE '' END clean_tsq
  FROM folded WHERE phrase ~ '^[a-z0-9]+( [a-z0-9]+){0,11}$'
), live AS MATERIALIZED (
  SELECT q.qid,a.episode_id id,a.ordinality pos
  FROM qs q CROSS JOIN LATERAL public.search_episodes_hybrid(
    q=>'"'||q.phrase||'"',q_embedding=>NULL,limit_n=>120,lang=>'hu',required_terms=>NULL,
    entity_terms=>NULL,alpha_lex=>1,p_decay_lambda=>0,phrase_terms=>ARRAY[q.phrase]
  ) WITH ORDINALITY a
), clean AS MATERIALIZED (
  SELECT q.qid,c.episode_id id,c.cleaned_text FROM qs q
  CROSS JOIN LATERAL public.search_clean_text_name_candidates(q.clean_tsq,80) c
), publisher AS MATERIALIZED (
  SELECT q.qid,a.episode_id id
  FROM qs q CROSS JOIN LATERAL
    public.search_publisher_transcript_exact_v1(string_to_array(q.phrase,' '),50) a
  WHERE position(' ' IN q.phrase)>0 AND EXISTS (
    SELECT FROM public.app_settings WHERE key='search_engine'
      AND value->'publisher_transcript_exact_enabled'='true'::jsonb
      AND jsonb_typeof(value->'publisher_transcript_exact_staging_ref')='string'
      AND nullif(btrim(coalesce(value->>'publisher_transcript_exact_staging_ref','')),'') IS NOT NULL
  )
), source_inputs AS MATERIALIZED (
  SELECT q.qid,a.id,a.weight,a.eligible,a.boost
  FROM qs q CROSS JOIN LATERAL (
    SELECT e.id,ts_rank_cd(e.search_tsv,q.tsq) weight,
      (s.id IS NOT NULL AND s.language ILIKE 'hu%' AND (s.featured OR s.rss_status IS NULL OR s.rss_status NOT IN ('failed','inactive'))) IS TRUE eligible,
      length(q.phrase)>=3 AND lower(public.unaccent(coalesce(e.title,'')||' '||coalesce(e.display_title,'')))
        LIKE '%'||q.phrase||'%' boost
    FROM public.episodes e LEFT JOIN public.podcasts s ON s.id=e.podcast_id
    WHERE e.search_tsv @@ q.tsq
    ORDER BY weight DESC,e.id LIMIT 300
  ) a
), ranks AS (
  SELECT *,row_number() OVER(PARTITION BY qid ORDER BY weight DESC,id) rk
  FROM source_inputs
), stable AS MATERIALIZED (
  SELECT * FROM (
    SELECT qid,id,row_number() OVER(PARTITION BY qid ORDER BY
      1.0/(60+rk)+CASE WHEN boost THEN 0.15 ELSE 0 END DESC) pos
    FROM ranks WHERE eligible
  ) t WHERE pos<=120
),
-- The union cannot exceed 250 per path (120 + 80 + 50). Use exactly the same clean-text
-- selection and verified publisher IDs on both paths, then simulate the live and guarded reads.
pool AS MATERIALIZED (
  SELECT qid,id FROM live UNION SELECT qid,id FROM stable
  UNION SELECT qid,id FROM clean UNION SELECT qid,id FROM publisher
),
-- Aliases, status, candidate provenance and tag arrays remain controlled by the live source.
hydrated AS MATERIALIZED (
  SELECT k.qid,k.id,a.pos apos,b.pos bpos,q.phrase,p.id IS NOT NULL publisher_hit,
    c.id IS NOT NULL has_clean,(c.id IS NOT NULL OR p.id IS NOT NULL) shared,
    e.published_at,e.slug,e.podcast_id,s.slug show_slug,s.language_decision,s.rss_status,
    coalesce(nullif(btrim(e.detected_language),''),'und') lang,
    coalesce(nullif(btrim(s.detected_language),''),nullif(btrim(s.language),''),'und') show_lang,
    ARRAY[e.title,e.display_title,e.ai_summary,e.summary,e.description,
      c.cleaned_text,s.title,s.display_title]::text[] fields,
    e.topics||e.people||e.companies||e.tickers||e.ingredients tags
  FROM pool k JOIN qs q ON q.qid=k.qid
  JOIN public.episodes e ON e.id=k.id JOIN public.podcasts s ON s.id=e.podcast_id
  LEFT JOIN live a ON a.qid=k.qid AND a.id=k.id
  LEFT JOIN stable b ON b.qid=k.qid AND b.id=k.id
  LEFT JOIN clean c ON c.qid=k.qid AND c.id=k.id
  LEFT JOIN publisher p ON p.qid=k.qid AND p.id=k.id
  WHERE s.language_decision='accept_hungarian'
    AND s.rss_status IS DISTINCT FROM 'failed' AND s.rss_status IS DISTINCT FROM 'inactive'
    AND NOT EXISTS (SELECT FROM public.episode_canonical_mappings x
      WHERE x.alias_episode_id=e.id AND x.status='active' AND x.alias_podcast_id=x.canonical_podcast_id)
),
-- Guarded replay keeps live candidates and positions. Probe private copies by ID only.
-- A cleaner candidate is considered only when selected by the live clean-text RPC.
copies AS MATERIALIZED (
  SELECT h.qid,h.id,d.published_at,
    d.id IS NOT NULL AND sh.id IS NOT NULL AND v.id IS NOT NULL AND sh.language_state=h.language_decision
      AND sh.status IS NOT DISTINCT FROM h.rss_status AND NOT d.is_placeholder
      AND (NOT h.has_clean OR t.clean_body IS NOT NULL) AS eligible,
    ARRAY[d.title,t.display_title,t.ai_summary,t.summary,v.description,
      CASE WHEN h.has_clean THEN t.clean_body END,sh.title,st.body]::text[] fields
  FROM hydrated h
  LEFT JOIN podiverzum_design.episodes d ON d.id=h.id AND d.show_id=h.podcast_id AND d.slug=h.slug
  LEFT JOIN podiverzum_design.shows sh ON sh.id=d.show_id AND sh.slug=h.show_slug
  LEFT JOIN LATERAL (
    SELECT r.id,r.description FROM podiverzum_design.source_versions r
    WHERE r.source_id=md5('sources:rss:item:'||d.id)::uuid ORDER BY revision_no DESC LIMIT 1
  ) v ON true
  LEFT JOIN LATERAL (
    SELECT max(x.body) FILTER(WHERE x.text_kind='display_title') display_title,
      max(x.body) FILTER(WHERE x.text_kind='summary') summary,
      max(x.body) FILTER(WHERE x.text_kind='ai_summary') ai_summary,
      max(x.body) FILTER(WHERE x.text_kind='clean_description' AND x.method LIKE 'deterministic_v4%') clean_body
    FROM (
      SELECT DISTINCT ON (text_kind) text_kind,body,method,active,can_index,can_display,rights
      FROM podiverzum_design.texts WHERE item_id=d.id AND lang=h.lang AND slot='main'
        AND (text_kind IN ('display_title','ai_summary','summary') OR (h.has_clean AND text_kind='clean_description'))
      ORDER BY text_kind,revision_no DESC
    ) x WHERE NOT x.active AND NOT x.can_index AND NOT x.can_display AND x.rights='legacy_private'
  ) t ON true
  LEFT JOIN LATERAL (
    SELECT CASE WHEN NOT active AND NOT can_index AND NOT can_display AND rights='legacy_private' THEN body END body
    FROM podiverzum_design.texts WHERE item_id=sh.id AND text_kind='display_title'
      AND lang=h.show_lang AND slot='main' ORDER BY revision_no DESC LIMIT 1
  ) st ON true
  WHERE h.apos IS NOT NULL OR h.shared
),
-- Two read-only controls on one live candidate. Simulate an absent copy and a stale title.
sample AS MATERIALIZED (
  SELECT * FROM hydrated WHERE apos IS NOT NULL OR shared ORDER BY qid,id LIMIT 1
), scenarios AS (
  SELECT *,false simulated FROM copies
  UNION ALL
  SELECT qid,id,NULL,false,NULL,true FROM sample
  UNION ALL
  SELECT qid,id,published_at,true,ARRAY[coalesce(fields[1],'')||'!']||fields[2:8],true FROM sample
), guarded AS MATERIALIZED (
  SELECT h.qid,h.id,c.simulated,b.usable,
    CASE WHEN b.usable THEN c.fields ELSE h.fields END fields,
    CASE WHEN b.usable THEN c.published_at ELSE h.published_at END published_at
  FROM hydrated h JOIN scenarios c USING(qid,id)
  CROSS JOIN LATERAL (
    SELECT c.eligible IS TRUE AND (c.fields,c.published_at)
      IS NOT DISTINCT FROM (h.fields,h.published_at) usable
  ) b
), controls AS (
  SELECT count(*) simulated_controls,count(*) FILTER(WHERE NOT g.usable AND
    (g.fields,g.published_at) IS NOT DISTINCT FROM (h.fields,h.published_at)) passed_controls
  FROM guarded g JOIN sample h USING(qid,id) WHERE g.simulated
), checked AS MATERIALIZED (
  SELECT h.qid,h.id,h.apos,h.bpos,h.shared,x.replay,
    coalesce(date_trunc('milliseconds',x.published_at),to_timestamp(0)) published,
    coalesce(m.priority,CASE WHEN h.publisher_hit THEN 2 END) priority
  FROM hydrated h LEFT JOIN (SELECT * FROM guarded WHERE NOT simulated) g USING(qid,id)
  CROSS JOIN LATERAL (VALUES
    (false,h.fields,h.published_at),
    (true,g.fields,g.published_at)
  ) x(replay,fields,published_at)
  -- Same-field token sequence, title first, then other metadata. Tags are individual fields.
  LEFT JOIN LATERAL (
    SELECT CASE WHEN f.ord<=2 THEN 0 ELSE 1 END priority
    FROM unnest(x.fields||h.tags) WITH ORDINALITY AS f(body,ord)
    WHERE f.body IS NOT NULL AND strpos(' '||regexp_replace(
      regexp_replace(normalize(lower(regexp_replace(regexp_replace(f.body,'<[^>]+>',' ','g'),
        '&[a-z#0-9]+;',' ','gi')),NFKD),U&'[\0300-\036f]','','g'),
      '[^[:alnum:]]+',' ','g')||' ',' '||h.phrase||' ')>0
    ORDER BY f.ord LIMIT 1
  ) m ON true
  WHERE NOT x.replay OR g.id IS NOT NULL
), verified AS MATERIALIZED (
  SELECT k.qid,k.id,k.priority,f.side,row_number() OVER(PARTITION BY f.side,k.qid
    ORDER BY k.priority,f.pos NULLS LAST,k.published DESC,k.id) place
  FROM checked k CROSS JOIN LATERAL (VALUES
    ('live',k.apos,false),('stable',k.bpos,false),('guarded',k.apos,true)
  ) f(side,pos,replay)
  WHERE k.priority IS NOT NULL AND k.replay=f.replay AND (f.pos IS NOT NULL OR k.shared)
),
-- SearchPage.tsx requests limit 80. Compare default episode results before category or sort overrides.
-- All stages except guarded_80 compare against UUID ordering. guarded_80 retains the actual RPC order.
members AS MATERIALIZED (
  SELECT qid,id,a.place live_place,b.place stable_place
  FROM (SELECT * FROM verified WHERE side='live') a
  FULL JOIN (SELECT * FROM verified WHERE side='stable') b USING(qid,id)
), replay AS (
  SELECT qid,id,a.place live_place,b.place guarded_place
  FROM (SELECT * FROM verified WHERE side='live') a
  FULL JOIN (SELECT * FROM verified WHERE side='guarded') b USING(qid,id)
), stages AS (
  SELECT 'lexical_120' stage,qid,id,a.pos live_place,b.pos stable_place
  FROM live a FULL JOIN stable b USING(qid,id)
  UNION ALL
  SELECT 'all_verified',* FROM members
  UNION ALL
  SELECT 'visitor_80',qid,id,CASE WHEN live_place<=80 THEN live_place END,
    CASE WHEN stable_place<=80 THEN stable_place END FROM members WHERE live_place<=80 OR stable_place<=80
  UNION ALL
  SELECT 'top_10',qid,id,CASE WHEN live_place<=10 THEN live_place END,
    CASE WHEN stable_place<=10 THEN stable_place END FROM members WHERE live_place<=10 OR stable_place<=10
  UNION ALL
  SELECT 'guarded_80',qid,id,CASE WHEN live_place<=80 THEN live_place END,
    CASE WHEN guarded_place<=80 THEN guarded_place END FROM replay WHERE live_place<=80 OR guarded_place<=80
)
SELECT now() checked_at, (SELECT count(*) FROM qs) queries,(SELECT count(*) FROM publisher) publisher_ids,
  (SELECT count(*) FROM guarded WHERE NOT simulated AND usable) matched_copies,
  (SELECT count(*) FROM guarded WHERE NOT simulated AND NOT usable) live_fallbacks,
  (SELECT simulated_controls FROM controls) simulated_controls,(SELECT passed_controls FROM controls) passed_controls,
  (SELECT count(*) FROM clean) clean_positions, stage,
  count(DISTINCT qid) hit_queries,count(live_place) live_positions,count(stable_place) replay_positions,
  count(*) FILTER(WHERE stable_place IS NULL) live_only,
  count(*) FILTER(WHERE live_place IS NULL) replay_only,
  count(DISTINCT qid) FILTER(WHERE live_place IS NULL OR stable_place IS NULL) changed_sets,
  count(DISTINCT qid) FILTER(WHERE live_place IS DISTINCT FROM stable_place) changed_lists,
  count(DISTINCT qid) FILTER(WHERE live_place IS DISTINCT FROM stable_place
    AND (live_place=1 OR stable_place=1)) changed_first,
  count(*) FILTER(WHERE live_place IS NOT NULL AND live_place IS DISTINCT FROM stable_place) displaced_live
FROM stages GROUP BY stage ORDER BY CASE stage WHEN 'lexical_120' THEN 1 WHEN 'all_verified' THEN 2
  WHEN 'visitor_80' THEN 3 WHEN 'top_10' THEN 4 ELSE 5 END;
