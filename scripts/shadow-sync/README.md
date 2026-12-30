# Private catalog synchronization

Operator tools for the existing PostgreSQL shadow catalog. These files are outside the migration and frontend trees. Nothing is installed by checkout, build or application deployment. The live application's read and write paths stay on the original schema. The five companion jobs use existing tables and pg_cron. They do not create database objects or grant access.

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
