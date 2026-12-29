SAVEPOINT fp_attempt;
DO $rehearse$
DECLARE q record; cnt bigint; dg text; probe uuid; probe_feed text;
BEGIN
  IF (SELECT expected_digest FROM fp_mode) IS NULL THEN RETURN; END IF;
  IF (SELECT expected_digest FROM fp_mode) IS DISTINCT FROM (SELECT digest FROM fp_digest) THEN RAISE EXCEPTION 'manifest digest drift; re-plan'; END IF;
  FOR q IN SELECT * FROM fp_manifest ORDER BY table_name LOOP
    EXECUTE format('INSERT INTO fp_backup SELECT %L,to_jsonb(x) FROM (SELECT * FROM public.%I WHERE %s FOR UPDATE) x',q.table_name,q.table_name,q.predicate);
    SELECT count(*),md5(coalesce(string_agg(row_data::text,E'\n' ORDER BY row_data::text),'')) INTO cnt,dg FROM fp_backup WHERE table_name=q.table_name;
    IF cnt<>q.n OR dg<>q.h THEN RAISE EXCEPTION 'dependency CAS drift %',q.table_name; END IF;
  END LOOP;
  -- ROLLBACK ONLY. A future real commit also needs an approved target-worker fence
  -- and absence of late non-FK writes. No shared global entity is in fp_spec.
  INSERT INTO public.podcast_feed_blocklist(rss_url_key,rss_url,title,reason,blocked_by) SELECT key,key,NULL,'owner_confirmed_foreign','award_foreign_purge_v1' FROM fp_feeds;
  INSERT INTO public.foreign_show_identity_blocks_v1(identity_kind,identity_key) SELECT kind,key FROM fp_provider;
  FOR q IN SELECT * FROM fp_manifest ORDER BY depth DESC,table_name LOOP
    EXECUTE format('DELETE FROM public.%I WHERE %s',q.table_name,q.predicate); GET DIAGNOSTICS cnt=ROW_COUNT;
    IF cnt<>q.n THEN RAISE EXCEPTION 'delete count drift %',q.table_name; END IF;
    INSERT INTO fp_report VALUES(q.table_name,cnt);
  END LOOP;
  PERFORM pg_temp.fp_check_refs(true);
  FOR q IN SELECT * FROM fp_spec ORDER BY table_name LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %s',q.table_name,q.predicate) INTO cnt;
    IF cnt<>0 THEN RAISE EXCEPTION 'post-delete orphan %',q.table_name; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM fp_people_control c LEFT JOIN public.people p ON p.id=c.id WHERE p.id IS NULL OR md5(to_jsonb(p)::text)<>c.h) THEN RAISE EXCEPTION 'shared people collateral change'; END IF;
  FOR q IN SELECT * FROM fp_entity_control ORDER BY table_name,id LOOP
    EXECUTE format('SELECT md5(to_jsonb(x)::text) FROM public.%I x WHERE id=$1',q.table_name) INTO dg USING q.id;
    IF dg IS DISTINCT FROM q.h THEN RAISE EXCEPTION 'shared entity collateral change %',q.table_name; END IF;
  END LOOP;
  INSERT INTO public.podcast_language_cleanup_log(podcast_id,title,rss_url,deletion_reason,deleted_related_episode_count,evidence)
  SELECT s.id,NULL,NULL,'owner_confirmed_foreign:exact_identity_blocked',s.eps,'{"decision":"reject_foreign"}' FROM fp_scope s;
  -- Test all actual feed and independently confirmed provider insert gates.
  FOR q IN SELECT key FROM fp_feeds ORDER BY key LOOP
    probe:=gen_random_uuid();
    INSERT INTO public.podcasts(id,title,slug,rss_url) VALUES(probe,'rollback probe','rollback-'||probe::text,q.key);
    GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'feed reimport succeeded'; END IF;
  END LOOP;
  FOR q IN SELECT * FROM fp_provider ORDER BY kind,key LOOP
    probe:=gen_random_uuid();probe_feed:='https://example.invalid/'||probe::text;
    IF q.kind='apple_show' THEN
      INSERT INTO public.podcasts(id,title,slug,rss_url,apple_url) VALUES(probe,'rollback probe','rollback-'||probe::text,probe_feed,'https://podcasts.apple.com/us/podcast/probe/id'||q.key);
    ELSE
      INSERT INTO public.podcasts(id,title,slug,rss_url,spotify_id) VALUES(probe,'rollback probe','rollback-'||probe::text,probe_feed,q.key);
    END IF;
    GET DIAGNOSTICS cnt=ROW_COUNT; IF cnt<>0 THEN RAISE EXCEPTION 'provider reimport succeeded'; END IF;
  END LOOP;
END $rehearse$;
SELECT table_name,rows_count FROM fp_report ORDER BY table_name;
ROLLBACK TO SAVEPOINT fp_attempt;
DO $verify$
DECLARE q record; cnt bigint; dg text; expected_n bigint; expected_h text;
BEGIN
  FOR q IN SELECT * FROM fp_spec ORDER BY table_name LOOP
    EXECUTE format('SELECT count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\n'' ORDER BY to_jsonb(x)::text),'''')) FROM public.%I x WHERE %s',q.table_name,q.predicate) INTO cnt,dg;
    SELECT n,h INTO expected_n,expected_h FROM fp_manifest WHERE table_name=q.table_name;
    IF cnt<>coalesce(expected_n,0) OR (expected_n IS NOT NULL AND dg<>expected_h) THEN RAISE EXCEPTION 'rollback/snapshot mismatch %',q.table_name; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM fp_people_control c LEFT JOIN public.people p ON p.id=c.id WHERE p.id IS NULL OR md5(to_jsonb(p)::text)<>c.h) THEN RAISE EXCEPTION 'shared people rollback mismatch'; END IF;
  FOR q IN SELECT * FROM fp_entity_control ORDER BY table_name,id LOOP
    EXECUTE format('SELECT md5(to_jsonb(x)::text) FROM public.%I x WHERE id=$1',q.table_name) INTO dg USING q.id;
    IF dg IS DISTINCT FROM q.h THEN RAISE EXCEPTION 'shared entity collateral change %',q.table_name; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.podcast_feed_blocklist WHERE rss_url_key IN(SELECT key FROM fp_feeds)) OR EXISTS(SELECT 1 FROM public.foreign_show_identity_blocks_v1 b JOIN fp_provider p ON p.kind=b.identity_kind AND p.key=b.identity_key) THEN RAISE EXCEPTION 'rollback left blocks'; END IF;
END $verify$;
SELECT CASE WHEN (SELECT expected_digest FROM fp_mode) IS NULL THEN 'manifest_only' ELSE 'rollback_verified' END result;
ROLLBACK;
