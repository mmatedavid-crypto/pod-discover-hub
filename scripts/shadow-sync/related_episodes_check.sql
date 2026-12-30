-- EpisodeDetail -> SimilarEpisodes, before React's additional checks. Aggregate only.
-- Run ONE probe (1..7) per fresh read-only transaction. This stable RPC may switch
-- hnsw.iterative_scan for the rest of the transaction on its empty-result retry.
-- 1..6 take the latest eligible episode. Probe 7 uses the third eligible episode
-- as a positive control for verified shared people. Check its bridge count each run.
-- Reuse the public ANN shortlist, show category / label / is_hungarian, policy
-- functions and verified person IDs. Require shadow approval on both sides.
-- Compare private inputs and rerank privately stored vectors without enabling them.
-- A passing replay does not test a private ANN index or replace any access check.
WITH probe AS MATERIALIZED (
  SELECT 1 AS ordinal,
    coalesce(nullif(current_setting('hnsw.iterative_scan',true),''),'off')='off'
    AND NOT coalesce((SELECT value->'enabled'='true'::jsonb FROM public.app_settings
      WHERE key='verified_related_chunk_candidates_v1'),false)
    AND md5(pg_get_functiondef('public.get_related_episodes_by_embedding(uuid,integer,boolean)'::regprocedure))
      ='5486d77a7c86461566b0c58a0d439c2d' AS supported
), requests(ord,slug) AS (
  VALUES (1,'friderikusz-podcast'),(2,'aputest-podcast'),(3,'biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval'),
    (4,'bochkor'),(5,'portfolio-checklist'),(6,'partizan'),(7,'friderikusz-podcast')
), seeds AS MATERIALIZED (
  SELECT p.id pid,e.id FROM probe q JOIN requests r ON r.ord=q.ordinal AND q.supported JOIN public.podcasts p USING(slug) CROSS JOIN LATERAL (
    SELECT ep.id FROM public.episodes ep
    WHERE ep.podcast_id=p.id AND ep.published_at<=now() AND ep.audio_url IS NOT NULL AND ep.is_prefetch_placeholder IS NOT TRUE
      AND EXISTS(SELECT FROM public.episode_embeddings v WHERE v.episode_id=ep.id AND v.podcast_id=ep.podcast_id AND v.embedding IS NOT NULL)
    ORDER BY ep.published_at DESC,ep.id DESC OFFSET CASE WHEN r.ord=7 THEN 2 ELSE 0 END LIMIT 1
  ) e
), actual AS MATERIALIZED (
  SELECT a.episode_id id,a.podcast_id pid,a.ordinality pos,a.similarity,a.final_score,a.slug,a.title,a.podcast_slug,a.podcast_title,a.published_at,a.audio_url
  FROM seeds s CROSS JOIN LATERAL public.get_related_episodes_by_embedding(s.id,8,true) WITH ORDINALITY a
), gate AS MATERIALIZED (
  SELECT s.*,current_setting('hnsw.iterative_scan',true)='relaxed_order' AS fallback FROM seeds s WHERE EXISTS (SELECT FROM actual)
), candidates AS MATERIALIZED (
  SELECT s.id seed,c.episode_id id
  FROM gate s JOIN public.episode_embeddings v ON v.episode_id=s.id
  CROSS JOIN LATERAL (
    SELECT ee.episode_id FROM public.episode_embeddings ee WHERE ee.episode_id<>s.id
      AND (s.fallback IS NOT TRUE OR ee.podcast_id<>s.pid)
    ORDER BY ee.embedding::halfvec(768) <=> v.embedding::halfvec(768) LIMIT 260
  ) c
), ids AS MATERIALIZED (
  SELECT id FROM candidates UNION SELECT id FROM gate
), inputs AS MATERIALIZED (
  SELECT i.id,d.show_id pid,d.slug,d.title,d.published_at,m.url audio_url,sh.slug podcast_slug,sh.title podcast_title,
    sh.status,sh.language_state,p.is_hungarian,p.rank_label,p.category,
    b.embedding::halfvec(768) emb,
    ARRAY(SELECT jsonb_array_elements_text(nullif(coalesce(overlay.data,base.data)#>'{raw_labels,topics}','null'::jsonb))) topics,
    ARRAY(SELECT jsonb_array_elements_text(nullif(coalesce(overlay.data,base.data)#>'{raw_labels,companies}','null'::jsonb))) companies,
    coalesce(length(coalesce(ai.body,su.body,src.description)),0)<80 AS short_text,
    overlay.id IS NOT NULL AS overlaid,overlay.id IS NULL AND base.id IS NULL AS missing_signals,
    coalesce(overlay.captured_at,base.captured_at)<e.updated_at AS signals_older,
    e.topics live_topics,e.companies live_companies,
    (d.show_id,sh.slug,sh.title,d.slug,d.title,d.published_at,m.url,sh.language_state,sh.status)
      IS DISTINCT FROM (e.podcast_id,p.slug,p.title,e.slug,e.title,e.published_at,e.audio_url,p.language_decision,p.rss_status) AS core_diff,
    (ai.body,su.body,src.description) IS DISTINCT FROM (e.ai_summary,e.summary,e.description) AS text_diff,
    coalesce(length(coalesce(e.ai_summary,e.summary,e.description)),0)<80 AS live_short,
    b.id IS NULL OR (b.model,b.input_hash,public.vector_send(b.embedding)) IS DISTINCT FROM
      (v.model,v.content_hash,public.vector_send(v.embedding)) AS vector_diff,
    b.usable OR u.active AS enabled
  FROM ids i
  LEFT JOIN public.episodes e ON e.id=i.id
  LEFT JOIN public.podcasts p ON p.id=e.podcast_id
  LEFT JOIN public.episode_embeddings v ON v.episode_id=i.id
  LEFT JOIN podiverzum_design.episodes d ON d.id=i.id
  LEFT JOIN podiverzum_design.shows sh ON sh.id=d.show_id
  LEFT JOIN podiverzum_design.media m ON m.item_id=d.id AND m.asset_key='audio_url' AND m.asset_kind='audio'
  LEFT JOIN podiverzum_design.evidence base ON base.id=md5('episodes:signals:'||i.id)::uuid AND base.item_id=i.id
    AND base.evidence_kind='episode_signals'
  LEFT JOIN podiverzum_design.evidence overlay ON overlay.id=md5('episodes:current_signals:'||i.id)::uuid
    AND overlay.item_id=i.id AND overlay.evidence_kind='episode_signals:current' AND overlay.source_ref='public.episodes.raw_labels:v7'
  LEFT JOIN podiverzum_design.search_units u ON u.id=md5('search_units:episode_embeddings:'||i.id)::uuid
    AND u.item_id=i.id AND u.unit_type='episode_embedding' AND u.part_no=0
  LEFT JOIN podiverzum_design.embeddings b ON b.id=md5('episode_embeddings:'||i.id)::uuid AND b.unit_id=u.id
    AND b.input_hash=u.input_hash AND b.task='episode_search'
  LEFT JOIN LATERAL (
    SELECT sv.description FROM podiverzum_design.source_versions sv
    WHERE sv.source_id=md5('sources:rss:item:'||i.id)::uuid ORDER BY revision_no DESC LIMIT 1
  ) src ON true
  LEFT JOIN LATERAL (
    SELECT t.body FROM podiverzum_design.texts t WHERE t.item_id=i.id AND t.text_kind='ai_summary'
      AND t.lang=coalesce(nullif(btrim(d.detected_language),''),'und') AND t.slot='main' ORDER BY revision_no DESC LIMIT 1
  ) ai ON true
  LEFT JOIN LATERAL (
    SELECT t.body FROM podiverzum_design.texts t WHERE t.item_id=i.id AND t.text_kind='summary'
      AND t.lang=coalesce(nullif(btrim(d.detected_language),''),'und') AND t.slot='main' ORDER BY revision_no DESC LIMIT 1
  ) su ON true
), data AS MATERIALIZED (
  SELECT x.*,public.recommendation_text_group(x.title,x.podcast_title,x.category,x.topics) grp,
    x.topics IS DISTINCT FROM coalesce(x.live_topics,'{}') AS topic_diff,
    x.companies IS DISTINCT FROM coalesce(x.live_companies,'{}') AS company_diff
  FROM inputs x
), trusted AS MATERIALIZED (
  SELECT g.id,public.verified_episode_person_ids_v1(g.id) verified FROM gate g
), common_people AS MATERIALIZED (
  SELECT c.id,count(DISTINCT m.person_id) n,
    count(DISTINCT m.person_id) FILTER (WHERE EXISTS (
      SELECT FROM podiverzum_design.approved_roles a WHERE a.subject_id=c.seed AND a.object_id=m.person_id
      AND a.scope_key LIKE 'person_episode_mentions:%'
    ) AND EXISTS (
      SELECT FROM podiverzum_design.approved_roles a WHERE a.subject_id=c.id AND a.object_id=m.person_id
      AND a.scope_key LIKE 'person_episode_mentions:%' AND a.relation_id=m.id
    )) approved
  FROM candidates c JOIN trusted t ON t.id=c.seed
  JOIN public.person_episode_mentions m ON m.episode_id=c.id AND m.person_id=ANY(t.verified)
  WHERE m.relevance_status='accepted' AND public.person_review_recorded_v1(m.validation_source)
  GROUP BY c.id
), base AS MATERIALIZED (
  SELECT x.id,x.pid,1-(x.emb <=> s.emb) sim,x.rank_label,x.published_at,x.short_text,
    s.grp src_group,x.grp candidate_group,
    public.recommendation_topic_overlap(s.topics,x.topics) topic_overlap,
    public.recommendation_topic_overlap(s.companies,x.companies) company_overlap,
    coalesce(cp.approved,0) people_overlap
  FROM candidates c JOIN data s ON s.id=c.seed JOIN data x ON x.id=c.id
  LEFT JOIN common_people cp ON cp.id=x.id
  WHERE x.pid<>s.pid AND x.is_hungarian AND x.language_state='accept_hungarian'
    AND coalesce(x.status,'healthy') NOT IN ('failed','inactive') AND x.audio_url IS NOT NULL
    AND x.emb IS NOT NULL AND s.emb IS NOT NULL
), scored AS MATERIALIZED (
  SELECT b.*,
    (sim*1.0
      + CASE rank_label WHEN 'S' THEN 0.05 WHEN 'A' THEN 0.03 WHEN 'B' THEN 0.015 ELSE 0 END
      + CASE WHEN published_at>now()-interval '180 days' THEN 0.03 ELSE 0 END
      + CASE WHEN src_group<>'general' AND candidate_group=src_group THEN 0.03 ELSE 0 END
      + least(topic_overlap*0.05,0.15)
      + least(people_overlap*0.08,0.20)
      + least(company_overlap*0.07,0.18)
      - CASE WHEN short_text THEN 0.05 ELSE 0 END)::float AS score
  FROM base b WHERE public.recommendation_is_compatible_v2(src_group,candidate_group,sim,topic_overlap,
    people_overlap>0 OR company_overlap>0)
), diversified AS (
  SELECT *,row_number() OVER (PARTITION BY pid ORDER BY score DESC,id) rn,
    count(*) OVER (PARTITION BY pid,score) show_ties FROM scored
), ranked AS MATERIALIZED (
  SELECT *,row_number() OVER (ORDER BY score DESC,id) pos,
    count(*) OVER (PARTITION BY score) list_ties
  FROM diversified WHERE rn=1 AND sim>=0.50 ORDER BY score DESC,id LIMIT 8
), compared AS (
  SELECT count(a.id) live_results,count(r.id) replay_results,
    count(*) FILTER(WHERE a.id IS NOT NULL AND NOT EXISTS (SELECT FROM candidates c WHERE c.id=a.id)) outside_pool,
    count(*) FILTER(WHERE r.id IS DISTINCT FROM a.id) position_diff,
    count(*) FILTER(WHERE r.id=a.id AND (r.sim,r.score) IS DISTINCT FROM (a.similarity,a.final_score)) matched_score_diff,
    max(abs(a.final_score-r.score)) FILTER(WHERE r.id=a.id) max_score_delta,
    count(*) FILTER(WHERE r.id=a.id AND r.people_overlap>0) person_results,
    count(*) FILTER(WHERE r.show_ties>1 OR r.list_ties>1) tied,
    count(*) FILTER(WHERE a.id IS NOT NULL AND (a.pid,a.slug,a.title,a.podcast_slug,a.podcast_title,a.published_at,a.audio_url)
      IS DISTINCT FROM (x.pid,x.slug,x.title,x.podcast_slug,x.podcast_title,x.published_at,x.audio_url)) result_diff,
    count(*) FILTER(WHERE a.id IS NOT NULL AND NOT EXISTS (
      SELECT FROM podiverzum_design.routes h WHERE h.item_id=a.id AND h.route_type='canonical' AND h.status_code=200
        AND h.until_at IS NULL AND h.path='/podcast/'||a.podcast_slug||'/'||a.slug
    )) route_diff
  FROM actual a FULL JOIN ranked r USING(pos) LEFT JOIN data x ON x.id=a.id
), checks AS (
  SELECT count(*) inspected,count(*) FILTER(WHERE core_diff) core_diff,count(*) FILTER(WHERE text_diff) text_diff,
    count(*) FILTER(WHERE short_text<>live_short) penalty_diff,
    count(*) FILTER(WHERE vector_diff) vector_diff,count(*) FILTER(WHERE enabled) enabled,
    count(*) FILTER(WHERE overlaid) overlaid,count(*) FILTER(WHERE missing_signals) missing_signals,count(*) FILTER(WHERE topic_diff) topic_diff,
    count(*) FILTER(WHERE company_diff) company_diff,
    count(*) FILTER(WHERE signals_older AND (topic_diff OR company_diff)) older_diff,
    count(*) FILTER(WHERE (topic_diff OR company_diff) AND id IN (SELECT id FROM gate)) source_diff
  FROM data
)
SELECT now() checked_at,probe.*,(SELECT count(*) FROM seeds) seeds,(SELECT fallback FROM gate) fallback,
  (SELECT count(*) FROM candidates) candidates,(SELECT count(*) FROM common_people) person_bridges,
  (SELECT count(*) FROM common_people WHERE n<>approved) bridge_diff,checks.*,compared.*
FROM probe CROSS JOIN checks CROSS JOIN compared;
