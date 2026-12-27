-- STAGING CLONE ONLY. This harness executes writes inside a transaction then ROLLBACKS.
-- Never send to production query tool. Load migration on isolated clone first.
BEGIN;
SET LOCAL statement_timeout='240s';
DO $test$
DECLARE n integer; batch text[]; test_run uuid:=gen_random_uuid(); second_run uuid:=gen_random_uuid();
 result jsonb; moved bigint[]; member_count integer; sample_audit public.award_topic_fixture_audit; old_reason text;
 fixture record; old_conf numeric; current_status text;
BEGIN
 SELECT count(*) INTO n FROM public.award_topic_fixture_manifest_v1() c
 WHERE public.award_topic_fixture_status_v1(c.action_key)='ready';
 IF n<>185 THEN RAISE EXCEPTION 'expected 185 unchanged fixtures on staging clone, got %',n; END IF;
 -- Dry-run must be read-only.
 SELECT array_agg(action_key ORDER BY action_key) INTO batch FROM (SELECT action_key FROM public.award_topic_fixture_manifest_v1() ORDER BY action_key LIMIT 25) q;
 result:=public.apply_award_topic_fixture_v1(test_run,batch,true);
 IF (SELECT count(*) FROM jsonb_array_elements(result) x WHERE x->>'status'='ready')<>25
 OR EXISTS(SELECT 1 FROM award_topic_fixture_audit a WHERE a.run_id=test_run)
 THEN RAISE EXCEPTION 'dry-run not exact/empty audit'; END IF;
 -- Change one original map in staging transaction only, confirm fail-closed, then restore.
 SELECT * INTO fixture FROM public.award_topic_fixture_manifest_v1() c WHERE c.topic_id IS NOT NULL AND c.reason_code='catholic_bible_podcast' ORDER BY c.action_key LIMIT 1;
 SELECT confidence INTO old_conf FROM episode_topic_map WHERE episode_id=fixture.episode_id AND topic_id=fixture.topic_id;
 UPDATE episode_topic_map SET confidence=0.123456 WHERE episode_id=fixture.episode_id AND topic_id=fixture.topic_id;
 result:=public.apply_award_topic_fixture_v1(test_run,ARRAY[fixture.action_key],true);
 IF result->0->>'status' IS DISTINCT FROM 'map_changed' THEN RAISE EXCEPTION 'map CAS did not fail closed'; END IF;
 UPDATE episode_topic_map SET confidence=old_conf WHERE episode_id=fixture.episode_id AND topic_id=fixture.topic_id;
 IF public.award_topic_fixture_status_v1(fixture.action_key)<>'ready' THEN RAISE EXCEPTION 'fixture restoration mismatch'; END IF;
 -- Apply all bounded groups on clone, but commit nothing.
 FOR batch IN SELECT array_agg(action_key ORDER BY action_key) FROM
   (SELECT action_key,(row_number() OVER(ORDER BY action_key)-1)/25 g FROM public.award_topic_fixture_manifest_v1()) x GROUP BY g ORDER BY g LOOP
   result:=public.apply_award_topic_fixture_v1(test_run,batch,false);
   IF (SELECT count(*) FROM jsonb_array_elements(result) x WHERE x->>'status'='applied')<>cardinality(batch)
      THEN RAISE EXCEPTION 'bounded apply mismatch: %',result; END IF;
 END LOOP;
 SELECT count(*) INTO n FROM award_topic_fixture_audit a WHERE a.run_id=test_run;
 IF n<>185 THEN RAISE EXCEPTION 'audit count mismatch'; END IF;
 SELECT count(*) INTO n FROM award_topic_fixture_audit a JOIN episode_topic_relevance_reviews r ON r.episode_id=a.episode_id AND r.topic_id=a.topic_id
 JOIN episode_topic_map m ON m.episode_id=a.episode_id AND m.topic_id=a.topic_id
 WHERE a.run_id=test_run AND a.topic_id IS NOT NULL AND r.status='rejected' AND to_jsonb(r)=a.review_after AND md5(to_jsonb(m)::text)=a.map_hash;
 IF n<>184 THEN RAISE EXCEPTION '184 reviews/maps expected, got %',n; END IF;
 SELECT count(*) INTO n FROM award_topic_fixture_audit a JOIN episodes e ON e.id=a.episode_id JOIN episode_cards ec ON ec.episode_id=e.id
 WHERE a.run_id=test_run AND a.after_topics IS NOT NULL AND e.topics IS NOT DISTINCT FROM a.after_topics AND ec.topics IS NOT DISTINCT FROM a.after_topics;
 IF n<>2 THEN RAISE EXCEPTION 'two tag/card corrections expected'; END IF;
 -- Actual public policy gate (bounded). Absence from the original first 300 was also measured;
 -- this verifies no wrong fixtures leak after override, not a claim that all were first-page visible.
 SELECT count(*) INTO member_count FROM (SELECT id,'1065c954-e91d-4816-84e3-7bf0da923bf2'::uuid topic_id FROM topic_episodes('1065c954-e91d-4816-84e3-7bf0da923bf2','protestans-egyhazak',300)
 UNION ALL SELECT id,'ca78bca0-6b4a-40ec-a000-22d5d689171c'::uuid FROM topic_episodes('ca78bca0-6b4a-40ec-a000-22d5d689171c','nato',300)
 UNION ALL SELECT id,'42ab2710-8aca-42a1-a433-d9842f61904a'::uuid FROM topic_episodes('42ab2710-8aca-42a1-a433-d9842f61904a','egeszseg',300)) v
 JOIN award_topic_fixture_audit a ON a.episode_id=v.id AND a.topic_id=v.topic_id AND a.run_id=test_run;
 IF member_count<>0 THEN RAISE EXCEPTION 'public gate leaked correction'; END IF;
 -- Repeating on a new run may not overwrite its own (or another reviewer's) review.
 result:=public.apply_award_topic_fixture_v1(second_run,ARRAY[fixture.action_key],false);
 IF result->0->>'status' IS DISTINCT FROM 'already_reviewed' THEN RAISE EXCEPTION 'existing reviewer was not protected'; END IF;
 -- Later edited review must not be deleted on rollback.
 SELECT * INTO sample_audit FROM award_topic_fixture_audit a WHERE a.run_id=test_run AND a.topic_id IS NOT NULL ORDER BY a.id LIMIT 1;
 SELECT reason_hu INTO old_reason FROM episode_topic_relevance_reviews r WHERE r.episode_id=sample_audit.episode_id AND r.topic_id=sample_audit.topic_id;
 UPDATE episode_topic_relevance_reviews SET reason_hu='STAGING newer review' WHERE episode_id=sample_audit.episode_id AND topic_id=sample_audit.topic_id;
 result:=public.undo_award_topic_fixture_v1(test_run,ARRAY[sample_audit.id],false);
 IF result->0->>'status' IS DISTINCT FROM 'stale_review_or_map_skip' THEN RAISE EXCEPTION 'unsafe rollback accepted later review'; END IF;
 UPDATE episode_topic_relevance_reviews SET reason_hu=old_reason WHERE episode_id=sample_audit.episode_id AND topic_id=sample_audit.topic_id;
 -- Undo all bounded groups, no map row changes, verify exact original public tags/reviews/source hashes.
 FOR moved IN SELECT array_agg(id ORDER BY id DESC) FROM
    (SELECT id,(row_number() OVER(ORDER BY id DESC)-1)/25 g FROM award_topic_fixture_audit a WHERE a.run_id=test_run) x GROUP BY g ORDER BY g LOOP
   result:=public.undo_award_topic_fixture_v1(test_run,moved,false);
   IF (SELECT count(*) FROM jsonb_array_elements(result) x WHERE x->>'status'='restored')<>cardinality(moved)
     THEN RAISE EXCEPTION 'bounded rollback mismatch: %',result; END IF;
 END LOOP;
 SELECT count(*) INTO n FROM public.award_topic_fixture_manifest_v1() c WHERE public.award_topic_fixture_status_v1(c.action_key)='ready';
 IF n<>185 THEN RAISE EXCEPTION 'exact restoration mismatch: %',n; END IF;
 SELECT count(*) INTO n FROM award_topic_fixture_audit a WHERE a.run_id=test_run AND a.undone_at IS NOT NULL;
 IF n<>185 THEN RAISE EXCEPTION 'rollback audit count mismatch'; END IF;
 RAISE NOTICE 'PASS staging all 185 exact fixtures, 184 reviewed links, 2 tag/card sync, map/review CAS and complete rollback';
END $test$;
ROLLBACK;
