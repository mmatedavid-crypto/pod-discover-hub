# R19 exact foreign-show first rollback canary

**Draft, rehearsal only. No live deletion, no schema change, no provider request, no deployment.** Do not run PR58/59; they depend on a provider-block table which was not deployed. Use the already deployed R19 `podcast_feed_blocklist` exact provider columns. Only a separately reviewed managed transaction can execute the rehearsal; its final deliberate exception is required. No COMMIT path or production writer is provided.

## Exact source and need

The single reviewed source is David Senra. The publisher [official podcast page](https://www.davidsenra.com/podcast), rechecked 2026-12-29 around 05:16 UTC, has a current English episode list and links to [Apple id1836497887](https://podcasts.apple.com/us/podcast/david-senra/id1836497887) and [Spotify show 7jVjHrQJCbgruHkhrFi94A](https://open.spotify.com/show/7jVjHrQJCbgruHkhrFi94A). Apple also shows the matching current English corpus. Existing independent manual audit 2026-12-12 stored an actual successful RSS check of the exact feed `https://feeds.megaphone.fm/david-senra`, English corpus, and manual foreign verification. This is not an inference from the RSS language field or reject flag alone.

Current read-only data: UUID `3b0711a3-2aff-45b9-bd12-efe67417e856`, reject_foreign with is_hungarian=false, zero episodes and zero feed-history aliases. Googlebot UA actual public GET returned 404. R19 trigger source digests checked: `skip_blocked_podcast_feed_v1` 376d32311eda15ed506a98f4871fdd99, `skip_foreign_episode_ingest_v1` ade484f6eaa208296f152771c8a98081, `feed_url_key_v1` 763c496ea0d0418850822ae692e35538. Existing three restrictive catalogue policies found. No obsolete provider table was deployed. No shared normalized feed/current/historical/provider identity or preexisting block row; no candidate-owned confirmed video to purge; no targeted Wave2, AI, legacy, promo, person or pilot job. The single old language review row is pending (not proof of a lease or job, and manual decision stays verified). Three YouTube associations are only candidates; current recheck lease NULL; staging row is processed/imported. No evidence to block a shared/global channel.

## Current exact manifest

Every hash below is MD5 of complete current scoped row JSON in sorted order, not merely source metadata; 2026-12-29 read-only connector, UTC timezone. 11 rows in 9 tables. New script checks 134 explicit scope predicates (including new Wave2, scoped alias and imported discovery IDs), all base-table direct show ID, feed and exact platform-ID/URL columns discovered in current schema, and mixed UUID-array/selected search/benchmark JSON references. Read-only check found 114 such columns including blocklist, **zero unaccounted non-blocklist references**. Exact scope readback unchanged from the prior individual pilot.

| Table | Rows | Current hash |
| --- | ---: | --- |
| `pi_feed_staging` | 1 | `4af41df227b71f47a87daa83bc0098ff` |
| `podcast_channel_meta` | 1 | `e89ad633f751cf7f8a872edf1281fbad` |
| `podcast_charts` | 1 | `7498bb2314db3d0c8a3f5494d05d4cf0` |
| `podcast_embeddings` | 1 | `5ea6ed13168353c47dc624ae412e0e6d` |
| `podcast_language_review_queue` | 1 | `46ca6cdc80208959239501c88b7ecb91` |
| `podcast_youtube_candidate_recheck_state` | 1 | `7466ca9383e6520b5dc7ddd76fc864e2` |
| `podcast_youtube_candidates` | 3 | `5f11444306eb2c14f4a1bdec341725af` |
| `podcast_youtube_first_party_state` | 1 | `1e09b4c1f90e2f0e19f60ec0b0081975` |
| `podcasts` | 1 | `3644c52b0d202d8c33612ae0d381576e` |

A target row hash or dependency change aborts. New direct or provider relation outside the manifest, array reference, new incoming FK closure, active job/lease, unexpected state, unknown scope or source drift aborts. All known scoped rows are locked before deletion inside the rollback-only transaction. No whole entity or unrelated video is deleted. Only one new minimal blocklist row would be inserted in the rehearsal: exact normalized original feed + verified exact Apple/Spotify keys, decision reason, timestamp, null title and blocked_by. No source content, no guessed provider/domain or additional stored corpus. Existing blocklist rows, accepted-HU decision IDs, unrelated API accounting and job counts are monitored by before/after checks. Five real insert-trigger admission probes (feed, publisher feed, Spotify raw ID, Spotify URL-only locale/scheme variant, Apple URL-only locale/slug variant) must all be no-ops. Final expected marker:

```
FOREIGN_DAVID_SENRA_R19_REHEARSAL_PASSED_ROLLBACK_REQUIRED shows=1 episodes=0 rows=11 probes=5
```

Actual managed PG test has **not** run. Run the exact SQL via the supported managed rollback runner only when no competing live release; keep the transaction and deliberate final exception. Independently read all nine exact hashes before and after, original trigger/ACL/RLS unchanged, block absent, 0 scoped jobs, no persistent migration/settings or other data changes, and Googlebot 404. The fixture's exception is success only if its exact marker is returned and independent readback matches. A different error is a failure, not success.

## Isolated test evidence

Local PGlite in-memory fixture exercised the exact SQL (fixture-only substitution for nine row hashes, actual deployed guard bodies, synthetic data), with full hashes of every public fixture table restored after rollback in six tests:
- exact positive case 11 rows/5 no-op admission probes;
- mixed organization UUID-array denial;
- newly discovered scope-podcast relation denial;
- newly discovered provider-only URL relation denial;
- a newly present scoped Wave2 item denied;
- scoped metadata row drift denied.

The portable test uses `PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node scripts/test-foreign-david-senra-r19.mjs`. PGlite proves SQL/guard behavior in a synthetic environment, not managed ACL or production concurrency.

## Why Lex is on hold, and next prerequisite for real deletion

The independently verified [Lex Fridman source](https://lexfridman.com/podcast/) and exact Apple/Spotify + stored English original feed make it unquestionably foreign. Five episodes, no scoped API jobs or confirmed videos or history; Googlebot 404. However, 16 organization rows include its UUID in `organizations.source_podcast_ids`: four have accepted-HU sources/maps (OpenAI, FBI, Shopify, MIT), 12 have no accepted-HU map/source in that query. Do not delete shared identities. The source array needs exact CAS removal of only the selected foreign UUID and re-derivation/zero-source audit with related HU map controls before any Lex purge. Across all 49 rejected shows, 29 have such references in 757 organizations, including 178 with accepted-HU sources and 579 without accepted-HU source arrays; the latter is **not** sufficient proof of an orphan. Hold that cohort for separate exact array/shared-evidence design. No array/content write is in this PR.

For a durable David deletion after real rollback passes: verify source/hash drift and exact scope again; ensure application worker fencing for non-FK metadata writers (the old pending review and already-claimed asynchronous requests must be proven unable to recreate target-only rows after commit). Row locking plus R19 insertion gates are necessary but not proof against every cached late non-FK writer. Retain the owner's prior exact foreign-only deletion scope; use supported scoped final transaction and a temporary encrypted, recoverable scope-only backup, confirm orphan/non-reimport and accepted controls, then remove full temporary backup. Do not persist the source corpus, keep only the minimal feed/provider suppression and non-content decision/count audit. Never clear or weaken manual protection globally. No target provider/API accounting, public SEO, accepted data or unrelated table should be changed. If guard/manifest/fence or recovery evidence is absent, stop.
