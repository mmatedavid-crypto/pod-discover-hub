# Promo-only editorial campaign (disabled draft)

The owner confirmed a $199.98 promotional balance expiring December 30.
This migration/worker does not spend, deploy, seed or change production.
Initial 861-item/$5 lane and all initial worklist/audit records remain intact.
Release requires a successful staged PR26 canary, staged PR27 field-local
checks, and this campaign's own disposable staging test. The next campaign is separate and remains disabled by default, with separate review/apply flags. An explicit staging_canary_ref and allow_initial_overlap are required for an overlapping production rollout; default remains false. The root must verify the live initial RPC definitions match the PR24 base before applying the additive account-gate replacement.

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
admission; an unreviewed, unpaid initial deferral is allowed only after the initial lane is disabled and ALL jobs settled. During authorized overlap *all* original manifest IDs are excluded from new promo admission, no matter their status. Initial claim and requeue exclude promo-admitted IDs. Both admission and initial claim serialize on the same initial lock. Do not retry reviewed/
invalid/uncertain rows to inflate numbers.

Current verified batch prices (USD/million input/output): primary Luna
0.05/0.25, independent Terra 0.50/2.50. Actual token usage is logged per
row, not guessed from character count. Conservative bounds use serialized
UTF8 bytes plus overhead and max output tokens. Fixture calculation (one
candidate proposal, 600/1,500/3,000/12,000-character RSS):
- Primary bounds $0.000668 / $0.000721 / $0.000808 / $0.001331 per row.
- Second bounds $0.004108 / $0.004632 / $0.005505 / $0.010741 per proposal row.
- At the **prefilter ceiling** 11,188 inputs and illustrative 20% changes,
  conditional second bounds remain on the order of $17–39 total settled
  cost bounds, not actual usage or observed error rate. The new **upfront
  held** second bound is exact empty second-request serialization plus at
  most twice the validated 6000-byte proposal array, 128 bytes overhead,
  and 1000 max output tokens. Nested JSON escaping can at most double
  already-serialized proposal bytes; the actual second builder and worker
  enforce that envelope and the absolute 70k body limit. Combined first+
  verifier hold per row for these fixtures: $0.010636 / $0.011212 /
  $0.012172 / $0.017931. At 11,188 this holds $118.99 / $125.43 /
  $136.18 / $200.62 (last case cannot fit the $185 cap simultaneously).
  With all items at those lengths the $185 hold can admit 17,394 /
  16,500 / 15,199 / 10,317 without waiting for any settlement. Actual
  primary usage and no-change rows release excess after settlement.
  This stronger hold avoids paid primary volume without verifier funding.
- Hard limits: next 185 USD; original 5 USD; combined **190 USD**, leaving
  $9.98 screenshot-balance cushion. Primary held/actual cap 65 USD, thus
  at least 120 USD available to conditional verification within the next
  cap. A lower grant may be used, but only the two specific original/next grant IDs may coexist; all other active OpenAI grants or unresolved reservations block both lanes. Each grant independently preserves its cap; both serialize incremental reservations under the same advisory lock and enforce combined $190, including uncertain holds. No overlap without staged canary reference and explicit flag. If budget
  is exhausted review stops; never charge beyond a valid held bound.
- Reservation is atomic under existing account-wide advisory lock. First stage reserves its own exact maximum **plus maximum independent verifier envelope per submitted row before upload**; second never increases that hold, only reduces it to exact valid proposals and actual primary cost (or full held primary if unknown). File capacity is also pre-reserved for the worst valid secondary request. Any invariant mismatch halts instead of silently exceeding cost. Every provider call checks held budget and expiry. No usage,
  missing source or unknown primary charges means no verifier spend/apply.
  Ambiguous POST cannot repeat; reconcile provider metadata instead.
  Actual accounting may differ from dashboard due other applications;
  verify organization/profile, remaining grant and no other spend before
  enable, periodically during run; stop on mismatch or rejection.

## Speed and rollout

500 rows per file, 32 outstanding jobs maximum (16k in-flight row slots),
files max 8 MiB, source RPC 50 rows × up to 4 concurrent, 100-output atomic patch windows with per-item durable state; multiple windows in one tick until shared time cutoff, submitted exact custom-ID manifests (unknown/duplicate output aborts). Offline real worker fixture ingests 500 outputs in one tick with 5 patch RPCs. The cron is one tick per 10 minutes, now drains up to four stages over shared 42s. Manual authenticated bounded parallel drains can fill available job slots quickly (e.g. 4 concurrent, not repeated POSTs). Per-job waiting polls back off five minutes. Prepared second stage prioritizes independent verification ahead of new preparation.
The actual provider model queue limits/rate, edge runtime and source-query
latency must be verified by canary. If provider limits reject, halt and
inspect rather than retry. No independent review for unchanged or omission-
only rows. Apply only settled independently checked replacement IDs, batches
of 40, using PR27 field-local canonical apply, exact CAS, unchanged
unrelated fields and audit logs. Earlier automated restore undo guarded
against both editorial campaigns. Rollback latest correction before earlier.

Absolute expiry bound Dec30 00:00 UTC, or grant expiry earlier. Reserve
full 50h for promo initial two-stage window (two 24h completion windows plus 2h processing cushion), 25h for verifier. New promo first batch deadline **Dec27 22:00 UTC** at latest; verifier deadline **Dec28 23:00 UTC**. Initial lane's original cutoff unchanged.
A model may finish sooner but does not justify risking cash. Upload TTL
72h, output/error retained until ingestion then deleted; unknown provider
submission retains reservation. Poll/cleanup safely continues after expiry,
but no new billable submission after a full-window cutoff. Work not yet
verified by cutoff remains unapplied.

## Staging gate (no live model calls during development)

1. Deploy these functions and PR27 in a disposable clone via Lovable.
   Verify grants/RLS, all default-disabled flags, no primary/second spend
   when disabled, wrong organization/authorization, initial enabled/open without explicit overlap canary ref, generic/other active OpenAI grant, account sum or cutoff invalid, prior scope paid.
2. Seed synthetic approved sources (strict current, stale/no-state,
   automated prior restore, human/protected, missing SEO). Test actual SQL
   admission bound, exact fingerprint and CAS, no-state/stale preservation,
   LIFO and no transcript send. Test immediate source mutation before
   apply/rollback; prove unchanged fields/card/search projection.
3. Exercise concurrent original and next claims/reservations under shared advisory lock at $190 total and $65 primary ceiling; confirm no excess reservation, no duplicate original manifest IDs during overlap, original requeue excludes promo IDs even after re-enable, exact submitted manifest output validation. Confirm maximum verifier hold exists before every first upload, second-stage reservation cannot grow, reduction only on complete accounted primary, blocked primary-usage-unknown, settle missing outputs conservatively. Inspect
   grant ID, provider namespace, scope, conservation across both ledgers.
4. Offline real worker entrypoint mock and static SQL contract tests are
   already provided, not proof of production PostgreSQL/edge behavior.
   Execute integration fixtures before enabling. Start a 20–40 item actual paid canary only after authorization and successful disposable staging tests; if deadline requires overlapping original live canary, only disjoint IDs after explicit staging canary verified, estimate/verify actual
   charged cost, model output precision, display readback and rollback.
5. Owner's funded screenshot is not an implicit authorization to run
   unrelated tasks, use another provider, or expand budget. New grant is
   operator-seeded only after all conditions. No production grant insertion
   occurs in migration.
