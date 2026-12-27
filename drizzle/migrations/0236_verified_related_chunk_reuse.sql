-- Migration pending: Lovable managed migration only. No enabling setting is inserted.
-- Existing live definition fingerprints protect against overwriting unrelated changes.
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('public.get_related_episodes_by_embedding(uuid,integer,boolean)'::regprocedure)) <> '8249a76d23aa240148690285c02d448e' THEN RAISE EXCEPTION 'Existing related route changed; rebase guard before applying'; END IF;
 IF md5(pg_get_functiondef('public.similar_episodes(uuid,integer)'::regprocedure)) <> 'd693443597affdced1287663552be768' THEN RAISE EXCEPTION 'Existing related route changed; rebase guard before applying'; END IF;
END $guard$;
-- Optional, default-off chunk candidate lane. No model calls, raw public output or timestamps.
CREATE OR REPLACE FUNCTION public.verified_related_chunk_candidates_v1(p_source_id uuid)
RETURNS TABLE(eid uuid,pid uuid,sim double precision)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
-- Use the database session's existing ANN defaults. Do not assign extension GUCs
-- at CREATE FUNCTION time: cold managed migration sessions may not have loaded vector.
AS $fn$
BEGIN
 IF NOT COALESCE((SELECT value->'enabled'='true'::jsonb FROM app_settings WHERE key='verified_related_chunk_candidates_v1'),false) THEN RETURN; END IF;
 RETURN QUERY
 WITH src AS MATERIALIZED(
 SELECT e.id,e.podcast_id,c.embedding,ct.cleaned_text,
 public.recommendation_text_group(e.title,p.title,p.category,e.topics) grp
 FROM episode_chunks c join episode_clean_text ct on ct.episode_id=c.episode_id join episodes e on e.id=c.episode_id join podcasts p on p.id=e.podcast_id
 WHERE c.episode_id=p_source_id AND c.model='google/gemini-embedding-001' AND c.chunking_method='char_window_v1' AND c.chunk_idx=0 AND c.chunk_count=1 AND c.embedding IS NOT NULL AND c.char_start=0 AND c.char_end>0 AND c.timestamp_start_seconds IS NULL AND c.timestamp_end_seconds IS NULL AND c.source_transcript_model IS NULL AND c.podcast_id=e.podcast_id AND ct.quality_status IN ('valid','valid_short') AND ct.quality_version='clean_text_quality_v1' AND ct.source_type='rss' AND ct.cleaner_method IN ('deterministic_v4','deterministic_v4+rescue_v1') AND length(btrim(ct.cleaned_text))>=80 AND octet_length(ct.cleaned_text)<=12000 AND octet_length(e.description)<=12000 AND ct.source_hash IN (encode(sha256(convert_to(ct.cleaner_method||'::'||btrim(e.description),'UTF8')),'hex'),encode(sha256(convert_to(ct.cleaner_method||'::rss::'||btrim(e.description),'UTF8')),'hex')) AND c.content='PODCAST: '||p.title||E'\nEPISODE: '||e.title||E'\nCONTENT:\n'||btrim(ct.cleaned_text) AND c.content_hash=encode(sha256(convert_to(c.model||'|0/1|'||c.content,'UTF8')),'hex') AND p.is_hungarian=true AND p.language_decision='accept_hungarian' AND COALESCE(p.rss_status,'healthy') NOT IN ('failed','inactive') AND NOT COALESCE(e.is_prefetch_placeholder,false) AND e.audio_url IS NOT NULL AND e.slug IS NOT NULL AND p.slug IS NOT NULL AND (e.audio_manual_override='keep_internal' OR (COALESCE(e.audio_manual_override,'')<>'external_only' AND COALESCE(e.audio_health_status,'')<>'external_only')) AND NOT EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=e.id AND q.resolved_at IS NULL) AND EXISTS(SELECT 1 FROM episode_cards ec WHERE ec.episode_id=e.id AND ec.podcast_id=e.podcast_id AND ec.slug=e.slug AND ec.audio_url=e.audio_url)
 LIMIT 1
 ), shortlist AS MATERIALIZED(
 SELECT h.episode_id,h.chunk_idx,(1-(h.embedding::halfvec(768)<=>s.embedding::halfvec(768)))::double precision AS similarity
 FROM src s CROSS JOIN LATERAL(
 SELECT x.episode_id,x.chunk_idx,x.embedding FROM episode_chunks x
 WHERE x.episode_id<>s.id AND x.podcast_id<>s.podcast_id
 ORDER BY x.embedding::halfvec(768)<=>s.embedding::halfvec(768) LIMIT 800
 ) h
 ), validated AS MATERIALIZED(
 SELECT e.id,e.podcast_id,z.similarity,p.title,ct.cleaned_text
 FROM shortlist z JOIN episode_chunks c ON c.episode_id=z.episode_id AND c.chunk_idx=z.chunk_idx join episode_clean_text ct on ct.episode_id=c.episode_id join episodes e on e.id=c.episode_id join podcasts p on p.id=e.podcast_id
 CROSS JOIN src s
 WHERE z.similarity>=0.82 AND c.model='google/gemini-embedding-001' AND c.chunking_method='char_window_v1' AND c.chunk_idx=0 AND c.chunk_count=1 AND c.embedding IS NOT NULL AND c.char_start=0 AND c.char_end>0 AND c.timestamp_start_seconds IS NULL AND c.timestamp_end_seconds IS NULL AND c.source_transcript_model IS NULL AND c.podcast_id=e.podcast_id AND ct.quality_status IN ('valid','valid_short') AND ct.quality_version='clean_text_quality_v1' AND ct.source_type='rss' AND ct.cleaner_method IN ('deterministic_v4','deterministic_v4+rescue_v1') AND length(btrim(ct.cleaned_text))>=80 AND octet_length(ct.cleaned_text)<=12000 AND octet_length(e.description)<=12000 AND ct.source_hash IN (encode(sha256(convert_to(ct.cleaner_method||'::'||btrim(e.description),'UTF8')),'hex'),encode(sha256(convert_to(ct.cleaner_method||'::rss::'||btrim(e.description),'UTF8')),'hex')) AND c.content='PODCAST: '||p.title||E'\nEPISODE: '||e.title||E'\nCONTENT:\n'||btrim(ct.cleaned_text) AND c.content_hash=encode(sha256(convert_to(c.model||'|0/1|'||c.content,'UTF8')),'hex') AND p.is_hungarian=true AND p.language_decision='accept_hungarian' AND COALESCE(p.rss_status,'healthy') NOT IN ('failed','inactive') AND NOT COALESCE(e.is_prefetch_placeholder,false) AND e.audio_url IS NOT NULL AND e.slug IS NOT NULL AND p.slug IS NOT NULL AND (e.audio_manual_override='keep_internal' OR (COALESCE(e.audio_manual_override,'')<>'external_only' AND COALESCE(e.audio_health_status,'')<>'external_only')) AND NOT EXISTS(SELECT 1 FROM episode_clean_text_quarantine q WHERE q.episode_id=e.id AND q.resolved_at IS NULL) AND EXISTS(SELECT 1 FROM episode_cards ec WHERE ec.episode_id=e.id AND ec.podcast_id=e.podcast_id AND ec.slug=e.slug AND ec.audio_url=e.audio_url)
 AND public.recommendation_is_compatible_v2(s.grp,public.recommendation_text_group(e.title,p.title,p.category,e.topics),z.similarity,0,false)
 -- Corroboration in the current publisher text on BOTH sides; not AI tags/names.
 AND (SELECT count(*) FROM (
 SELECT DISTINCT word FROM regexp_split_to_table(lower(s.cleaned_text),'[^[:alnum:]]+') t(word)
 WHERE length(word)>=6 AND word NOT IN ('podcast','műsorban','epizód','epizódunk','beszélgetés','következő','elmondta','szerint','minden','valami','nagyon','között','amikor','milyen','hogyan','műsorvezető','adásában','inforádió')
 INTERSECT
 SELECT DISTINCT word FROM regexp_split_to_table(lower(ct.cleaned_text),'[^[:alnum:]]+') t(word)
 ) overlap_words)>=2
 ), diversified AS (
 SELECT v.*,row_number() OVER(PARTITION BY v.podcast_id ORDER BY v.similarity DESC,v.id) rn FROM validated v
 )
 SELECT d.id,d.podcast_id,d.similarity FROM diversified d WHERE d.rn=1
 ORDER BY d.similarity DESC,d.id LIMIT 40;
END
$fn$;
REVOKE ALL ON FUNCTION public.verified_related_chunk_candidates_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.verified_related_chunk_candidates_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_related_episodes_by_embedding(p_episode_id uuid, p_limit integer DEFAULT 8, p_downweight_same_podcast boolean DEFAULT true)
 RETURNS TABLE(episode_id uuid, podcast_id uuid, similarity double precision, final_score double precision, title text, display_title text, slug text, ai_summary text, summary text, description text, published_at timestamp with time zone, audio_url text, image_url text, topics text[], podcast_slug text, podcast_title text, podcast_display_title text, podcast_image_url text, podcast_category text, podiverzum_rank numeric, rank_label text, related_reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE src_embedding vector(768); src_podcast_id uuid; src_topics text[]; src_companies text[]; src_group text; src_person_ids uuid[];
BEGIN
  SELECT ee.embedding, ee.podcast_id INTO src_embedding, src_podcast_id FROM episode_embeddings ee WHERE ee.episode_id=p_episode_id LIMIT 1;
  IF src_embedding IS NULL THEN RETURN; END IF;
  SELECT COALESCE(e.topics,'{}'), COALESCE(e.companies,'{}'),
         public.recommendation_text_group(e.title, pod.title, pod.category, e.topics)
  INTO src_topics, src_companies, src_group
  FROM episodes e JOIN podcasts pod ON pod.id=e.podcast_id WHERE e.id=p_episode_id;
  src_person_ids := public.verified_episode_person_ids_v1(p_episode_id);

  RETURN QUERY
  WITH ep_cand AS (SELECT ee.episode_id AS eid, ee.podcast_id AS pid, (1-((ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768))))::float AS sim
    FROM episode_embeddings ee WHERE ee.episode_id<>p_episode_id ORDER BY (ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768)) LIMIT 260),
  chunk_cand AS (SELECT * FROM public.verified_related_chunk_candidates_v1(p_episode_id)),
  pool AS (SELECT eid, pid, max(sim) AS sim FROM (SELECT * FROM ep_cand UNION ALL SELECT * FROM chunk_cand) u GROUP BY eid, pid),
  base AS (
    SELECT e.id AS eid, e.podcast_id AS pid, p.sim,
      e.title, e.display_title, e.slug, e.ai_summary, e.summary, e.description,
      e.published_at, e.audio_url, e.image_url, COALESCE(e.topics, ARRAY[]::text[]) AS topics,
      pod.slug AS p_slug, pod.title AS p_title, pod.display_title AS p_display_title,
      pod.image_url AS p_image, pod.category AS p_category, pod.podiverzum_rank AS p_rank, pod.rank_label AS p_rank_label,
      (e.podcast_id=src_podcast_id) AS same_pod,
      public.recommendation_topic_overlap(src_topics, e.topics) AS topic_overlap,
      public.verified_person_overlap_v1(src_person_ids, e.id) AS people_overlap,
      public.recommendation_topic_overlap(src_companies, e.companies) AS company_overlap,
      public.recommendation_text_group(e.title, pod.title, pod.category, e.topics) AS candidate_group
    FROM pool p JOIN episodes e ON e.id=p.eid JOIN podcasts pod ON pod.id=e.podcast_id
    WHERE pod.is_hungarian=true AND pod.language_decision='accept_hungarian'
      AND COALESCE(pod.rss_status,'healthy') NOT IN ('failed','inactive') AND e.audio_url IS NOT NULL),
  scored AS (
    SELECT b.*,
      (b.sim*1.0
       + CASE b.p_rank_label WHEN 'S' THEN 0.05 WHEN 'A' THEN 0.03 WHEN 'B' THEN 0.015 ELSE 0 END
       + CASE WHEN b.published_at IS NOT NULL AND b.published_at > now() - interval '180 days' THEN 0.03 ELSE 0 END
       + CASE WHEN src_group<>'general' AND b.candidate_group=src_group THEN 0.03 ELSE 0 END
       + LEAST(b.topic_overlap*0.05, 0.15)
       + LEAST(b.people_overlap*0.08, 0.20)
       + LEAST(b.company_overlap*0.07, 0.18)
       - CASE WHEN COALESCE(length(coalesce(b.ai_summary,b.summary,b.description)),0)<80 THEN 0.05 ELSE 0 END
      )::float AS fscore
    FROM base b WHERE (p_downweight_same_podcast=false OR b.same_pod=false)
      AND public.recommendation_is_compatible_v2(src_group, b.candidate_group, b.sim, b.topic_overlap,
            b.people_overlap > 0 OR b.company_overlap > 0)),
  diversified AS (SELECT s.*, row_number() OVER (PARTITION BY s.pid ORDER BY s.fscore DESC) AS rn_per_pod FROM scored s)
  SELECT d.eid, d.pid, d.sim, d.fscore, d.title, d.display_title, d.slug, d.ai_summary, d.summary, d.description,
    d.published_at, d.audio_url, d.image_url, d.topics,
    d.p_slug, d.p_title, d.p_display_title, d.p_image, d.p_category, d.p_rank, d.p_rank_label,
    CASE WHEN d.people_overlap>0 THEN 'Kapcsolódó személyek alapján.'
         WHEN d.company_overlap>0 THEN 'Kapcsolódó szervezet vagy márka alapján.'
         WHEN d.topic_overlap>0 THEN 'Hasonló témák: ' || array_to_string((ARRAY(SELECT unnest(src_topics) INTERSECT SELECT unnest(d.topics)))[1:3], ', ')
         WHEN d.sim>=0.82 THEN 'Erős tartalmi közelség az epizód-index alapján.'
         ELSE 'Tartalmilag rokon epizód.' END AS related_reason
  FROM diversified d WHERE d.rn_per_pod=1 AND d.sim>=0.50
  ORDER BY d.fscore DESC LIMIT GREATEST(p_limit,1);
  -- recommendation_empty_fallback
  IF NOT FOUND THEN
    PERFORM set_config('hnsw.iterative_scan', 'relaxed_order', true);
    PERFORM set_config('hnsw.max_scan_tuples', '4000', true);
    RETURN QUERY
  WITH ep_cand AS (SELECT ee.episode_id AS eid, ee.podcast_id AS pid, (1-((ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768))))::float AS sim
    FROM episode_embeddings ee WHERE ee.episode_id<>p_episode_id AND ee.podcast_id<>COALESCE(src_podcast_id,'00000000-0000-0000-0000-000000000000'::uuid) ORDER BY (ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768)) LIMIT 260),
  chunk_cand AS (SELECT NULL::uuid AS eid,NULL::uuid AS pid,NULL::double precision AS sim WHERE false),
  pool AS (SELECT eid, pid, max(sim) AS sim FROM (SELECT * FROM ep_cand UNION ALL SELECT * FROM chunk_cand) u GROUP BY eid, pid),
  base AS (
    SELECT e.id AS eid, e.podcast_id AS pid, p.sim,
      e.title, e.display_title, e.slug, e.ai_summary, e.summary, e.description,
      e.published_at, e.audio_url, e.image_url, COALESCE(e.topics, ARRAY[]::text[]) AS topics,
      pod.slug AS p_slug, pod.title AS p_title, pod.display_title AS p_display_title,
      pod.image_url AS p_image, pod.category AS p_category, pod.podiverzum_rank AS p_rank, pod.rank_label AS p_rank_label,
      (e.podcast_id=src_podcast_id) AS same_pod,
      public.recommendation_topic_overlap(src_topics, e.topics) AS topic_overlap,
      public.verified_person_overlap_v1(src_person_ids, e.id) AS people_overlap,
      public.recommendation_topic_overlap(src_companies, e.companies) AS company_overlap,
      public.recommendation_text_group(e.title, pod.title, pod.category, e.topics) AS candidate_group
    FROM pool p JOIN episodes e ON e.id=p.eid JOIN podcasts pod ON pod.id=e.podcast_id
    WHERE pod.is_hungarian=true AND pod.language_decision='accept_hungarian'
      AND COALESCE(pod.rss_status,'healthy') NOT IN ('failed','inactive') AND e.audio_url IS NOT NULL),
  scored AS (
    SELECT b.*,
      (b.sim*1.0
       + CASE b.p_rank_label WHEN 'S' THEN 0.05 WHEN 'A' THEN 0.03 WHEN 'B' THEN 0.015 ELSE 0 END
       + CASE WHEN b.published_at IS NOT NULL AND b.published_at > now() - interval '180 days' THEN 0.03 ELSE 0 END
       + CASE WHEN src_group<>'general' AND b.candidate_group=src_group THEN 0.03 ELSE 0 END
       + LEAST(b.topic_overlap*0.05, 0.15)
       + LEAST(b.people_overlap*0.08, 0.20)
       + LEAST(b.company_overlap*0.07, 0.18)
       - CASE WHEN COALESCE(length(coalesce(b.ai_summary,b.summary,b.description)),0)<80 THEN 0.05 ELSE 0 END
      )::float AS fscore
    FROM base b WHERE (p_downweight_same_podcast=false OR b.same_pod=false)
      AND public.recommendation_is_compatible_v2(src_group, b.candidate_group, b.sim, b.topic_overlap,
            b.people_overlap > 0 OR b.company_overlap > 0)),
  diversified AS (SELECT s.*, row_number() OVER (PARTITION BY s.pid ORDER BY s.fscore DESC) AS rn_per_pod FROM scored s)
  SELECT d.eid, d.pid, d.sim, d.fscore, d.title, d.display_title, d.slug, d.ai_summary, d.summary, d.description,
    d.published_at, d.audio_url, d.image_url, d.topics,
    d.p_slug, d.p_title, d.p_display_title, d.p_image, d.p_category, d.p_rank, d.p_rank_label,
    CASE WHEN d.people_overlap>0 THEN 'Kapcsolódó személyek alapján.'
         WHEN d.company_overlap>0 THEN 'Kapcsolódó szervezet vagy márka alapján.'
         WHEN d.topic_overlap>0 THEN 'Hasonló témák: ' || array_to_string((ARRAY(SELECT unnest(src_topics) INTERSECT SELECT unnest(d.topics)))[1:3], ', ')
         WHEN d.sim>=0.82 THEN 'Erős tartalmi közelség az epizód-index alapján.'
         ELSE 'Tartalmilag rokon epizód.' END AS related_reason
  FROM diversified d WHERE d.rn_per_pod=1 AND d.sim>=0.50
  ORDER BY d.fscore DESC LIMIT GREATEST(p_limit,1);
  END IF;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.similar_episodes(p_episode_id uuid, p_limit integer DEFAULT 6)
 RETURNS TABLE(episode_id uuid, podcast_id uuid, similarity double precision, title text, display_title text, slug text, ai_summary text, summary text, description text, published_at timestamp with time zone, audio_url text, topics text[], podcast_slug text, podcast_title text, podcast_display_title text, podcast_image_url text, podcast_category text, podiverzum_rank numeric, rank_label text, related_reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE src_embedding vector(768); src_podcast_id uuid; src_topics text[]; src_companies text[]; src_group text; src_person_ids uuid[];
BEGIN
  SELECT ee.embedding, ee.podcast_id INTO src_embedding, src_podcast_id FROM episode_embeddings ee WHERE ee.episode_id=p_episode_id LIMIT 1;
  IF src_embedding IS NULL THEN RETURN; END IF;
  SELECT COALESCE(e.topics,'{}'), COALESCE(e.companies,'{}'),
         public.recommendation_text_group(e.title, pod.title, pod.category, e.topics)
  INTO src_topics, src_companies, src_group
  FROM episodes e JOIN podcasts pod ON pod.id=e.podcast_id WHERE e.id=p_episode_id;
  src_person_ids := public.verified_episode_person_ids_v1(p_episode_id);

  RETURN QUERY
  WITH ep_cand AS (SELECT ee.episode_id AS eid, ee.podcast_id AS pid, (1-((ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768))))::float AS sim
    FROM episode_embeddings ee WHERE ee.episode_id<>p_episode_id
      AND ee.podcast_id<>COALESCE(src_podcast_id,'00000000-0000-0000-0000-000000000000'::uuid)
    ORDER BY (ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768)) LIMIT 260),
  chunk_cand AS (SELECT * FROM public.verified_related_chunk_candidates_v1(p_episode_id)),
  pool AS (SELECT eid, pid, max(sim) AS sim FROM (SELECT * FROM ep_cand UNION ALL SELECT * FROM chunk_cand) u GROUP BY eid, pid),
  base AS (
    SELECT e.id AS eid, e.podcast_id AS pid, p.sim,
      e.title, e.display_title, e.slug, e.ai_summary, e.summary, e.description,
      e.published_at, e.audio_url, COALESCE(e.topics, ARRAY[]::text[]) AS topics,
      pod.slug AS p_slug, pod.title AS p_title, pod.display_title AS p_display_title,
      pod.image_url AS p_image, pod.category AS p_category, pod.podiverzum_rank AS p_rank, pod.rank_label AS p_rank_label,
      public.recommendation_topic_overlap(src_topics, e.topics) AS topic_overlap,
      public.verified_person_overlap_v1(src_person_ids, e.id) AS people_overlap,
      public.recommendation_topic_overlap(src_companies, e.companies) AS company_overlap,
      public.recommendation_text_group(e.title, pod.title, pod.category, e.topics) AS candidate_group
    FROM pool p JOIN episodes e ON e.id=p.eid JOIN podcasts pod ON pod.id=e.podcast_id
    WHERE pod.is_hungarian=true AND pod.language_decision='accept_hungarian'
      AND COALESCE(pod.rss_status,'healthy') NOT IN ('failed','inactive') AND e.audio_url IS NOT NULL),
  scored AS (
    SELECT b.*,
      (b.sim
       + CASE b.p_rank_label WHEN 'S' THEN 0.05 WHEN 'A' THEN 0.03 WHEN 'B' THEN 0.015 ELSE 0 END
       + CASE WHEN src_group<>'general' AND b.candidate_group=src_group THEN 0.03 ELSE 0 END
       + LEAST(b.topic_overlap*0.05, 0.15)
       + LEAST(b.people_overlap*0.08, 0.20)
       + LEAST(b.company_overlap*0.07, 0.18)
      )::float AS fscore
    FROM base b
    WHERE public.recommendation_is_compatible_v2(src_group, b.candidate_group, b.sim, b.topic_overlap,
            b.people_overlap > 0 OR b.company_overlap > 0)),
  diversified AS (SELECT s.*, row_number() OVER (PARTITION BY s.pid ORDER BY s.fscore DESC) AS rn_per_pod FROM scored s)
  SELECT d.eid, d.pid, d.sim,
    d.title, d.display_title, d.slug, d.ai_summary, d.summary, d.description,
    d.published_at, d.audio_url, d.topics,
    d.p_slug, d.p_title, d.p_display_title, d.p_image, d.p_category,
    d.p_rank, d.p_rank_label,
    CASE WHEN d.people_overlap>0 THEN 'Kapcsolódó személyek alapján.'
         WHEN d.company_overlap>0 THEN 'Kapcsolódó szervezet vagy márka alapján.'
         WHEN d.topic_overlap>0 THEN 'Hasonló témák: ' || array_to_string((ARRAY(SELECT unnest(src_topics) INTERSECT SELECT unnest(d.topics)))[1:3], ', ')
         WHEN d.sim>=0.82 THEN 'Erős tartalmi közelség az epizód-index alapján.'
         ELSE 'Tartalmilag rokon epizód.' END AS related_reason
  FROM diversified d WHERE d.rn_per_pod=1 AND d.sim>=0.50
  ORDER BY d.fscore DESC LIMIT GREATEST(p_limit,1);
  -- recommendation_empty_fallback
  IF NOT FOUND THEN
    PERFORM set_config('hnsw.iterative_scan', 'relaxed_order', true);
    PERFORM set_config('hnsw.max_scan_tuples', '4000', true);
    RETURN QUERY
  WITH ep_cand AS (SELECT ee.episode_id AS eid, ee.podcast_id AS pid, (1-((ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768))))::float AS sim
    FROM episode_embeddings ee WHERE ee.episode_id<>p_episode_id
      AND ee.podcast_id<>COALESCE(src_podcast_id,'00000000-0000-0000-0000-000000000000'::uuid)
    ORDER BY (ee.embedding::halfvec(768) <=> (src_embedding)::halfvec(768)) LIMIT 260),
  chunk_cand AS (SELECT NULL::uuid AS eid,NULL::uuid AS pid,NULL::double precision AS sim WHERE false),
  pool AS (SELECT eid, pid, max(sim) AS sim FROM (SELECT * FROM ep_cand UNION ALL SELECT * FROM chunk_cand) u GROUP BY eid, pid),
  base AS (
    SELECT e.id AS eid, e.podcast_id AS pid, p.sim,
      e.title, e.display_title, e.slug, e.ai_summary, e.summary, e.description,
      e.published_at, e.audio_url, COALESCE(e.topics, ARRAY[]::text[]) AS topics,
      pod.slug AS p_slug, pod.title AS p_title, pod.display_title AS p_display_title,
      pod.image_url AS p_image, pod.category AS p_category, pod.podiverzum_rank AS p_rank, pod.rank_label AS p_rank_label,
      public.recommendation_topic_overlap(src_topics, e.topics) AS topic_overlap,
      public.verified_person_overlap_v1(src_person_ids, e.id) AS people_overlap,
      public.recommendation_topic_overlap(src_companies, e.companies) AS company_overlap,
      public.recommendation_text_group(e.title, pod.title, pod.category, e.topics) AS candidate_group
    FROM pool p JOIN episodes e ON e.id=p.eid JOIN podcasts pod ON pod.id=e.podcast_id
    WHERE pod.is_hungarian=true AND pod.language_decision='accept_hungarian'
      AND COALESCE(pod.rss_status,'healthy') NOT IN ('failed','inactive') AND e.audio_url IS NOT NULL),
  scored AS (
    SELECT b.*,
      (b.sim
       + CASE b.p_rank_label WHEN 'S' THEN 0.05 WHEN 'A' THEN 0.03 WHEN 'B' THEN 0.015 ELSE 0 END
       + CASE WHEN src_group<>'general' AND b.candidate_group=src_group THEN 0.03 ELSE 0 END
       + LEAST(b.topic_overlap*0.05, 0.15)
       + LEAST(b.people_overlap*0.08, 0.20)
       + LEAST(b.company_overlap*0.07, 0.18)
      )::float AS fscore
    FROM base b
    WHERE public.recommendation_is_compatible_v2(src_group, b.candidate_group, b.sim, b.topic_overlap,
            b.people_overlap > 0 OR b.company_overlap > 0)),
  diversified AS (SELECT s.*, row_number() OVER (PARTITION BY s.pid ORDER BY s.fscore DESC) AS rn_per_pod FROM scored s)
  SELECT d.eid, d.pid, d.sim,
    d.title, d.display_title, d.slug, d.ai_summary, d.summary, d.description,
    d.published_at, d.audio_url, d.topics,
    d.p_slug, d.p_title, d.p_display_title, d.p_image, d.p_category,
    d.p_rank, d.p_rank_label,
    CASE WHEN d.people_overlap>0 THEN 'Kapcsolódó személyek alapján.'
         WHEN d.company_overlap>0 THEN 'Kapcsolódó szervezet vagy márka alapján.'
         WHEN d.topic_overlap>0 THEN 'Hasonló témák: ' || array_to_string((ARRAY(SELECT unnest(src_topics) INTERSECT SELECT unnest(d.topics)))[1:3], ', ')
         WHEN d.sim>=0.82 THEN 'Erős tartalmi közelség az epizód-index alapján.'
         ELSE 'Tartalmilag rokon epizód.' END AS related_reason
  FROM diversified d WHERE d.rn_per_pod=1 AND d.sim>=0.50
  ORDER BY d.fscore DESC LIMIT GREATEST(p_limit,1);
  END IF;
END;
$function$
;
