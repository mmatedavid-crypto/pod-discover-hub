-- Managed-path copy of 20261229200000_wave2_provider_archive.sql (blob a2cba8ce).
-- ONLY difference: the bucket-row creation statement (original lines 3-5) is removed,
-- because the managed migration tool rejects bucket rows; the private bucket
-- wave2-provider-archive-v1 (12582912 bytes) was created with the managed storage tool first.
-- The bucket guard, receipt table and five service-only invoker routines are byte-identical.
-- Owner-scoped provider recovery archive. No public grants and no data edits from migration.
-- Fixed 631-job historical set verified on 2026-12-29. New jobs do not enter automatically.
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
