-- ROLLBACK ONLY. Second, nonzero-episode foreign purge rehearsal.
-- Run only after guard migration is verified and the exact zero-episode canary passes.
-- No COMMIT path, no durable content backup. Owner source proof:
-- https://lexfridman.com/podcast/ links original RSS + Apple 1434243584 +
-- Spotify 2MAi0BvDc6GTFvKFPXnkCL; publisher corpus is English.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL TIME ZONE 'UTC';
SET LOCAL statement_timeout='90s';
CREATE TEMP TABLE purge_expected(table_name text primary key,n bigint,h text,predicate text,delete_order integer) ON COMMIT DROP;
INSERT INTO purge_expected VALUES
('episode_cards',5,'c60999945d1f763475e49bde97664aca', 'episode_id IN (SELECT id FROM purge_episodes) OR podcast_id IN (SELECT id FROM purge_scope)',20),
('episode_clean_text',5,'4c5b27bfbe36ba57513ad52897c0694b', 'episode_id IN (SELECT id FROM purge_episodes)',20),
('episode_derivation_state',5,'2ef84e6c6cad8dbc42e909541b7fabdd', 'episode_id IN (SELECT id FROM purge_episodes)',20),
('episode_embeddings',5,'beb5208f94a7b5536a8e7bdef7d4624a', 'episode_id IN (SELECT id FROM purge_episodes) OR podcast_id IN (SELECT id FROM purge_scope)',20),
('episode_extracted_topics',28,'300deac315bb2f09b1481fcbf53b0725', 'episode_id IN (SELECT id FROM purge_episodes)',20),
('episode_organization_map',24,'8cf985e869d972b323d94373776b97dd', 'episode_id IN (SELECT id FROM purge_episodes) OR podcast_id IN (SELECT id FROM purge_scope)',20),
('episode_spotify_meta',5,'f944881cf14cd164d1b04224beb48a58', 'episode_id IN (SELECT id FROM purge_episodes) OR podcast_id IN (SELECT id FROM purge_scope)',20),
('episode_topic_map',3,'657c07e88e32607d943bc84cfd1e8824', 'episode_id IN (SELECT id FROM purge_episodes)',20),
('episodes',5,'218599b3ee801f1bb0b0f9c3cc198cdd', 'podcast_id IN (SELECT id FROM purge_scope)',90),
('person_episode_mentions',9,'58103998d1708f7bc13bd2a5ca53039b', 'episode_id IN (SELECT id FROM purge_episodes) OR podcast_id IN (SELECT id FROM purge_scope)',20),
('person_extractor_episode_inputs',5,'8deb13d3692a46936c79af5046004f42', 'episode_id IN (SELECT id FROM purge_episodes)',20),
('person_podcast_map',9,'207947d24426a5302c2ecda52cc916cd', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_channel_meta',1,'159846f035e22e562da73ecf733e2928', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_charts',1,'7e2733fd1187c0629ce303e130306dec', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_embeddings',1,'2634d9b9f8948448741f34a56354d4a4', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_topic_map',3,'1ae214e059cbf7b3242ef29d967c89b9', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_youtube_candidate_recheck_state',1,'76c298e4e27c272e8172fc6073969bef', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_youtube_candidates',5,'b514ca6b7524e82246bbd7ff2a0f9cb9', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcast_youtube_first_party_state',1,'9874e13652ea350f68cc42e487487a18', 'podcast_id IN (SELECT id FROM purge_scope)',20),
('podcasts',1,'d0324236ef8403cf25dd6b1ba73e0a8f', 'id IN (SELECT id FROM purge_scope)',100),
('pi_feed_staging',1,'b863997027135afe4155efe803e124f8', 'public.feed_url_key_v1(rss_url) IN (SELECT rss FROM purge_scope)',10),
('podcast_language_cleanup_log',1,'6a3f7781bd5fdf73be2e17744e4ce82f', 'podcast_id IN (SELECT id FROM purge_scope) OR public.feed_url_key_v1(rss_url) IN (SELECT rss FROM purge_scope)',20);
CREATE TEMP TABLE purge_backup(table_name text,row_data jsonb) ON COMMIT DROP;
CREATE TEMP TABLE purge_report(table_name text primary key,rows_count bigint) ON COMMIT DROP;
CREATE TEMP TABLE purge_scope(id uuid primary key,rss text,apple text,spotify text) ON COMMIT DROP;
INSERT INTO purge_scope VALUES('becb56d1-1666-4b32-a85d-972652d8774e','https://lexfridman.com/feed/podcast','1434243584','2MAi0BvDc6GTFvKFPXnkCL');
CREATE TEMP TABLE purge_episodes(id uuid primary key) ON COMMIT DROP;
INSERT INTO purge_episodes VALUES ('193fb7d1-5e50-43c3-b732-2f3aa0113ae1'),('90c980e3-3ecd-4e56-bc4e-e0c86cf9b4cb'),('92489088-125d-40e9-b96c-1bce48b29552'),('9fd22208-4084-43ee-9850-3fa5a06e051e'),('a6567d83-502d-4192-9891-3a6fa9e806e8');
CREATE TEMP VIEW purge_allids AS SELECT id FROM purge_scope UNION ALL SELECT id FROM purge_episodes;
CREATE TEMP TABLE purge_people_control(id uuid primary key,h text) ON COMMIT DROP;
-- Existing entity identities must not be deleted or modified as collateral.
INSERT INTO purge_people_control SELECT DISTINCT p.id,md5(to_jsonb(p)::text)
FROM public.people p JOIN public.person_episode_mentions m ON m.person_id=p.id
WHERE m.episode_id IN(SELECT id FROM purge_episodes);
CREATE FUNCTION pg_temp.purge_direct_relation_check(post_delete boolean)
RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $guard$
DECLARE q record; cnt bigint; target_query text;
BEGIN
  FOR q IN SELECT table_name,column_name,data_type FROM information_schema.columns c
    JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name IN ('episode_id','podcast_id','target_id','seed_episode_id','known_podcast_id','canonical_podcast_id','alias_podcast_id','from_podcast_id','to_podcast_id','canonical_episode_id','alias_episode_id')
    AND c.data_type IN ('uuid','text','character varying') ORDER BY table_name,column_name
  LOOP
    target_query:=CASE WHEN q.column_name='target_id' THEN 'purge_allids' WHEN q.column_name LIKE '%episode_id' THEN 'purge_episodes' ELSE 'purge_scope' END;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I IN(SELECT id::%s FROM pg_temp.%I)',q.table_name,q.column_name,CASE q.data_type WHEN 'uuid' THEN 'uuid' ELSE 'text' END,target_query) INTO cnt;
    IF cnt>0 AND (post_delete OR NOT EXISTS(SELECT 1 FROM pg_temp.purge_expected x WHERE x.table_name=q.table_name)) THEN
      RAISE EXCEPTION 'unexpected scoped relation %.% count %',q.table_name,q.column_name,cnt;
    END IF;
  END LOOP;
END $guard$;
DO $preflight$
DECLARE q record; cnt bigint; actual_hash text; scope_id uuid;
BEGIN
  SELECT id INTO scope_id FROM purge_scope;
  PERFORM pg_advisory_xact_lock(hashtextextended('foreign-show-purge:'||scope_id::text,0));
  PERFORM 1 FROM public.podcasts WHERE id=scope_id FOR UPDATE;
  PERFORM 1 FROM public.episodes WHERE podcast_id=scope_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=scope_id AND p.language_decision='reject_foreign' AND NOT p.is_hungarian AND
      md5(jsonb_build_array(p.id,p.title,p.description,p.rss_url,p.publisher_feed_url,p.spotify_id,p.apple_url,p.language_decision,p.is_hungarian,p.language_evidence,p.language_rejection_reason)::text)='3cbe4902348822257d92797a2e53023f'
      AND p.language_evidence->'manual_correction'->>'audit_verdict'='foreign_verified'
      AND p.language_evidence->'manual_correction'->>'verified_decision'='reject_foreign'
      AND p.language_evidence->'manual_correction'->>'reason'='Verified foreign publisher feed and real episode corpus; excluded from HU, retained without deletion under deployed manual-decision and cleanup protection.') THEN
    RAISE EXCEPTION 'exact source/decision CAS changed';
  END IF;
  SELECT md5(coalesce(jsonb_agg(jsonb_build_array(e.id,e.title,e.description,e.guid,e.published_at,e.episode_url) ORDER BY e.id)::text,'[]')),count(*) INTO actual_hash,cnt
  FROM public.episodes e WHERE e.podcast_id=scope_id;
  IF actual_hash<>'4c23d75ad154885cf119af4b10a2f08e' OR cnt<>5 OR EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=scope_id AND e.id NOT IN(SELECT id FROM purge_episodes)) THEN RAISE EXCEPTION 'episode source/identity CAS changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.episodes e WHERE e.podcast_id=scope_id AND (e.youtube_video_id IS NOT NULL OR e.youtube_url IS NOT NULL))
    OR EXISTS(SELECT 1 FROM public.rss_url_history WHERE podcast_id=scope_id) THEN RAISE EXCEPTION 'new source alias/video review required'; END IF;
  -- Any live provider/item lease or job must be settled independently. Unexpected
  -- terminal rows also require updated manifest, not hidden cleanup.
  IF EXISTS(SELECT 1 FROM public.ai_enrichment_jobs WHERE target_id IN(SELECT id FROM purge_allids))
    OR EXISTS(SELECT 1 FROM public.legacy_editorial_review_items WHERE episode_id IN(SELECT id FROM purge_episodes))
    OR EXISTS(SELECT 1 FROM public.promo_editorial_review_items WHERE episode_id IN(SELECT id FROM purge_episodes))
    OR EXISTS(SELECT 1 FROM public.person_relevance_batch_items WHERE episode_id IN(SELECT id FROM purge_episodes))
    OR EXISTS(SELECT 1 FROM public.episode_enrichment_pilot_items WHERE episode_id IN(SELECT id FROM purge_episodes))
  THEN RAISE EXCEPTION 'work item now exists; separate reviewed settlement required'; END IF;
  IF EXISTS(SELECT 1 FROM public.podcasts p,purge_scope s WHERE p.id<>s.id AND
    (public.feed_url_key_v1(p.rss_url)=s.rss OR public.feed_url_key_v1(p.publisher_feed_url)=s.rss OR
      p.spotify_id=s.spotify OR substring(p.apple_url from '/id([0-9]+)(?:[/?#]|$)')=s.apple))
    OR EXISTS(SELECT 1 FROM public.rss_url_history h,purge_scope s WHERE h.podcast_id<>s.id AND
      (public.feed_url_key_v1(h.old_url)=s.rss OR public.feed_url_key_v1(h.new_url)=s.rss)) THEN RAISE EXCEPTION 'shared feed/platform identity'; END IF;
  IF EXISTS(SELECT 1 FROM public.podcast_feed_blocklist b,purge_scope s WHERE b.rss_url_key=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_show_identity_blocks_v1 b,purge_scope s WHERE (b.identity_kind='apple_show' AND b.identity_key=s.apple) OR (b.identity_kind='spotify_show' AND b.identity_key=s.spotify)) THEN RAISE EXCEPTION 'existing block state changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.discovery_queue d,purge_scope s WHERE public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.podcast_discovery_leads d,purge_scope s WHERE public.feed_url_key_v1(d.rss_url)=s.rss OR d.apple_id=s.apple OR d.spotify_id=s.spotify)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261007 d,purge_scope s WHERE d.id=s.id OR public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261013_podcasts d,purge_scope s WHERE d.id=s.id OR public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261013_episodes d WHERE d.podcast_id=scope_id OR d.id IN(SELECT id FROM purge_episodes))
    OR EXISTS(SELECT 1 FROM public.search_query_cache c WHERE c.rerank->'ids' ?| ARRAY(SELECT id::text FROM purge_episodes) OR c.rerank->'why' ?| ARRAY(SELECT id::text FROM purge_episodes))
  THEN RAISE EXCEPTION 'unexpected prior source/cache/backup; separate reviewed manifest required'; END IF;
  PERFORM pg_temp.purge_direct_relation_check(false);
  -- Shared people currently private and zero HU-visible counts; no cache change is needed.
  IF (SELECT count(*) FROM purge_people_control)<>9 OR EXISTS(SELECT 1 FROM public.people p JOIN purge_people_control c ON c.id=p.id WHERE p.is_public OR p.is_indexable OR p.gated_episode_count<>0 OR p.gated_podcast_count<>0) THEN RAISE EXCEPTION 'entity control scope changed'; END IF;
  FOR q IN SELECT * FROM purge_expected ORDER BY table_name LOOP
    EXECUTE format('INSERT INTO purge_backup SELECT %L,to_jsonb(x) FROM (SELECT * FROM public.%I WHERE %s FOR UPDATE) x',q.table_name,q.table_name,q.predicate);
    SELECT count(*),md5(coalesce(string_agg(row_data::text,E'\n' ORDER BY row_data::text),'')) INTO cnt,actual_hash FROM purge_backup WHERE table_name=q.table_name;
    IF cnt<>q.n OR actual_hash<>q.h THEN RAISE EXCEPTION 'exact dependency CAS changed %',q.table_name; END IF;
  END LOOP;
END $preflight$;
SAVEPOINT purge_attempt;
DO $apply$
DECLARE q record; cnt bigint; scope_id uuid; scope_feed text; scope_apple text; scope_spotify text;
BEGIN
  SELECT id,rss,apple,spotify INTO scope_id,scope_feed,scope_apple,scope_spotify FROM purge_scope;
  INSERT INTO public.podcast_feed_blocklist(rss_url_key,rss_url,title,reason,blocked_by) VALUES(scope_feed,scope_feed,NULL,'owner_confirmed_foreign','award_foreign_purge_v1');
  INSERT INTO public.foreign_show_identity_blocks_v1(identity_kind,identity_key) VALUES('apple_show',scope_apple),('spotify_show',scope_spotify);
  FOR q IN SELECT * FROM purge_expected ORDER BY delete_order,table_name LOOP
    EXECUTE format('DELETE FROM public.%I WHERE %s',q.table_name,q.predicate);
    GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>q.n THEN RAISE EXCEPTION 'delete count drift %',q.table_name; END IF;
    INSERT INTO purge_report VALUES(q.table_name,cnt);
  END LOOP;
  PERFORM pg_temp.purge_direct_relation_check(true);
  IF EXISTS(SELECT 1 FROM purge_people_control c LEFT JOIN public.people p ON p.id=c.id WHERE p.id IS NULL OR md5(to_jsonb(p)::text)<>c.h) THEN RAISE EXCEPTION 'shared person data changed'; END IF;
  INSERT INTO public.podcast_language_cleanup_log(podcast_id,title,rss_url,deletion_reason,deleted_related_episode_count,deleted_embedding_count,evidence)
  VALUES(scope_id,NULL,scope_feed,'owner_confirmed_foreign:exact_identity_blocked',5,6,'{"decision":"reject_foreign"}');
  INSERT INTO public.podcasts(id,title,slug,rss_url) VALUES('8d0d44c6-0d92-43c0-8333-000000000011','rollback canary','rollback-lex-feed','https://lexfridman.com/feed/podcast/');
  GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'feed reimport succeeded'; END IF;
  INSERT INTO public.podcasts(id,title,slug,rss_url,apple_url) VALUES('8d0d44c6-0d92-43c0-8333-000000000012','rollback canary','rollback-lex-apple','https://example.invalid/foreign-apple','https://podcasts.apple.com/us/podcast/lex-fridman-podcast/id1434243584');
  GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'Apple reimport succeeded'; END IF;
  INSERT INTO public.podcasts(id,title,slug,rss_url,spotify_id) VALUES('8d0d44c6-0d92-43c0-8333-000000000013','rollback canary','rollback-lex-spotify','https://example.invalid/foreign-spotify',scope_spotify);
  GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'Spotify reimport succeeded'; END IF;
END $apply$;
SELECT table_name,rows_count FROM purge_report ORDER BY table_name;
ROLLBACK TO SAVEPOINT purge_attempt;
DO $verify_rollback$
DECLARE q record; cnt bigint; actual_hash text;
BEGIN
  FOR q IN SELECT * FROM purge_expected ORDER BY table_name LOOP
    EXECUTE format('SELECT count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\n'' ORDER BY to_jsonb(x)::text),'''')) FROM public.%I x WHERE %s',q.table_name,q.predicate) INTO cnt,actual_hash;
    IF cnt<>q.n OR actual_hash<>q.h THEN RAISE EXCEPTION 'rollback mismatch %',q.table_name; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.podcast_feed_blocklist b,purge_scope s WHERE b.rss_url_key=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_show_identity_blocks_v1 b,purge_scope s WHERE (b.identity_kind='apple_show' AND b.identity_key=s.apple) OR (b.identity_kind='spotify_show' AND b.identity_key=s.spotify))
  THEN RAISE EXCEPTION 'rollback left deletion identifiers'; END IF;
  IF EXISTS(SELECT 1 FROM purge_people_control c LEFT JOIN public.people p ON p.id=c.id WHERE p.id IS NULL OR md5(to_jsonb(p)::text)<>c.h) THEN RAISE EXCEPTION 'shared person rollback mismatch'; END IF;
END $verify_rollback$;
SELECT 'rollback_verified' AS result,count(*) AS original_rows FROM purge_backup;
ROLLBACK;
