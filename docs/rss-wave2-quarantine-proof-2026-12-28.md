# Wave2 exact verified-canary quarantine proof (review-only)

The 2400-token Sol/low canary returned five HTTP 200 completed provider bodies. Three passed the existing deterministic output validator; two did not and remain `invalid` with null result. This patch does not change validation, repair invalid responses, retry an ID, change the public catalogue, add budget, or extend the deadline. The default strict all-valid canary gate continues to work. A separate narrow exception requires explicit owner approval, independently verified provider output/error file diagnostics for the exact first canary, and matching current DB proof. This exception is not available from generic scheduler or public requests.

Only after approval and actual independently verified diagnostics, obtain the exact first 2400 job and aggregate-only manifest SHA using read-only SQL (substitute exact UUID; no source or output bodies leave SQL):

```sql
SELECT j.id, j.batch_id, j.organization_id, j.actual_usd, j.updated_at,
 count(*) total_count,
 count(*) FILTER(WHERE i.status IN('proposed','no_change')) accepted_count,
 count(*) FILTER(WHERE i.status='invalid') invalid_count,
 count(*) FILTER(WHERE i.snapshot IS DISTINCT FROM rss_wave2_input_v1(i.lane,i.target_id)) stale_count,
 encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',i.target_id,'fingerprint',i.fingerprint,'status',i.status,'actual_usd',i.actual_usd,'result_sha256',CASE WHEN i.result IS NULL THEN NULL ELSE encode(sha256(convert_to(i.result::text,'UTF8')),'hex') END) ORDER BY i.target_id)::text,'UTF8')),'hex') manifest_sha256
FROM rss_wave2_jobs j JOIN rss_wave2_items i ON i.job_id=j.id
WHERE j.id='<exact first 2400 UUID>'::uuid AND j.status='ingested'
GROUP BY j.id;
```

Require verified diagnostic: all 5 expected exact IDs present once; all HTTP 200 completed, zero error or incomplete, zero missing/extra. For the actual canary, verify 3 accepted and 2 invalid, no stale source. Explicitly record owner approval reference and actual diagnostic evidence reference; do not fabricate either. Existing privileged settings workflow can add this one scoped JSON proof to `rss_wave2_review_controls` (no new controls enabled automatically):

```json
{
  "scope": "dec28_rss_review_only_v1",
  "purpose": "review_only_per_row_quarantine",
  "contract": "gpt-6.2-sol:low:2400",
  "job_id": "<exact verified job UUID>",
  "batch_id": "<exact verified batch ID>",
  "organization_id": "<existing verified org ID>",
  "manifest_sha256": "<aggregate-only verified SHA256>",
  "authorization_ref": "<explicit owner's approval message reference>",
  "diagnostic_ref": "<actual exact batch GET-only diagnostic evidence>",
  "verified_at": "<actual UTC verification time after settlement>",
  "total_count": 5,
  "completed_count": 5,
  "http_200_count": 5,
  "accepted_count": 3,
  "invalid_count": 2,
  "provider_error_count": 0,
  "missing_count": 0,
  "incomplete_count": 0,
  "actual_usd": 0.000000
}
```

`actual_usd` above is a placeholder number, not an actual cost; replace with exact settled amount from SQL. Proof must be no more than one hour old and match exact settled job, batch, org, manifest/status/cost/result hashes and all five exact current RSS snapshots. At least three and at least 60% must be accepted. Any provider_error, missing_output, stale, unknown/nonfinite usage, altered source, missing authorization or malformed proof fails closed. Invalid items remain exclusively `invalid` (null result) and are never retried. Scope does not permit public apply. The normal account/provider preflight, existing $120 Wave2 / $190 unified ledger, queue limit and hard 25-hour expiry cushion remain unchanged. As before, only root performs actual privileged settings or provider actions. Once authorization or expiry ends, turn controls off; GET-only reconciliation remains available. Do not start submissions after 23:00 UTC.
