# Radar enrollment index and claim diagnostics

## Confirmed finding

The production PostgreSQL 17.6 planner did not use the publication-time partial
index added in migration 0223. The index was valid and ready, but its predicate
included `youtube_video_id IS NOT NULL` on an already `NOT NULL` column. The
planner removed that redundant query condition before matching the predicate.
Consequently, a near-due lookup used the status index and filtered all 18,260
confirmed links for each of the four milestone hours. The publication index had
zero recorded scans before the diagnostic comparison.

A read-only comparison confirmed the difference: the original single-window
query used 12,017 shared buffer hits and took 41.9 ms with a warm cache. Adding
the diagnostic-only `youtube_video_id <> ''` condition made the publication
index usable, with five shared buffers and 3.0 ms. That additional condition is
**not** shipped. Migration 0227 instead replaces the index with the same keys
and a `WHERE status='confirmed'` predicate. Query results, including the handling
of empty IDs, remain unchanged.

The four-window enrollment selection took 102.4 ms with literal grace/hour
values matching the PL/pgSQL variables and a warm cache. An earlier diagnostic
query that called the configuration helper inside the row filter took 6.7 s;
that is not an exact measurement of the deployed enrollment function and must
not be quoted as its runtime. The promotion candidate selection took 18.7 ms;
the due-claim selection took 2.5 ms. Those read-only measurements omit row-lock
waits and writes.

## The original timeout remains a separate production gate

The collector run beginning at 2026-12-12 23:07:02.705 UTC failed after 8.185 s.
Its log recorded `canceling statement due to statement timeout` and
`completed_work=false`. The API's authenticator role has an eight-second
statement timeout; the claim and enrollment functions separately set a
750 ms lock timeout. The log did not identify which nested claim stage failed.
The inefficient index use is confirmed; it does not by itself prove the cause
of that particular eight-second failure.

Migration 0227 also adds elapsed milliseconds for `lease_check`, `enroll`,
`pre_promote`, `state_lock`, and `due_claim`. A successful claim returns
`claim_stage_ms` and `claim_total_ms`. Query cancellation (`57014`) and lock
timeout (`55P03`) retain their original SQLSTATE and message, with JSON DETAIL
containing only `claim_stage`, `claim_stage_ms`, and `claim_total_ms`.

The collector accepts only those stage names and finite nonnegative millisecond
values. It never forwards raw DETAIL, SQL text, lease tokens, or arbitrary
database fields. Claim diagnostics are included in the response and existing
pipeline run log. Enrollment, promotion, lease acquisition, claim order, and
measurement provenance are unchanged.

## Local verification

Run the isolated PostgreSQL suite without any production connection:

```bash
PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node scripts/test-trendradar-enrollment-sql.mjs
node scripts/run-vitest.mjs src/test/trendradarClaimDiagnostics.test.ts src/test/trendradarSchedule.test.ts src/test/trendradarSchedulerAuth.test.ts
node scripts/preflight-migrations.mjs drizzle/migrations/0227_trendradar_enrollment_index_and_diagnostics.sql
```

The SQL suite applies the versioned 0227 migration, checks the repaired index
plan on a `NOT NULL` fixture, compares the complete four-window result set,
and injects both timeout SQLSTATEs after enrollment. It verifies the original
error contract, safe diagnostics, rollback of enrollment and lease state,
unchanged service-only access, exclusive claims, and the absence of fabricated
measurements. All fixtures roll back. The migration preflight legitimately
reports zero INSERT-column checks: 0227 adds an index and replaces the claim
definition without introducing an INSERT statement.

## Deployment and live evidence

Lovable applies the versioned migration and redeploys
`trendradar-youtube-collector`. Do not modify the already applied 0223–0226
migrations. Confirm the new index is valid, the old index is removed, and an
ordinary unmodified near-due SELECT uses the publication index with timestamp
bounds in its `Index Cond`.

Observe genuine scheduled runs and their `claim_stage_ms`. A future timeout
must be reported with its failing `claim_stage`; it must still be a failed run
with `completed_work=false`. Successful stage timings do not establish the
cause of the earlier timeout. Keep that distinction in the production report.

### Observed rollout state, 2026-12-12 UTC

0227 was applied through the managed migrator; marker 0228 is committed as
`6d36dff8`. Root independently verified the live claim body MD5
`4c76b719bb920edc99cc14d6919bc167` and the service-only execution grants.
The new index is valid/ready, and the previous index is gone.

Root's unmodified single-window SELECT used the new index with both timestamp
bounds (0.125 ms execution, 4 shared-buffer hits). The full four-window query
used the new index in four loops (12.450 ms execution and 75.341 ms planning,
112 shared hits and 58 reads overall). These measurements include no additional
video-ID predicate or planner-setting override and are not whole-RPC timings.

Lovable exhausted its build credits after the migration, before the collector
redeploy. The corrected PR #12 worker and the active watchdog continue to run;
the 0227 SQL/index is used, but the new worker-side diagnostics adapter is still
pending. Absence of `claim_stage_ms` in those logs is expected and is not evidence
that the SQL failed to deploy. Republishing the React frontend cannot replace
deploying this Edge function. The exact remaining action and subsequent natural
run evidence are recorded in `trendradar-reliable-schedule-and-daily-top.md`.

Actual observations after the SQL rollout include D1 counts of 932 and 4,455,
both observed at 23:32:03.479 UTC, respectively 1.725 and 1.591 minutes after
their real D1 deadlines. These are stored measurements, not replayed test values
or backdated counts. The historical 45,046-row snapshot checksum remains unchanged.

### Diagnostics deployment completion, 2026-12-14 UTC

The pending collector adapter was deployed from `17d4c9de` at approximately
07:44 UTC through the managed deployment workflow. No SQL or runtime source was
changed. The targeted diagnostics/schedule/auth tests passed 35/35. Live index,
claim-body hash, service-only grants and the 45,046-row historical checksum still
match the prior rollout. See the main deployment record for natural-run timings
and the authenticated private-page verification. The historical 23:07 timeout's
cause is still not retrospectively established.
