# Private catalog synchronization

Operator tools for the existing PostgreSQL shadow catalog. These files are outside the migration and frontend trees. Nothing is installed by checkout, build or application deployment. The original schema stays authoritative. A sampled recent-search candidate list can be used after exact verification as described below. The five companion jobs use existing tables and pg_cron. They do not create database objects or grant access.

For the catalog job, the managed migration 20261230182200 preserves the named schedule and uses a 90-second statement timeout. Check the scheduled receipt's summary.timings for cumulative milliseconds from job start. Subtract adjacent checkpoints to measure a step. The archive rehearsal requires the same current scheduled receipt as recent search and an active job. A manual catch-up cannot qualify either check. Confirm the cohort and total size are stable across offset batches.

## Operation

Run from the root of the repository with Node 20 or newer. The generator writes SQL to standard output. It does not open a database connection. Execute a generated script as **one transaction on one connection** using the authorized database operator role. Never send these queries to a browser client. Check the database, branch and cron owner before applying.

```sh
node --test scripts/shadow-sync/*.test.mjs
node scripts/shadow-sync/build.mjs content
node scripts/shadow-sync/build.mjs roles
node scripts/shadow-sync/build.mjs links
node scripts/shadow-sync/build.mjs state
node scripts/shadow-sync/build.mjs signals
```

| Mode | Effect when the SQL is executed |
| --- | --- |
| trial (default) | Runs a bounded pass, returns counters and rolls back. |
| apply | Persists a single pass in the isolated schema. |
| backfill-trial / backfill-apply | Links only. Selects up to 360 missing video IDs created in the past day in the database, revalidates the current owner and source, then tests or commits the batch. The optional scan runs outside scheduled passes and has a separate receipt. |
| snapshot-trial / snapshot-apply | Roles only. Record up to 20 unverified changes from ai_summary to entity_backfill_v5 for pending, unjudged roles. Uses a separate manual receipt and never changes a decision. |
| command | Prints the exact multi-statement command for comparison against the scheduler. Running it commits a pass. |
| schedule | Registers only an absent job. Stops if a same-name job has a different command, cadence or was paused. |
| pause-trial / pause | Checks the entire command, cadence and owner before testing or committing a pause. A pause does not undo earlier imports. |

For a new installation first check the current v4 completion, privileges, statement time and available capacity. Run each trial and inspect the counters. After a successful manual pass, repeat the trial and use the read-only checks to distinguish fresh source events from duplicate inserts. Register with schedule only if the resulting command matches the reviewed version. For an existing installation use health.sql first. Before replacing any command, pause with the exact installed version, preserve its receipts and use a separately reviewed upgrade.

## What gets copied

- The existing v4 core pass remains independent. Each companion takes the same transaction lock, checks isolation, excludes blocked sources and requires a recent completion. If structural conflicts are reported, it writes a blocked receipt instead of changing catalog records. The review query groups missing, renamed, moved and newly excluded entries without publishing or deleting anything. Use the existing source of truth to resolve identity collisions.
- Content runs at minutes 03 and 33. It follows episode timestamps with a tie-breaking UUID and a rotating older slice. It appends RSS revisions and title, summary and SEO variants, preserving prior versions. Source-only timing changes are ignored. It also stores up to 60 eligible cleaned description and distinct card revisions with provenance. The source window is 12 hours with a rotating older slice. Blank cards without prior text are skipped. The read-only audit compares at most 60 descriptions with the existing public RPC without returning any text. It also checks recent transcript and index changes plus a rotating ID slice. New private texts require a verified source hash, eligible rights and provenance. Publisher RSS chunks stay inactive. A modified or revoked source is reviewed, never silently promoted.
- Roles runs at minutes 11 and 41. It follows creation and AI judgment over 36 hours plus a rotating range. An acceptance requires agreement between pair decisions. Existing protected decisions remain intact. Superseding a machine decision requires a later dated machine judgment. Undated evidence edits on an otherwise unchanged, unlocked pending mention are recorded as observations, with the original creation time and an explicit unknown source update time.
- Links runs at minutes 18 and 48. It follows recent confirmations and Spotify metadata, new episodes, show/channel references and a rotating slice of older identifiers. It only appends missing links. A primary must pass provider-specific checks and must not displace another primary. A Spotify source with an existing primary owned by a different item is held for review. The one-off backfill covers videos only. A source may require review even when the external service labels it confirmed. No new calls are made to external APIs.
- State runs at minutes 06, 21, 36 and 51. The operator must have full source visibility. PostgreSQL aborts a pass if row security would filter the result. Only eligible profiles with a matching identity can receive dependent records. The pass handles profile preferences, playback, episode marks, follows and a limited event projection. It excludes credentials, raw interaction sources and permission changes. A missing mark or follow can be disabled and later reactivated. Missing profiles, missing playback and conflicting ownership require review. Events are append-only. Check removals and the existing membership snapshot with state_check.sql. This copy must never be used for authorization. The pass blocks above its source size limits and flags batches of 100 profiles, 500 state changes or 500 event additions for review. Disabling missing marks and follows is scoped by the eligible owners and runs separately from the upsert limit.
- Signals runs at minutes 09, 24, 39 and 54. It reads show feed health and unverified episode labels. The pass covers existing shows, episode edits from the last 18 hours and one of 128 rotating episode slices. A full rotation takes 32 hours without missed passes. The two caps are 60 show changes and 120 episode changes. It leaves the imported evidence untouched. Only a strictly newer source can replace a snapshot owned by this job. Unknown health states, missing show baselines, suspicious label payloads, conflicting keys and timestamps that do not advance are held for review.

Use signal_labels_check.sql to inspect the recent window and last committed slice. An empty difference does not clear other slices. Read the current label object from episode_signals:current when present, otherwise from episode_signals. Other extraction fields still come from the original evidence. For shows prefer the current health field from show_shadow_rank:current by row presence, including a cleared JSON null. Fall back to show_shadow_rank only when the current row is absent. Neither snapshot supplies verified people, user permissions or publication decisions.

## Checks and boundaries

Use show_order_check.sql for complete rank and metadata parity across active Hungarian shows, including rows past the first 50. Use role_confidence_check.sql to distinguish changed sources from prior observations. A pending source snapshot has a separate evidence kind, an unknown source change time and no effect on the scheduled review flag. It can only be appended once per baseline. Review later changes individually. The snapshot query reuses the candidate CTEs in role_confidence_check.sql up to the aggregate marker.

Use state_check.sql to compare both directions, including ownership, full projected values, parent identity and inactive marks. The report separates intentionally inactive rows from unmatched rows. Run pages_check.sql for the annual archive controls, including out-of-range and below-minimum responses. The full sequence check in pagination_check.sql covers large catalogs and undated episodes before client-side filtering. Run role_pending_check.sql to compare the two most recent scheduled role receipts with current evidence. A zero delta alone cannot identify the original cause of a review.

Health checks tie each receipt to a single scheduler attempt. An overlapping manual pass cannot substitute for a tagged scheduled pass. Older untagged jobs require an unambiguous time interval. Run `node scripts/shadow-sync/health.test.mjs --fixture` and execute its output in a read-only PostgreSQL session to exercise synthetic health cases.

Run health.sql and the *_check.sql reports under the same operator role. The checks return aggregates and operational receipts. role_conflicts_check.sql compares the public person-link RPC and the private approved-role view where a mention and the pair disposition disagree. A correct veto can change the result, so investigate its reason before considering public cutover. Never auto-merge people or change a protected disposition based on this report. Run the full transcript and structural checks separately from scheduled jobs on a busy database. A cron launch alone does not establish a successful import. Check the corresponding finished receipt, review counters, limits and freshness. A review receipt can contain safely imported rows. The rotating slices advance on committed passes. Sudden spikes, old edits, changing source permissions, long outages and cap hits require reconciliation. A repeatable-read snapshot can lag ongoing catalog writes.

These jobs do not switch traffic or replicate the whole database. They intentionally leave existing platform remaps, transcript replacements, editorial removals, conflicting paths and irreversible changes to a separate review. Public descriptions, user-facing writes and other pipelines remain governed by their existing controls. The reports are scoped checks, not permission to serve shadow data. Before switching, reconcile every remaining dependency, verify actual public response semantics and exercise a limited read cutover with a tested fallback.

## Rehearse read paths

Use `node scripts/shadow-sync/probe.mjs` with one selection from the table. It emits one read-only transaction with a 12 second statement budget and a final rollback. Run one transaction at a time as an operator, outside busy periods. Never send these queries to the frontend. A timeout is inconclusive. A repeat can see a different cache, catalog, clock or dispatch. Missing seeds, empty controls, missing query batches, unsupported function signatures, stale receipts and unexpected activation require review.

| Arguments | Comparison and limits |
| --- | --- |
| `archive 0` | Compare complete ordered archive-year responses for up to 40 shows per batch, using the public minimum of three episodes. Increase offset by 40. Exclusions and missing routes keep the original answer. Look for five fallback controls in a batch with a matching nonempty response. |
| `quotes` | Compare lexical candidates and selected clean-text rows for fixed single-phrase holdout cases. Identify the effect of breaking ties by ID at the candidate cap. |
| `phrases` | Approximate the visitor filter for the same cases. Compare ID tie ordering and then the original RPC order with guarded private metadata. The latter keeps public eligibility, aliases, tags, candidate sources and publisher verification. Require both simulated fallback controls. Unicode and final client sorting need separate verification. |
| `recent 7 0` | Compare the actual recent RPC against a private lexical and exact vector replay. Select 7, 14 or 30 days and advance the offset by six. For 90 days use single probes, e.g. `recent 90 0`. Use existing cached vectors only. Respect the available sample count. Search understanding, expansions and downstream reranking are outside this check. |
| `pilot 0` | Compare one 90-day cached holdout query by ordinal position through the two installed RPCs. Advance the offset one at a time. A stale guard test needs a usable seed, 60 original results and empty pilot responses for both windows. |
| `yearpilot 0` | Compare the actual server-only year list to the existing RPC for 40 shows per batch. Count missing candidates separately from mismatches. Require zero unexpected and zero drift. Check both versions, freshness, switch, cohort and availability. |
| `expanded 0` | Pair one stored vector with five fixed lexical inputs, including four and twelve terms joined by OR. Verify both ranking channels and all 300 positions. Rotate the vector offset. This measures exact agreement. Relevance still requires the separate holdout evaluation. |
| `replay 0` | Compare up to eight cached searches over 90 days. Increase the offset by eight until reaching `available`. Require a matching `cohort` across batches and `passed` on each batch. The cohort covers cache keys only. Each batch reads its own snapshot. |
| `rollout` | Compare both eligible 90-day pools, show IDs and dates. Inspect function privileges, RLS, all three triggers, both RPC fingerprints and current-slot readiness. |
| `reviews` | Estimate review causes for the most recent scheduled role pass using current evidence. Require one receipt, no cap or truncation and matching scope and review counts. One mention can produce two events. |
| `snapshots` | Group outstanding pending role changes by the reasons that prevent an unverified source snapshot. Check for a valid slot and no truncation. A stored observation leaves the review decision unchanged. |
| `slice 0` | Compare all projected fields with their private sources for one five-day interval. Select 0 through 17 separately. |
| `coverage` | Check projection counts, date and source keys, vector activation, trigger state, RLS and grants. Investigate gaps and unexpected rows. Matching counts do not prove equal values. |
| `baseline 1` | Run batches 1 through 3 separately. Compare the current recent RPC with the frozen source query on small windows, including nulls, ties, limits and language filters. |
| `private 1` | Run batches 1 and 2 for an independent seven-day rescore, exclusions, dimensions, limits and invalid inputs. Batch 3 checks the full-history top 20 against source values for the returned rows only. |
| `shows 0` | Compare up to four groups of similar shows per batch. Increase offset by four. The vectorless control and full input coverage repeat. Count them only once. |
| `episodes 1` | Run probes 1 through 7 in separate transactions. The live retry can adjust vector search settings until transaction end. Compare scores, routes, metadata and approved bridges using the live shortlist, classification and identity checks. Check bridge coverage in probe 7. |
| `ann` | Compare two public shortlists against exact distances on a bounded panel plus those same lists. A miss can be proven within the panel. This does not measure full-catalog recall or provide a private vector index. |

These aggregates rehearse choices inside PostgreSQL. These probes do not switch traffic. An exact fallback can mask missing data in the final answer, so inspect the drift and original-only counters separately. Never total repeated controls as distinct cases. PostgreSQL execution time and the edge request deadline are separate limits.

## Recent search and private episode vectors

The public recent RPC filters the original catalog with its existing time and language rules. It uses exact cosine distance on the same 768-dimensional half-precision cast and the same positional text ranks. Each missing projection falls back to its own source within the request snapshot. Writes maintain the projections transactionally. The 400-day bound limits the read window and initial warm-up. Stored rows can age beyond it, so monitor disk usage separately.

The operator-only `podiverzum_design.search_episode_vectors_v1` reads only projected Gemini episode vectors. Supply a compatible query vector. A null date requests all history. The search skips placeholders, future episodes and shows outside its accepted Hungarian scope. It permits excluding one episode and one show. Its eligibility differs from the public recent search, so the recent rehearsal separately reproduces public eligibility on private data. No visitor access or activation follows from a passing probe.

Warm-up SQL writes derived rows. Run one bounded transaction at a time as the owner after installing the corresponding migration. Use `backfill_recent_lexemes.sql` and `backfill_recent_vectors.sql` until the coverage check shows no gaps. For `backfill_private_vectors.sql` advance the nonoverlapping physical page ranges to the end of the source relation. Recheck logical coverage because concurrent changes can move rows or skip locked records. Only the original embedding writers may change source vectors. Re-run the baseline, private, coverage and recent checks after any change. Review the function definition before updating the fingerprint.

## Controlled 90-day comparison

The service-only candidate RPC reads a rolling private projection with a four-day margin. The initial warm-up is `backfill_recent_pilot.sql`, one insert-only batch at a time outside the scheduled refresh slots. Check the actual dispatch with `health.sql` as well as running the rollout report. The live guard requires one completed, uncapped v4 receipt with zero structural reviews started in the first minute of the current UTC slot (minutes 14, 29, 44 and 59). A missed slot, an explicitly manual receipt or a failed refresh cannot enable the next slot. Revisit the guard if the cadence or receipt contract changes.

The server reads `recent_pilot` from the existing `search_engine` configuration. Absence, invalid values and expiration are off. The object contains a numeric `percent` above zero and at most five, and a future millisecond timestamp `until_ms`. Remove just this nested key to stop sampling immediately on subsequent requests. Preserve all unrelated settings during any change.

Only eligible Hungarian 90-day visitor searches with a nonzero 768-dimensional vector and sufficient time can be sampled. Each sampled request keeps the original query and starts a second RPC with the same terms, vector and date. The new list must exactly match all ordered IDs, ranks and scores. The secondary call gets at most 600 ms and up to 100 ms beyond the original response. On a mismatch, error, empty response or timeout the original behavior applies. A missing original never promotes a candidate. The edge logs only a fixed pilot outcome. Offline and database probes cannot measure the volume of real visitor traffic.

## Temporary comparison of archive years

Only the server-rendered show detail can sample the service-only candidate, at most five percent by probability. The original anonymous request is always required. The browser and paginated archive endpoints are unchanged. Both the edge and database stop using candidates at 2026-12-31 17:45:16 UTC. Set the enabled field of archive_years_pilot in app_settings to boolean false to stop returning candidates sooner. This leaves the independent recent search pilot unchanged.

Each sampled request compares every ordered year, count and precise latest timestamp. Incomplete, empty, late, malformed or changed lists use the original answer. The candidate must complete within 400 ms and no more than 35 ms after the original finishes. The log reports only a fixed outcome. Check real RPC usage separately from operator probes. An agreeing year count is insufficient evidence to switch the underlying episode list.

For a full `yearpilot` pass, increase the offset by 40 while the cohort fingerprint and available count stay constant. The fingerprint includes the actual priority and exclusion ordering through the ordered IDs and exclusion flags. Require both supported functions, an enabled and fresh snapshot on every page, exactly the requested number of shows up to the final partial page, and zero unexpected replies. Check that `both_empty + excluded_lists + missing_lists = original_only` and `matched + drift + original_only = shows`. Investigate nonzero drift and missing lists separately. A concurrent source edit may still change an individual show between transactions.

## Older vector revisions during a capped slot

Use `vector_catchup.sql` as the catalog owner only when the scheduled catalog pass completed cleanly and only the vector limit was reached. Inspect `health.sql` first. The script requires the current dispatch and its receipt, the reviewed job revision and the shared writer lock. It skips new records and recent episodes. It considers the newest 2,000 source updates from the two hours before that dispatch, updating up to 100 older inactive copies and verifying both representations. No embeddings are generated.

Run the whole file in one connection as a rollback trial outside the writer windows. Check the counts and timing. For an approved single batch, replace only the final `ROLLBACK;` with `COMMIT;`. Check each receipt separately. Stop at a short batch, a guard failure or a change in the scheduled revision. A zero result is specific to the limited selection. The manual receipt cannot authorize either live pilot. Recheck vector coverage, the next scheduled dispatch, pool parity and the two RPCs before drawing conclusions about readiness.

## Interpreting differences

`show_order_check.sql` separates missing items edited after the last completed scheduled start from older or undated gaps. A newer edit suggests normal import lag. Recheck after the next completed slot. All gaps still count toward order differences, including the displacement of other episodes.

`roles_check.sql` reports how many changed evidence records already have a matching unverified snapshot. The match requires the same source, excerpt, creation time, confidence, payload, score and baseline on an unlocked pending decision with no pair disposition. Unknown or changed values stay unresolved. The original drift, approval and review counts remain independent. Check the broader 36-hour and rotating-slice review with `role_snapshot_reasons_check.sql`.

Run `node scripts/shadow-sync/diagnostics.test.mjs --fixture` for the synthetic SQL. Expect zero bad gaps, zero mismatches, one captured and eleven unmatched changes.

## Checked recent search

The managed migration source is `checked_recent.sql`. The Edge function reads only the stored `search_engine.recent_pilot` object. The explicit checked mode has exactly two fields, `{"mode":"checked_v1","percent":25}` or `{"mode":"checked_v1","percent":100}`. It stays enabled until removed. Remove just that object to revert. The separate legacy comparison still has its original five percent and expiration safeguards.

For eligible Hungarian visitor searches with 90-day intent, a valid 768-dimensional vector and sufficient remaining time, the checked RPC ranks once. Public catalog membership is authoritative. Both private inputs must match the original projections for the same episode, show and publication time. A late or differing row uses the public inputs in that same transaction. The original raw fallback is retained for missing public projections. Only IDs, scores, ranks and the response count are returned to the server. A stale catalog, an incomplete result, error or timeout falls back to the original RPC within the existing deadline. No additional embedding is requested. This transition still reads both schemas and requires the original tables to remain in place.

Run `node scripts/shadow-sync/probe.mjs checked 0` for six cached vectors at a time. Advance by six. Check the cohort, available count and every page through the final partial batch. Verify the scheduled receipt as well as result positions, counts, ranks and scores. The earlier `replay` command still checks the separate legacy pilot.

To audit the selected inputs, run `node scripts/shadow-sync/probe.mjs inputs`. This read-only count reuses the SQL in the managed source. Check the function signature, current receipt, scheduler state and unique ID count. Investigate any nonzero unsafe input count. Missing or moved episodes, an ineligible private show, or changed inputs must fall back individually. The counts model one eligible 90-day request at the database clock. They do not measure visitor traffic, and a stale receipt never certifies a primary read.

## Checked annual archives

`checked_archive.sql` is the source for one atomic managed database migration. It keeps both public RPC signatures, caller grants and result shapes. Existing settings leave both on the original code. The isolated fallback functions retain the deployed behavior, including the independent annual list inside the page reader. Earlier `archive` and `yearpilot` rehearsals are pinned to the original public definitions and intentionally fail closed once replaced.

Use `node scripts/shadow-sync/probe.mjs inventory 0` for shows and `node scripts/shadow-sync/probe.mjs annual 0` for default archive pages. Advance by 40 and check cohort, available count, freshness and totals. Require zero output and candidate drift. Inspect empty years, null candidates, excluded shows and invalid originals separately. The fixed archive controls in pages_check.sql include excluded, below-minimum and out-of-range cases. Compare anonymous responses and rollback behavior before broadening coverage. Batches operate on separate snapshots.

Only the existing archive_years_pilot setting accepts the exact objects `{"enabled":false,"checked_archive":"years"}` and `{"enabled":false,"checked_archive":"both"}` for ordered lists and then default 100-episode pages. Use a compare-and-set on the previous value. To return both to the independent fallback, set that one key to `{"enabled":false}`. Never enable the temporary pilot alongside the checked readers. The annual page still uses the original show metadata, media fields and episode cards. Public publication and eligibility checks remain authoritative. No other listing or write path is switched.

## Server-rendered show and episode details

The managed migration source is `checked_prerender.sql`. The two detail builders resolve redirects first. Only the server can call `get_checked_prerender_v1`. Its private helper verifies the anonymous read policy fingerprint, original Hungarian eligibility, public metadata and the canonical route, then returns the existing field projection. Show counts and latest cards share a snapshot. Equal timestamps in the first 51, undated entries and placeholder shows stay on the original reader. On a timeout, invalid payload or unavailable projection, the ordinary anonymous queries are used. The shared client does not inherit service privileges.

Run `node scripts/shadow-sync/probe.mjs prerender 0` and advance by 40 through a stable show cohort. Count nulls separately from drift and check the sample size. Each show with a qualifying episode provides one latest detail sample. Verify SQL access, the deployed handler and the original fallback in addition to the counts. The app setting `catalog_prerender_checked_v1` is off when absent. Explicit settings are `{"shows":true,"episodes":false}` then `{"shows":true,"episodes":true}`. Set both fields to false to roll back. The browser's main detail queries and the archive setting are independent.

## Annual sitemap

`checked_sitemap.sql` is one managed migration for the two existing service functions. The table and scalar JSON readers share the same archive eligibility. Both exclude active same-show aliases, including in fallback. The table preserves its rank field and the single JSON payload avoids the API row limit. The setting `archive_sitemap_checked_v1` accepts exactly `{"enabled":true}` for the default three-episode threshold and 100-item pages. A stale snapshot, other options, a false flag or absence selects the corrected public source. A missing or changed private date uses the original date in the same snapshot.

Run `sitemap_annual_check.sql` as an operator in a bounded read-only transaction. It compares all listed items to an independent reference, checks order, counts, ranks, last modification times, duplicate keys and URL totals. Verify the corrected fallback and the enabled path independently. Switching the reader does not regenerate the cached XML.
