-- SimilarPodcasts on PodcastDetail requests eight and hides fewer than three.
-- Read-only, aggregate rehearsal. Only the live side uses public tables.
-- The two sides share the immutable compatibility rule and the transaction clock.
-- Each input group contributes a deterministic live seed. A separate seed lacks
-- an embedding. Run batches using OFFSET 0, 4, 8, ... inside probes until all
-- eligible_groups are covered. Corpus metrics and the control repeat each time.
-- A NULL rec_group needs the live text fallback. Reject any unsupported_groups,
-- missing controls or incomplete coverage rather than certifying that path here.
-- Deliberately use private episodes for episode_cards statistics. Do not serve
-- the copied vectors, labels, descriptions or links. Return counts only.
-- The RPC has no tie breaker. Use its actual ordinality and flag private ties.
WITH policy AS MATERIALIZED (
  SELECT md5(pg_get_functiondef('public.get_similar_podcasts_by_embedding(uuid,integer)'::regprocedure))
      ='3c9e8f652ff2e66af7cb724b6235d61b'
    AND md5(pg_get_functiondef('public.recommendation_is_compatible_v2(text,text,double precision,integer,boolean)'::regprocedure))
      ='cab582069570034dfdf84c0a51c6fdc5'
    AND md5(pg_get_functiondef('public.recommendation_text_group(text,text,text,text[])'::regprocedure))
      ='890453939204feff58633a5eca32a78d' AS supported
), live AS MATERIALIZED (
  SELECT p.id,v.content_hash,v.model,v.embedding,v.top_topics,v.rec_group,
    (p.is_hungarian AND p.language_decision='accept_hungarian'
      AND coalesce(p.rss_status,'healthy') NOT IN ('failed','inactive')
      AND coalesce(p.shadow_rank_components->>'health_state','') NOT IN
        ('rss_url_not_found','needs_manual_rss_review','confirmed_dead','quarantined_spam')
      AND p.rank_label IN ('S','A','B','C','D')) IS TRUE AS eligible
  FROM public.podcast_embeddings v JOIN public.podcasts p ON p.id=v.podcast_id
), shadow AS MATERIALIZED (
  SELECT s.id,s.title,s.slug,s.featured,s.status,v.embedding,v.input_hash,v.model,u.active,v.usable,
    e.data->>'rec_group' rec_group,
    CASE WHEN jsonb_typeof(e.data->'top_topics')='array'
      THEN ARRAY(SELECT jsonb_array_elements_text(e.data->'top_topics')) END top_topics,
    (o.data IS NOT NULL) has_overlay,
    r.raw_label rank_label,(r.data->>'podiverzum_rank')::numeric podiverzum_rank,
    (l.data->>'is_hungarian'='true' AND s.language_state='accept_hungarian'
      AND coalesce(s.status,'healthy') NOT IN ('failed','inactive')
      AND coalesce(coalesce(o.data->'shadow_rank_components',h.data->'shadow_rank_components')->>'health_state','') NOT IN
        ('rss_url_not_found','needs_manual_rss_review','confirmed_dead','quarantined_spam')
      AND r.raw_label IN ('S','A','B','C','D')) IS TRUE AS eligible
  FROM podiverzum_design.shows s
  CROSS JOIN LATERAL (
    SELECT a.id,a.active,a.input_hash,a.recipe FROM podiverzum_design.search_units a
    WHERE a.id=md5('search_units:podcast_embeddings:'||s.id)::uuid AND a.item_id=s.id
      AND a.unit_type='show_embedding' AND a.part_no=0 OFFSET 0
  ) u
  CROSS JOIN LATERAL (
    SELECT a.embedding,a.input_hash,a.model,a.usable FROM podiverzum_design.embeddings a
    WHERE a.id=md5('podcast_embeddings:'||s.id)::uuid AND a.unit_id=u.id AND a.input_hash=u.input_hash
      AND a.task='podcast_similarity' AND a.embedding IS NOT NULL OFFSET 0
  ) v
  CROSS JOIN LATERAL (
    SELECT a.data FROM podiverzum_design.evidence a
    WHERE a.id=md5('podcast_embeddings:evidence:'||s.id)::uuid AND a.item_id=s.id
      AND a.evidence_kind='vector_origin' AND a.source_ref=u.id::text
      AND u.recipe='podcast_embeddings:v'||(a.data->>'content_version') OFFSET 0
  ) e
  CROSS JOIN LATERAL (
    SELECT a.data FROM podiverzum_design.evidence a
    WHERE a.id=md5('podcasts:show_language:'||s.id)::uuid AND a.item_id=s.id AND a.evidence_kind='show_language' OFFSET 0
  ) l
  CROSS JOIN LATERAL (
    SELECT a.raw_label,a.data FROM podiverzum_design.evidence a
    WHERE a.id=md5('podcasts:show_rank:'||s.id)::uuid AND a.item_id=s.id AND a.evidence_kind='show_rank' OFFSET 0
  ) r
  CROSS JOIN LATERAL (
    SELECT a.data FROM podiverzum_design.evidence a
    WHERE a.id=md5('podcasts:show_shadow_rank:'||s.id)::uuid AND a.item_id=s.id AND a.evidence_kind='show_shadow_rank' OFFSET 0
  ) h
  LEFT JOIN LATERAL (
    SELECT a.data FROM podiverzum_design.evidence a
    WHERE a.id=md5('podcasts:current_shadow_rank:'||s.id)::uuid AND a.item_id=s.id
      AND a.evidence_kind='show_shadow_rank:current' AND a.source_ref='public.podcasts.shadow_rank_components.health_state:v7'
      AND (a.data->'shadow_rank_components') ? 'health_state' OFFSET 0
  ) o ON true
), live_topics AS MATERIALIZED (
  SELECT t,count(DISTINCT id)<=greatest(30,0.15*(SELECT count(top_topics) FROM live)) rare
  FROM live CROSS JOIN LATERAL unnest(top_topics) f(t) GROUP BY t
), shadow_topics AS MATERIALIZED (
  SELECT t,count(DISTINCT id)<=greatest(30,0.15*(SELECT count(top_topics) FROM shadow)) rare
  FROM shadow CROSS JOIN LATERAL unnest(top_topics) f(t) GROUP BY t
), inputs AS (
  SELECT count(l.id) live_vectors,count(s.id) private_vectors,
    count(*) FILTER(WHERE s.id IS NULL AND d.id IS NOT NULL) missing_in_scope,
    count(*) FILTER(WHERE s.id IS NULL AND d.id IS NULL) outside_scope,
    count(*) FILTER(WHERE l.id IS NULL) extra_vectors,
    count(*) FILTER(WHERE l.eligible) live_candidates,count(*) FILTER(WHERE s.eligible) private_candidates,
    count(*) FILTER(WHERE coalesce(l.eligible,false)<>coalesce(s.eligible,false)) eligibility_drift,
    count(*) FILTER(WHERE s.id IS NOT NULL AND (l.content_hash,l.model,l.top_topics,l.rec_group,public.vector_send(l.embedding))
      IS DISTINCT FROM (s.input_hash,s.model,s.top_topics,s.rec_group,public.vector_send(s.embedding))) vector_drift,
    count(*) FILTER(WHERE s.active OR s.usable) activated,
    count(*) FILTER(WHERE s.id IS NOT NULL AND s.rec_group IS NULL) unsupported_groups,
    count(*) FILTER(WHERE s.has_overlay) overlays
  FROM live l FULL JOIN shadow s USING(id) LEFT JOIN podiverzum_design.shows d ON d.id=l.id
), probes AS MATERIALIZED (
  (SELECT DISTINCT ON (l.rec_group) l.id seed,l.rec_group
   FROM live l WHERE l.eligible AND (SELECT supported FROM policy)
   ORDER BY l.rec_group,l.id OFFSET 0 LIMIT 4)
  UNION
  (SELECT p.id,NULL::text FROM public.podcasts p LEFT JOIN live l ON l.id=p.id
   WHERE l.id IS NULL AND p.language_decision='accept_hungarian' AND p.rss_status='active'
     AND (SELECT supported FROM policy)
   ORDER BY p.id LIMIT 1)
), actual AS MATERIALIZED (
  SELECT p.seed,r.* FROM probes p
  CROSS JOIN LATERAL public.get_similar_podcasts_by_embedding(p.seed,8) WITH ORDINALITY r
), seeds AS MATERIALIZED (
  SELECT s.id seed,s.embedding,s.rec_group,
    ARRAY(SELECT f.t FROM unnest(s.top_topics) f(t) JOIN shadow_topics st USING(t) WHERE st.rare) uncommon
  FROM shadow s JOIN probes p ON p.seed=s.id
), candidates AS MATERIALIZED (
  SELECT p.seed,p.rec_group src,c.*,
    (SELECT count(*)::int FROM unnest(c.top_topics) t WHERE t=ANY(p.uncommon)) shared
  FROM seeds p CROSS JOIN LATERAL (
    SELECT s.id,s.rec_group,s.top_topics,s.rank_label,1-(s.embedding<=>p.embedding) sim
    FROM shadow s WHERE s.eligible AND s.id<>p.seed
    ORDER BY s.embedding<=>p.embedding,s.id LIMIT 80
  ) c
), compatible AS MATERIALIZED (
  SELECT * FROM candidates c WHERE sim>=0.55
    AND public.recommendation_is_compatible_v2(src,rec_group,sim,shared,false)
), stats AS MATERIALIZED (
  SELECT d.id,a.n,a.latest FROM (SELECT DISTINCT id FROM compatible) d
  CROSS JOIN LATERAL (
    SELECT count(*)::int n,max(e.published_at) latest FROM podiverzum_design.episodes e WHERE e.show_id=d.id
  ) a
), scored AS (
  SELECT c.seed,c.id,c.sim,s.n,s.latest,
    c.sim + CASE WHEN c.rec_group=c.src THEN 0.03 ELSE 0 END + least(c.shared,4)*0.015
      + CASE c.rank_label WHEN 'S' THEN 0.05 WHEN 'A' THEN 0.035 WHEN 'B' THEN 0.02 WHEN 'C' THEN 0.01 ELSE 0 END
      + CASE WHEN s.latest>now()-interval '60 days' THEN 0.02 ELSE 0 END
      + CASE WHEN s.n>=20 THEN 0.01 ELSE 0 END final_score
  FROM compatible c JOIN stats s USING(id)
  WHERE c.rank_label<>'D' OR s.latest>now()-interval '120 days'
), expected AS MATERIALIZED (
  SELECT * FROM (
    SELECT *,row_number() OVER (PARTITION BY seed ORDER BY final_score DESC,id) ordinality,
      count(*) OVER (PARTITION BY seed,final_score) tied FROM scored
  ) ranked WHERE ordinality<=8
), cards AS MATERIALIZED (
  SELECT d.id,s.title,s.slug,s.featured,s.status,s.podiverzum_rank,s.rank_label,
    t.body display_title,m.body summary,f.description,i.url image_url,c.raw_label category,
    f.raw_payload->>'apple_url' apple_url,f.raw_payload->>'spotify_url' spotify_url,
    f.raw_payload->>'youtube_url' youtube_url,f.raw_payload->>'website_url' website_url
  FROM (SELECT DISTINCT id FROM expected) d JOIN shadow s USING(id)
  LEFT JOIN LATERAL (
    SELECT a.body FROM podiverzum_design.texts a WHERE a.id=md5('podcasts:'||d.id||':display_title')::uuid
      AND a.item_id=d.id AND a.text_kind='display_title' OFFSET 0
  ) t ON true
  LEFT JOIN LATERAL (
    SELECT a.body FROM podiverzum_design.texts a WHERE a.id=md5('podcasts:'||d.id||':summary')::uuid
      AND a.item_id=d.id AND a.text_kind='summary' OFFSET 0
  ) m ON true
  LEFT JOIN LATERAL (
    SELECT a.description,a.raw_payload FROM podiverzum_design.source_versions a
    WHERE a.id=md5('source_versions:rss:feed:'||d.id)::uuid AND a.source_id=md5('sources:rss:feed:'||d.id)::uuid OFFSET 0
  ) f ON true
  LEFT JOIN LATERAL (
    SELECT a.url FROM podiverzum_design.media a WHERE a.id=md5('media:image_url:'||d.id)::uuid
      AND a.item_id=d.id AND a.asset_kind='cover' OFFSET 0
  ) i ON true
  LEFT JOIN LATERAL (
    SELECT a.raw_label FROM podiverzum_design.evidence a WHERE a.id=md5('podcasts:category:evidence:'||d.id)::uuid
      AND a.item_id=d.id AND a.evidence_kind='show_category' OFFSET 0
  ) c ON true
), by_probe AS (
  SELECT p.seed,p.rec_group,count(a.id) old_n,count(e.id) new_n,
    count(*) FILTER(WHERE a.id IS DISTINCT FROM e.id) position_drift,
    count(*) FILTER(WHERE e.tied>1) ties,
    count(*) FILTER(WHERE (a.similarity,a.final_score) IS DISTINCT FROM (e.sim,e.final_score)) score_drift,
    count(*) FILTER(WHERE (a.episode_count,a.latest_episode_at) IS DISTINCT FROM (e.n,e.latest)) episode_drift,
    count(*) FILTER(WHERE (a.title,a.display_title,a.slug,a.summary,a.description,a.image_url,a.category,
        a.apple_url,a.spotify_url,a.youtube_url,a.website_url,a.featured,a.rss_status,a.podiverzum_rank,a.rank_label)
      IS DISTINCT FROM (c.title,c.display_title,c.slug,c.summary,c.description,c.image_url,c.category,
        c.apple_url,c.spotify_url,c.youtube_url,c.website_url,c.featured,c.status,c.podiverzum_rank,c.rank_label)) card_drift
  FROM probes p LEFT JOIN (actual a FULL JOIN expected e USING(seed,ordinality)) USING(seed)
  LEFT JOIN cards c ON c.id=e.id GROUP BY p.seed,p.rec_group
), results AS (
  SELECT count(*) probes,(SELECT count(DISTINCT rec_group) FROM live WHERE eligible) eligible_groups,
    count(rec_group) groups_checked,
    count(*) FILTER(WHERE rec_group IS NOT NULL AND NOT EXISTS (SELECT FROM seeds s WHERE s.seed=b.seed)) missing_seeds,
    count(*) FILTER(WHERE rec_group IS NULL) controls,
    count(*) FILTER(WHERE rec_group IS NULL AND (old_n<>0 OR new_n<>0)) control_drift,
    count(*) FILTER(WHERE old_n=0) empty_rpc,
    count(*) FILTER(WHERE old_n>=3) visible_rails,count(*) FILTER(WHERE (old_n>=3)<>(new_n>=3)) visibility_drift,
    sum(old_n) live_items,sum(new_n) private_items,sum(position_drift) position_drift,sum(ties) tied_items,
    sum(score_drift) score_drift,sum(episode_drift) episode_drift,sum(card_drift) card_drift
  FROM by_probe b
)
SELECT now() checked_at,(SELECT supported FROM policy) supported,inputs.*,
  (SELECT count(*) FROM live_topics l FULL JOIN shadow_topics s USING(t)
    WHERE l.rare<>s.rare OR l.t IS NULL) shared_topic_rule_drift,
  results.* FROM inputs CROSS JOIN results;
