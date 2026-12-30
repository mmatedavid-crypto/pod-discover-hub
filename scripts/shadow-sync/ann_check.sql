-- First ANN pass of get_related_episodes_by_embedding, before score adjustments.
-- Fixed publication cutoff. The independent panel uses the first 256 private shows
-- by UUID (four most recent episodes each) and 48 episodes from each control show.
-- Exact half-vector distances on that panel plus the live shortlist can prove
-- missed neighbors, but cannot estimate full-catalog recall. No client filters,
-- chunk candidates, retry branch or changes to the disabled private vectors.
WITH controls AS MATERIALIZED (
  SELECT timestamptz '2026-12-30 13:00:00+00' AS cutoff,
    vector_dims('[1,2]'::vector) AS vector_loaded
), seeds AS MATERIALIZED (
  SELECT f.ord,p.id pid,e.id,v.embedding::halfvec(768) emb
  FROM (VALUES (1,'friderikusz-podcast'),(2,'portfolio-checklist')) f(ord,slug)
  JOIN public.podcasts p USING(slug) CROSS JOIN controls q
  CROSS JOIN LATERAL (
    SELECT ep.id FROM public.episodes ep
    WHERE ep.podcast_id=p.id AND ep.published_at<=q.cutoff AND ep.audio_url IS NOT NULL AND ep.is_prefetch_placeholder IS NOT TRUE
      AND EXISTS(SELECT FROM public.episode_embeddings z WHERE z.episode_id=ep.id AND z.podcast_id=ep.podcast_id AND z.embedding IS NOT NULL)
    ORDER BY ep.published_at DESC,ep.id DESC LIMIT 1
  ) e JOIN public.episode_embeddings v ON v.episode_id=e.id
), shortlist AS MATERIALIZED (
  SELECT s.ord,h.episode_id id,h.podcast_id pid,h.sim
  FROM seeds s CROSS JOIN LATERAL (
    SELECT v.episode_id,v.podcast_id,1-(v.embedding::halfvec(768) <=> s.emb) sim
    FROM public.episode_embeddings v WHERE v.episode_id<>s.id
    ORDER BY v.embedding::halfvec(768) <=> s.emb LIMIT 260
  ) h
), scope AS MATERIALIZED (
  (SELECT p.id,4 n FROM podiverzum_design.shows p ORDER BY p.id LIMIT 256)
  UNION ALL SELECT pid,48 FROM seeds
), panel AS MATERIALIZED (
  SELECT DISTINCT d.id FROM scope sc CROSS JOIN controls q CROSS JOIN LATERAL (
    SELECT x.id FROM podiverzum_design.episodes x WHERE x.show_id=sc.id AND x.published_at<=q.cutoff
    ORDER BY x.published_at DESC,x.id DESC LIMIT sc.n
  ) d
), ids AS MATERIALIZED (
  SELECT id FROM panel UNION SELECT id FROM shortlist UNION SELECT id FROM seeds
), private_vectors AS MATERIALIZED (
  SELECT i.id,c.show_id pid,c.vec,c.enabled
  FROM ids i CROSS JOIN LATERAL (
    SELECT d.show_id,b.embedding::halfvec(768) vec,b.usable OR u.active enabled
    FROM podiverzum_design.episodes d
    JOIN podiverzum_design.search_units u ON u.id=md5('search_units:episode_embeddings:'||i.id)::uuid
      AND u.item_id=d.id AND u.unit_type='episode_embedding' AND u.part_no=0
    JOIN podiverzum_design.embeddings b ON b.id=md5('episode_embeddings:'||i.id)::uuid AND b.unit_id=u.id
      AND b.input_hash=u.input_hash AND b.task='episode_search'
    WHERE d.id=i.id AND b.embedding IS NOT NULL LIMIT 1
  ) c
), distances AS MATERIALIZED (
  SELECT s.ord,e.id,e.pid,s.pid source_pid,1-(v.vec <=> e.vec) sim,
    a.id IS NOT NULL live_hit,a.sim live_sim,a.pid live_pid,p.id IS NOT NULL in_panel
  FROM seeds s JOIN private_vectors v ON v.id=s.id CROSS JOIN private_vectors e
  LEFT JOIN panel p ON p.id=e.id LEFT JOIN shortlist a ON a.id=e.id AND a.ord=s.ord
  WHERE s.id<>e.id AND (p.id IS NOT NULL OR a.id IS NOT NULL)
), ranked AS (
  SELECT d.*,row_number() OVER (PARTITION BY ord ORDER BY sim DESC,id) r,
    row_number() OVER (PARTITION BY ord,pid=source_pid ORDER BY sim DESC,id) r_group
  FROM distances d
), live AS MATERIALIZED (
  SELECT ord,count(*) live_n,count(*) FILTER(WHERE pid<>source_pid) live_cross,min(sim) floor,
    min(sim) FILTER(WHERE pid<>source_pid) cross_floor
  FROM shortlist a JOIN (SELECT ord,pid source_pid FROM seeds) s USING(ord)
  GROUP BY ord
), omissions AS MATERIALIZED (
  -- Confirm an omitted vector really occurs in the public corpus at this distance.
  SELECT r.ord,count(*) confirmed,
    count(*) FILTER(WHERE r.pid<>r.source_pid) confirmed_cross
  FROM ranked r JOIN live l USING(ord) JOIN seeds s USING(ord)
  CROSS JOIN LATERAL (
    SELECT 1 FROM public.episode_embeddings z
    WHERE z.episode_id=r.id AND z.podcast_id=r.pid AND z.episode_id<>s.id
      AND 1-(z.embedding::halfvec(768) <=> s.emb)=r.sim LIMIT 1
  ) witness
  WHERE NOT r.live_hit AND r.sim>l.floor GROUP BY r.ord
), findings AS MATERIALIZED (
  SELECT r.ord,count(*) exact_pool,count(*) FILTER(WHERE r.in_panel) independent_pool,
    count(*) FILTER(WHERE live_hit) matched,
    count(*) FILTER(WHERE live_hit AND (pid,sim) IS DISTINCT FROM (live_pid,live_sim)) live_diff,
    count(*) FILTER(WHERE r.r<=10) exact_top10,
    count(*) FILTER(WHERE r.r<=10 AND NOT live_hit) top10_missing,
    count(*) FILTER(WHERE r.r_group<=8 AND pid<>source_pid) exact_cross8,
    count(*) FILTER(WHERE r.r_group<=8 AND pid<>source_pid AND NOT live_hit) cross8_missing,
    count(*) FILTER(WHERE NOT live_hit AND r.sim>l.floor) above_live_floor,
    count(*) FILTER(WHERE NOT live_hit AND pid<>source_pid AND r.sim>l.cross_floor) above_cross_floor
  FROM ranked r JOIN live l USING(ord) GROUP BY r.ord
)
SELECT now() checked_at,s.ord,current_setting('hnsw.ef_search',true) ef_search,
  current_setting('hnsw.iterative_scan',true) iterative_scan,
  (SELECT count(*) FROM panel) panel_size,(SELECT count(*) FROM private_vectors WHERE enabled) enabled,
  v.vec IS NOT DISTINCT FROM s.emb AS seed_match,l.live_n,l.live_cross,l.live_n-f.matched missing_copies,
  f.live_diff,f.independent_pool,f.exact_pool,f.exact_top10,f.top10_missing,
  f.exact_cross8,f.cross8_missing,f.above_live_floor,f.above_cross_floor,
  coalesce(o.confirmed,0) confirmed,coalesce(o.confirmed_cross,0) confirmed_cross
FROM seeds s LEFT JOIN private_vectors v ON v.id=s.id LEFT JOIN live l ON l.ord=s.ord LEFT JOIN findings f ON f.ord=s.ord
LEFT JOIN omissions o ON o.ord=s.ord
ORDER BY s.ord;
