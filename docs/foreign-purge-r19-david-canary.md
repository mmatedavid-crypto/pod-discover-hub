# R19 exact foreign-show first rollback canary

**Draft, rehearsal only. No live deletion, no schema change, no provider request, no deployment.** Do not run PR58/59; they depend on a provider-block table which was not deployed. Use the already deployed R19 `podcast_feed_blocklist` exact provider columns. Only a separately reviewed managed transaction can execute the rehearsal; its final deliberate exception is required. No COMMIT path is provided. The separate exact DDL candidate is not an auto migration; do not execute it outside the controlled workflow below. Supersedes the original 11-row head.

## Exact source and need

The single reviewed source is David Senra. The publisher [official podcast page](https://www.davidsenra.com/podcast), rechecked 2026-12-29 around 05:16 UTC, has a current English episode list and links to [Apple id1836497887](https://podcasts.apple.com/us/podcast/david-senra/id1836497887) and [Spotify show 7jVjHrQJCbgruHkhrFi94A](https://open.spotify.com/show/7jVjHrQJCbgruHkhrFi94A). Apple also shows the matching current English corpus. Existing independent manual audit 2026-12-12 stored an actual successful RSS check of the exact feed `https://feeds.megaphone.fm/david-senra`, English corpus, and manual foreign verification. This is not an inference from the RSS language field or reject flag alone.

Current read-only data: UUID `3b0711a3-2aff-45b9-bd12-efe67417e856`, reject_foreign with is_hungarian=false, zero episodes and zero feed-history aliases. Googlebot UA actual public GET returned 404. R19 trigger source digests checked: `skip_blocked_podcast_feed_v1` 376d32311eda15ed506a98f4871fdd99, `skip_foreign_episode_ingest_v1` ade484f6eaa208296f152771c8a98081, `feed_url_key_v1` 763c496ea0d0418850822ae692e35538. Existing three restrictive catalogue policies found. No obsolete provider table was deployed. No shared normalized feed/current/historical/provider identity or preexisting block row; no candidate-owned confirmed video to purge; no targeted Wave2, AI, legacy, promo, person or pilot job. The single old language review row is pending (not proof of a lease or job, and manual decision stays verified). Three YouTube associations are only candidates; current recheck lease NULL; staging row is processed/imported. No evidence to block a shared/global channel.

## Current exact manifest

Every hash below is MD5 of complete current scoped row JSON in sorted order, not merely source metadata; 2026-12-29 read-only connector, UTC timezone. 12 rows in 9 tables. New script checks 134 explicit scope predicates (including new Wave2, scoped alias and imported discovery IDs), all base-table direct show ID, feed and exact platform-ID/URL columns discovered in current schema, and mixed UUID-array/selected search/benchmark JSON references. Read-only check found 114 such columns including blocklist, **zero unaccounted non-blocklist references**. Exact scope readback unchanged from the prior individual pilot.

| Table | Rows | Current hash |
| --- | ---: | --- |
| `pi_feed_staging` | 1 | `4af41df227b71f47a87daa83bc0098ff` |
| `podcast_channel_meta` | 1 | `e89ad633f751cf7f8a872edf1281fbad` |
| `podcast_charts` | 2 | `e4df48fd34bc4c1a3bfcda025b76b6df` |
| `podcast_embeddings` | 1 | `5ea6ed13168353c47dc624ae412e0e6d` |
| `podcast_language_review_queue` | 1 | `46ca6cdc80208959239501c88b7ecb91` |
| `podcast_youtube_candidate_recheck_state` | 1 | `7466ca9383e6520b5dc7ddd76fc864e2` |
| `podcast_youtube_candidates` | 3 | `5f11444306eb2c14f4a1bdec341725af` |
| `podcast_youtube_first_party_state` | 1 | `1e09b4c1f90e2f0e19f60ec0b0081975` |
| `podcasts` | 1 | `3644c52b0d202d8c33612ae0d381576e` |

A target row hash or dependency change aborts. New direct or provider relation outside the manifest, array reference, new incoming FK closure, active job/lease, unexpected state, unknown scope or source drift aborts. All known scoped rows are locked before deletion inside the rollback-only transaction. No whole entity or unrelated video is deleted. Only two new minimal blocklist rows would be inserted in the rehearsal: exact normalized HTTPS original feed + verified exact Apple/Spotify keys, and the exact independent HTTP redirect alias only (provider columns null), decision reason, timestamp, null title and blocked_by. No source content, no guessed provider/domain or additional stored corpus. Existing blocklist rows, accepted-HU decision IDs, unrelated API accounting and job counts are monitored by before/after checks. Eight admission probes (HTTPS and HTTP feed and publisher feed, Spotify raw ID, Spotify URL-only locale/scheme variant, Apple URL-only locale/slug variant, stale old UUID) must all be no-ops. Final expected marker:

```
FOREIGN_DAVID_SENRA_R19_REHEARSAL_PASSED_ROLLBACK_REQUIRED shows=1 episodes=0 rows=12 probes=8
```

Actual managed PG test has **not** run. Run the exact SQL via the supported managed rollback runner only when no competing live release; keep the transaction and deliberate final exception. Independently read all nine exact hashes before and after, original trigger/ACL/RLS unchanged, block absent, 0 scoped jobs, no persistent migration/settings or other data changes, and Googlebot 404. The fixture's exception is success only if its exact marker is returned and independent readback matches. A different error is a failure, not success.

## Isolated test evidence

Local PGlite in-memory fixture exercised the exact SQL (fixture-only substitution for nine row hashes, actual deployed guard bodies, synthetic data), with full hashes of every public fixture table restored after rollback in six tests:
- exact positive case 12 rows/8 no-op admission probes;
- mixed organization UUID-array denial;
- newly discovered scope-podcast relation denial;
- newly discovered provider-only URL relation denial;
- a newly present scoped Wave2 item denied;
- scoped metadata row drift denied.

The portable test uses `PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node scripts/test-foreign-david-senra-r19.mjs`. PGlite proves SQL/guard behavior in a synthetic environment, not managed ACL or production concurrency.

## Why Lex is on hold, and next prerequisite for real deletion

The independently verified [Lex Fridman source](https://lexfridman.com/podcast/) and exact Apple/Spotify + stored English original feed make it unquestionably foreign. Five episodes, no scoped API jobs or confirmed videos or history; Googlebot 404. However, 16 organization rows include its UUID in `organizations.source_podcast_ids`: four have accepted-HU sources/maps (OpenAI, FBI, Shopify, MIT), 12 have no accepted-HU map/source in that query. Do not delete shared identities. The source array needs exact CAS removal of only the selected foreign UUID and re-derivation/zero-source audit with related HU map controls before any Lex purge. Across all 49 rejected shows, 29 have such references in 757 organizations, including 178 with accepted-HU sources and 579 without accepted-HU source arrays; the latter is **not** sufficient proof of an orphan. Hold that cohort for separate exact array/shared-evidence design. No array/content write is in this PR.

For a durable David deletion after real rollback passes: verify source/hash drift and exact scope again; ensure application worker fencing for non-FK metadata writers (the old pending review and already-claimed asynchronous requests must be proven unable to recreate target-only rows after commit). Row locking plus R19 insertion gates are necessary but not proof against every cached late non-FK writer. Retain the owner's prior exact foreign-only deletion scope; use supported scoped final transaction and a temporary encrypted, recoverable scope-only backup, confirm orphan/non-reimport and accepted controls, then remove full temporary backup. Do not persist the source corpus, keep only the minimal feed/provider suppression and non-content decision/count audit. Never clear or weaken manual protection globally. No target provider/API accounting, public SEO, accepted data or unrelated table should be changed. If guard/manifest/fence or recovery evidence is absent, stop.

## Exact late writer fence and newly closed identity

Direct HTTP GET of `http://feeds.megaphone.fm/david-senra` returned 301 Location exactly the official HTTPS feed; direct HTTPS separately returned 200. No other exact alias is inferred. Found the old orphan chart row `172c8a1a-77a6-4b90-bc67-633242d83de4` (NULL podcast_id, Apple raw ID 1836497887, original full-row MD5 0a46c14841c74e5c83b39e6dedac257d) in addition to existing chart row `4b5f08b2-03b5-4e9e-917f-3398c4a53f3f`. No chart linked to another show shared either provider key. Exact chart closure now includes source-specific raw ID and anchored provider URL. No direct other-show feed/history/staging/discovery/provider identity, encoded lead key or mixed cache/JSON identity in inspected 14 table families; later matching data is a hold, not broad deletion. Both recheck state leases NULL, last Dec8, due Jan7, current SQL claims only accepted HU. The current language review row has no active lease; old cached writer nevertheless can re-upsert it. 

`scripts/install-foreign-david-senra-r19-exact-fence.sql` contains only the exact durable writer fence candidate: 18 BEFORE INSERT OR UPDATE triggers and one small SECURITY INVOKER function returning NULL; exact UUID, exact feed schemes, exact provider keys only. No new table, changed existing R19 object or ACL, fuzzy name/domain/channel match, or data write. This blocks stale write-after-purge attempts without weakening accepted-HU guards. Specific late paths: language-audit-runner/hu-ingestion-gate/hu-language-reeval can enqueue old non-FK review/log; embed-podcast-runner can hold stale input across provider call; chart-fetcher and spotify-matcher write raw unmatched chart and staging; discovery/PI import writers and normalized lead keys; fetch-one/rss-hunter stage4 history; old SEO job/follows/player events and video candidate/claims states. Recheck apply function locks current parent, but can insert candidate before language check. Existing R19 continues to reject new target episodes. No current old episode-derived work exists. Shared entities and mixed evidence arrays are deliberately not fenced or deleted.

**Finite controlled release path (not authorization):**
1. Managed rollback-only install of the exact DDL (BEGIN, local short lock and statement timeouts, DDL, check 18 exact enabled trigger definitions and function body hash, test rollback/no data change; final deliberate exception/ROLLBACK). Verify all 12 current scoped row hashes, accepted HU controls, R19 trigger definitions and existing grants unchanged.
2. Use supported recorded migration workflow for that exact fenced DDL only, if authorized. Verify actual PostgreSQL 17.6 trigger deparses, body and ACL and row hashes. PGlite fixture PostgreSQL version differs, so the rehearsal's pinned trigger-definition MD5s may differ solely in deparser formatting; compare every actual definition semantically and pin verified actual hashes in a separately reviewed patch, never skip the digest check. If conflicting active release or unexpected data/guard drift, abort.
3. Execute exact rollback-only purge with installed fence and current hashes. Expected marker is 12 rows / 8 probes; independent readback of all 9 tables, exact no block rows and unchanged accepted-HU/API control values. No competing target work; no stale late writers.
4. After successful managed rollback proof, separate exact approved final deletion transaction with temporary encrypted scope-only 12-row recoverable backup. Atomically remove only those 12 rows, add two minimal block records, assert exact residue zero and admission proof. Independently inspect no source residue, 404, committed suppression, accepted sibling/other jobs unchanged. Remove temporary full backup after verification; retain only exact non-content reimport keys and count audit. Recovery, if needed before temporary backup removal: separate exact supported transaction matching both block rows by CAS, remove or disable only these 18 newly installed named triggers for the narrow restore, restore the 12 scoped rows with verified hashes, and confirm pre-purge state; never disable R19 or affect other rows. No persistent raw backup or content copied into this PR.

Standalone isolated fence fixture (`PGLITE_MODULE=... node scripts/test-foreign-david-senra-r19-exact-fence.mjs`) passed rollback no-data install, 35 exact blocked insert probes, 18 target update denials, unrelated control updates and target deletes. Includes same publisher host unrelated RSS and conflict website alias with unrelated known RSS controls. Updated combined fixture passed positive 12/8 and all five negative cases, each restoring every fixture table hash. No actual managed DB execution or API spend by this draft.
