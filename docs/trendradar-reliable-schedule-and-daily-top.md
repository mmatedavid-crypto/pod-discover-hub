# TrendRadar: reliable scheduled runs and publication-day D1 editions

## Why this change is needed

The original pg_cron job could successfully dispatch an HTTP request while the
worker failed before its first pipeline log. A completed dispatch therefore did
not establish that an expected five-minute collection/discovery run completed.
The collector also materialized the complete eligible catalogue under its global
state lock. On the inspected production dataset, the equivalent read traversed
17,329 eligible videos and 17,983 episode lookups: 4,091 ms. A due-first indexed
LATERAL read returned the same result in 7.3 ms. These are one measured query-plan
comparison, not a guarantee of every future run's latency.

## Scheduled execution

Migration 0223 creates private expected-slot and attempt ledgers. The original
collector (`2-59/5`) and discovery (`4-59/5`) schedules remain unchanged. Logging
starts before settings checks, enrolment and claims. A slot completes only when
the worker performed its work and persisted the matching attempt's completion.
An HTTP dispatch, busy lease, duplicate call or explicit pause is not completion.

A separate minute SQL watchdog materializes expected slots even when no HTTP
worker starts. It detects dispatch errors, missing starts and expired running
leases, then dispatches a bounded retry with an attempt nonce. Retry request IDs
are correlated with pg_net responses. Old responses cannot complete newer
attempts. There are at most four attempts per slot and one watchdog dispatch per
runner per minute. Recovery stops after 45 minutes, with a visible exhausted
state, inside the normal one-hour D1 observation window. Explicit owner/incident
pauses remain visible as pauses. A stale watchdog heartbeat is shown separately.

The watchdog reuses the existing allowlisted cron request inside the database;
authentication headers never leave PostgreSQL or enter logs. Both original HTTP
timeouts remain 120,000 ms. It starts disabled and must be activated only after
both updated workers have been deployed. Do not recreate jobs 283 or 291 with a
managed scheduler that silently restores a 5-second timeout.

Near-due milestone enrolment is bounded and occurs before the global collector
lock. Existing future checkpoints remain intact; newly eligible checkpoints are
enrolled when within 15 minutes of being due. The claim itself starts from due
pending rows and checks eligibility per candidate through indexes. Valid original
observations and publication timestamps are never rewritten to imply punctuality.

No database-hosted scheduler can recover a measurement that remains inaccessible
throughout its entire observation window. The system records that failure
explicitly and never substitutes a later count as the original D1 value.

## Pairing and verified YouTube episodes

The pairer uses a valid Spotify duration first, then the existing catalogue/RSS
duration. Audit evidence records which source was used. Exact metadata matching
requires an informative title, the confirmed channel, close publication times,
matching full-episode durations, an unambiguous candidate and no existing blocker
or prior unchanged AI rejection. Only an explicit publisher/episode suffix is
removed from a title. Existing sticky/manual-link protections are unchanged.

Migration 0224 adds an admin-only, audited review workflow for complete Hungarian
YouTube episodes without an RSS identity. A confirmed channel alone never
approves its uploads. Each video needs a publisher-supported series rule plus
explicit language/full-episode evidence. Shorts, trailers, excerpts, live/upcoming
videos and videos under ten minutes are excluded from this route. Review/rule
revisions and verified metadata fingerprints protect against stale approvals.
Later RSS attribution takes precedence without duplicating the video.

The review panel supports pending/verified/rejected queues, evidence entry,
compare-and-swap decisions, conflict recovery without losing drafts, and narrowly
scoped, audited language corrections with undo. No RSS episode, audio URL or
publisher evidence is fabricated. No existing unreviewed upload is bulk approved.

## Daily ranking contract

Migration 0225 and the new UI add an absolute first-day top ten alongside the
existing relative seven-day ranking. The selected date is the video's publication
date in `Europe/Budapest`, including 23/25-hour DST days. Every D1 is measured after
24 elapsed hours, within the configured grace window. Stored zero counts are
valid. Confirmed episode measurements take precedence over video-first samples;
conflicting publication clocks are not silently substituted.

The UI reports measured, eligible, waiting, missing and unclassified counts.
Closing the day's observation window does not imply complete coverage. Late
verified attribution creates a new immutable edition; earlier editions and the
underlying count/time remain unchanged. A lightweight separate cron archives
recent days, and an authorized read refreshes older dates after late attribution.

Access uses the existing `trendradar_can_rank_v1` guard: private admin testing is
allowed without changing the public approval flag. Base ledgers, maintenance
functions, review evidence and operational attempt details stay private.

## Deployment and verification

1. Merge the reviewed GitHub changes and confirm Lovable has the same source.
2. Through Lovable Cloud, apply migrations 0223–0225 in order. Never bypass the
   versioned migration workflow with ad hoc schema changes.
3. Deploy `trendradar-youtube-collector`, `trendradar-discovery` and
   `youtube-episode-pairer`, including their shared modules.
4. Run the rollback SQL suites in `supabase/tests/trendradar_schedule.sql`,
   `trendradar_video_classification.sql` and `trendradar_daily_editions.sql`.
   Their deliberate `ALL_PASS` exception rolls back every fixture.
5. Apply `supabase/ops/trendradar_schedule_activate.sql` only after both workers
   are confirmed deployed. Inspect only safe cron fields, never request headers.
6. Publish the frontend. Verify the private/public gates, natural scheduled slots,
   request/completion records, actual measurement timestamps and absence of
   overdue open checkpoints. Do not count manual invocations as natural cron runs.
7. Preserve the pre-existing historical snapshot checksum and verify the targeted
   Balsai RSS/YouTube identity using a real pairer rescan, not a direct link insert.
8. Apply `supabase/ops/trendradar_eletjel_language_repair.sql` in the authorized
   admin/service context. It checks the exact existing show and uses the new
   audited, reversible RPC with the publisher's evidence. It leaves all original
   measurements intact.

Targeted TypeScript tests cover pairing evidence, date boundaries, review controls
and worker fault handling. SQL tests cover nonce/CAS races, real observation
windows, zero, deduplication, edition revisions, review evidence and permissions.
Isolated PGlite execution supplements, but does not replace, validation against
the complete deployed schema. A production build is a separate prerequisite.
`supabase/tests/trendradar_schedule_transport.sql` is specifically for the isolated
HTTP stub: it exercises actual watchdog SQL without sending network traffic and
refuses to run without the test transport. Never install that stub in production.

## Deployment record (2026-12-12 UTC)

- Source: GitHub main `2c807d18` (tree `ce803325`). Migrations 0223–0225 were
  applied in journal order at 22:54 by the migration workflow; `0226` is a
  comment-only marker entry that the workflow needs in order to run pending files.
- Workers `trendradar-youtube-collector`, `trendradar-discovery` and
  `youtube-episode-pairer` deployed 22:55; first natural runs of that code:
  collector 22:57:02 and 23:02:01 finished their work (`completed_work=true`) but
  were recorded `scheduled=false` with **no durable collector slot**, because job
  283 authenticates with the legacy scheduler token and that code recognised only
  the managed cron credential. Discovery 22:59:03 and 23:04:01 ran `scheduled=true`
  with completed slots. The 23:12:05 collector run was still that code (no slot).
- Scheduler-provenance fix: GitHub main `55f860f2` (PR #12, source `1577b0f1`,
  tree `aa893251`), no schema change. `trendradar-youtube-collector` and
  `trendradar-discovery` redeployed 23:12:50. First natural collector run on it,
  23:17:02: `scheduled=true`, `scheduled_for` 23:17:00, slot `completed`
  (1 attempt), `completed_work=true`. Discovery 23:14:02: `scheduled=true`,
  slot 23:14:00 `completed`, `completed_work=true`.
- **Open:** the 23:07:02 collector run failed with a statement timeout in its
  first `trendradar_milestone_claim_v2` call (`completed_work=false`, no slot).
  The enroll/promote path is being measured separately; no SQL change was made
  for it in this deployment.
- Rollback suites `trendradar_schedule.sql`, `trendradar_video_classification.sql`
  and `trendradar_daily_editions.sql` each ended in their `ALL_PASS` exception;
  zero `tstVR_`/`tstDY_` fixtures remained.
- Életjel language repair ran through `trendradar_resolve_language_conflict_v1`
  with the owner's admin session: audit id 14 (undo: `trendradar_undo_language_conflict_v1(14, reason)`).
- Targeted pairer rescan confirmed `lOba0j1_ED4` (`strict_auto`,
  `exact_title_metadata_v1`); the stored D1 13341 / 14:07:48.219 was promoted unchanged.
- Activation: after verifying the 23:14 discovery and 23:17 collector slots, the
  owner ran the exact committed `supabase/ops/trendradar_schedule_activate.sql`
  through the database-owner connection with every guard intact (the agent's SQL
  tools cannot read the scheduler's job table, and the guards were not stripped).
  Activated 2026-12-12 23:17:56.477438 UTC; watchdog job 301 runs every minute,
  first natural tick 23:18:00.107376 (`stale=false`, overdue/exhausted 0).
  Do not switch it off, and do not resave jobs 283/291 with the managed scheduler.
- Follow-up PR #13 merged as `0985713c` (source `ec709424`, tested tree
  `2ee3d460`). Migration 0227 is applied through the managed migrator. Its 0228
  marker and journal chain are committed in `6d36dff8`; despite the interrupted
  agent's prose saying "uncommitted", GitHub and local readback confirm that commit.
- The new publication index is valid/ready and the old one is absent. The live
  claim body MD5 is `4c76b719bb920edc99cc14d6919bc167`, exactly matching 0227;
  anon/authenticated/readonly execution remains revoked, service execution allowed.
  Root's unmodified single-window SELECT uses the new index with both time bounds
  in `Index Cond` (0.125 ms execution, 4 buffer hits). The full four-window SELECT
  also uses that index (12.450 ms execution, 75.341 ms planning, 112 hits/58 reads).
  These are SELECT timings, not total claim-RPC timings; the old 23:07 failure's
  exact stage cannot be reconstructed. See `trendradar-enrollment-timeout-followup.md`.
- **Deployment limitation:** Lovable stopped with `out_of_credits` after applying
  0227 and before redeploying the collector's new diagnostics adapter. The live
  collector still has PR #12's corrected scheduler authentication and durable slots.
  The new SQL/index is active, but the worker does not yet copy `claim_stage_ms`
  into the pipeline log. Do not describe that adapter as deployed.
- PR #14 (`2181eee7`, source `aceea223`) fixes the app typecheck regression caused
  by the auth test importing the Deno helper. Its exact-URL test declaration uses
  real SDK types; no runtime/authentication changes. The app typecheck and production
  build pass, as do the 13 auth tests. The broader runtime fix passed 118 tests.
  Lovable's project metadata confirms it has synced `2181eee7` despite the credit stop.
- Historical snapshot check after 0227: 45,046 rows at `id <= 45061`, MD5
  `b5dbd4e52fea14e715a15df0b5cec90d`, unchanged from before the work. The exact
  checksum joins `id:youtube_video_id:view_count:observed_at` with `|`, ordered by id.

### Final natural-run gate after 0227

Root readback at 2026-12-12 23:37:49 UTC (2026-12-13 00:37:49 Europe/Budapest)
confirmed the following real scheduled runs. Every row has `status=completed`,
`attempts=1`, `scheduled=true`, `completed_work=true`, and no pipeline error.
No manual invocation was used to satisfy this gate.

| Worker | Scheduled UTC | Worker duration, seconds | Completed after scheduled time, seconds |
| --- | --- | ---: | ---: |
| discovery | 23:24:00 | 3.415 | 5.748 |
| collector | 23:27:00 | 1.056 | 2.817 |
| discovery | 23:29:00 | 3.091 | 4.658 |
| collector | 23:32:00 | 1.128 | 3.675 |
| discovery | 23:34:00 | 2.913 | 4.567 |
| collector | 23:37:00 | 0.851 | 10.757 |

The watchdog remained enabled, its latest natural tick was 23:37:00.226721 UTC,
and `watchdog_stale=false`, overdue=0, exhausted=0. Across the existing slot
ledger there were 5/5 completed collector slots and 8/8 discovery slots; those
totals include slots before this final three-run gate. No live retry was required
in this window. Failure recovery has separate isolated SQL/transport test coverage.

The collector also stored real D1 observations at 23:32:03.479 UTC: video
`V8VHO7O8AII` had 932 views, 1.725 minutes after its deadline; `vmyZ28tREUg` had
4,455 views, 1.591 minutes after its deadline. These are actual observations with
their original timestamps. The published anonymous Radar page was checked in a
browser, including Balsai's 13,341 and Életjel's 517. The new private admin panels
were not visually checked in an authenticated browser during this final pass.

## Diagnostics adapter deployment (2026-12-14 UTC)

- Synced source: `17d4c9de5975e8acbd1f49d02c5378b04360bd70`, containing
  reviewed PR #13 (`0985713c`) and the typed test-import follow-up. The working
  tree was clean. Migrations 0227/0228 were already applied and committed;
  no additional migration or runtime implementation change was needed.
- Deployed only `trendradar-youtube-collector` at approximately 07:44 UTC,
  including `_shared/trendradar-claim-diagnostics.ts`. The managed deployment
  returned success and submitted source SHA-256
  `2ebdaa70f57ac73b241386976904aa4029e1c30b181974a44d47fa5a5ea7d5c2`.
  Discovery, WebSub, pairer and frontend were not redeployed.
- Targeted diagnostics, schedule and scheduler-auth suites: **35/35 PASS**.
  Latest platform app check: **build OK** (07:44 UTC).
- Live readback: publication index valid/ready, old index absent; claim body MD5
  `4c76b719bb920edc99cc14d6919bc167`; anon/authenticated execution false,
  service-role execution true. Historical 45,046-row checksum remains
  `b5dbd4e52fea14e715a15df0b5cec90d`.
- Owner-authenticated browser check against the running app, using live Cloud:
  private daily top, scheduled-run health and relative ranking rendered. The
  second fresh visit returned HTTP 200 for all seven Radar RPCs, including
  coverage/review; daily top showed 4 measured / 13 eligible, 9 waiting, 0 missed.
  The first visit had transient HTTP 500 responses before daily/ranking retries
  succeeded; this does not establish that intermittent read failures are fixed.
- At 07:46 UTC, health showed 288/288 completed slots for each worker over the
  preceding 24 hours, zero overdue/exhausted, watchdog enabled and not stale.
  Jobs 283/291/301, timeouts, activation, approval/access settings were untouched;
  public analytics approval remains false. No production fault-injection suites
  or synthetic measurements were run. No frontend publication was required.
- The exact cause of the historical 23:07 timeout remains unproven. No collector
  errors were found in the preceding 24 hours; this is not a reconstruction of
  the earlier failure.

- Read-only near-D1 SELECT uses `eyl_trendradar_confirmed_published_v2` via an
  Index Only Scan with both publication bounds in `Index Cond`: 1.663 ms execution,
  29.194 ms planning, 4 shared hits / 2 reads. This is a SELECT, not total RPC time.
- The existing published anonymous `https://podiverzum.hu/intelligence/trendradar`
  rendered in a real browser with HTTP 200 and the raw-video heading; the private
  daily top stayed hidden. No new frontend publication was performed.

### First natural collector run with deployed diagnostics

The 2026-12-14 07:47:00 UTC slot completed at 07:47:03.249969 with one
attempt. Its pipeline run started 07:47:02.517832 and finished 07:47:03.253:
`scheduled=true`, `completed_work=true`, outcome `ok`, no error. Actual logged
`claim_stage_ms`: lease_check 1.735, enroll 47.917, pre_promote 92.885,
state_lock 1.222, due_claim 5.361; total 149.352 ms. The adapter is therefore
verified in a genuine scheduled invocation, not just a manual call or deployment
acknowledgment. This run stored no new valid measurement (video-first retry 1,
valid 0); it must not be reported as new D1 progress. This is one post-adapter
natural run, not three; the previously documented three-run SQL/auth rollout gate
is separate. No new claim timeout was observed.
