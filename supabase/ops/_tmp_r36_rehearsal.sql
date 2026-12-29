SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';
DO $r36a$
DECLARE b jsonb; led text; cronall text;
BEGIN
 IF EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_archive_controls') THEN RAISE EXCEPTION 'R36_ABORT control_present_before'; END IF;
 IF to_regclass('wave2_audit_private.provider_archive_receipt') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_proc WHERE proname LIKE 'rss\_wave2\_archive\_%') OR EXISTS(SELECT 1 FROM storage.buckets WHERE id='wave2-provider-archive-v1') THEN RAISE EXCEPTION 'R36_ABORT objects_present_before'; END IF;
 SELECT jsonb_build_object(
 'jobs',(SELECT count(*)::text||':'||md5(coalesce(string_agg(ctid::text||xmin::text,',' ORDER BY ctid),'')) FROM public.rss_wave2_jobs),
 'items',(SELECT count(*)::text||':'||md5(coalesce(string_agg(ctid::text||xmin::text,',' ORDER BY ctid),'')) FROM public.rss_wave2_items),
 'gate',(SELECT md5(value::text)||':'||coalesce(value->>'enabled','null') FROM public.app_settings WHERE key='rss_wave2_review_controls'),
 'tokens',(SELECT count(*)::text||':'||md5(coalesce(string_agg(md5(t::text),',' ORDER BY md5(t::text)),'')) FROM public.internal_job_tokens t),
 'cron_fn',(SELECT count(*)::text||':'||md5(coalesce(string_agg(jobid::text||schedule||command||active::text,',' ORDER BY jobid),'')) FROM cron.job WHERE command ILIKE '%person-relevance-openai-batch%'),
 'rels',(SELECT count(*)::text||':'||md5(string_agg(c.oid::text||c.relname::text||c.relkind::text||c.relnatts::text||c.relrowsecurity::text||coalesce(c.relacl::text,''),',' ORDER BY c.oid)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','wave2_audit_private','storage') AND c.relname NOT LIKE 'provider_archive_receipt%'),
 'fns',(SELECT count(*)::text||':'||md5(string_agg(p.oid::text||p.proname::text||md5(p.prosrc)||p.prosecdef::text||coalesce(p.proacl::text,''),',' ORDER BY p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','storage') AND p.proname NOT LIKE 'rss\_wave2\_archive\_%'),
 'trg',(SELECT count(*)::text||':'||md5(string_agg(oid::text||tgname::text||tgenabled::text,',' ORDER BY oid)) FROM pg_trigger WHERE NOT tgisinternal),
 'pol',(SELECT count(*)::text||':'||md5(string_agg(schemaname||tablename||policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,''),',' ORDER BY schemaname,tablename,policyname)) FROM pg_policies),
 'buckets',(SELECT count(*)::text||':'||md5(string_agg(id||public::text||coalesce(file_size_limit::text,''),',' ORDER BY id)) FROM storage.buckets WHERE id<>'wave2-provider-archive-v1'),
 'objs',(SELECT count(*) FROM storage.objects WHERE bucket_id='wave2-provider-archive-v1'),
 'schema_acl',(SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private')) INTO b;
 SELECT count(*)::text INTO led FROM public.external_ai_budget_ledger;
 SELECT count(*)::text||':'||md5(coalesce(string_agg(jobid::text||schedule||command||active::text,',' ORDER BY jobid),'')) INTO cronall FROM cron.job;
 PERFORM set_config('r36.before', b::text, true), set_config('r36.led', led, true), set_config('r36.cron', cronall, true);
END $r36a$;
-- Owner-scoped provider recovery archive. No public grants and no data edits from migration.
-- Fixed 631-job historical set verified on 2026-12-29. New jobs do not enter automatically.
INSERT INTO storage.buckets(id,name,public,file_size_limit)
VALUES('wave2-provider-archive-v1','wave2-provider-archive-v1',false,12582912)
ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='wave2-provider-archive-v1' AND public=false AND file_size_limit=12582912) THEN
  RAISE EXCEPTION 'archive_bucket_not_private_or_bound';
 END IF;
END $$;
-- No storage.objects policies for this bucket: service-role only; never create signed/public URLs.
CREATE TABLE wave2_audit_private.provider_archive_receipt (
 job_id uuid PRIMARY KEY,
 state text NOT NULL CHECK(state IN ('blocked','complete')),
 receipt jsonb NOT NULL,
 attempts integer NOT NULL DEFAULT 1 CHECK(attempts>0),
 last_attempt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE wave2_audit_private.provider_archive_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE wave2_audit_private.provider_archive_receipt FROM PUBLIC,anon,authenticated,service_role,readonly_codex;
GRANT SELECT,INSERT,UPDATE ON TABLE wave2_audit_private.provider_archive_receipt TO service_role;
CREATE FUNCTION public.rss_wave2_archive_scope_v1(p_org text)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $fn$
 SELECT p_org IS NOT DISTINCT FROM 'org-XiCu9aHgxyjN0Ei1gW1Tdpt2'
 AND EXISTS(SELECT 1 FROM app_settings WHERE key='rss_wave2_archive_controls'
  AND value->>'enabled'='true'
  AND value->>'scope'='historical_631_archive_only'
  AND value->>'organization_id'=p_org
  AND value->>'scope_sha'='8f77ea18915ba69eb5bc0d221d328e4d29e89b90e249364aeac194a288364eb6'
  AND nullif(btrim(value->>'approval_ref'),'') IS NOT NULL
  AND coalesce((value->>'expires_at')::timestamptz,'-infinity')>now())
 AND (SELECT count(*)=631 AND encode(sha256(convert_to(jsonb_agg(jsonb_build_object('id',id,'batch_id',batch_id,'input_file',input_file) ORDER BY id)::text,'UTF8')),'hex')
   ='8f77ea18915ba69eb5bc0d221d328e4d29e89b90e249364aeac194a288364eb6'
   FROM rss_wave2_jobs WHERE status='ingested' AND organization_id=p_org AND created_at<='2026-12-29 19:33:24.813322+00')
$fn$;
REVOKE ALL ON FUNCTION public.rss_wave2_archive_scope_v1(text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.rss_wave2_archive_scope_v1(text) TO service_role;
CREATE FUNCTION public.rss_wave2_archive_pending_v1(p_org text,p_limit integer)
RETURNS TABLE(job_id uuid) LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $fn$
 SELECT j.id FROM rss_wave2_jobs j
 LEFT JOIN wave2_audit_private.provider_archive_receipt a ON a.job_id=j.id
 WHERE rss_wave2_archive_scope_v1(p_org) IS TRUE AND p_limit BETWEEN 1 AND 4
 AND j.status='ingested' AND j.organization_id=p_org AND j.created_at<='2026-12-29 19:33:24.813322+00'
 AND a.state IS DISTINCT FROM 'complete'
 ORDER BY (a.last_attempt_at IS NOT NULL),EXISTS(SELECT 1 FROM rss_wave2_items i WHERE i.job_id=j.id AND i.status='invalid') DESC,
 a.last_attempt_at NULLS FIRST,j.created_at,j.id LIMIT greatest(0,least(coalesce(p_limit,0),4))
$fn$;
REVOKE ALL ON FUNCTION public.rss_wave2_archive_pending_v1(text,integer) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.rss_wave2_archive_pending_v1(text,integer) TO service_role;
CREATE FUNCTION public.rss_wave2_archive_note_v1(p_job uuid,p_org text,p_state text,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $fn$
BEGIN
 IF rss_wave2_archive_scope_v1(p_org) IS DISTINCT FROM true OR p_state IS NULL OR p_state NOT IN ('blocked','complete')
 OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR octet_length(p_receipt::text)>32000
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_receipt) k WHERE k NOT IN ('reason','manifest_sha','objects','invalid_rows','analysis','metadata_retention_unknown','bytes','batch_status'))
 OR NOT EXISTS(SELECT 1 FROM rss_wave2_jobs WHERE id=p_job AND organization_id=p_org AND status='ingested' AND created_at<='2026-12-29 19:33:24.813322+00')
 THEN RETURN false; END IF;
 IF p_state='complete' AND (coalesce(p_receipt->>'manifest_sha','') !~ '^[a-f0-9]{64}$'
 OR jsonb_typeof(p_receipt->'objects') IS DISTINCT FROM 'array'
 OR jsonb_array_length(p_receipt->'objects') NOT BETWEEN 2 AND 8
 OR jsonb_typeof(p_receipt->'analysis') IS DISTINCT FROM 'object')
 THEN RETURN false; END IF;
 INSERT INTO wave2_audit_private.provider_archive_receipt(job_id,state,receipt)
 VALUES(p_job,p_state,p_receipt)
 ON CONFLICT(job_id) DO UPDATE SET state=excluded.state,receipt=excluded.receipt,attempts=provider_archive_receipt.attempts+1,last_attempt_at=now()
 WHERE provider_archive_receipt.state<>'complete';
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.rss_wave2_archive_note_v1(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.rss_wave2_archive_note_v1(uuid,text,text,jsonb) TO service_role;
-- Count-only reporting: protected source/result bytes and provider file IDs stay in private storage.
CREATE FUNCTION public.rss_wave2_archive_status_v1(p_org text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $fn$
 SELECT jsonb_build_object('scope_jobs',631,'scope_enabled',rss_wave2_archive_scope_v1(p_org),
 'complete',count(*) FILTER(WHERE state='complete'),'blocked',count(*) FILTER(WHERE state='blocked'),
 'invalid_rows_archived',coalesce(sum((receipt->>'invalid_rows')::integer) FILTER(WHERE state='complete'),0),
 'bytes_archived',coalesce(sum((receipt->>'bytes')::bigint) FILTER(WHERE state='complete'),0))
 FROM wave2_audit_private.provider_archive_receipt WHERE p_org='org-XiCu9aHgxyjN0Ei1gW1Tdpt2'
$fn$;
REVOKE ALL ON FUNCTION public.rss_wave2_archive_status_v1(text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.rss_wave2_archive_status_v1(text) TO service_role;
-- Control deliberately not inserted/enabled. Archive requires separate owner-approved short-lived scope.

-- Optional later recovery revalidation: one bounded job only, historical rows
-- remain untouched. Exact current fingerprint AND snapshot, no transcript read.
CREATE FUNCTION public.rss_wave2_archive_current_v1(p_job uuid,p_org text)
RETURNS TABLE(target_id uuid,current_exact boolean) LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $fn$
 SELECT i.target_id, i.snapshot IS NOT DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)
 FROM rss_wave2_items i JOIN rss_wave2_jobs j ON j.id=i.job_id
 JOIN wave2_audit_private.provider_archive_receipt a ON a.job_id=j.id AND a.state='complete'
 WHERE rss_wave2_archive_scope_v1(p_org) IS TRUE AND j.id=p_job AND j.organization_id=p_org AND i.status='invalid' AND i.result IS NULL
 ORDER BY i.target_id LIMIT 250
$fn$;
REVOKE ALL ON FUNCTION public.rss_wave2_archive_current_v1(uuid,text) FROM PUBLIC,anon,authenticated,readonly_codex;
GRANT EXECUTE ON FUNCTION public.rss_wave2_archive_current_v1(uuid,text) TO service_role;

DO $r36b$
DECLARE b jsonb := current_setting('r36.before')::jsonb; a jsonb; r text; f regprocedure; denied boolean; n int; n_acl int:=0; ok boolean; j uuid; j2 uuid; st jsonb; pend uuid[]; inv int; led text; cronall text;
 good constant jsonb := jsonb_build_object('enabled',true,'scope','historical_631_archive_only','organization_id','org-XiCu9aHgxyjN0Ei1gW1Tdpt2','scope_sha','8f77ea18915ba69eb5bc0d221d328e4d29e89b90e249364aeac194a288364eb6','approval_ref','R36_REHEARSAL_ONLY','expires_at',now()+interval '5 minutes');
 fns constant regprocedure[] := ARRAY['public.rss_wave2_archive_scope_v1(text)','public.rss_wave2_archive_pending_v1(text,integer)','public.rss_wave2_archive_note_v1(uuid,text,text,jsonb)','public.rss_wave2_archive_status_v1(text)','public.rss_wave2_archive_current_v1(uuid,text)']::regprocedure[];
 calls constant text[] := ARRAY['SELECT public.rss_wave2_archive_scope_v1(''org-XiCu9aHgxyjN0Ei1gW1Tdpt2'')','SELECT count(*) FROM public.rss_wave2_archive_pending_v1(''org-XiCu9aHgxyjN0Ei1gW1Tdpt2'',4)','SELECT public.rss_wave2_archive_note_v1(gen_random_uuid(),''org-XiCu9aHgxyjN0Ei1gW1Tdpt2'',''blocked'',''{}''::jsonb)','SELECT public.rss_wave2_archive_status_v1(''org-XiCu9aHgxyjN0Ei1gW1Tdpt2'')','SELECT count(*) FROM public.rss_wave2_archive_current_v1(gen_random_uuid(),''org-XiCu9aHgxyjN0Ei1gW1Tdpt2'')','SELECT count(*) FROM wave2_audit_private.provider_archive_receipt'];
 c text;
BEGIN
 -- storage ACL
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass) THEN RAISE EXCEPTION 'R36_ABORT storage_rls_off'; END IF;
 IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND coalesce(qual,'')||coalesce(with_check,'') !~ 'bucket_id = ''(entity-images|social-cards)''') OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND coalesce(qual,'')||coalesce(with_check,'') LIKE '%wave2-provider-archive%') THEN RAISE EXCEPTION 'R36_ABORT broad_storage_policy'; END IF;

 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='wave2-provider-archive-v1' AND name='wave2-provider-archive-v1' AND public=false AND file_size_limit=12582912 AND allowed_mime_types IS NULL) THEN RAISE EXCEPTION 'R36_ABORT bucket'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  denied:=false;
  BEGIN
   EXECUTE format('SET LOCAL ROLE %I', r);
   PERFORM set_config('request.jwt.claims', json_build_object('role',r,'sub','00000000-0000-4000-8000-000000000001')::text, true);
   INSERT INTO storage.objects(bucket_id,name) VALUES('wave2-provider-archive-v1','r36-probe-'||r);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  RESET ROLE; PERFORM set_config('request.jwt.claims','',true);
  IF NOT denied THEN RAISE EXCEPTION 'R36_ABORT storage_write_not_denied %', r; END IF;
  n_acl:=n_acl+1;
  EXECUTE format('SET LOCAL ROLE %I', r);
  SELECT count(*) INTO n FROM storage.buckets WHERE id='wave2-provider-archive-v1';
  RESET ROLE;
  IF n<>0 THEN RAISE EXCEPTION 'R36_ABORT bucket_visible %', r; END IF;
  n_acl:=n_acl+1;
 END LOOP;

 -- receipt table ACL
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='wave2_audit_private.provider_archive_receipt'::regclass) OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='wave2_audit_private' AND tablename='provider_archive_receipt') THEN RAISE EXCEPTION 'R36_ABORT receipt_rls'; END IF;
 IF (SELECT array_agg(DISTINCT coalesce(g.rolname,'PUBLIC')||':'||x.privilege_type ORDER BY coalesce(g.rolname,'PUBLIC')||':'||x.privilege_type) FROM pg_class c, aclexplode(c.relacl) x LEFT JOIN pg_roles g ON g.oid=x.grantee WHERE c.oid='wave2_audit_private.provider_archive_receipt'::regclass AND x.grantee<>c.relowner)
    IS DISTINCT FROM ARRAY['service_role:INSERT','service_role:SELECT','service_role:UPDATE'] THEN RAISE EXCEPTION 'R36_ABORT receipt_acl %', (SELECT relacl::text FROM pg_class WHERE oid='wave2_audit_private.provider_archive_receipt'::regclass); END IF;
 IF (SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private') IS DISTINCT FROM b->>'schema_acl' THEN RAISE EXCEPTION 'R36_ABORT schema_acl'; END IF;
 -- function ACL: invoker, service only
 FOREACH f IN ARRAY fns LOOP
  IF (SELECT prosecdef FROM pg_proc WHERE oid=f) THEN RAISE EXCEPTION 'R36_ABORT definer %', f; END IF;
  IF (SELECT array_agg(DISTINCT coalesce(g.rolname,'PUBLIC') ORDER BY coalesce(g.rolname,'PUBLIC')) FROM pg_proc p, aclexplode(p.proacl) x LEFT JOIN pg_roles g ON g.oid=x.grantee WHERE p.oid=f AND x.grantee<>p.proowner) IS DISTINCT FROM ARRAY['service_role'] THEN RAISE EXCEPTION 'R36_ABORT fn_acl % %', f, (SELECT proacl::text FROM pg_proc WHERE oid=f); END IF;
  FOREACH r IN ARRAY ARRAY['anon','authenticated','readonly_codex'] LOOP
   IF has_function_privilege(r,f,'EXECUTE') THEN RAISE EXCEPTION 'R36_ABORT fn_priv % %', r, f; END IF; n_acl:=n_acl+1;
  END LOOP;
  IF NOT has_function_privilege('service_role',f,'EXECUTE') THEN RAISE EXCEPTION 'R36_ABORT fn_service %', f; END IF;
 END LOOP;
 -- real role denial
 FOREACH r IN ARRAY ARRAY['anon','authenticated','readonly_codex'] LOOP
  FOREACH c IN ARRAY calls LOOP
   denied:=false;
   BEGIN EXECUTE format('SET LOCAL ROLE %I', r); EXECUTE c; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
   RESET ROLE;
   IF NOT denied THEN RAISE EXCEPTION 'R36_ABORT not_denied % %', r, c; END IF; n_acl:=n_acl+1;
  END LOOP;
 END LOOP;
 -- default off as service_role, no control row
 IF EXISTS(SELECT 1 FROM public.app_settings WHERE key='rss_wave2_archive_controls') THEN RAISE EXCEPTION 'R36_ABORT control_created_by_migration'; END IF;
 SET LOCAL ROLE service_role;
 SELECT public.rss_wave2_archive_scope_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO ok; IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'R36_ABORT default_scope %', ok; END IF;
 SELECT count(*) INTO n FROM public.rss_wave2_archive_pending_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2',4); IF n<>0 THEN RAISE EXCEPTION 'R36_ABORT default_pending %', n; END IF;
 SELECT id INTO j FROM public.rss_wave2_jobs WHERE status='ingested' AND organization_id='org-XiCu9aHgxyjN0Ei1gW1Tdpt2' ORDER BY created_at,id LIMIT 1;
 SELECT public.rss_wave2_archive_note_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','blocked','{"reason":"x"}'::jsonb) INTO ok; IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'R36_ABORT default_note'; END IF;
 SELECT count(*) INTO n FROM wave2_audit_private.provider_archive_receipt; IF n<>0 THEN RAISE EXCEPTION 'R36_ABORT default_receipts'; END IF;
 SELECT public.rss_wave2_archive_status_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO st; IF st IS DISTINCT FROM '{"scope_jobs":631,"scope_enabled":false,"complete":0,"blocked":0,"invalid_rows_archived":0,"bytes_archived":0}'::jsonb THEN RAISE EXCEPTION 'R36_ABORT default_status %', st; END IF;
 SELECT count(*) INTO n FROM public.rss_wave2_archive_current_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2'); IF n<>0 THEN RAISE EXCEPTION 'R36_ABORT default_current'; END IF;
 denied:=false; BEGIN DELETE FROM wave2_audit_private.provider_archive_receipt; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'R36_ABORT service_delete_allowed'; END IF;
 RESET ROLE;
 -- drift / expiry / wrong org keep it off
 INSERT INTO public.app_settings(key,value) VALUES('rss_wave2_archive_controls', good || jsonb_build_object('scope_sha',repeat('0',64)));
 SET LOCAL ROLE service_role; SELECT public.rss_wave2_archive_scope_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO ok; RESET ROLE; IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'R36_ABORT wrong_sha_on'; END IF;
 UPDATE public.app_settings SET value = good || jsonb_build_object('expires_at',now()-interval '1 second') WHERE key='rss_wave2_archive_controls';
 SET LOCAL ROLE service_role; SELECT public.rss_wave2_archive_scope_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO ok; RESET ROLE; IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'R36_ABORT expired_on'; END IF;
 UPDATE public.app_settings SET value = good - 'approval_ref' WHERE key='rss_wave2_archive_controls';
 SET LOCAL ROLE service_role; SELECT public.rss_wave2_archive_scope_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO ok; RESET ROLE; IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'R36_ABORT no_approval_on'; END IF;
 -- exact control: live historical scope digest must match
 UPDATE public.app_settings SET value = good WHERE key='rss_wave2_archive_controls';
 SET LOCAL ROLE service_role;
 SELECT public.rss_wave2_archive_scope_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO ok; IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'R36_ABORT exact_scope_not_matching_live'; END IF;
 SELECT public.rss_wave2_archive_scope_v1('org-attacker') INTO ok; IF ok IS DISTINCT FROM false THEN RAISE EXCEPTION 'R36_ABORT other_org_on'; END IF;
 SELECT count(*) INTO n FROM public.rss_wave2_archive_pending_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2',5); IF n<>0 THEN RAISE EXCEPTION 'R36_ABORT limit5'; END IF;
 SELECT array_agg(job_id) INTO pend FROM public.rss_wave2_archive_pending_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2',4);
 IF coalesce(array_length(pend,1),0)<>4 THEN RAISE EXCEPTION 'R36_ABORT pending4'; END IF;
 SELECT count(DISTINCT job_id) INTO inv FROM public.rss_wave2_items WHERE job_id=ANY(pend) AND status='invalid'; IF inv<>4 THEN RAISE EXCEPTION 'R36_ABORT invalid_first %', inv; END IF;
 j:=pend[1];
 SELECT public.rss_wave2_archive_note_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','complete','{"manifest_sha":"bad"}'::jsonb) INTO ok; IF ok THEN RAISE EXCEPTION 'R36_ABORT bad_complete'; END IF;
 SELECT public.rss_wave2_archive_note_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','blocked','{"secret":"x"}'::jsonb) INTO ok; IF ok THEN RAISE EXCEPTION 'R36_ABORT unknown_key'; END IF;
 SELECT public.rss_wave2_archive_note_v1(gen_random_uuid(),'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','blocked','{"reason":"x"}'::jsonb) INTO ok; IF ok THEN RAISE EXCEPTION 'R36_ABORT unknown_job'; END IF;
 SELECT public.rss_wave2_archive_note_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','blocked','{"reason":"x","objects":[]}'::jsonb) INTO ok; IF NOT ok THEN RAISE EXCEPTION 'R36_ABORT blocked_note'; END IF;
 SELECT array_agg(job_id) INTO pend FROM public.rss_wave2_archive_pending_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2',4); IF j=ANY(pend) THEN RAISE EXCEPTION 'R36_ABORT attempted_not_behind'; END IF;
 SELECT public.rss_wave2_archive_note_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','complete',jsonb_build_object('manifest_sha',repeat('a',64),'objects','[{},{}]'::jsonb,'analysis','{}'::jsonb,'invalid_rows',3,'bytes',10)) INTO ok; IF NOT ok THEN RAISE EXCEPTION 'R36_ABORT complete_note'; END IF;
 SELECT public.rss_wave2_archive_note_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','blocked','{"reason":"late"}'::jsonb) INTO ok;
 IF (SELECT state||':'||attempts::text FROM wave2_audit_private.provider_archive_receipt WHERE job_id=j) IS DISTINCT FROM 'complete:2' THEN RAISE EXCEPTION 'R36_ABORT complete_overwritten'; END IF;
 SELECT public.rss_wave2_archive_status_v1('org-XiCu9aHgxyjN0Ei1gW1Tdpt2') INTO st; IF st IS DISTINCT FROM '{"scope_jobs":631,"scope_enabled":true,"complete":1,"blocked":0,"invalid_rows_archived":3,"bytes_archived":10}'::jsonb THEN RAISE EXCEPTION 'R36_ABORT status %', st; END IF;
 SELECT count(*) INTO n FROM public.rss_wave2_archive_current_v1(j,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2'); IF n NOT BETWEEN 1 AND 250 THEN RAISE EXCEPTION 'R36_ABORT current %', n; END IF;
 RESET ROLE;
 DELETE FROM wave2_audit_private.provider_archive_receipt;
 DELETE FROM public.app_settings WHERE key='rss_wave2_archive_controls';
 -- unchanged prior state
 SELECT jsonb_build_object(
 'jobs',(SELECT count(*)::text||':'||md5(coalesce(string_agg(ctid::text||xmin::text,',' ORDER BY ctid),'')) FROM public.rss_wave2_jobs),
 'items',(SELECT count(*)::text||':'||md5(coalesce(string_agg(ctid::text||xmin::text,',' ORDER BY ctid),'')) FROM public.rss_wave2_items),
 'gate',(SELECT md5(value::text)||':'||coalesce(value->>'enabled','null') FROM public.app_settings WHERE key='rss_wave2_review_controls'),
 'tokens',(SELECT count(*)::text||':'||md5(coalesce(string_agg(md5(t::text),',' ORDER BY md5(t::text)),'')) FROM public.internal_job_tokens t),
 'cron_fn',(SELECT count(*)::text||':'||md5(coalesce(string_agg(jobid::text||schedule||command||active::text,',' ORDER BY jobid),'')) FROM cron.job WHERE command ILIKE '%person-relevance-openai-batch%'),
 'rels',(SELECT count(*)::text||':'||md5(string_agg(c.oid::text||c.relname::text||c.relkind::text||c.relnatts::text||c.relrowsecurity::text||coalesce(c.relacl::text,''),',' ORDER BY c.oid)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','wave2_audit_private','storage') AND c.relname NOT LIKE 'provider_archive_receipt%'),
 'fns',(SELECT count(*)::text||':'||md5(string_agg(p.oid::text||p.proname::text||md5(p.prosrc)||p.prosecdef::text||coalesce(p.proacl::text,''),',' ORDER BY p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','storage') AND p.proname NOT LIKE 'rss\_wave2\_archive\_%'),
 'trg',(SELECT count(*)::text||':'||md5(string_agg(oid::text||tgname::text||tgenabled::text,',' ORDER BY oid)) FROM pg_trigger WHERE NOT tgisinternal),
 'pol',(SELECT count(*)::text||':'||md5(string_agg(schemaname||tablename||policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,''),',' ORDER BY schemaname,tablename,policyname)) FROM pg_policies),
 'buckets',(SELECT count(*)::text||':'||md5(string_agg(id||public::text||coalesce(file_size_limit::text,''),',' ORDER BY id)) FROM storage.buckets WHERE id<>'wave2-provider-archive-v1'),
 'objs',(SELECT count(*) FROM storage.objects WHERE bucket_id='wave2-provider-archive-v1'),
 'schema_acl',(SELECT nspacl::text FROM pg_namespace WHERE nspname='wave2_audit_private')) INTO a;
 IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'R36_ABORT prior_state_changed %', (SELECT string_agg(k,',') FROM jsonb_object_keys(b) k WHERE a->k IS DISTINCT FROM b->k); END IF;
 IF split_part(a->>'gate',':',2)<>'false' THEN RAISE EXCEPTION 'R36_ABORT paid_gate %', a->>'gate'; END IF;
 SELECT count(*)::text INTO led FROM public.external_ai_budget_ledger;
 SELECT count(*)::text||':'||md5(coalesce(string_agg(jobid::text||schedule||command||active::text,',' ORDER BY jobid),'')) INTO cronall FROM cron.job;
 RAISE EXCEPTION 'R36_PROVIDER_ARCHIVE_REHEARSAL_PASS_ROLLBACK_REQUIRED scope=631:8f77ea18915ba69eb5bc0d221d328e4d29e89b90e249364aeac194a288364eb6 acl_denials=% jobs=% items=% gate=% tokens=% cron_fn=% cron_all_same=% ledger=%/% rels=% fns=% trg=% pol=% new_fns=5 invoker bucket=private:12582912 default_off control_absent receipts=0',
  n_acl, a->>'jobs', a->>'items', a->>'gate', a->>'tokens', a->>'cron_fn', (cronall=current_setting('r36.cron')), current_setting('r36.led'), led, a->>'rels', a->>'fns', a->>'trg', a->>'pol';
END $r36b$;
