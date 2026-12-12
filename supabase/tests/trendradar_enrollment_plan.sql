-- LOCAL ONLY: run with scripts/test-trendradar-enrollment-sql.mjs.
-- Uses the real versioned enrollment/claim and an isolated promotion fault injector.
-- The final expected ALL_PASS exception rolls back every fixture and temporary index.
DO $test$
DECLARE
 predicate text; old_plan jsonb; new_plan jsonb; old_rows jsonb; new_rows jsonb; q text;
 response jsonb; lease_before jsonb; error_detail text; original_message text; caught boolean;
 code text; timings jsonb; pod uuid:='22700000-0000-0000-0000-000000000001'; ep uuid:='22700000-0000-0000-0000-000000000002';
BEGIN
 IF coalesce(position('test.radar_promote_error' IN pg_get_functiondef('public.trendradar_video_obs_promote_v1(integer)'::regprocedure)),0)=0 THEN
   RAISE EXCEPTION 'LOCAL_ONLY: run this suite with the isolated promotion fault injector';
 END IF;
 SELECT pg_get_expr(i.indpred,i.indrelid) INTO predicate FROM pg_index i
 WHERE i.indexrelid='public.eyl_trendradar_confirmed_published_v2'::regclass;
 ASSERT predicate IS NOT NULL AND predicate NOT LIKE '%IS NOT NULL%','new partial predicate does not depend on a removed redundant NOT NULL clause';
 ASSERT to_regclass('public.eyl_trendradar_confirmed_published') IS NULL,'superseded index removed after replacement';
 ASSERT NOT has_function_privilege('anon','public.trendradar_milestone_claim_v2(integer,integer)','EXECUTE')
   AND NOT has_function_privilege('authenticated','public.trendradar_milestone_claim_v2(integer,integer)','EXECUTE')
   AND NOT has_function_privilege('readonly_codex','public.trendradar_milestone_claim_v2(integer,integer)','EXECUTE')
   AND has_function_privilege('service_role','public.trendradar_milestone_claim_v2(integer,integer)','EXECUTE'),'claim remains service-only including inherited default grants';

 -- NOT NULL is essential: a nullable fixture cannot reproduce the live planner case.
 CREATE TEMP TABLE radar_enroll_plan_fixture(youtube_video_id text NOT NULL,youtube_published_at timestamptz,status text NOT NULL,padding text) ON COMMIT DROP;
 INSERT INTO radar_enroll_plan_fixture(youtube_video_id,youtube_published_at,status,padding)
 SELECT 'old-'||n,now()-interval '400 days'+make_interval(secs=>n),CASE WHEN n<=18000 THEN 'confirmed' ELSE 'candidate' END,repeat('x',256)
 FROM generate_series(1,20000) n;
 INSERT INTO radar_enroll_plan_fixture(youtube_video_id,youtube_published_at,status,padding)
 SELECT 'due-'||h,now()-make_interval(hours=>h)-interval '2 minutes','confirmed','near due' FROM unnest(ARRAY[24,72,168,720]) h;
 -- Empty IDs are intentionally retained in this planner-only fixture: the fix must
 -- not acquire the semantics of the diagnostic-only video_id <> '' workaround.
 INSERT INTO radar_enroll_plan_fixture(youtube_video_id,youtube_published_at,status,padding)
 VALUES('',now()-interval '24 hours 3 minutes','confirmed','same semantics');
 CREATE INDEX tr_enroll_status ON radar_enroll_plan_fixture(status);
 CREATE INDEX tr_enroll_date_old ON radar_enroll_plan_fixture(youtube_published_at,youtube_video_id) WHERE status='confirmed' AND youtube_video_id IS NOT NULL;
 ANALYZE radar_enroll_plan_fixture;
 q:=$query$
   SELECT h,l.youtube_video_id,l.youtube_published_at FROM unnest(ARRAY[24,72,168,720]) h
   JOIN LATERAL(SELECT l.youtube_video_id,l.youtube_published_at FROM pg_temp.radar_enroll_plan_fixture l
     WHERE l.status='confirmed' AND l.youtube_video_id IS NOT NULL
       AND l.youtube_published_at>=now()-make_interval(hours=>h)-interval '60 minutes'
       AND l.youtube_published_at<=now()-make_interval(hours=>h)+interval '15 minutes'
     ORDER BY l.youtube_published_at,l.youtube_video_id LIMIT 500) l ON true
   ORDER BY h,l.youtube_published_at,l.youtube_video_id
 $query$;
 EXECUTE 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '||q INTO old_plan;
 EXECUTE 'SELECT jsonb_agg(to_jsonb(x)) FROM ('||q||') x' INTO old_rows;
 -- Build the fixture's replacement from the actual applied migration predicate.
 EXECUTE format('CREATE INDEX tr_enroll_date_new ON pg_temp.radar_enroll_plan_fixture(youtube_published_at,youtube_video_id) WHERE %s',predicate);
 DROP INDEX pg_temp.tr_enroll_date_old;
 EXECUTE 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '||q INTO new_plan;
 EXECUTE 'SELECT jsonb_agg(to_jsonb(x)) FROM ('||q||') x' INTO new_rows;
 ASSERT old_rows=new_rows AND jsonb_array_length(new_rows)=5,'index replacement leaves the exact four-window result set unchanged';
 ASSERT jsonb_path_exists(new_plan,'$.**."Index Name" ? (@ == "tr_enroll_date_new")'),'all-hour enrollment uses the repaired publication index';

 INSERT INTO public.podcasts(id,title,language,language_decision,youtube_channel_id)
 VALUES(pod,'Enrollment teszt','hu','accept_hungarian','UCAAAAAAAAAAAAAAAAAAAAAA');
 INSERT INTO public.episodes(id,title,duration_seconds) VALUES(ep,'Enrollment teszt teljes adás',3000);
 INSERT INTO public.episode_youtube_links(episode_id,podcast_id,youtube_video_id,youtube_channel_id,youtube_published_at,status)
 VALUES(ep,pod,'trENR000001','UCAAAAAAAAAAAAAAAAAAAAAA',now()-interval '24 hours 2 minutes','confirmed');
 SELECT value INTO lease_before FROM public.app_settings WHERE key='trendradar_collector_state';
 -- Enrollment writes before pre-promotion. A later timeout must roll that write
 -- back and preserve the original error contract while identifying its stage.
 FOREACH code IN ARRAY ARRAY['57014','55P03'] LOOP
   PERFORM set_config('test.radar_promote_error',code,true);
   caught:=false;
   BEGIN
     PERFORM public.trendradar_milestone_claim_v2(10,300);
   EXCEPTION WHEN query_canceled OR lock_not_available THEN
     GET STACKED DIAGNOSTICS original_message=MESSAGE_TEXT,error_detail=PG_EXCEPTION_DETAIL;
     ASSERT SQLSTATE=code,'original error SQLSTATE preserved';
     ASSERT original_message=CASE code WHEN '57014' THEN 'canceling statement due to statement timeout' ELSE 'canceling statement due to lock timeout' END,'original message preserved';
     response:=error_detail::jsonb;
     ASSERT response->>'claim_stage'='pre_promote','timeout identifies its actual claim stage';
     ASSERT response->'claim_stage_ms' ? 'enroll' AND response->'claim_stage_ms' ? 'pre_promote','completed and failed-stage timings retained';
     ASSERT NOT (response ? 'token') AND NOT (response ? 'query') AND (SELECT count(*) FROM jsonb_object_keys(response))=3,'diagnostics contain only stage and times';
     caught:=true;
   END;
   ASSERT caught,'injected error was propagated';
   ASSERT NOT EXISTS(SELECT 1 FROM public.trendradar_milestones WHERE youtube_video_id='trENR000001'),'failed claim rolled back its enrollment';
   ASSERT (SELECT value=lease_before FROM public.app_settings WHERE key='trendradar_collector_state'),'failed claim did not leave a lease';
 END LOOP;
 PERFORM set_config('test.radar_promote_error','',true);
 response:=public.trendradar_milestone_claim_v2(10,300);
 ASSERT response->>'acquired'='true' AND jsonb_array_length(response->'rows')=1,'successful claim still enrolls and owns the due episode';
 timings:=response->'claim_stage_ms';
 ASSERT timings ?& ARRAY['lease_check','enroll','pre_promote','state_lock','due_claim'],'all successful stages reported';
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_each(timings) t WHERE jsonb_typeof(t.value)<>'number' OR (t.value::text)::numeric<0),'timings are numeric nonnegative milliseconds';
 ASSERT (SELECT status='pending' AND view_count IS NULL AND observed_at IS NULL AND provenance IS NULL
   FROM public.trendradar_milestones WHERE youtube_video_id='trENR000001' AND milestone_hours=24),'claim still never fabricates a measurement';
 response:=public.trendradar_milestone_claim_v2(10,300);
 ASSERT response->>'acquired'='false' AND response->'claim_stage_ms' ? 'lease_check','live lease still excludes a second run';
 RAISE EXCEPTION 'ALL_PASS enrollment index: unchanged result set, indexed four-window plan; claim: preserved SQLSTATE/message, safe stage timings, timeout rollback, unchanged exclusive lease and unmeasured checkpoint';
END $test$;
