-- ROLLBACK ONLY. Exact canary for owner-requested foreign content purge.
-- Prerequisite: managed guard migration 20261227233000 deployed and verified.
-- No COMMIT path in this artifact. Do not remove rollback until a separate reviewed
-- release has reproduced the exact scope, active-job checks, and backup plan.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL TIME ZONE 'UTC';
SET LOCAL statement_timeout='90s';
CREATE TEMP TABLE purge_expected(table_name text primary key,n bigint,h text,key_column text,delete_order integer) ON COMMIT DROP;
INSERT INTO purge_expected VALUES
('podcasts',1,'3644c52b0d202d8c33612ae0d381576e', 'id',100),
('podcast_channel_meta',1,'e89ad633f751cf7f8a872edf1281fbad', 'podcast_id',20),
('podcast_charts',1,'7498bb2314db3d0c8a3f5494d05d4cf0', 'podcast_id',20),
('podcast_embeddings',1,'5ea6ed13168353c47dc624ae412e0e6d', 'podcast_id',20),
('podcast_language_review_queue',1,'46ca6cdc80208959239501c88b7ecb91', 'podcast_id',20),
('podcast_youtube_candidate_recheck_state',1,'7466ca9383e6520b5dc7ddd76fc864e2', 'podcast_id',20),
('podcast_youtube_candidates',3,'5f11444306eb2c14f4a1bdec341725af', 'podcast_id',20),
('podcast_youtube_first_party_state',1,'1e09b4c1f90e2f0e19f60ec0b0081975', 'podcast_id',20),
('pi_feed_staging',1,'4af41df227b71f47a87daa83bc0098ff', 'rss_url',10);
CREATE TEMP TABLE purge_backup(table_name text,row_data jsonb) ON COMMIT DROP;
CREATE TEMP TABLE purge_report(table_name text primary key,rows_count bigint) ON COMMIT DROP;
CREATE TEMP TABLE purge_scope(id uuid primary key,rss text,apple text,spotify text) ON COMMIT DROP;
INSERT INTO purge_scope VALUES('3b0711a3-2aff-45b9-bd12-efe67417e856','https://feeds.megaphone.fm/david-senra','1836497887','7jVjHrQJCbgruHkhrFi94A');
-- The source was independently confirmed by the show owner's current site links:
-- https://www.davidsenra.com/podcast -> exact Apple + Spotify IDs above.
-- Stored earlier publisher RSS review and matching feed ID are also present.
DO $preflight$
DECLARE q record; cnt bigint; actual_hash text; scope_id uuid; scope_feed text; k text; expected_count bigint; match_sql text;
BEGIN
  SELECT id,rss INTO scope_id,scope_feed FROM purge_scope;
  PERFORM pg_advisory_xact_lock(hashtextextended('foreign-show-purge:'||scope_id::text,0));
  -- Lock target before checking exact metadata/source; preserve manual marker unchanged.
  PERFORM 1 FROM public.podcasts WHERE id=scope_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.podcasts p WHERE p.id=scope_id AND p.language_decision='reject_foreign' AND NOT p.is_hungarian AND
      md5(jsonb_build_array(p.id,p.title,p.description,p.rss_url,p.publisher_feed_url,p.spotify_id,p.apple_url,p.language_decision,p.is_hungarian,p.language_evidence,p.language_rejection_reason)::text)='be742ab9c8229df6546eef86ee66991a'
      AND p.language_evidence->'manual_correction'->>'audit_verdict'='foreign_verified'
      AND p.language_evidence->'manual_correction'->>'verified_decision'='reject_foreign'
      AND p.language_evidence->'manual_correction'->>'reason'='Verified foreign publisher feed and real episode corpus; excluded from HU, retained without deletion under deployed manual-decision and cleanup protection.') THEN
    RAISE EXCEPTION 'exact source/decision CAS changed';
  END IF;
  IF EXISTS(SELECT 1 FROM public.episodes WHERE podcast_id=scope_id) OR EXISTS(SELECT 1 FROM public.rss_url_history WHERE podcast_id=scope_id) THEN RAISE EXCEPTION 'episode/source history scope changed'; END IF;
  -- No broad domain, name, or channel matches; all provider identities confirmed by original publisher links.
  IF EXISTS(SELECT 1 FROM public.podcasts p,purge_scope s WHERE p.id<>s.id AND
    (public.feed_url_key_v1(p.rss_url)=s.rss OR public.feed_url_key_v1(p.publisher_feed_url)=s.rss OR
      p.spotify_id=s.spotify OR substring(p.apple_url from '/id([0-9]+)(?:[/?#]|$)')=s.apple))
    OR EXISTS(SELECT 1 FROM public.rss_url_history h,purge_scope s WHERE h.podcast_id<>s.id AND
      (public.feed_url_key_v1(h.old_url)=s.rss OR public.feed_url_key_v1(h.new_url)=s.rss)) THEN RAISE EXCEPTION 'shared feed or platform identity'; END IF;
  IF EXISTS(SELECT 1 FROM public.podcast_feed_blocklist b,purge_scope s WHERE b.rss_url_key=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_show_identity_blocks_v1 b,purge_scope s WHERE (b.identity_kind='apple_show' AND b.identity_key=s.apple) OR (b.identity_kind='spotify_show' AND b.identity_key=s.spotify)) THEN RAISE EXCEPTION 'existing block state changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.discovery_queue d,purge_scope s WHERE public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.podcast_discovery_leads d,purge_scope s WHERE public.feed_url_key_v1(d.rss_url)=s.rss OR d.apple_id=s.apple OR d.spotify_id=s.spotify)
    OR EXISTS(SELECT 1 FROM public.podcast_language_cleanup_log d,purge_scope s WHERE d.podcast_id=s.id OR public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261007 d,purge_scope s WHERE d.id=s.id OR public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261013_podcasts d,purge_scope s WHERE d.id=s.id OR public.feed_url_key_v1(d.rss_url)=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_purge_backup_20261013_episodes d,purge_scope s WHERE d.podcast_id=s.id)
  THEN RAISE EXCEPTION 'unexpected old source/staging/backup row'; END IF;
  -- All direct relation keys, including newly encountered schema, must be accounted for.
  -- This canary has no episodes, so episode-only references cannot be attached to it.
  -- Typed predicates keep UUID indexes usable. No dynamic delete is performed here.
  FOR q IN SELECT table_name,column_name,data_type FROM information_schema.columns c
    JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name IN ('podcast_id','target_id','known_podcast_id','canonical_podcast_id','alias_podcast_id','from_podcast_id','to_podcast_id')
    AND c.data_type IN ('uuid','text','character varying') ORDER BY table_name,column_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I=$1::%s',q.table_name,q.column_name,CASE q.data_type WHEN 'uuid' THEN 'uuid' ELSE 'text' END) INTO cnt USING scope_id::text;
    IF cnt>0 AND NOT EXISTS(SELECT 1 FROM purge_expected x WHERE x.table_name=q.table_name AND x.key_column=q.column_name AND x.n=cnt) THEN
      RAISE EXCEPTION 'unaccounted direct relation %.% count %',q.table_name,q.column_name,cnt;
    END IF;
  END LOOP;
  -- One exact staging row and no normalization alias.
  IF (SELECT count(*) FROM public.pi_feed_staging d,purge_scope s WHERE public.feed_url_key_v1(d.rss_url)=s.rss)<>1 THEN RAISE EXCEPTION 'staging scope changed'; END IF;
  FOR q IN SELECT * FROM purge_expected ORDER BY table_name LOOP
    k:=CASE WHEN q.key_column='rss_url' THEN scope_feed ELSE scope_id::text END;
    match_sql:=format('%I=$1::%s',q.key_column,CASE WHEN q.key_column='rss_url' THEN 'text' ELSE 'uuid' END);
    EXECUTE format('INSERT INTO purge_backup SELECT %L,to_jsonb(x) FROM (SELECT * FROM public.%I WHERE %s FOR UPDATE) x',q.table_name,q.table_name,match_sql) USING k;
    SELECT count(*),md5(coalesce(string_agg(row_data::text,E'\n' ORDER BY row_data::text),'')) INTO cnt,actual_hash FROM purge_backup WHERE table_name=q.table_name;
    IF cnt<>q.n OR actual_hash<>q.h THEN RAISE EXCEPTION 'exact dependency CAS changed %',q.table_name; END IF;
  END LOOP;
END $preflight$;
SAVEPOINT purge_attempt;
DO $apply$
DECLARE q record; cnt bigint; scope_id uuid; scope_feed text; scope_apple text; scope_spotify text; k text; match_sql text;
BEGIN
  SELECT id,rss,apple,spotify INTO scope_id,scope_feed,scope_apple,scope_spotify FROM purge_scope;
  -- Exact minimal identifiers only. No title, descriptions, evidence corpus, or source episode text.
  INSERT INTO public.podcast_feed_blocklist(rss_url_key,rss_url,title,reason,blocked_by) VALUES(scope_feed,scope_feed,NULL,'owner_confirmed_foreign','award_foreign_purge_v1');
  INSERT INTO public.foreign_show_identity_blocks_v1(identity_kind,identity_key) VALUES('apple_show',scope_apple),('spotify_show',scope_spotify);
  FOR q IN SELECT * FROM purge_expected ORDER BY delete_order,table_name LOOP
    k:=CASE WHEN q.key_column='rss_url' THEN scope_feed ELSE scope_id::text END;
    match_sql:=format('%I=$1::%s',q.key_column,CASE WHEN q.key_column='rss_url' THEN 'text' ELSE 'uuid' END);
    EXECUTE format('DELETE FROM public.%I WHERE %s',q.table_name,match_sql) USING k;
    GET DIAGNOSTICS cnt=ROW_COUNT;
    IF cnt<>q.n THEN RAISE EXCEPTION 'delete count drift %',q.table_name; END IF;
    INSERT INTO purge_report VALUES(q.table_name,cnt);
  END LOOP;
  -- All direct relation keys must now be absent. Foreign-only content cannot linger
  -- as an orphan, including unexpected SET NULL/cascade behavior on known tables.
  FOR q IN SELECT table_name,column_name,data_type FROM information_schema.columns c
    JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name IN ('podcast_id','target_id','known_podcast_id','canonical_podcast_id','alias_podcast_id','from_podcast_id','to_podcast_id')
    AND c.data_type IN ('uuid','text','character varying') ORDER BY table_name,column_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I=$1::%s',q.table_name,q.column_name,CASE q.data_type WHEN 'uuid' THEN 'uuid' ELSE 'text' END) INTO cnt USING scope_id::text;
    IF cnt<>0 THEN RAISE EXCEPTION 'post-delete orphan %.%',q.table_name,q.column_name; END IF;
  END LOOP;
  INSERT INTO public.podcast_language_cleanup_log(podcast_id,title,rss_url,deletion_reason,deleted_related_episode_count,evidence)
  VALUES(scope_id,NULL,scope_feed,'owner_confirmed_foreign:exact_identity_blocked',0,'{"decision":"reject_foreign"}');
  -- Test all three actual INSERT entrypoint triggers; new show IDs should not be created.
  INSERT INTO public.podcasts(id,title,slug,rss_url)
    VALUES('8d0d44c6-0d92-43c0-8333-000000000001','rollback canary','rollback-foreign-feed','https://feeds.megaphone.fm/david-senra/');
  GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'feed reimport succeeded'; END IF;
  INSERT INTO public.podcasts(id,title,slug,rss_url,apple_url)
    VALUES('8d0d44c6-0d92-43c0-8333-000000000002','rollback canary','rollback-foreign-apple','https://example.invalid/foreign-apple','https://podcasts.apple.com/us/podcast/david-senra/id1836497887');
  GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'Apple reimport succeeded'; END IF;
  INSERT INTO public.podcasts(id,title,slug,rss_url,spotify_id)
    VALUES('8d0d44c6-0d92-43c0-8333-000000000003','rollback canary','rollback-foreign-spotify','https://example.invalid/foreign-spotify',scope_spotify);
  GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'Spotify reimport succeeded'; END IF;
END $apply$;
SELECT table_name,rows_count FROM purge_report ORDER BY table_name;
ROLLBACK TO SAVEPOINT purge_attempt;
DO $verify_rollback$
DECLARE q record; cnt bigint; actual_hash text; scope_id uuid; scope_feed text; k text; match_sql text;
BEGIN
  SELECT id,rss INTO scope_id,scope_feed FROM purge_scope;
  FOR q IN SELECT * FROM purge_expected ORDER BY table_name LOOP
    k:=CASE WHEN q.key_column='rss_url' THEN scope_feed ELSE scope_id::text END;
    match_sql:=format('%I=$1::%s',q.key_column,CASE WHEN q.key_column='rss_url' THEN 'text' ELSE 'uuid' END);
    EXECUTE format('SELECT count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\n'' ORDER BY to_jsonb(x)::text),'''')) FROM public.%I x WHERE %s',q.table_name,match_sql) INTO cnt,actual_hash USING k;
    IF cnt<>q.n OR actual_hash<>q.h THEN RAISE EXCEPTION 'rollback mismatch %',q.table_name; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.podcast_feed_blocklist b,purge_scope s WHERE b.rss_url_key=s.rss)
    OR EXISTS(SELECT 1 FROM public.foreign_show_identity_blocks_v1 b,purge_scope s WHERE (b.identity_kind='apple_show' AND b.identity_key=s.apple) OR (b.identity_kind='spotify_show' AND b.identity_key=s.spotify))
    OR EXISTS(SELECT 1 FROM public.podcast_language_cleanup_log d,purge_scope s WHERE d.podcast_id=s.id)
  THEN RAISE EXCEPTION 'rollback left deletion identifiers'; END IF;
END $verify_rollback$;
SELECT 'rollback_verified' AS result,count(*) AS original_rows FROM purge_backup;
ROLLBACK;
