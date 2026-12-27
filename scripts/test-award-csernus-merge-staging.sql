-- Managed rollback-only rehearsal AFTER exact migration loaded, NEVER COMMIT.
BEGIN;
DO $test$
DECLARE b jsonb; a jsonb; scope_hash text; sem_hash text; run_id uuid; after_scope jsonb;
BEGIN
 b:=public.award_csernus_identity_state_v1(); scope_hash:=public.award_csernus_identity_hash_v1(b);
 sem_hash:=public.award_csernus_identity_hash_v1(public.award_csernus_identity_semantic_v1(b));
 IF scope_hash<>'492287e75f006807c0cd13d204874a27fa62d10007812fac8d661fd7825f3ca9' THEN RAISE EXCEPTION 'scope drift'; END IF;
 a:=public.award_csernus_identity_apply_v1(false);
 IF a->>'outcome'<>'ready' OR (a->>'public_links')::int<>23 THEN RAISE EXCEPTION 'preflight: %',a; END IF;
 IF public.award_csernus_identity_state_v1() IS DISTINCT FROM b THEN RAISE EXCEPTION 'dryrun changed state'; END IF;
 a:=public.award_csernus_identity_apply_v1(true);
 IF a->>'outcome'<>'applied' OR (a->>'public_links')::int<>23 THEN RAISE EXCEPTION 'apply: %',a; END IF;
 run_id:=(a->>'run_id')::uuid; after_scope:=public.award_csernus_identity_state_v1();
 IF public.resolve_person_redirect_v1('dr-csernus-imre') IS DISTINCT FROM 'csernus-imre' THEN RAISE EXCEPTION 'missing redirect'; END IF;
 IF (SELECT count(*) FROM person_public_episode_links_v1 WHERE person_id='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be' AND verified)<>23 OR EXISTS(SELECT 1 FROM person_public_episode_links_v1 WHERE person_id='4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4') THEN RAISE EXCEPTION 'link count'; END IF;
 IF NOT EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be' AND v.episode_id='0a1a2d24-6e5b-411d-9058-68e6214a98e8' AND v.verified AND v.page_role='participant' AND v.mention_type='guest') THEN RAISE EXCEPTION 'registry anchor lost'; END IF;
 IF after_scope->'links' IS DISTINCT FROM public.award_csernus_identity_rekey_v1(b->'links','links') OR after_scope->'episode_sources' IS DISTINCT FROM b->'episode_sources' THEN RAISE EXCEPTION 'roles or source changed'; END IF;
 IF has_function_privilege('readonly_codex','public.award_csernus_identity_apply_v1(boolean)','EXECUTE') OR has_function_privilege('anon','public.undo_award_csernus_identity_v1(uuid,boolean)','EXECUTE') OR NOT has_function_privilege('service_role','public.award_csernus_identity_apply_v1(boolean)','EXECUTE') THEN RAISE EXCEPTION 'ACL'; END IF;
 a:=public.undo_award_csernus_identity_v1(run_id,false);
 IF a->>'outcome'<>'ready_undo' THEN RAISE EXCEPTION 'undo dry-run: %',a; END IF;
 a:=public.undo_award_csernus_identity_v1(run_id,true);
 IF a->>'outcome'<>'undone' OR public.award_csernus_identity_hash_v1(public.award_csernus_identity_semantic_v1(public.award_csernus_identity_state_v1())) IS DISTINCT FROM sem_hash THEN RAISE EXCEPTION 'undo: %',a; END IF;
 IF public.resolve_person_redirect_v1('dr-csernus-imre') IS NOT NULL THEN RAISE EXCEPTION 'undo redirect'; END IF;
END $test$;
ROLLBACK;
