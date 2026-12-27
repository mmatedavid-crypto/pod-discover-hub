-- Managed rollback-only rehearsal AFTER migration loaded. Never commit.
BEGIN;
DO $test$
DECLARE f record; a jsonb; s jsonb; aid bigint; ids bigint[]:='{}'; after_count integer; prior_count integer;
BEGIN
 SELECT count(*) INTO prior_count FROM person_public_episode_links_v1 WHERE person_id='2c3c1f96-4f83-4027-84f2-ed8b34437f08';
 IF prior_count<>1 THEN RAISE EXCEPTION 'expected baseline anchor only'; END IF;
 FOR f IN SELECT * FROM public.award_reviewed_guest_manifest_v1() ORDER BY episode_id LOOP
  s:=public.award_reviewed_guest_pair_state_v1(f.person_id,f.episode_id);
  a:=public.award_reviewed_guest_pair_v1(f.episode_id,false);
  IF a->>'outcome'<>'ready' THEN RAISE EXCEPTION 'preflight: %',a; END IF;
  IF s IS DISTINCT FROM public.award_reviewed_guest_pair_state_v1(f.person_id,f.episode_id) THEN RAISE EXCEPTION 'dryrun changed pair'; END IF;
  a:=public.award_reviewed_guest_pair_v1(f.episode_id,true);
  IF a->>'outcome'<>'applied' THEN RAISE EXCEPTION 'apply: %',a; END IF;
  ids:=array_append(ids,(a->>'audit_id')::bigint);
 END LOOP;
 SELECT count(*) INTO after_count FROM person_public_episode_links_v1 WHERE person_id='2c3c1f96-4f83-4027-84f2-ed8b34437f08' AND verified AND mention_type='guest' AND page_role='participant';
 IF after_count<>3 THEN RAISE EXCEPTION 'expected 3 verified guest links'; END IF;
 FOR aid IN SELECT unnest(ids) ORDER BY 1 DESC LOOP
  a:=public.undo_award_reviewed_guest_pair_v1(aid,false);
  IF a->>'outcome'<>'ready_undo' THEN RAISE EXCEPTION 'undo ready: %',a; END IF;
  a:=public.undo_award_reviewed_guest_pair_v1(aid,true);
  IF a->>'outcome'<>'undone' THEN RAISE EXCEPTION 'undo: %',a; END IF;
 END LOOP;
 IF (SELECT count(*) FROM person_public_episode_links_v1 WHERE person_id='2c3c1f96-4f83-4027-84f2-ed8b34437f08')<>1 THEN RAISE EXCEPTION 'rollback public links'; END IF;
 IF has_function_privilege('anon','public.award_reviewed_guest_pair_v1(uuid,boolean)','EXECUTE') OR has_function_privilege('authenticated','public.undo_award_reviewed_guest_pair_v1(bigint,boolean)','EXECUTE') THEN RAISE EXCEPTION 'public execution'; END IF;
END $test$;
ROLLBACK;
