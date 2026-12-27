# Future disabled editorial extension (not deployed)

Stack on PR24 only after successful strict canary. No paid API request, budget
increase, data write or production migration performed. The original 861 IDs
and cumulative USD5 ledger remain unchanged. No broader scope is authorized.

Read-only proof: 109 original current approved RSS inputs include 41 active
prior restoration backups. Source metadata revalidation adds 16 more current
with automated backups. All 57 matched the completed job's source hash,
normalized full output, legacy trim and current SEO/source/timestamp; this is
a mechanical restoration chain, not proof of semantic correctness. The
metadata-only revalidation additionally found 201 no-state, 157
awaiting-initial, 8 stale and 16 current among 382 reproducible sources.
Eligibility still depends on the strict full source, language/manual guards,
exact current evidence and pending-job check, not these counts alone.

Separate controls are default false. Explicit authorization reference and
either partial-state or prior-automated-restore switch are required.
The explicit authenticated extension_requeue action admits at most 100 named
IDs already in the original manifest, once each, only after existing jobs
settle, without previous payment/fingerprint/result. The source fingerprint
was bound at admission and is rechecked at review and apply. A source
metadata fix may fill a previously-null expected clean hash; conflicting
non-null hashes are never refreshed. The existing worker and reservation
ledger remain the only transport; a model result must pass both independent
reviews. Apply needs both original and separate extension apply switches.
No partial-state operation marks aggregate SEO current: canonical application
is followed by atomic restoration of the entire old derivation state and
enrichment timestamp. No-state uses canonical untracked and asserts no row
was created. Exact after-fields, all unrelated episode fields and deterministic
search projection are checked; a mismatch aborts transaction. Earlier
restoration rollback is blocked while any later editorial apply is active;
undo the latter first (exact post-CAS), then the original restore.

## Staging release gate (Lovable, transactional disposable clone ONLY)

1. Apply PR24 and this migration in order in disposable staging; verify
   function signatures/role grants via pg_proc, default disabled and no
   paid transport. Unit tests are a policy simulation and static SQL contract,
   not PostgreSQL execution.
2. Fixture a confirmed original item with valid RSS, no-state and approved
   summary, SEO-only accepted replacement. Verify disabled/admission failure,
   then authorized exact requeue; simulate settled two-pass reviewed record.
   Apply and verify exact old summary, other fields and timestamp; no state row
   before/after, expected search projection and public card. Rollback reverts.
3. Repeat with stale and awaiting-initial rows: compare entire state jsonb
   (including updated_at, other stage statuses/hashes) before/after/undo.
4. Repeat with proven prior machine trim restore, SEO-only change: previous
   undo returns skip_newer_editorial_repair even if summary unchanged;
   extension rollback succeeds; prior undo then succeeds. Verify old backup
   original record unchanged until its own undo. Alter source, moderation
   evidence or unrelated field before apply/undo; exact CAS refuses.
5. Human/manual, unproven backup, foreign, truncated/repeated RSS, newly
   queued SEO, changed source, invalid language replacement must refuse.
   Exercise canonical trigger projection and rollback under concurrent source
   change; inspect cards/search. Any discrepancy: keep controls disabled,
   no live apply. Staging and provider preflight still pending.

Release only after owner authorizes extension and scope, initial canary is
verified, model grant balance/account/expiry confirmed, source metadata
revalidation deployed and explicit eligibility reviewed. Retain all original
pricing and time windows. No batch submission or public deployment from PR.
