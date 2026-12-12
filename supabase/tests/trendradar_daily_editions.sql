-- Run after 0224/0225 through the Lovable migration/test connection.
-- Expected: ERROR "ALL_PASS trendradar daily editions ...". The final exception
-- rolls back every fixture, archive revision, review, and temporary JWT/flag change.
-- Dates before YouTube existed isolate the publication-day fixtures from live data.
DO $test$
DECLARE
  pod uuid; ch text; admin_id uuid; ep uuid; zero_ep uuid; rid uuid;
  d date := date '2000-01-03'; s timestamptz; z timestamptz; g interval;
  r record; result jsonb; first_edition jsonb; second_edition jsonb; rss_edition jsonb;
  first_payload jsonb; original_raw jsonb; first_revision integer; second_revision integer;
  rule_revision integer;
  before_hash text; after_hash text; denied boolean; fixture_count integer;
  v text; pub timestamptz; count_value bigint; outsider uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('TimeZone','Europe/Budapest',true);
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  SELECT p.id,p.youtube_channel_id INTO pod,ch FROM public.podcasts p
    JOIN public.trendradar_channel_watch w ON w.youtube_channel_id=p.youtube_channel_id AND w.active
    WHERE p.language_decision='accept_hungarian' AND p.language ILIKE 'hu%'
      AND p.youtube_pairing_status='paired' ORDER BY p.id LIMIT 1;
  SELECT user_id INTO admin_id FROM public.user_roles WHERE role='admin' ORDER BY user_id LIMIT 1;
  ASSERT pod IS NOT NULL AND admin_id IS NOT NULL,'fixture: watched Hungarian show and existing admin';
  ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_video_inventory WHERE youtube_video_id LIKE 'tstDY_%'),'fixture IDs already exist';
  ASSERT NOT public.has_role(outsider,'admin'::public.app_role),'fixture outsider is unexpectedly an admin';
  SELECT md5(COALESCE(string_agg(youtube_video_id||':'||milestone_hours||':'||view_count||':'||observed_at,',' ORDER BY id),''))
    INTO before_hash FROM public.trendradar_video_observations WHERE status='valid';
  INSERT INTO public.app_settings(key,value) VALUES('trendradar_milestone_controls','{"grace_minutes":60}'::jsonb)
    ON CONFLICT(key) DO UPDATE SET value=app_settings.value||'{"grace_minutes":60}'::jsonb;
  INSERT INTO public.app_settings(key,value) VALUES('trendradar_analytics_approval','{"approved":false}'::jsonb)
    ON CONFLICT(key) DO UPDATE SET value=app_settings.value||'{"approved":false}'::jsonb;
  s:=d::timestamp AT TIME ZONE 'Europe/Budapest'; z:=(d+1)::timestamp AT TIME ZONE 'Europe/Budapest';
  g:=public.trendradar_milestone_grace_v1();

  -- Rollback-only RSS identities and metadata reuse one existing paired show.
  FOR r IN SELECT * FROM (VALUES
    ('tstDY_zer01',s+interval '2 hours'),('tstDY_rss01',s+interval '3 hours'),
    ('tstDY_raw01',s+interval '4 hours'),('tstDY_clk01',s+interval '9 hours'),
    ('tstDY_pen01',s+interval '10 hours'),('tstDY_gra01',s+interval '11 hours'),
    ('tstDY_end01',z-interval '1 second'),('tstDY_nxt01',z)
  ) x(video,published) LOOP
    INSERT INTO public.episodes(podcast_id,title,slug,published_at,duration_seconds)
      VALUES(pod,'DY TESZTSOROZAT teljes magyar epizód '||r.video,'dy-test-'||gen_random_uuid(),r.published,1800) RETURNING id INTO ep;
    IF r.video='tstDY_zer01' THEN zero_ep:=ep; END IF;
    INSERT INTO public.episode_youtube_links(episode_id,podcast_id,youtube_video_id,youtube_channel_id,
      youtube_title,youtube_published_at,youtube_duration_seconds,status)
      VALUES(ep,pod,r.video,ch,'DY TESZTSOROZAT teljes magyar epizód '||r.video,r.published,1800,'confirmed');
    INSERT INTO public.trendradar_video_inventory(youtube_video_id,youtube_channel_id,first_seen_source,
      verify_state,published_at,clock_source,privacy_status,video_kind,live_broadcast_content,duration_seconds,title)
      VALUES(r.video,ch,'feed','verified',r.published,'snippet_published_at','public','upload','none',1800,
        'DY TESZTSOROZAT teljes magyar epizód '||r.video);
  END LOOP;
  -- Two YouTube-native candidates: one verified now, one later.
  FOR r IN SELECT * FROM (VALUES ('tstDY_nat01',s+interval '5 hours'),('tstDY_lat01',s+interval '6 hours')) x(video,published) LOOP
    INSERT INTO public.trendradar_video_inventory(youtube_video_id,youtube_channel_id,first_seen_source,
      verify_state,published_at,clock_source,privacy_status,video_kind,live_broadcast_content,duration_seconds,title)
      VALUES(r.video,ch,'feed','verified',r.published,'snippet_published_at','public','upload','none',1800,
        'DY TESZTSOROZAT teljes magyar epizód '||r.video);
  END LOOP;
  FOR r IN SELECT * FROM (VALUES
    ('tstDY_zer01',0::bigint,interval '24 hours'),('tstDY_rss01',500::bigint,interval '24 hours 3 minutes'),
    ('tstDY_raw01',750::bigint,interval '24 hours 5 minutes'),('tstDY_nat01',1000::bigint,interval '24 hours 2 minutes'),
    ('tstDY_lat01',1200::bigint,interval '24 hours 4 minutes'),('tstDY_clk01',900::bigint,interval '24 hours 1 minute'),
    ('tstDY_gra01',250::bigint,interval '25 hours')
  ) x(video,views,age) LOOP
    SELECT published_at INTO pub FROM public.trendradar_video_inventory WHERE youtube_video_id=r.video;
    INSERT INTO public.trendradar_video_observations(youtube_video_id,milestone_hours,published_at,due_at,status,view_count,observed_at,provenance)
      VALUES(r.video,24,pub,pub+interval '24 hours','valid',r.views,pub+r.age,'test_daily_edition');
    IF r.video IN ('tstDY_zer01','tstDY_rss01','tstDY_gra01') THEN
      SELECT episode_id INTO ep FROM public.episode_youtube_links WHERE youtube_video_id=r.video;
      INSERT INTO public.trendradar_milestones(youtube_video_id,milestone_hours,episode_id,podcast_id,youtube_channel_id,
        published_at,due_at,status,view_count,observed_at,provenance)
        VALUES(r.video,24,ep,pod,ch,pub,pub+interval '24 hours','valid',
          CASE WHEN r.video='tstDY_rss01' THEN 501 ELSE r.views END,pub+r.age,'test_daily_edition');
    END IF;
  END LOOP;
  -- A valid old-clock ledger row must not be silently replaced by the raw clock.
  SELECT i.published_at,l.episode_id INTO pub,ep FROM public.trendradar_video_inventory i
    JOIN public.episode_youtube_links l USING(youtube_video_id) WHERE i.youtube_video_id='tstDY_clk01';
  INSERT INTO public.trendradar_milestones(youtube_video_id,milestone_hours,episode_id,podcast_id,youtube_channel_id,
    published_at,due_at,status,view_count,observed_at,provenance)
    VALUES('tstDY_clk01',24,ep,pod,ch,pub+interval '1 hour',pub+interval '25 hours','valid',999,
      pub+interval '25 hours 1 minute','test_old_clock');

  result:=public.trendradar_series_rule_save_v1(jsonb_build_object('podcast_id',pod,'series_title','DY TESZTSOROZAT',
    'match_kind','title','title_marker','DY TESZTSOROZAT','source_url','https://www.youtube.com/channel/'||ch,
    'source_quote','DY TESZTSOROZAT teljes magyar nyelvű beszélgetések a tesztben.',
    'hungarian_evidence','A tesztforrás magyar nyelvű teljes beszélgetésként azonosítja a sorozatot.'),0);
  rid:=(result->>'id')::uuid; rule_revision:=(result->>'revision')::integer;
  PERFORM public.trendradar_video_review_v1('tstDY_nat01','verified',0,rid,
    jsonb_build_object('hungarian_confirmed',true,'full_episode_confirmed',true,
      'expected_rule_revision',rule_revision,'expected_metadata_fingerprint',
        (SELECT public.trendradar_video_fingerprint_v1(i) FROM public.trendradar_video_inventory i WHERE i.youtube_video_id='tstDY_nat01'),
      'source_quote','DY TESZTSOROZAT teljes magyar nyelvű beszélgetés a tesztben.',
      'source_url','https://www.youtube.com/watch?v=tstDY_nat01'),'Rollback teszt: ellenőrzött teljes epizód');

  result:=public.trendradar_daily_compute_v1(d,z+interval '24 hours');
  ASSERT NOT (result->>'measurement_window_closed')::boolean,'day remains preliminary until its latest window closes';
  ASSERT (result->>'waiting_count')::integer>=1,'latest episode is still inside its window';
  result:=public.trendradar_daily_compute_v1(d,z+interval '24 hours'+g);
  ASSERT (result->>'measurement_window_closed')::boolean AND (result->>'missed_count')::integer>0,
    'closed calendar edition does not falsely mean complete measurement coverage';
  ASSERT (result->>'waiting_count')::integer=0,'all missing windows have expired at day close';
  ASSERT (result->>'finalizes_at')::timestamptz=z+interval '24 hours'+g,'day close uses elapsed24h plus grace';
  ASSERT (SELECT count(*)=1 AND bool_and((value->>'view_count')::bigint=0 AND (value->>'measurement_age_seconds')::int=86400)
    FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id'='tstDY_zer01'),'real zero at24h is preserved';
  ASSERT (SELECT count(*)=1 AND bool_and((value->>'view_count')::bigint=501)
    FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id'='tstDY_rss01'),'RSS/raw duplicates count once and the stored episode milestone has priority';
  ASSERT (SELECT view_count=500 FROM public.trendradar_video_observations WHERE youtube_video_id='tstDY_rss01' AND milestone_hours=24),
    'milestone preference does not overwrite the raw observation';
  ASSERT (SELECT count(*)=1 AND bool_and((value->>'view_count')::bigint=750 AND value->>'source_type'='rss')
    FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id'='tstDY_raw01'),'eligible RSS identity can use its untouched raw D1';
  ASSERT (SELECT count(*)=1 AND bool_and((value->>'measurement_age_seconds')::int=90000)
    FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id'='tstDY_gra01'),'exact upper grace boundary is included';
  ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id' IN ('tstDY_clk01','tstDY_lat01','tstDY_nxt01')),
    'wrong clock, unverified native video and next-day publication stay out';
  ASSERT (result->>'pending_classification_count')::integer>=1,'unverified native candidate is reported separately';
  -- The ledger itself rejects fabricated before/after-window first-day values.
  SELECT published_at INTO pub FROM public.trendradar_video_inventory WHERE youtube_video_id='tstDY_nat01';
  FOREACH count_value IN ARRAY ARRAY[-1::bigint,3601::bigint] LOOP
    denied:=false;
    BEGIN
      INSERT INTO public.trendradar_milestones(youtube_video_id,milestone_hours,episode_id,podcast_id,youtube_channel_id,
        published_at,due_at,status,view_count,observed_at,provenance)
        VALUES('tstDY_nat01',24,zero_ep,pod,ch,pub,pub+interval '24 hours','valid',42,
          pub+interval '24 hours'+make_interval(secs=>count_value::double precision),'test_outside_window');
    EXCEPTION WHEN check_violation THEN denied:=true; END;
    ASSERT denied,'outside-window D1 sample was accepted';
  END LOOP;

  -- Save, repeat without churn, then verify a late native episode. Only a new
  -- edition is appended; prior edition and original observations remain intact.
  first_edition:=public.trendradar_daily_refresh_v1(d); first_revision:=(first_edition->>'revision')::integer;
  SELECT payload INTO first_payload FROM public.trendradar_daily_editions WHERE publication_day=d AND revision=first_revision;
  SELECT to_jsonb(o) INTO original_raw FROM public.trendradar_video_observations o WHERE youtube_video_id='tstDY_lat01' AND milestone_hours=24;
  second_edition:=public.trendradar_daily_refresh_v1(d);
  ASSERT (second_edition->>'revision')::integer=first_revision
    AND second_edition->>'edition_saved_at'=first_edition->>'edition_saved_at','unchanged refresh is idempotent';
  PERFORM public.trendradar_video_review_v1('tstDY_lat01','verified',0,rid,
    jsonb_build_object('hungarian_confirmed',true,'full_episode_confirmed',true,
      'expected_rule_revision',rule_revision,'expected_metadata_fingerprint',
        (SELECT public.trendradar_video_fingerprint_v1(i) FROM public.trendradar_video_inventory i WHERE i.youtube_video_id='tstDY_lat01'),
      'source_quote','DY TESZTSOROZAT teljes magyar nyelvű beszélgetés a késői tesztben.',
      'source_url','https://www.youtube.com/watch?v=tstDY_lat01'),'Rollback teszt: később igazolt teljes epizód');
  second_edition:=public.trendradar_daily_refresh_v1(d); second_revision:=(second_edition->>'revision')::integer;
  ASSERT second_revision=first_revision+1,'late verified attribution appends exactly one revision';
  ASSERT (SELECT payload=first_payload FROM public.trendradar_daily_editions WHERE publication_day=d AND revision=first_revision),'old edition stays byte-for-byte unchanged';
  ASSERT (SELECT to_jsonb(o)=original_raw FROM public.trendradar_video_observations o WHERE youtube_video_id='tstDY_lat01' AND milestone_hours=24),'late review cannot rewrite the original sample';
  ASSERT (SELECT count(*)=1 AND bool_and(value->>'source_type'='youtube' AND (value->>'view_count')::bigint=1200
    AND (value->>'observed_at')::timestamptz=(original_raw->>'observed_at')::timestamptz)
    FROM jsonb_array_elements(second_edition->'rows') WHERE value->>'youtube_video_id'='tstDY_lat01'),'late native edition contains the original count/time';
  -- A later RSS identity replaces the native label, never adds a second video.
  SELECT published_at INTO pub FROM public.trendradar_video_inventory WHERE youtube_video_id='tstDY_lat01';
  INSERT INTO public.episodes(podcast_id,title,slug,published_at,duration_seconds)
    VALUES(pod,'DY TESZTSOROZAT késői RSS-epizód','dy-test-'||gen_random_uuid(),pub,1800) RETURNING id INTO ep;
  INSERT INTO public.episode_youtube_links(episode_id,podcast_id,youtube_video_id,youtube_channel_id,youtube_title,
    youtube_published_at,youtube_duration_seconds,status)
    VALUES(ep,pod,'tstDY_lat01',ch,'DY TESZTSOROZAT késői RSS-epizód',pub,1800,'confirmed');
  rss_edition:=public.trendradar_daily_refresh_v1(d);
  ASSERT (rss_edition->>'revision')::integer=second_revision+1,'later RSS identity appends a traceable revision';
  ASSERT rss_edition->>'measured_count'=second_edition->>'measured_count','native/RSS change does not double the measurement';
  ASSERT (SELECT count(*)=1 AND bool_and(value->>'source_type'='rss' AND (value->>'view_count')::bigint=1200
    AND (value->>'observed_at')::timestamptz=(original_raw->>'observed_at')::timestamptz)
    FROM jsonb_array_elements(rss_edition->'rows') WHERE value->>'youtube_video_id'='tstDY_lat01'),'RSS wins with exactly the original sample';
  ASSERT (SELECT payload=first_payload FROM public.trendradar_daily_editions WHERE publication_day=d AND revision=first_revision),
    'late RSS attribution also preserves the original archived edition';

  -- Calendar days around DST are23/25hours, while D1 remains24elapsed hours.
  FOR r IN SELECT * FROM (VALUES
    (date '2000-03-26','sp',23),(date '2000-10-29','fa',25)
  ) x(day,prefix,hours) LOOP
    s:=r.day::timestamp AT TIME ZONE 'Europe/Budapest'; z:=(r.day+1)::timestamp AT TIME ZONE 'Europe/Budapest';
    ASSERT extract(epoch FROM z-s)/3600=r.hours,'fixture DST boundary';
    FOR fixture_count IN 1..3 LOOP
      v:='tstDY_'||r.prefix||CASE fixture_count WHEN 1 THEN 's01' WHEN 2 THEN 'e01' ELSE 'x01' END;
      pub:=CASE fixture_count WHEN 1 THEN s WHEN 2 THEN z-interval '1 second' ELSE z END;
      INSERT INTO public.episodes(podcast_id,title,slug,published_at,duration_seconds)
        VALUES(pod,'DY DST magyar tesztepizód '||v,'dy-test-'||gen_random_uuid(),pub,1800) RETURNING id INTO ep;
      INSERT INTO public.episode_youtube_links(episode_id,podcast_id,youtube_video_id,youtube_channel_id,youtube_title,
        youtube_published_at,youtube_duration_seconds,status)
        VALUES(ep,pod,v,ch,'DY DST magyar tesztepizód '||v,pub,1800,'confirmed');
      INSERT INTO public.trendradar_milestones(youtube_video_id,milestone_hours,episode_id,podcast_id,youtube_channel_id,
        published_at,due_at,status,view_count,observed_at,provenance)
        VALUES(v,24,ep,pod,ch,pub,pub+interval '24 hours','valid',100+fixture_count,pub+interval '24 hours','test_daily_dst');
    END LOOP;
    result:=public.trendradar_daily_compute_v1(r.day,z+interval '24 hours'+g);
    ASSERT (result->>'finalizes_at')::timestamptz=z+interval '24 hours'+g,'DST finalization uses next local midnight plus elapsed24h';
    ASSERT (SELECT count(*)=2 AND bool_and((value->>'measurement_age_seconds')::integer=86400)
      FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id' IN ('tstDY_'||r.prefix||'s01','tstDY_'||r.prefix||'e01')),
      'both boundary publications get true24h D1 on the correct local day';
    ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result->'rows') WHERE value->>'youtube_video_id'='tstDY_'||r.prefix||'x01'),
      'next local midnight belongs to the next edition';
  END LOOP;

  -- Public RPC guard is checked using actual JWT-role inputs. Base compute,
  -- refresh and archive remain inaccessible to ordinary callers.
  ASSERT NOT has_function_privilege('anon','public.trendradar_daily_compute_v1(date,timestamptz)','EXECUTE')
    AND NOT has_function_privilege('authenticated','public.trendradar_daily_refresh_v1(date)','EXECUTE')
    AND NOT has_table_privilege('anon','public.trendradar_daily_editions','SELECT')
    AND NOT has_table_privilege('authenticated','public.trendradar_daily_editions','INSERT'),'private archive/maintenance grants';
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='readonly_codex') THEN
    ASSERT NOT has_function_privilege('readonly_codex','public.trendradar_daily_compute_v1(date,timestamptz)','EXECUTE')
      AND NOT has_function_privilege('readonly_codex','public.trendradar_daily_refresh_v1(date)','EXECUTE')
      AND NOT has_function_privilege('readonly_codex','public.trendradar_daily_archive_tick_v1()','EXECUTE')
      AND NOT has_table_privilege('readonly_codex','public.trendradar_daily_editions','SELECT'),
      'read-only connector cannot invoke private maintenance or bypass archive access';
  END IF;
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  PERFORM set_config('request.jwt.claim.role','anon',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  denied:=false;
  BEGIN PERFORM public.trendradar_daily_top_v1(d,10); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  ASSERT denied,'anonymous ranking access without approval';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',outsider)::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
  denied:=false;
  BEGIN PERFORM public.trendradar_daily_top_v1(d,10); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  ASSERT denied,'ordinary user must not inherit owner test access';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',admin_id)::text,true);
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  result:=public.trendradar_daily_top_v1(d,2);
  ASSERT jsonb_array_length(result->'rows')=2,'signed-in admin may test and limit is applied';
  ASSERT NOT COALESCE((SELECT (value->>'approved')::boolean FROM public.app_settings WHERE key='trendradar_analytics_approval'),false),'owner access does not fake Google approval';
  UPDATE public.app_settings SET value=value||'{"approved":true}'::jsonb WHERE key='trendradar_analytics_approval';
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  PERFORM set_config('request.jwt.claim.role','anon',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  result:=public.trendradar_daily_top_v1(d,1);
  ASSERT jsonb_array_length(result->'rows')=1,'public access only after the actual approval flag';
  SELECT md5(COALESCE(string_agg(youtube_video_id||':'||milestone_hours||':'||view_count||':'||observed_at,',' ORDER BY id),''))
    INTO after_hash FROM public.trendradar_video_observations WHERE status='valid' AND youtube_video_id NOT LIKE 'tstDY_%';
  ASSERT before_hash=after_hash,'real observations unchanged';
  RAISE EXCEPTION 'ALL_PASS trendradar daily editions: Budapest DST boundaries, elapsed D1/grace/zero, dedup and source priority, incomplete/closed states, immutable revisions and samples, public/admin gates';
END $test$;
