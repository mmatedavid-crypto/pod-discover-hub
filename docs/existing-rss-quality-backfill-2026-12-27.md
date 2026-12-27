# Existing RSS provenance bulk revalidation — zero-cost, bounded, disabled by default

This is **not** an editorial summary rewrite or API job. It scales existing PR23's exact gate, service-only metadata CAS and audit rollback. No new model requests, raw transcripts, source text writes, derivation/SEO changes, automatic enqueue or cron. The migration creates metadata-only orchestration tables/functions but no active run. Separate edge `existing-rss-quality-backfill`, authenticated exact service role token, no change to editorial/OpenAI worker.

## Live read-only scope after 382 prior metadata CAS

- 79,423 description-origin deterministic_v4 rows have null quality marker and null/RSS provenance.
- 68,850 bounded raw and clean (≤12KB each, nonempty RSS, ≥40 clean chars); 68,705 exact current original RSS SHA256 matches under both historical encodings; **68,678 exact & current unprotected** after backup, quarantine, placeholder, literary, pending/error, already-audited checks. The exact counts were obtained across 16 nonoverlapping UUID ranges, not inferred from a sample. This is a worklist prefilter, **not approved quality**.
- 200 matched actual canonical top episode pages by last 28 days of GSC impressions; 45 exact current candidate rows. Existing 861 editorial worklist IDs overlap 2 with GSC; remaining 859 unique IDs have 127 exact quality-null candidates. Frozen priority list 1,059 IDs (GSC first, existing 861 second), then catalog sweep. Current bounded description-origin RSS with valid/valid_short marker count 11,537 (not equivalent to paid editorial eligibility).
- Broad 160-row sample (40 from each of four UUID ranges) ran exact existing pure reproduction/quality/extract/gate: 123 approved/reproduced, 26 historical clean mismatch, 7 quality-gate rejects, 3 boilerplate, 1 extract-only reject. 76.9% in sample, **not a promise/extrapolation**. Combined read-only query latencies 1.9–28.8s per40 varied; pure validator total ~1.6s. Real managed throughput must be measured, 320 rows/invocation ceiling not guaranteed.

## Execution

Initialize only after authorized managed migration/edge deploy and verification of existing PR23 v1 SQL/edge dependencies. Stage `scripts/test-existing-rss-quality-backfill-staging.sql` only on a clone in rollback transaction. It tests durable claims, dry-run refusal, expired lease exact recovery, stale token, cursor advancement after finish, idempotency and pause. Staging SQL not executed here; no local Postgres.

Service-only edge POST body examples (run UUID explicitly generated and retained by operator):
```json
{"action":"start","run_id":"RUN_UUID","mode":"dry_run","max_rows":40,"confirm":"revalidate_existing_rss_quality_only"}
{"action":"tick","run_id":"RUN_UUID","max_batches":1}
{"action":"status","run_id":"RUN_UUID"}
```
Default start mode is dry_run, default 40 rows. Start requires exact confirmation, incident switch enabled. For true canary use new run UUID after dry run capped/closed, explicit `mode:"apply",max_rows:40`, compare v1 exact source/clean hashes and unchanged summary/SEO/derivation/queues and quality metadata-only audit. If canary passes start a fresh explicit apply run with owner-approved max_rows ≤70,000, tick at most eight ≤40 batches per invocation, 45s elapsed check **between** batches; hard catalog scan window ≤400 indexed clean rows per claim, empty windows advance cursor durably, up to 8 claims/invocation. A long RPC can exceed nominal elapsed budget once, but no new batch starts after budget. No cron added; schedule only after measuring latency and service pressure; one open run, no concurrent overlapping worker claims, incident guard checked by edge and SQL. Pause on CAS conflict; no blind retries. Apply source rows only through the existing v1 CAS called from lease-bound wrapper. No arbitrary source content updates.
```json
{"action":"pause","run_id":"RUN_UUID","confirm":"revalidate_existing_rss_quality_only"}
{"action":"resume","run_id":"RUN_UUID","confirm":"revalidate_existing_rss_quality_only"}
{"action":"close","run_id":"RUN_UUID","confirm":"revalidate_existing_rss_quality_only"}
```
An interrupted claim is preserved exactly; wait for 3-minute lease expiry, then reclaim same batch, maximum 3 expired claims before explicit pause. A prior uncertain CAS outcome is reconciled from immutable v1 audit for exact batch ID. Cursor advances only after finalization. CAS conflicts recorded by ID and pause; inspect before resume; skipped IDs may later be manually reviewed, never auto-injected into paid review. Every validator outcome is recorded without raw RSS/clean/transcript. Rollback is existing `rollback_existing_rss_quality_v1(batch_uuid)` on exact listed v1 batch IDs, only explicit owner-approved and after pausing/completing run; no auto rollback. Status reports actual v1 audit-applied counts, skips and gate distribution, not provisional predictions.

Exact committed JS orchestration tests pass (bounded 8 batches, lease RPC order, exact IDs, dry-run, CAS stop, ambiguous timeout, duplicate/missing inputs, durable audit count, CPU/time yield and 8 empty-window advances). Read-only live cohort and sample above verified. SQL staging compilation and live edge deployment still pending. No production writes, model requests or deployment made.
