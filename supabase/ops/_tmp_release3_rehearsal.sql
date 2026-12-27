-- TEMPORARY rolled-back rehearsal: always ends in an error so nothing is saved.
SET LOCAL statement_timeout='280s';
CREATE TEMP TABLE _base(k text PRIMARY KEY, v jsonb) ON COMMIT DROP;
CREATE FUNCTION pg_temp.route(p_route text,p_seed uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=public,extensions,pg_temp AS $f$
DECLARE t0 timestamptz; ids uuid[]; sims float8[]; ms numeric; contrib int; fb text; hidden int; strike int; src vector(768);
BEGIN
 PERFORM set_config('hnsw.iterative_scan','off',true);
 t0:=clock_timestamp();
 IF p_route='similar' THEN SELECT array_agg(episode_id),array_agg(similarity) INTO ids,sims FROM public.similar_episodes(p_seed,6);
 ELSE SELECT array_agg(episode_id),array_agg(similarity) INTO ids,sims FROM public.get_related_episodes_by_embedding(p_seed,6,true); END IF;
 ms:=round(extract(epoch from clock_timestamp()-t0)*1000);
 fb:=current_setting('hnsw.iterative_scan',true);
 SELECT embedding INTO src FROM episode_embeddings WHERE episode_id=p_seed LIMIT 1;
 SELECT count(*) FILTER (WHERE ee.episode_id IS NULL OR abs((1-(ee.embedding::halfvec(768)<=>src::halfvec(768)))-u.s)>1e-4) INTO contrib
   FROM unnest(ids,sims) u(id,s) LEFT JOIN episode_embeddings ee ON ee.episode_id=u.id;
 SELECT count(*) FILTER (WHERE coalesce(e.is_prefetch_placeholder,false) OR e.slug IS NULL OR p.slug IS NULL OR p.language_decision<>'accept_hungarian' OR e.audio_url IS NULL),
        count(*) FILTER (WHERE e.title ~* 'sztrájk|tanár|pedagógus|oktatás')
   INTO hidden,strike FROM unnest(ids) u(id) JOIN episodes e ON e.id=u.id JOIN podcasts p ON p.id=e.podcast_id;
 RETURN jsonb_build_object('n',coalesce(cardinality(ids),0),'ms',ms,'fallback',fb='relaxed_order','chunk_scored',coalesce(contrib,0),'hidden',coalesce(hidden,0),'edu_titles',coalesce(strike,0),'ids',coalesce(to_jsonb(ids),'[]'));
END $f$;
INSERT INTO _base SELECT rt||':'||s, pg_temp.route(rt,s::uuid) FROM unnest(ARRAY['similar','related']) rt, unnest(ARRAY['0008a952-4039-456b-8cad-4c1a1f72be42','006a1064-aa14-420d-937d-5ddb8d7aed86','00ac8d09-b30e-4887-9004-2ef68f0b64d5','01261d99-8e5c-4a15-b18a-7d4c9ed8372c','01ae7943-c363-4f0a-bed8-9397ed994ebb','030ed755-8a96-41c8-872b-c541af038707']) s;
INSERT INTO _base SELECT 'acl', jsonb_object_agg(p.oid::regprocedure::text, p.proacl::text||'|'||pg_get_function_result(p.oid)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('get_related_episodes_by_embedding','similar_episodes');
INSERT INTO _base SELECT 'pol', to_jsonb(md5(string_agg(policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,''),'|' ORDER BY policyname))) FROM pg_policies WHERE tablename='episode_transcripts';
INSERT INTO _base SELECT 'lex', to_jsonb(count(*)||'/'||md5(string_agg(transcript_id::text||chunk_idx||transcript_content_hash||source_class||rights_status,'|' ORDER BY transcript_id,chunk_idx))) FROM episode_transcript_lexical_chunks;
INSERT INTO _base SELECT 'settings', to_jsonb(md5(string_agg(key||value::text,'|' ORDER BY key))) FROM app_settings;
-- Publisher RSS transcript phrase-search pilot. No indexing, publication,
-- setting or transcript data changes in this migration. Server-only.
-- Existing lexical index has no public policy; additionally remove default
-- grants to make the privilege boundary explicit and durable.
REVOKE ALL ON TABLE public.episode_transcript_lexical_chunks FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.episode_transcript_lexical_chunks TO service_role;

-- Latest transcript is determined BEFORE permission checks, so a newer
-- revoked/failed/other-source row cannot silently fall back to an old index.
-- The RSS importer records SHA256 of normalized transcript bytes (UTF8).
-- Unknown, unverifiable or inconsistent hashes abstain; no md5 fallback.
CREATE OR REPLACE FUNCTION public.publisher_transcript_exact_current_v1(p_episode_ids uuid[] DEFAULT NULL)
RETURNS TABLE(episode_id uuid,transcript_id uuid,content_hash text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 WITH latest AS MATERIALIZED (
  SELECT DISTINCT ON (tr.episode_id) tr.episode_id,tr.id,tr.podcast_id,tr.model,tr.status,tr.rights_status,tr.public_display,tr.language,tr.content_hash,tr.transcript
  FROM public.episode_transcripts tr
  WHERE p_episode_ids IS NULL OR tr.episode_id=ANY(p_episode_ids)
  ORDER BY tr.episode_id,tr.updated_at DESC NULLS LAST,tr.created_at DESC NULLS LAST,tr.id DESC
 )
 SELECT t.episode_id,t.id,t.content_hash
 FROM latest t JOIN public.episodes e ON e.id=t.episode_id AND e.podcast_id=t.podcast_id
 JOIN public.podcasts p ON p.id=e.podcast_id
 WHERE t.status='ok' AND t.rights_status='rss_public_index_only' AND t.public_display IS FALSE
 AND public.transcript_source_class_v1(t.model)='publisher_rss_transcript'
 AND lower(t.language) IN('hu','hun','hu-hu')
 AND length(t.transcript) BETWEEN 900 AND 300000 AND t.content_hash ~ '^[0-9a-f]{64}$'
 AND t.content_hash=encode(sha256(convert_to(t.transcript,'UTF8')),'hex')
 AND p.language_decision='accept_hungarian' AND coalesce(p.rss_status,'') NOT IN('failed','inactive')
 AND coalesce(e.is_prefetch_placeholder,false)=false
 AND nullif(btrim(e.slug),'') IS NOT NULL AND nullif(btrim(p.slug),'') IS NOT NULL
 AND NOT public.episode_ingest_excluded_v1(to_jsonb(e))
 AND NOT EXISTS(SELECT 1 FROM public.episode_canonical_mappings m WHERE m.alias_episode_id=e.id AND m.status='active' AND m.alias_podcast_id=m.canonical_podcast_id)
$$;
REVOKE ALL ON FUNCTION public.publisher_transcript_exact_current_v1(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publisher_transcript_exact_current_v1(uuid[]) TO service_role;

-- Narrow replacement for the broad existing index target picker. No raw
-- text in result; maximum 50 IDs, explicitly publisher RSS only.
CREATE OR REPLACE FUNCTION public.publisher_transcript_exact_index_targets_v1(p_limit integer DEFAULT 50)
RETURNS TABLE(episode_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT t.episode_id FROM public.publisher_transcript_exact_current_v1(NULL) t
 WHERE NOT EXISTS(SELECT 1 FROM public.episode_transcript_lexical_chunks c
   WHERE c.episode_id=t.episode_id AND c.transcript_id=t.transcript_id AND c.transcript_content_hash=t.content_hash
     AND c.source_class='publisher_rss_transcript' AND c.rights_status='rss_public_index_only')
 ORDER BY t.episode_id LIMIT least(greatest(coalesce(p_limit,50),1),50)
$$;
REVOKE ALL ON FUNCTION public.publisher_transcript_exact_index_targets_v1(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publisher_transcript_exact_index_targets_v1(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.index_publisher_transcript_exact_v1(p_episode_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE ids uuid[];
BEGIN
 IF cardinality(coalesce(p_episode_ids,'{}')) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'bounded_publisher_ids'; END IF;
 SELECT array_agg(t.episode_id) INTO ids FROM public.publisher_transcript_exact_current_v1(p_episode_ids) t;
 IF cardinality(coalesce(ids,'{}'))=0 THEN RETURN jsonb_build_object('indexed_episodes',0,'chunks',0,'unchanged',0,'skipped_ineligible',cardinality(p_episode_ids)); END IF;
 -- NEVER rely on the older RPC's default which also indexes YouTube!
 RETURN public.index_transcript_lexical_v1(ids,ARRAY['publisher_rss_transcript'],2000,200)
 || jsonb_build_object('skipped_ineligible',cardinality(p_episode_ids)-cardinality(ids));
END $$;
REVOKE ALL ON FUNCTION public.index_publisher_transcript_exact_v1(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.index_publisher_transcript_exact_v1(uuid[]) TO service_role;

-- Public-facing branch is accessed only through the server role, and only
-- after a deliberate config enable + staging verification reference.
-- GIN shortlist uses first/last tokens anywhere across chunks of the SAME
-- transcript/hash (not just one chunk), then re-verifies against the full
-- latest source on the server. This avoids chunk-edge false positives and
-- missed phrases straddling a chunk boundary. Strict token adjacency, no
-- suffix/prefix or semantic matching. SQL returns episode IDs only —
-- no transcript, excerpt, offsets, timestamp, tokens, hit count or model.
CREATE OR REPLACE FUNCTION public.search_publisher_transcript_exact_v1(p_tokens text[],p_limit integer DEFAULT 50)
RETURNS TABLE(episode_id uuid)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE firstq tsquery;lastq tsquery;needle text;ids uuid[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.app_settings WHERE key='search_engine'
   AND value->'publisher_transcript_exact_enabled'='true'::jsonb
   AND nullif(btrim(coalesce(value->>'publisher_transcript_exact_staging_ref','')),'') IS NOT NULL) THEN RETURN; END IF;
 IF cardinality(coalesce(p_tokens,'{}')) NOT BETWEEN 2 AND 12 OR array_lower(p_tokens,1) IS DISTINCT FROM 1
 OR EXISTS(SELECT 1 FROM unnest(p_tokens) AS tokens(t) WHERE t IS NULL OR t !~ '^[a-z0-9]{1,48}$')
 OR length(array_to_string(p_tokens,' ')) NOT BETWEEN 5 AND 160
 OR NOT EXISTS(SELECT 1 FROM unnest(p_tokens) AS tokens(t) WHERE length(t)>=3) THEN RETURN; END IF;
 firstq:=to_tsquery('simple'::regconfig,p_tokens[1]);
 lastq:=to_tsquery('simple'::regconfig,p_tokens[cardinality(p_tokens)]);
 needle:=' '||array_to_string(p_tokens,' ')||' ';
 WITH first_hits AS MATERIALIZED (
  SELECT DISTINCT c.episode_id,c.transcript_id,c.transcript_content_hash
  FROM public.episode_transcript_lexical_chunks c
  WHERE c.source_class='publisher_rss_transcript' AND c.rights_status='rss_public_index_only' AND c.tsv @@ firstq
 ), last_hits AS MATERIALIZED (
  SELECT DISTINCT c.episode_id,c.transcript_id,c.transcript_content_hash
  FROM public.episode_transcript_lexical_chunks c
  WHERE c.source_class='publisher_rss_transcript' AND c.rights_status='rss_public_index_only' AND c.tsv @@ lastq
 ), shortlist AS (
  SELECT DISTINCT f.episode_id FROM first_hits f JOIN last_hits l USING(episode_id,transcript_id,transcript_content_hash)
  ORDER BY f.episode_id LIMIT 200
 )
 SELECT array_agg(s.episode_id) INTO ids FROM shortlist s;
 IF cardinality(coalesce(ids,'{}'))=0 THEN RETURN; END IF;
 RETURN QUERY
 SELECT cur.episode_id
 FROM public.publisher_transcript_exact_current_v1(ids) cur
 JOIN public.episode_transcripts tr ON tr.id=cur.transcript_id AND tr.content_hash=cur.content_hash
 -- Both token candidates must belong to the exact current indexed hash.
 WHERE EXISTS(SELECT 1 FROM public.episode_transcript_lexical_chunks c
  WHERE c.episode_id=cur.episode_id AND c.transcript_id=cur.transcript_id AND c.transcript_content_hash=cur.content_hash
    AND c.source_class='publisher_rss_transcript' AND c.rights_status='rss_public_index_only' AND c.tsv @@ firstq)
 AND EXISTS(SELECT 1 FROM public.episode_transcript_lexical_chunks c
  WHERE c.episode_id=cur.episode_id AND c.transcript_id=cur.transcript_id AND c.transcript_content_hash=cur.content_hash
    AND c.source_class='publisher_rss_transcript' AND c.rights_status='rss_public_index_only' AND c.tsv @@ lastq)
 -- Strip markup/entities as in existing exactPhraseMatch, fold accents and
 -- split on non-alphanumerics. Add spaces at both boundaries.
 AND strpos(' '||btrim(regexp_replace(lower(public.unaccent(regexp_replace(regexp_replace(tr.transcript,'<[^>]+>',' ','g'),'&[a-z#0-9]+;',' ','gi'))),'[^[:alnum:]]+',' ','g'))||' ',needle)>0
 ORDER BY cur.episode_id
 LIMIT least(greatest(coalesce(p_limit,50),1),80);
END $$;
REVOKE ALL ON FUNCTION public.search_publisher_transcript_exact_v1(text[],integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.search_publisher_transcript_exact_v1(text[],integer) TO service_role;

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
SET hnsw.ef_search TO '200'
SET hnsw.iterative_scan TO 'strict_order'
SET hnsw.max_scan_tuples TO '4000'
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

DO $fx$
DECLARE log jsonb:='{}'; r record; a jsonb; b jsonb; rt jsonb:='{}'; n int; n2 int; ms numeric; t0 timestamptz; ptoks text[]; all_t text[]; i int; hit boolean;
 tested int:=0; selfhit int:=0; maxms numeric:=0; summs numeric:=0; maxrows int:=0; trunc_hits int:=0; trunc_tested int:=0; suffix_hits int:=0; rev_hits int:=0;
 cx uuid; ctrid uuid; cpod uuid; ctoks text[]; msg text; other uuid; plan text:=''; muts jsonb:='{}'; q text; ids50 uuid[]; fn text;
BEGIN
 -- ===== recommendation routes after replacement =====
 FOR r IN SELECT k,v FROM _base WHERE k LIKE 'similar:%' OR k LIKE 'related:%' ORDER BY k LOOP
  b:=pg_temp.route(split_part(r.k,':',1),split_part(r.k,':',2)::uuid); a:=r.v;
  rt:=rt||jsonb_build_object(left(r.k,16), format('before n=%s ms=%s fb=%s chunk=%s | after n=%s ms=%s fb=%s chunk=%s hidden=%s edu=%s kept=%s',
    a->>'n',a->>'ms',a->>'fallback',a->>'chunk_scored',b->>'n',b->>'ms',b->>'fallback',b->>'chunk_scored',b->>'hidden',b->>'edu_titles',
    (SELECT count(*) FROM jsonb_array_elements_text(a->'ids') x WHERE x IN (SELECT jsonb_array_elements_text(b->'ids')))));
 END LOOP;
 log:=log||jsonb_build_object('routes',rt);
 log:=log||jsonb_build_object('route_acl_and_result_type_unchanged',(SELECT v FROM _base WHERE k='acl')=(SELECT jsonb_object_agg(p.oid::regprocedure::text, p.proacl::text||'|'||pg_get_function_result(p.oid)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('get_related_episodes_by_embedding','similar_episodes')),
  'routes_reference_episode_chunks',(SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('get_related_episodes_by_embedding','similar_episodes') AND p.prosrc ~ 'episode_chunks'),
  'route_overloads',(SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('get_related_episodes_by_embedding','similar_episodes')),
  'chunk_setting_present',EXISTS(SELECT 1 FROM app_settings WHERE key='verified_related_chunk_candidates_v1'),
  'chunk_default_off_rows',(SELECT count(*) FROM public.verified_related_chunk_candidates_v1('01ae7943-c363-4f0a-bed8-9397ed994ebb')),
  'chunk_unknown_rows',(SELECT count(*) FROM public.verified_related_chunk_candidates_v1('00000000-0000-0000-0000-000000000000')),
  'chunk_fn_anon',has_function_privilege('anon','public.verified_related_chunk_candidates_v1(uuid)','EXECUTE'),
  'chunk_fn_auth',has_function_privilege('authenticated','public.verified_related_chunk_candidates_v1(uuid)','EXECUTE'),
  'chunk_fn_service',has_function_privilege('service_role','public.verified_related_chunk_candidates_v1(uuid)','EXECUTE'));

 -- ===== exact search: privileges and shape =====
 log:=log||jsonb_build_object('lex_table_anon_any',has_table_privilege('anon','public.episode_transcript_lexical_chunks','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  'lex_table_auth_any',has_table_privilege('authenticated','public.episode_transcript_lexical_chunks','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  'lex_table_service_select',has_table_privilege('service_role','public.episode_transcript_lexical_chunks','SELECT'),
  'new_fns_anon_or_auth_or_public_exec',(SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('publisher_transcript_exact_current_v1','publisher_transcript_exact_index_targets_v1','index_publisher_transcript_exact_v1','search_publisher_transcript_exact_v1') AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR p.proacl::text ~ '(^\{|,)=X')),
  'new_fns_service_exec',(SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('publisher_transcript_exact_current_v1','publisher_transcript_exact_index_targets_v1','index_publisher_transcript_exact_v1','search_publisher_transcript_exact_v1') AND has_function_privilege('service_role',p.oid,'EXECUTE')),
  'search_result_type',pg_get_function_result('public.search_publisher_transcript_exact_v1(text[],integer)'::regprocedure),
  'transcript_policies_unchanged',(SELECT v FROM _base WHERE k='pol')=(SELECT to_jsonb(md5(string_agg(policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,''),'|' ORDER BY policyname))) FROM pg_policies WHERE tablename='episode_transcripts'));

 -- ===== corpus facts =====
 CREATE TEMP TABLE _cur ON COMMIT DROP AS SELECT * FROM public.publisher_transcript_exact_current_v1(NULL);
 CREATE TEMP TABLE _latest ON COMMIT DROP AS SELECT DISTINCT ON (tr.episode_id) tr.episode_id,tr.id,tr.podcast_id,tr.model,tr.status,tr.rights_status,tr.content_hash,length(tr.transcript) len,
    (tr.content_hash=encode(sha256(convert_to(tr.transcript,'UTF8')),'hex')) sha_ok
   FROM episode_transcripts tr WHERE tr.episode_id IN (SELECT DISTINCT episode_id FROM episode_transcript_lexical_chunks)
   ORDER BY tr.episode_id,tr.updated_at DESC NULLS LAST,tr.created_at DESC NULLS LAST,tr.id DESC;
 log:=log||jsonb_build_object('indexed_eps',(SELECT count(DISTINCT episode_id) FROM episode_transcript_lexical_chunks),'indexed_chunks',(SELECT count(*) FROM episode_transcript_lexical_chunks),
  'latest_sha_ok',(SELECT count(*) FILTER (WHERE sha_ok)||'/'||count(*) FROM _latest),'len_range',(SELECT min(len)||'-'||max(len) FROM _latest),
  'latest_class_status',(SELECT jsonb_object_agg(k,c) FROM (SELECT public.transcript_source_class_v1(model)||':'||status||':'||rights_status k,count(*) c FROM _latest GROUP BY 1) q),
  'current_visible',(SELECT count(*) FROM _cur),
  'not_visible_reasons',(SELECT jsonb_agg(reason) FROM (SELECT CASE WHEN EXISTS(SELECT 1 FROM episode_canonical_mappings m WHERE m.alias_episode_id=e.id AND m.status='active' AND m.alias_podcast_id=m.canonical_podcast_id) THEN 'same_show_alias' WHEN public.episode_ingest_excluded_v1(to_jsonb(e)) THEN 'ingest_excluded' WHEN coalesce(e.is_prefetch_placeholder,false) THEN 'placeholder' WHEN nullif(btrim(e.slug),'') IS NULL THEN 'no_slug' WHEN p.language_decision<>'accept_hungarian' THEN 'language' WHEN coalesce(p.rss_status,'') IN ('failed','inactive') THEN 'rss_status' ELSE 'other' END reason FROM _latest l JOIN episodes e ON e.id=l.episode_id JOIN podcasts p ON p.id=e.podcast_id WHERE l.episode_id NOT IN (SELECT episode_id FROM _cur)) q),
  'index_targets_missing',(SELECT count(*) FROM public.publisher_transcript_exact_index_targets_v1(50)));
 SELECT array_agg(episode_id) INTO ids50 FROM (SELECT episode_id FROM _cur ORDER BY episode_id LIMIT 50) q;
 log:=log||jsonb_build_object('index_wrapper_rerun',public.index_publisher_transcript_exact_v1(ids50),
  'lex_rows_unchanged_after_rerun',(SELECT v FROM _base WHERE k='lex')=(SELECT to_jsonb(count(*)||'/'||md5(string_agg(transcript_id::text||chunk_idx||transcript_content_hash||source_class||rights_status,'|' ORDER BY transcript_id,chunk_idx))) FROM episode_transcript_lexical_chunks));

 -- ===== known phrases chosen inside the database (never logged) =====
 CREATE TEMP TABLE _ph(episode_id uuid PRIMARY KEY,transcript_id uuid,podcast_id uuid,toks text[]) ON COMMIT DROP;
 FOR r IN SELECT c.episode_id,c.transcript_id,tr.podcast_id,
     string_to_array(btrim(regexp_replace(lower(public.unaccent(regexp_replace(regexp_replace(tr.transcript,'<[^>]+>',' ','g'),'&[a-z#0-9]+;',' ','gi'))),'[^[:alnum:]]+',' ','g')),' ') t
   FROM _cur c JOIN episode_transcripts tr ON tr.id=c.transcript_id LOOP
  all_t:=r.t; n:=cardinality(all_t); ptoks:=NULL;
  FOR i IN greatest(n/2,1)..least(n/2+400,n-3) LOOP
   IF all_t[i] ~ '^[a-z]{5,48}$' AND all_t[i+3] ~ '^[a-z]{5,48}$' AND all_t[i+1] ~ '^[a-z0-9]{1,48}$' AND all_t[i+2] ~ '^[a-z0-9]{1,48}$' THEN ptoks:=all_t[i:i+3]; EXIT; END IF;
  END LOOP;
  IF ptoks IS NOT NULL THEN INSERT INTO _ph VALUES(r.episode_id,r.transcript_id,r.podcast_id,ptoks); END IF;
 END LOOP;
 SELECT _ph.episode_id,_ph.transcript_id,_ph.podcast_id,_ph.toks INTO cx,ctrid,cpod,ctoks FROM _ph ORDER BY episode_id LIMIT 1;
 log:=log||jsonb_build_object('phrases_prepared',(SELECT count(*) FROM _ph),
  'flag_absent_known_phrase_rows',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ctoks,50)));
 UPDATE app_settings SET value=value||'{"publisher_transcript_exact_enabled":true}'::jsonb WHERE key='search_engine';
 log:=log||jsonb_build_object('enabled_without_staging_ref_rows',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ctoks,50)));
 UPDATE app_settings SET value=value||'{"publisher_transcript_exact_enabled":"true","publisher_transcript_exact_staging_ref":"rehearsal"}'::jsonb WHERE key='search_engine';
 log:=log||jsonb_build_object('string_true_flag_rows',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ctoks,50)));
 UPDATE app_settings SET value=value||'{"publisher_transcript_exact_enabled":true,"publisher_transcript_exact_staging_ref":"rehearsal_rolled_back"}'::jsonb WHERE key='search_engine';

 FOR r IN SELECT * FROM _ph ORDER BY episode_id LOOP
  t0:=clock_timestamp();
  SELECT count(*),bool_or(s.episode_id=r.episode_id) INTO n,hit FROM public.search_publisher_transcript_exact_v1(r.toks,50) s;
  ms:=extract(epoch from clock_timestamp()-t0)*1000; tested:=tested+1; summs:=summs+ms; maxms:=greatest(maxms,ms); maxrows:=greatest(maxrows,n);
  IF hit THEN selfhit:=selfhit+1; END IF;
  IF tested<=40 THEN
   trunc_tested:=trunc_tested+1;
   IF EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(r.toks[1:3]||left(r.toks[4],length(r.toks[4])-1),50) s WHERE s.episode_id=r.episode_id) THEN trunc_hits:=trunc_hits+1; END IF;
   IF EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(r.toks[1:3]||(r.toks[4]||'zz'),50) s WHERE s.episode_id=r.episode_id) THEN suffix_hits:=suffix_hits+1; END IF;
   IF EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ARRAY[r.toks[4],r.toks[3],r.toks[2],r.toks[1]],50) s WHERE s.episode_id=r.episode_id) THEN rev_hits:=rev_hits+1; END IF;
  END IF;
 END LOOP;
 log:=log||jsonb_build_object('known_phrase',format('tested=%s self_found=%s avg_ms=%s max_ms=%s max_rows=%s',tested,selfhit,round(summs/greatest(tested,1),1),round(maxms,1),maxrows),
  'negative_variants',format('of %s: truncated_last_word_hits=%s wrong_suffix_hits=%s reversed_order_hits=%s',trunc_tested,trunc_hits,suffix_hits,rev_hits),
  'absent_phrase_rows',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ARRAY['zzqxvk','qqwzxj','vvkkqz'],50)),
  'invalid_one_token',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ctoks[1:1],50)),
  'invalid_uppercase',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ARRAY[upper(ctoks[1]),ctoks[2],ctoks[3],ctoks[4]],50)),
  'invalid_accent',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ARRAY['árvíztűrő','tükörfúrógép'],50)),
  'invalid_operator',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ARRAY[ctoks[1]||':*',ctoks[2]],50)),
  'invalid_13_tokens',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ctoks||ctoks||ctoks||ctoks[1:1],50)),
  'invalid_null',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(NULL,50)),
  'limit_capped_rows',(SELECT count(*) FROM public.search_publisher_transcript_exact_v1(ctoks,100000)));

 -- query plan of the token shortlist
 FOR r IN EXECUTE format('EXPLAIN (ANALYZE,COSTS OFF,TIMING OFF) SELECT DISTINCT c.episode_id FROM public.episode_transcript_lexical_chunks c WHERE c.source_class=''publisher_rss_transcript'' AND c.rights_status=''rss_public_index_only'' AND c.tsv @@ to_tsquery(''simple'',%L)',ctoks[1]) LOOP
  q:=r."QUERY PLAN"; IF q ~ 'idx_etlc|Seq Scan|Execution' THEN plan:=plan||btrim(q)||' ; '; END IF;
 END LOOP;
 log:=log||jsonb_build_object('shortlist_plan',plan);

 -- ===== roles =====
 BEGIN EXECUTE 'SET LOCAL ROLE service_role'; SELECT count(*) INTO n FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx; RAISE EXCEPTION 'SUB:found=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_service_role',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE anon'; SELECT count(*) INTO n FROM public.search_publisher_transcript_exact_v1(ctoks,50); RAISE EXCEPTION 'SUB:LEAK rows=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_anon_fn',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; SELECT count(*) INTO n FROM public.search_publisher_transcript_exact_v1(ctoks,50); RAISE EXCEPTION 'SUB:LEAK rows=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_authenticated_fn',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE anon'; SELECT count(*) INTO n FROM public.episode_transcript_lexical_chunks; RAISE EXCEPTION 'SUB:LEAK rows=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_anon_table',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; SELECT count(*) INTO n FROM public.episode_transcript_lexical_chunks; RAISE EXCEPTION 'SUB:LEAK rows=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_authenticated_table',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE anon'; SELECT count(*) INTO n FROM public.episode_transcripts; RAISE EXCEPTION 'SUB:visible_rows=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_anon_raw_transcripts',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE anon'; SELECT count(*) INTO n FROM public.verified_related_chunk_candidates_v1(cx); RAISE EXCEPTION 'SUB:LEAK rows=%',n; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_anon_chunk_fn',SQLERRM); END;
 BEGIN EXECUTE 'SET LOCAL ROLE anon'; SELECT count(*) INTO n FROM public.similar_episodes('00ac8d09-b30e-4887-9004-2ef68f0b64d5',6); SELECT count(*) INTO n2 FROM public.get_related_episodes_by_embedding('00ac8d09-b30e-4887-9004-2ef68f0b64d5',6,true); RAISE EXCEPTION 'SUB:similar=% related=%',n,n2; EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('as_anon_public_routes',SQLERRM); END;

 -- ===== each change must remove the episode; every change is undone at once =====
 BEGIN UPDATE episode_transcripts SET rights_status='revoked' WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('rights_revoked',SQLERRM); END;
 BEGIN UPDATE episode_transcripts SET status='failed' WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('status_failed',SQLERRM); END;
 BEGIN UPDATE episode_transcripts SET public_display=true WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('public_display_true',SQLERRM); END;
 BEGIN UPDATE episode_transcripts SET content_hash=repeat('0',64) WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('stale_hash',SQLERRM); END;
 BEGIN UPDATE episode_transcripts SET transcript=transcript||' x' WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('text_changed_without_hash',SQLERRM); END;
 BEGIN UPDATE episode_transcripts SET model='supadata-youtube-test' WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('source_class_youtube',SQLERRM); END;
 BEGIN INSERT INTO episode_transcripts(episode_id,podcast_id,model,language,transcript,content_hash,status,rights_status,public_display,updated_at) SELECT episode_id,podcast_id,'rehearsal_other_model',language,'x',md5('x'),'failed',rights_status,false,now()+interval '1 hour' FROM episode_transcripts WHERE id=ctrid; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('newer_failed_transcript',SQLERRM); END;
 BEGIN UPDATE episode_transcript_lexical_chunks SET source_class='youtube_caption' WHERE episode_id=cx; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('index_rows_other_class',SQLERRM); END;
 BEGIN UPDATE episode_transcript_lexical_chunks SET transcript_content_hash=repeat('1',64) WHERE episode_id=cx; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('index_rows_stale_hash',SQLERRM); END;
 BEGIN UPDATE episodes SET is_prefetch_placeholder=true WHERE id=cx; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('episode_placeholder',SQLERRM); END;
 BEGIN UPDATE podcasts SET rss_status='failed' WHERE id=cpod; RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx); EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('show_feed_failed',SQLERRM); END;
 BEGIN
  SELECT e.id INTO other FROM episodes e WHERE e.podcast_id=cpod AND e.id<>cx AND e.slug IS NOT NULL LIMIT 1;
  INSERT INTO episode_canonical_mappings(alias_episode_id,canonical_episode_id,alias_podcast_id,canonical_podcast_id,alias_podcast_slug,alias_episode_slug,canonical_podcast_slug,canonical_episode_slug,match_method,status)
   SELECT cx,other,cpod,cpod,p.slug,e1.slug,p.slug,e2.slug,'exact_guid','active' FROM episodes e1,episodes e2,podcasts p WHERE e1.id=cx AND e2.id=other AND p.id=cpod;
  RAISE EXCEPTION 'SUB:found=%',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx);
 EXCEPTION WHEN OTHERS THEN muts:=muts||jsonb_build_object('same_show_alias',SQLERRM); END;
 muts:=muts||jsonb_build_object('restored_after_all',EXISTS(SELECT 1 FROM public.search_publisher_transcript_exact_v1(ctoks,50) s WHERE s.episode_id=cx));
 log:=log||jsonb_build_object('checks',muts);
 RAISE EXCEPTION 'ROLLED_BACK_REHEARSAL %',jsonb_pretty(log);
END $fx$;
