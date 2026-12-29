-- Scope inventory and digest. No persistent data writes.
CREATE FUNCTION pg_temp.fp_check_refs(post_delete boolean)
RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $guard$
DECLARE q record; cnt bigint; target_query text; matched_pred text;
BEGIN
  FOR q IN SELECT table_name,column_name,data_type FROM information_schema.columns c
    JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name IN
      ('episode_id','podcast_id','target_id','seed_episode_id','known_podcast_id','canonical_podcast_id','alias_podcast_id','from_podcast_id','to_podcast_id','canonical_episode_id','alias_episode_id','attributed_episode_id','attributed_podcast_id','youtube_video_id')
    AND c.data_type IN ('uuid','text','character varying') ORDER BY table_name,column_name
  LOOP
    target_query:=CASE WHEN q.column_name='youtube_video_id' THEN 'fp_videos' WHEN q.column_name='target_id' THEN 'fp_allids' WHEN q.column_name LIKE '%episode_id' THEN 'fp_episodes' ELSE 'fp_scope' END;
    SELECT predicate INTO matched_pred FROM pg_temp.fp_spec WHERE table_name=q.table_name;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I IN(SELECT %I::%s FROM pg_temp.%I)%s',
      q.table_name,q.column_name,CASE WHEN target_query='fp_videos' THEN 'key' ELSE 'id' END,
      CASE WHEN q.data_type='uuid' THEN 'uuid' ELSE 'text' END,target_query,
      CASE WHEN post_delete OR matched_pred IS NULL THEN '' ELSE ' AND NOT COALESCE(('||matched_pred||'),false)' END) INTO cnt;
    IF cnt>0 THEN RAISE EXCEPTION 'unaccounted relation %.% count %',q.table_name,q.column_name,cnt; END IF;
  END LOOP;
END $guard$;
DO $scope$
DECLARE q record; c record; cnt bigint; dg text;
BEGIN
  FOR q IN SELECT a.table_name FROM information_schema.columns a JOIN information_schema.columns b USING(table_schema,table_name) JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE a.table_schema='public' AND t.table_type='BASE TABLE' AND a.column_name='episode_id' AND b.column_name='podcast_id' AND a.data_type='uuid' AND b.data_type='uuid'
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE (episode_id IN(SELECT id FROM pg_temp.fp_episodes) AND podcast_id IS NOT NULL AND podcast_id NOT IN(SELECT id FROM pg_temp.fp_scope)) OR (podcast_id IN(SELECT id FROM pg_temp.fp_scope) AND episode_id IS NOT NULL AND episode_id NOT IN(SELECT id FROM pg_temp.fp_episodes))',q.table_name) INTO cnt;
    IF cnt>0 THEN RAISE EXCEPTION 'cross-show direct pair %',q.table_name; END IF;
  END LOOP;
  PERFORM pg_temp.fp_check_refs(false);
  FOR q IN SELECT * FROM fp_spec ORDER BY table_name LOOP
    EXECUTE format('SELECT count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\n'' ORDER BY to_jsonb(x)::text),'''')) FROM public.%I x WHERE %s',q.table_name,q.predicate) INTO cnt,dg;
    IF cnt>0 THEN
      INSERT INTO fp_manifest(table_name,predicate,n,h) VALUES(q.table_name,q.predicate,cnt,dg);
      FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=q.table_name AND column_name IN('lease_until','leased_until','lease_expires_at','claimed_until','verify_claimed_until') AND data_type='timestamp with time zone' LOOP
        EXECUTE format('SELECT count(*) FROM public.%I WHERE (%s) AND %I>now()',q.table_name,q.predicate,c.column_name) INTO cnt;
        IF cnt>0 THEN RAISE EXCEPTION 'active scoped lease %',q.table_name; END IF;
      END LOOP;
    END IF;
  END LOOP;
  -- Mixed analytical rows must not be erased wholesale merely because a foreign
  -- episode appears in a benchmark. These are explicit abstention cases.
  IF EXISTS(SELECT 1 FROM public.search_benchmark_results r JOIN fp_allids a ON r.top_results::text LIKE '%"'||a.id::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_benchmark_competitors r JOIN fp_allids a ON r.top_results::text LIKE '%"'||a.id::text||'"%')
    OR EXISTS(SELECT 1 FROM public.search_quality_items r JOIN fp_allids a ON r.results::text LIKE '%"'||a.id::text||'"%' WHERE r.seed_episode_id IS NULL OR r.seed_episode_id NOT IN(SELECT id FROM fp_episodes))
  THEN RAISE EXCEPTION 'mixed benchmark JSON references; separate reviewed cleanup required'; END IF;
  -- Actual FK graph drives child-first order. Ignore no-data relations, but never
  -- rely on implicit cascade to remove a counted row before its explicit deletion.
  WITH RECURSIVE edge AS (
    SELECT ch.relname::text child,pa.relname::text parent FROM pg_constraint k JOIN pg_class ch ON ch.oid=k.conrelid JOIN pg_class pa ON pa.oid=k.confrelid WHERE k.contype='f' AND k.connamespace='public'::regnamespace
  ), walk AS (
    SELECT table_name COLLATE "C",ARRAY[table_name COLLATE "C"] path,0 depth,false cycle FROM fp_manifest
    UNION ALL SELECT e.child,w.path||e.child,w.depth+1,e.child=ANY(w.path) FROM walk w JOIN edge e ON e.parent=w.table_name JOIN fp_manifest m ON m.table_name=e.child WHERE NOT w.cycle
  ), depths AS (SELECT table_name,max(depth) depth FROM walk GROUP BY table_name)
  UPDATE fp_manifest m SET depth=d.depth FROM depths d WHERE d.table_name=m.table_name;
  IF EXISTS(SELECT 1 FROM pg_constraint k JOIN pg_class ch ON ch.oid=k.conrelid JOIN pg_class pa ON pa.oid=k.confrelid JOIN fp_manifest child ON child.table_name=ch.relname JOIN fp_manifest parent ON parent.table_name=pa.relname WHERE k.contype='f' AND k.connamespace='public'::regnamespace AND child.depth<=parent.depth) THEN RAISE EXCEPTION 'cyclic or unresolved delete order'; END IF;
  INSERT INTO fp_digest SELECT md5(jsonb_build_object(
    'scope',(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM fp_scope s),
    'episodes',(SELECT jsonb_agg(id ORDER BY id) FROM fp_episodes),
    'feeds',(SELECT jsonb_agg(key ORDER BY key) FROM fp_feeds),
    'providers',(SELECT jsonb_agg(to_jsonb(p) ORDER BY kind,key) FROM fp_provider p),
    'unverified',(SELECT jsonb_agg(to_jsonb(u) ORDER BY show_id,kind,key) FROM fp_unverified u),
    'videos',(SELECT jsonb_agg(key ORDER BY key) FROM fp_videos),
    'tables',(SELECT jsonb_agg(to_jsonb(m) ORDER BY table_name) FROM fp_manifest m),
    'people',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM fp_people_control p),
    'entities',(SELECT jsonb_agg(to_jsonb(p) ORDER BY table_name,id) FROM fp_entity_control p))::text);
END $scope$;
SELECT digest manifest_digest,(SELECT count(*) FROM fp_scope) shows,(SELECT count(*) FROM fp_episodes) episodes,(SELECT sum(n) FROM fp_manifest) scoped_rows,(SELECT count(*) FROM fp_unverified) unverified_aliases_or_provider_keys FROM fp_digest;
SELECT table_name,n,h,depth FROM fp_manifest ORDER BY depth DESC,table_name;
SELECT show_id,kind,key FROM fp_unverified ORDER BY show_id,kind,key;
