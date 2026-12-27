# Promo-only editorial campaign (disabled draft)

The owner confirmed a $199.98 promotional balance expiring December 30.
This migration/worker does not spend, deploy, seed or change production.
Initial 861-item/$5 lane and all initial worklist/audit records remain intact.
Release requires a successful staged PR26 canary, staged PR27 field-local
checks, and this campaign's own disposable staging test. The next campaign
is separate and remains disabled by default, with separate review/apply flags.

## Coverage, order and cost

Read-only prefilter as of Dec27: 9,913 approved deterministic RSS candidates
with matching current SEO; 302 awaiting initial, 45 without derivation state,
654 stale, 274 blocked = 11,188. Exclude blocked, then source hash, complete
bounded text, Hungarian provenance, show-boilerplate, manual/other protection,
pending SEO and prior restore tests further reduce the 10,914 upper candidate
pool. The 112k AI-labeled corpus is NOT currently ready. A separate free
deterministic source metadata revalidation lane must establish genuine
source eligibility before more rows are admitted. No transcript content
will be sent. Missing SEO title/description may be populated, but only on
explicit empty/null old-field proof and independent source verification.
Missing summary is not inferred; omission-only proposals are not sent to
a paid verifier because this campaign can't safely auto-apply an omission.

Priority 1: the 91 high-impression GSC exact-canonical episode URLs, subject
to admission checks; priority 2: 382 reproduced-source metadata candidates,
only after their metadata CAS has succeeded and source is approved (not
automatically all 382); priority 3: remaining prefiltered approved RSS
IDs from read-only export, ordered with observed traffic/defects first
(missing fields, literal artifact, exact repeat, source contradiction).
Use explicit IDs, 250 per admission request, preserve order. Every admitted
row is deduplicated and stores the exact current live source/old-field
fingerprint, clean hash, priority, authorization reference. An already paid
or fingerprinted initial item, prior applied edit, or pending SEO blocks
admission; an unreviewed, unpaid initial deferral is allowed only after
the initial lane is disabled and ALL jobs settled. Do not retry reviewed/
invalid/uncertain rows to inflate numbers.

Current verified batch prices (USD/million input/output): primary Luna
0.05/0.25, independent Terra 0.50/2.50. Actual token usage is logged per
row, not guessed from character count. Conservative bounds use serialized
UTF8 bytes plus overhead and max output tokens. Fixture calculation (one
candidate proposal, 600/1,500/3,000/12,000-character RSS):
- Primary bounds $0.000663 / $0.000715 / $0.000802 / $0.001326 per row.
- Second bounds $0.004108 / $0.004632 / $0.005505 / $0.010741 per proposal row.
- At the **prefilter ceiling** 11,188 inputs and illustrative 20% changes,
  total reserved stage bounds $16.61 / $18.36 / $21.29 / $38.87.
  Not measured token usage or an estimated error rate; actual admission
  pool smaller, old field lengths/proposal sizes vary. Worst second
  request envelope is 70k bytes and 1000 output tokens (~$0.037564).
- Hard limits: next 185 USD; original 5 USD; combined **190 USD**, leaving
  $9.98 screenshot-balance cushion. Primary held/actual cap 65 USD, thus
  at least 120 USD available to conditional verification within the next
  cap. A lower grant can be used if owner allocates some credit to another
  campaign, but no concurrent external reservation is permitted. If budget
  is exhausted review stops; never charge beyond a valid held bound.
- Reservation is atomic under existing account-wide advisory lock. First
  stage reserves its exact maximum before upload; second reserves only
  valid, applyable proposals and keeps actual primary cost (or full bound if
  unknown). Every provider call checks held budget and expiry. No usage,
  missing source or unknown primary charges means no verifier spend/apply.
  Ambiguous POST cannot repeat; reconcile provider metadata instead.
  Actual accounting may differ from dashboard due other applications;
  verify organization/profile, remaining grant and no other spend before
  enable, periodically during run; stop on mismatch or rejection.

## Speed and rollout

500 rows per file, 32 outstanding jobs maximum (16k in-flight row slots),
files max 8 MiB, source RPC 50 rows × up to 4 concurrent, 100-output
ingestion window with per-item durable state. The cron is one tick per
10 minutes, so manual authenticated bounded parallel ticks are needed to
fill available job slots quickly (e.g. 4 concurrent, not repeated POSTs).
The actual provider model queue limits/rate, edge runtime and source-query
latency must be verified by canary. If provider limits reject, halt and
inspect rather than retry. No independent review for unchanged or omission-
only rows. Apply only settled independently checked replacement IDs, batches
of 40, using PR27 field-local canonical apply, exact CAS, unchanged
unrelated fields and audit logs. Earlier automated restore undo guarded
against both editorial campaigns. Rollback latest correction before earlier.

Absolute expiry bound Dec30 00:00 UTC, or grant expiry earlier. Reserve
full 48h for initial two-stage window, 24h for verifier. New first batch
deadline **Dec28 00:00 UTC** at latest; verifier deadline **Dec29 00:00 UTC**.
A model may finish sooner but does not justify risking cash. Upload TTL
72h, output/error retained until ingestion then deleted; unknown provider
submission retains reservation. Poll/cleanup safely continues after expiry,
but no new billable submission after a full-window cutoff. Work not yet
verified by cutoff remains unapplied.

## Staging gate (no live model calls during development)

1. Deploy these functions and PR27 in a disposable clone via Lovable.
   Verify grants/RLS, all default-disabled flags, no primary/second spend
   when disabled, wrong organization/authorization, initial enabled/open,
   generic active grant, account sum or cutoff invalid, prior scope paid.
2. Seed synthetic approved sources (strict current, stale/no-state,
   automated prior restore, human/protected, missing SEO). Test actual SQL
   admission bound, exact fingerprint and CAS, no-state/stale preservation,
   LIFO and no transcript send. Test immediate source mutation before
   apply/rollback; prove unchanged fields/card/search projection.
3. Exercise two concurrent claims/reservations (different workers) at
   $190 total and $65 primary ceiling; confirm no excess reservation,
   second-stage reduction only on complete accounted primary, blocked
   primary-usage-unknown, settle missing outputs conservatively. Inspect
   grant ID, provider namespace, scope, conservation across both ledgers.
4. Offline real worker entrypoint mock and static SQL contract tests are
   already provided, not proof of production PostgreSQL/edge behavior.
   Execute integration fixtures before enabling. Start a 20–40 item
   actual paid canary only after authorization, estimate/verify actual
   charged cost, model output precision, display readback and rollback.
5. Owner's funded screenshot is not an implicit authorization to run
   unrelated tasks, use another provider, or expand budget. New grant is
   operator-seeded only after all conditions. No production grant insertion
   occurs in migration.
