-- STAGING CLONE ONLY. This tests orchestration state transitions; never fabricates a v1 quality approval.
BEGIN;
DO $test$
DECLARE test_run uuid:=gen_random_uuid(); token1 uuid:=gen_random_uuid(); token2 uuid:=gen_random_uuid();
 b jsonb; recovered jsonb; result jsonb; outcomes jsonb; n integer; old_cursor integer; caught boolean:=false;
BEGIN
 result:=public.start_existing_rss_backfill_v1(test_run,'dry_run',80,'revalidate_existing_rss_quality_only');
 IF (result->>'priority_count')::int<1 THEN RAISE EXCEPTION 'expected staged priority list'; END IF;
 b:=public.claim_existing_rss_backfill_batch_v1(test_run,token1);
 IF b->>'status'<>'claimed' OR jsonb_array_length(b->'ids') NOT BETWEEN 1 AND 40 OR b->>'phase'<>'priority' THEN RAISE EXCEPTION 'priority claim invalid'; END IF;
 result:=public.claim_existing_rss_backfill_batch_v1(test_run,token2);
 IF result->>'status'<>'busy' THEN RAISE EXCEPTION 'concurrent claim not blocked'; END IF;
 BEGIN
   PERFORM public.apply_existing_rss_backfill_batch_v1(test_run,(b->>'batch_id')::uuid,token1,'[]'::jsonb);
 EXCEPTION WHEN OTHERS THEN caught:=true;
 END;
 IF NOT caught THEN RAISE EXCEPTION 'dry-run was allowed to apply'; END IF;
 -- Staging-only lease expiry simulates a process crash. Reclaim exact same batch/IDs.
 UPDATE existing_rss_quality_backfill_batches SET lease_until=now()-interval '1 second' WHERE id=(b->>'batch_id')::uuid;
 recovered:=public.claim_existing_rss_backfill_batch_v1(test_run,token2);
 IF recovered->>'status'<>'claimed' OR recovered->>'batch_id' IS DISTINCT FROM b->>'batch_id'
 OR recovered->'ids' IS DISTINCT FROM b->'ids' THEN RAISE EXCEPTION 'recovery lost batch or advanced cursor'; END IF;
 SELECT jsonb_agg(jsonb_build_object('episode_id',x,'gate','input_missing')) INTO outcomes FROM jsonb_array_elements_text(b->'ids') x;
 caught:=false;
 BEGIN
   PERFORM public.finish_existing_rss_backfill_batch_v1(test_run,(b->>'batch_id')::uuid,token1,outcomes);
 EXCEPTION WHEN OTHERS THEN caught:=true;
 END;
 IF NOT caught THEN RAISE EXCEPTION 'stale lease allowed finish'; END IF;
 SELECT priority_cursor INTO old_cursor FROM existing_rss_quality_backfill_runs WHERE id=test_run;
 IF old_cursor<>0 THEN RAISE EXCEPTION 'cursor advanced before durable finish'; END IF;
 result:=public.finish_existing_rss_backfill_batch_v1(test_run,(b->>'batch_id')::uuid,token2,outcomes);
 IF result->>'status'<>'done' OR (result->>'applied')::int<>0 OR (result->>'processed')::int<>jsonb_array_length(b->'ids')
 THEN RAISE EXCEPTION 'dry-run finish mismatch'; END IF;
 SELECT priority_cursor INTO n FROM existing_rss_quality_backfill_runs WHERE id=test_run;
 IF n<=old_cursor THEN RAISE EXCEPTION 'cursor not advanced after finish'; END IF;
 result:=public.finish_existing_rss_backfill_batch_v1(test_run,(b->>'batch_id')::uuid,token2,outcomes);
 IF result->>'already_recorded' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'finish not idempotent'; END IF;
 IF EXISTS(SELECT 1 FROM existing_rss_quality_revalidation_log WHERE batch_id=(b->>'batch_id')::uuid) THEN RAISE EXCEPTION 'dry run wrote v1 audit'; END IF;
 PERFORM public.control_existing_rss_backfill_v1(test_run,'pause','revalidate_existing_rss_quality_only');
 result:=public.claim_existing_rss_backfill_batch_v1(test_run,gen_random_uuid());
 IF result->>'status'<>'paused' THEN RAISE EXCEPTION 'pause did not stop claims'; END IF;
 RAISE NOTICE 'PASS staged priority, lease exclusivity, dry-run refusal, exact crash recovery, stale token, durable cursor, idempotent finish, pause';
END $test$;
ROLLBACK;
