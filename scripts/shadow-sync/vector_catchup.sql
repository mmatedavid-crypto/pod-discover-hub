-- One owner-run batch of old vector revisions. Default to rollback.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='1s';
SET LOCAL row_security=off;
SET LOCAL search_path=pg_catalog,podiverzum_design;
DO $batch$
DECLARE
  started timestamptz:=clock_timestamp();
  slot_start timestamptz:=date_bin(interval '15 minutes',now(),timestamptz '2000-01-01 00:14+00');
  receipt uuid:=gen_random_uuid();
  parent record;
  dispatch record;
  utc_now timestamp:=clock_timestamp() AT TIME ZONE 'UTC';
  ids uuid[];
  affected integer;
BEGIN
  -- Leave every scheduled writer its slot, including the five companion jobs.
  IF EXISTS (
    SELECT FROM generate_series(date_trunc('minute',utc_now),utc_now+interval '40 seconds',interval '1 minute') m
    WHERE extract(minute FROM m) IN (3,6,9,11,14,18,21,24,29,33,36,39,41,44,48,51,54,59)
  ) THEN RAISE EXCEPTION 'Scheduled writer window'; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('podiverzum_design.refresh_catalog_v4',0)) THEN
    RAISE EXCEPTION 'Catalog refresh already running';
  END IF;
  IF EXISTS (
    SELECT FROM (VALUES ('anon'),('authenticated'),('service_role')) AS roles(r)
    CROSS JOIN pg_class c
    WHERE c.relnamespace='podiverzum_design'::regnamespace AND c.relkind IN ('r','p','v','m')
    AND (has_schema_privilege(r,c.relnamespace,'USAGE')
      OR has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      OR has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
      OR (c.relkind IN ('r','p') AND NOT c.relrowsecurity))
  ) OR EXISTS (SELECT FROM podiverzum_design.catalog WHERE visibility IS DISTINCT FROM 'private' OR indexable IS NOT FALSE)
    OR EXISTS (SELECT FROM podiverzum_design.search_units WHERE active)
  THEN RAISE EXCEPTION 'Shadow access changed'; END IF;
  IF current_user<>'postgres' OR NOT EXISTS (
    SELECT FROM cron.job WHERE jobid=326 AND jobname='podiverzum-shadow-catalog-v4'
      AND active AND username=current_user AND database=current_database()
      AND schedule='14,29,44,59 * * * *' AND md5(command)='8ee5f31e31e6745ef9f6ee50ac3e9277'
  ) THEN RAISE EXCEPTION 'Catalog job changed'; END IF;
  WITH history AS MATERIALIZED (
    SELECT jobid,start_time,end_time,status FROM cron.job_run_details ORDER BY runid DESC LIMIT 3000
  )
  SELECT * INTO STRICT dispatch FROM history
    WHERE jobid=326 AND start_time>=slot_start AND EXISTS(SELECT FROM history WHERE start_time<slot_start);
  SELECT id,started_at,finished_at,state,summary INTO STRICT parent FROM podiverzum_design.runs
    WHERE run_type='shadow_catalog_v4' AND version_tag='v4'
      AND summary->>'trigger'='cron' AND started_at BETWEEN slot_start AND now();
  IF dispatch.status IS DISTINCT FROM 'succeeded' OR dispatch.end_time IS NULL
    OR parent.started_at<dispatch.start_time OR parent.finished_at>dispatch.end_time
    OR parent.state IS DISTINCT FROM 'completed' OR parent.summary->>'review' IS DISTINCT FROM '0'
    OR coalesce((parent.summary->>'episodes')::int,120)>=120 OR coalesce((parent.summary->>'shows')::int,100)>=100
    OR coalesce((parent.summary->>'people')::int,60)>=60 OR coalesce((parent.summary->>'organizations')::int,60)>=60
    OR parent.summary->>'vectors' IS DISTINCT FROM '100' OR parent.summary->>'at_limit' IS DISTINCT FROM 'true'
    OR parent.finished_at IS NULL OR parent.finished_at>now() OR parent.finished_at<parent.started_at
    OR parent.started_at>=slot_start+interval '1 minute' OR now()>=slot_start+interval '14 minutes'
  THEN RAISE EXCEPTION 'No current capped vector receipt or next run too near'; END IF;

  -- Only existing, inactive copies older than the rolling search pool.
  WITH changed AS MATERIALIZED (
    SELECT episode_id,podcast_id,content_hash,updated_at FROM public.episode_embeddings
    WHERE updated_at BETWEEN parent.started_at-interval '2 hours' AND parent.started_at
      AND model='google/gemini-embedding-001' AND embedding IS NOT NULL AND content_hash IS NOT NULL
    ORDER BY updated_at DESC,episode_id LIMIT 2000
  )
  SELECT ARRAY(
    SELECT v.episode_id FROM changed v
    JOIN public.episodes e ON e.id=v.episode_id AND e.podcast_id=v.podcast_id
    JOIN podiverzum_design.episodes d ON d.id=e.id AND d.show_id=e.podcast_id AND d.slug=e.slug
    JOIN public.podcasts p ON p.id=e.podcast_id
    JOIN podiverzum_design.shows s ON s.id=p.id AND s.slug=p.slug
    JOIN podiverzum_design.search_units u ON u.id=md5('search_units:episode_embeddings:'||e.id)::uuid
    JOIN podiverzum_design.embeddings b ON b.id=md5('episode_embeddings:'||e.id)::uuid AND b.unit_id=u.id
    WHERE e.published_at<now()-interval '94 days' AND d.published_at=e.published_at
      AND p.language_decision='accept_hungarian' AND s.language_state='accept_hungarian'
      AND NOT EXISTS (SELECT FROM public.podcast_feed_blocklist f WHERE f.rss_url_key IN (p.rss_url_norm,p.rss_url))
      AND NOT EXISTS (SELECT FROM podiverzum_design.exclusions x WHERE x.scope_key IN (p.id::text,e.id::text)
        OR (x.key_kind='rss_url_key' AND x.match_key IN (p.rss_url_norm,p.rss_url)))
      AND u.item_id=e.id AND u.unit_type='episode_embedding' AND u.part_no=0 AND u.recipe='episode_embeddings'
      AND NOT u.active AND NOT b.usable AND b.task='episode_search' AND b.model='google/gemini-embedding-001'
      AND b.input_hash=u.input_hash AND b.input_hash<>v.content_hash
      AND u.indexed_at<=v.updated_at AND b.created_at<v.updated_at
    ORDER BY v.updated_at,v.episode_id LIMIT 100
  ) INTO ids;

  IF cardinality(ids)>0 THEN
    UPDATE podiverzum_design.search_units u SET input_hash=v.content_hash,indexed_at=v.updated_at
    FROM public.episode_embeddings v
    WHERE v.episode_id=ANY(ids) AND u.id=md5('search_units:episode_embeddings:'||v.episode_id)::uuid
      AND NOT u.active AND u.indexed_at<=v.updated_at;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>cardinality(ids) THEN RAISE EXCEPTION 'Unit count changed'; END IF;
    UPDATE podiverzum_design.embeddings b SET input_hash=v.content_hash,embedding=v.embedding,created_at=v.updated_at
    FROM public.episode_embeddings v
    WHERE v.episode_id=ANY(ids) AND b.id=md5('episode_embeddings:'||v.episode_id)::uuid
      AND NOT b.usable AND b.model=v.model AND b.created_at<v.updated_at;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>cardinality(ids) THEN RAISE EXCEPTION 'Embedding count changed'; END IF;

    SELECT count(*) INTO affected FROM public.episode_embeddings v
    JOIN podiverzum_design.episode_vectors_v1 x ON x.episode_id=v.episode_id
    JOIN podiverzum_design.embeddings b ON b.id=x.embedding_id AND b.unit_id=x.unit_id
    JOIN podiverzum_design.search_units u ON u.id=x.unit_id AND u.item_id=v.episode_id
    WHERE v.episode_id=ANY(ids) AND NOT b.usable AND NOT u.active
      AND u.input_hash=v.content_hash AND b.input_hash=v.content_hash AND x.input_hash=v.content_hash
      AND b.embedding::text=v.embedding::text AND x.embedding::text=(v.embedding::public.halfvec(768))::text;
    IF affected<>cardinality(ids) THEN RAISE EXCEPTION 'Private projection mismatch'; END IF;
  END IF;
  INSERT INTO podiverzum_design.runs(id,run_type,version_tag,parent_run,state,started_at,finished_at,summary)
  VALUES(receipt,'shadow_vector_catchup_v1','v1',parent.id,'completed',started,clock_timestamp(),
    jsonb_build_object('trigger','manual','vectors',cardinality(ids),'at_limit',cardinality(ids)=100,
      'elapsed_ms',round(extract(epoch FROM clock_timestamp()-started)*1000)));
  PERFORM set_config('podcheck.vector_batch',receipt::text,true);
END;
$batch$;
SELECT summary, podiverzum_design.recent_catalog_ready_v1() AS scheduled_ready
FROM podiverzum_design.runs WHERE id=current_setting('podcheck.vector_batch')::uuid;
ROLLBACK;
