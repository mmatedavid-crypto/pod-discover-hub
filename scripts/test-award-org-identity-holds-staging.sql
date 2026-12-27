-- STAGING CLONE ONLY, transaction rolls back every test data operation.
BEGIN;
DO $test$
DECLARE test_run uuid:=gen_random_uuid(); out jsonb; n integer; l record; saved_notes text; 
BEGIN
 out:=public.award_org_identity_hold_v2(test_run,true);
 IF (SELECT count(*) FROM jsonb_array_elements(out) x WHERE x->>'outcome'='ready_hold')<>9
 OR (SELECT sum((x->>'links_preserved')::int) FROM jsonb_array_elements(out) x)<>22
 THEN RAISE EXCEPTION 'expected nine exact staging candidates, got %',out; END IF;
 IF EXISTS(SELECT 1 FROM organization_quality_hold_log a WHERE a.run_id=test_run) THEN RAISE EXCEPTION 'dry run wrote audit'; END IF;
 out:=public.award_org_identity_hold_v2(test_run,false);
 IF (SELECT count(*) FROM jsonb_array_elements(out) x WHERE x->>'outcome'='held')<>9 THEN RAISE EXCEPTION 'hold mismatch %',out; END IF;
 SELECT count(*) INTO n FROM organization_quality_hold_log a JOIN organizations o ON o.id=a.organization_id
 JOIN people p ON p.id=(a.evidence->>'person_id')::uuid
 WHERE a.run_id=test_run AND a.action='hold' AND o.is_public AND NOT o.is_indexable AND NOT o.is_browsable_in_hub
 AND md5(to_jsonb(o)::text)=a.evidence->>'after_hash' AND md5(to_jsonb(p)::text)=a.evidence->>'person_hash';
 IF n<>9 THEN RAISE EXCEPTION 'org visibility/person unchanged verification failed'; END IF;
 SELECT sum((a.evidence->>'links_preserved')::int) INTO n FROM organization_quality_hold_log a
 WHERE a.run_id=test_run AND a.action='hold' AND
 a.evidence->>'source_hash'=(SELECT md5(jsonb_agg(jsonb_build_object('map',to_jsonb(m),'title',e.title,'description',e.description) ORDER BY m.id)::text)
 FROM episode_organization_map m JOIN episodes e ON e.id=m.episode_id WHERE m.organization_id=a.organization_id);
 IF n<>22 THEN RAISE EXCEPTION 'link preservation failed'; END IF;
 SELECT * INTO l FROM organization_quality_hold_log a WHERE a.run_id=test_run AND a.action='hold' ORDER BY a.id LIMIT 1;
 SELECT editorial_notes INTO saved_notes FROM organizations WHERE id=l.organization_id;
 UPDATE organizations SET editorial_notes='STAGING newer note' WHERE id=l.organization_id;
 out:=public.award_org_identity_undo_v2(test_run,true);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(out) x WHERE x->>'id'=l.organization_id::text AND x->>'outcome'='stale_skip') THEN RAISE EXCEPTION 'later edit not protected'; END IF;
 UPDATE organizations SET editorial_notes=saved_notes WHERE id=l.organization_id;
 -- now() is transaction-stable; exact after-state must be restored before testing undo.
 IF NOT EXISTS(SELECT 1 FROM organizations o WHERE o.id=l.organization_id AND md5(to_jsonb(o)::text)=l.evidence->>'after_hash') THEN RAISE EXCEPTION 'test fixture did not restore exact after-state'; END IF;
 out:=public.award_org_identity_undo_v2(test_run,false);
 IF (SELECT count(*) FROM jsonb_array_elements(out) x WHERE x->>'outcome'='restored')<>9 THEN RAISE EXCEPTION 'undo mismatch %',out; END IF;
 SELECT count(*) INTO n FROM organization_quality_hold_log a JOIN organizations o ON o.id=a.organization_id
 WHERE a.run_id=test_run AND a.action='hold' AND (to_jsonb(o)-'updated_at')=(a.before_state-'updated_at');
 IF n<>9 THEN RAISE EXCEPTION 'exact restoration mismatch'; END IF;
 RAISE NOTICE 'PASS nine holds, 22 original links, person profiles untouched, later edit skipped and exact rollback';
END $test$;
ROLLBACK;
