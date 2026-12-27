-- Managed rollback-only rehearsal AFTER exact migration loaded, NEVER COMMIT.
BEGIN;
DO $test$
DECLARE b jsonb; a jsonb; scope_hash text; sem_hash text; run_id uuid; after_scope jsonb; raw_projection jsonb; projection_a jsonb; projection_b jsonb;
BEGIN
 SELECT to_jsonb(v) INTO raw_projection FROM person_public_episode_links_v1 v WHERE v.person_id='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be' AND v.episode_id='edf65f0d-f092-4394-9406-7d851d04521b';
 IF raw_projection IS NULL OR raw_projection->>'mention_type' NOT IN('mentioned','subject') THEN RAISE EXCEPTION 'unexpected known tie projection'; END IF;
 projection_a:=raw_projection||jsonb_build_object('mention_type','mentioned'); projection_b:=raw_projection||jsonb_build_object('mention_type','subject');
 IF public.award_csernus_identity_link_projection_v1(projection_a) IS DISTINCT FROM public.award_csernus_identity_link_projection_v1(projection_b)
 OR public.award_csernus_identity_link_projection_v1(projection_a)->>'mention_type' IS DISTINCT FROM 'scope_tie_mentioned_or_subject'
 OR public.award_csernus_identity_link_projection_v1(raw_projection||jsonb_build_object('mention_type','guest')) IS DISTINCT FROM raw_projection||jsonb_build_object('mention_type','guest') THEN RAISE EXCEPTION 'tie normalization unexpected'; END IF;
 IF (SELECT count(*) FROM person_episode_mentions WHERE person_id='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be' AND episode_id='edf65f0d-f092-4394-9406-7d851d04521b' AND id IN('8a415a25-6dcf-4485-9b6d-93c505920b52','99e71512-dc2f-4f5a-a995-c6ce3402f7be') AND role_type='mention' AND relevance_status='accepted' AND validation_source='ai' AND confidence=1 AND final_relevance_score=0.9)<>2 THEN RAISE EXCEPTION 'underlying tied rows changed'; END IF;
 b:=public.award_csernus_identity_state_v1(); scope_hash:=public.award_csernus_identity_hash_v1(b);
 sem_hash:=public.award_csernus_identity_hash_v1(public.award_csernus_identity_semantic_v1(b));
 IF scope_hash<>'3cbbe657cc4b57894311fde504f7848557a53194155160a924a3a8d6d5bee735' THEN RAISE EXCEPTION 'scope drift'; END IF;
 a:=public.award_csernus_identity_apply_v1(false);
 IF a->>'outcome'<>'ready' OR (a->>'public_links')::int<>23 THEN RAISE EXCEPTION 'preflight: %',a; END IF;
 IF public.award_csernus_identity_state_v1() IS DISTINCT FROM b THEN RAISE EXCEPTION 'dryrun changed state'; END IF;
 a:=public.award_csernus_identity_apply_v1(true);
 IF a->>'outcome'<>'applied' OR (a->>'public_links')::int<>23 THEN RAISE EXCEPTION 'apply: %',a; END IF;
 run_id:=(a->>'run_id')::uuid; after_scope:=public.award_csernus_identity_state_v1();
 IF public.resolve_person_redirect_v1('dr-csernus-imre') IS DISTINCT FROM 'csernus-imre' THEN RAISE EXCEPTION 'missing redirect'; END IF;
 IF (SELECT count(*) FROM person_public_episode_links_v1 WHERE person_id='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be' AND verified)<>23 OR EXISTS(SELECT 1 FROM person_public_episode_links_v1 WHERE person_id='4d8b8a5d-fd6c-4529-a9ad-e49501fa9dd4') THEN RAISE EXCEPTION 'link count'; END IF;
 IF NOT EXISTS(SELECT 1 FROM person_public_episode_links_v1 v WHERE v.person_id='d6a3cb02-f8c7-4b94-9cec-9f6ac99e86be' AND v.episode_id='0a1a2d24-6e5b-411d-9058-68e6214a98e8' AND v.verified AND v.page_role='participant' AND v.mention_type='guest') THEN RAISE EXCEPTION 'registry anchor lost'; END IF;
 IF after_scope->'mentions' IS DISTINCT FROM public.award_csernus_identity_rekey_v1(b->'mentions','mentions') THEN RAISE EXCEPTION 'underlying mention rows changed'; END IF;
 IF after_scope->'links' IS DISTINCT FROM public.award_csernus_identity_rekey_v1(b->'links','links') OR after_scope->'episode_sources' IS DISTINCT FROM b->'episode_sources' THEN RAISE EXCEPTION 'roles or source changed'; END IF;
 IF has_function_privilege('readonly_codex','public.award_csernus_identity_apply_v1(boolean)','EXECUTE') OR has_function_privilege('anon','public.undo_award_csernus_identity_v1(uuid,boolean)','EXECUTE') OR NOT has_function_privilege('service_role','public.award_csernus_identity_apply_v1(boolean)','EXECUTE') THEN RAISE EXCEPTION 'ACL'; END IF;
 a:=public.undo_award_csernus_identity_v1(run_id,false);
 IF a->>'outcome'<>'ready_undo' THEN RAISE EXCEPTION 'undo dry-run: %',a; END IF;
 a:=public.undo_award_csernus_identity_v1(run_id,true);
 IF a->>'outcome'<>'undone' OR public.award_csernus_identity_hash_v1(public.award_csernus_identity_semantic_v1(public.award_csernus_identity_state_v1())) IS DISTINCT FROM sem_hash THEN RAISE EXCEPTION 'undo: %',a; END IF;
 IF public.resolve_person_redirect_v1('dr-csernus-imre') IS NOT NULL THEN RAISE EXCEPTION 'undo redirect'; END IF;
END $test$;
ROLLBACK;
