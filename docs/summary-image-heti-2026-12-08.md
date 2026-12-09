# Full summaries, one episode image, factual Heti (2026-12-08)

## Summaries
- Cause: `seo-enrich-runner` saved `trim(parsed.ai_summary, 280)` although the prompt asks for 400–700 chars. The cut dates from the first version of the runner (2026-05-07, commit `52211783`, message "Changes"); no reason is recorded.
- Forward: the runner stores the whole summary (`normalizeSummary`). Cards use a sentence-bounded excerpt (`text_sentence_excerpt_v1`, 400 chars).
- Restoration (no AI): `restore_truncated_ai_summary_v1(episode, job)` restores a summary only when the stored text equals `seo_legacy_trim_280_v1(job.result.parsed.ai_summary)` exactly. Tiers: `hash_verified` (job input hash = live clean-text hash, SEO state current), `state_current`, `exact_output_legacy` (older jobs without a recorded input hash; freshness state left untouched). Skips: language guard, source changed, blocked/not-applicable/queued state, excluded episode, no matching original.
- Drain: `restore_truncated_ai_summaries_batch_v1` via temporary cron `ai-summary-restore-drain` (unschedules itself); progress in `app_settings.ai_summary_restore_progress`.
- Rollback: `SELECT undo_ai_summary_restore_v1(episode_id)` per row from `episode_ai_summary_restore_backup` (CAS on the restored text).

## Episode image
- `selectEpisodeEditorialImage` → prerender (og, twitter, schema) and `EpisodeDetail` (og, twitter, schema, cover). Measured sizes: `episode-image-audit` (≤30 episodes per call, safe fetch, 8 s timeout, 2 MB cap) → `episode_image_audit`.
- Rollback: revert the commit and redeploy `prerender`; the audit table is additive.

## Heti
- `weekly-editorial-post` policy `weekly_editorial_v4_web_factual`: factual headline, publisher-text evidence only, strict validation, no repeat of recently featured episodes. Existing posts, slugs and dates are untouched.
- Rollback: set the post `status` back to `draft`; revert the function to restore the old generator.

## Follow-up review (2026-12-09)
- Fixed validator omissions: sentence-initial names, single-digit numbers, short quoted spans and headline quotations now checked. Removal-only repair uses the same stricter checks.
- The episode cover uses the original-image mode (no thumbnail URL rewrite or srcSet); crawler HTML renders that same cover.
- Review's recommendation to remove verified YouTube images was not adopted: the owner's request explicitly permits a confirmed episode video image when actually fetched and measured.
- The one-time drain completed and unscheduled itself. 41,940 original outputs restored: 16,224 recorded job hashes verified; 126 current-state-only and 25,590 legacy exact-output restorations do not have a recorded generating-job source hash. These latter tiers are **not** proof of current source provenance and must not be reported as hash-verified.
