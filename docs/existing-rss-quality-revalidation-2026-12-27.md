# Existing RSS quality metadata revalidation (HU)

The 861 AI-labeled editorial review worklist is not a list of proven errors.
As of 2026-12-27, 137 had an approved clean quality marker; 724 did not.
The latter contain 590 description-origin, deterministic_v4 rows with a null
quality status. For 551, the exact stored SHA-256 matched the current bounded
episode RSS description: 490 method::raw, 61 method::rss::raw. 39 lacked RSS.

All 551 were then evaluated offline against the current deterministic cleaner
and validator, exact source hash, extract-only check, minimum length, and
same-description-within-show guard. Results: 382 reproduced valid source,
50 historical clean not reproduced, 43 quality-gate reject, 53 potentially
show-level boilerplate, 23 short review-only. A second live read verified no
active backup, quarantine, runner ownership or literary protection among the
382 at that moment. SEO derivation state: 201 absent, 157 awaiting initial,
16 matching current, 8 stale. No status is changed by the audit.

The new route checks explicitly selected 1–40 episodes at a time; it does not
rewrite clean text, source hashes, summaries, SEO, entity or topic outputs.
It revalidates the live content; apply checks current exact hashes and existing
quality metadata under locks, and writes only the narrow quality marker.
Results do not prove earlier editorial text correct and do not mark any SEO
or entity derivation current. No automatic requeue. No transcript content in
logs. Rows awaiting independent source proof remain out of paid review.

Deployment (Lovable managed HU project only):
1. **Migration pending: needs Lovable agent to apply via supabase--migration.**
   Redeploy the admin clean-text-repair function with its new shared helper.
2. On the first explicit bounded candidate list, admin action
   `existing_rss_quality_dry_run` with `episode_ids` verifies live eligibility.
3. After verification, `existing_rss_quality_apply` with the same list and
   `confirm:"revalidate_existing_rss_quality_only"`. First small canary and
   verify exact unchanged clean text, source hashes and unchanged derived
   fields; then repeat bounded batches. Record only actual applied IDs.
4. `existing_rss_quality_rollback` requires the logged batch id and
   `confirm:"rollback_existing_rss_quality_only"`; only reverts metadata if
   exact old content and applied metadata still match. No automatic apply
   or rollback to the editorial worker.

Offline check: `node scripts/test-existing-rss-quality-revalidation.mjs`.
This tests the pure validator, rejection cases, and SQL write surface; the
migration and deployed RPC have **not** been executed. No paid calls, no live
writes, no actual fixes assumed. Keep candidate IDs/hashes and source text out
of the repository.
