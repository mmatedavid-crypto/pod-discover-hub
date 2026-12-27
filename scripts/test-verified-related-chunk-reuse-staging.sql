-- Disposable clone only; never run on production. Requires managed migration already applied.
BEGIN;
DO $test$
BEGIN
 IF has_function_privilege('anon','public.verified_related_chunk_candidates_v1(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.verified_related_chunk_candidates_v1(uuid)','EXECUTE') THEN RAISE EXCEPTION 'private candidate RPC leaked'; END IF;
 IF EXISTS(SELECT 1 FROM app_settings WHERE key='verified_related_chunk_candidates_v1' AND value->'enabled'='true'::jsonb) THEN RAISE EXCEPTION 'default-on unexpected'; END IF;
 IF EXISTS(SELECT 1 FROM public.verified_related_chunk_candidates_v1('01ae7943-c363-4f0a-bed8-9397ed994ebb')) THEN RAISE EXCEPTION 'default-off returned candidates'; END IF;
 IF EXISTS(SELECT 1 FROM public.verified_related_chunk_candidates_v1('00000000-0000-0000-0000-000000000000')) THEN RAISE EXCEPTION 'unknown source returned rows'; END IF;
END $test$;
-- Both original recommendation contracts still usable without optional lane.
SELECT episode_id,title,podcast_title,similarity FROM public.similar_episodes('00ac8d09-b30e-4887-9004-2ef68f0b64d5',6);
SELECT episode_id,title,podcast_title,similarity FROM public.get_related_episodes_by_embedding('00ac8d09-b30e-4887-9004-2ef68f0b64d5',6,true);
INSERT INTO app_settings(key,value) VALUES ('verified_related_chunk_candidates_v1','{"enabled":true}'::jsonb)
ON CONFLICT(key) DO UPDATE SET value=excluded.value;
DO $test$
BEGIN
 IF EXISTS(SELECT 1 FROM public.verified_related_chunk_candidates_v1('00000000-0000-0000-0000-000000000000')) THEN RAISE EXCEPTION 'enabled unknown source returned rows'; END IF;
 IF (SELECT count(*) FROM public.verified_related_chunk_candidates_v1('01ae7943-c363-4f0a-bed8-9397ed994ebb'))>40 THEN RAISE EXCEPTION 'candidate bound'; END IF;
 IF EXISTS(SELECT pid FROM public.verified_related_chunk_candidates_v1('01ae7943-c363-4f0a-bed8-9397ed994ebb') GROUP BY pid HAVING count(*)>1) THEN RAISE EXCEPTION 'duplicate podcast'; END IF;
END $test$;
ROLLBACK;
