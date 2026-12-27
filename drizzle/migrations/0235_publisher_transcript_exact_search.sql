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
