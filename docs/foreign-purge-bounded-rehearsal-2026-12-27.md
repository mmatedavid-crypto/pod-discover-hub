# Bounded foreign purge: manifest and rollback-only rehearsal

**Not a migration or a live delete command.** The owner authorized deletion of proven foreign shows, not weak language labels, uncertain identities or shared HU rows. Only an independently reviewed candidate can be selected. PR56/57 must be live, then PR58's two actual PostgreSQL rollback canaries must pass before this broad staging route. No COMMIT path exists.

## Usage (operator-managed PostgreSQL session, explicit selection)

Generate from the repository with 1–5 exact reviewed show UUIDs and a maximum 300 episodes:

```sh
node scripts/foreign-purge-bounded-rehearsal.mjs <reviewed-uuid> [other-reviewed-uuid] > plan.sql
```

This emits a transaction that captures only table counts/current hashes and explicit source/identity/lease checks. No delete (expected digest NULL). Output includes `manifest_digest`, per-table counts/hash and unverified aliases/provider IDs; no source content. Session ends ROLLBACK. For an agreed exact manifest, generate another rollback-only rehearsal with:

```sh
node scripts/foreign-purge-bounded-rehearsal.mjs --digest <exact-32-hex-manifest_digest> <same-review-uuid> [same-other-review-uuid] > rehearsal.sql
```

Any live drift aborts. This stage uses temporary scoped row backup, applies explicit child-first exact deletes, inserts minimal exact feed/provider blocks and minimal audit, tests actual reimport no-op, checks direct and scoped orphan counts and shared entity hashes, then ROLLBACK TO SAVEPOINT and verifies original count/hash of every scoped table before final ROLLBACK. No production changes are retained.

## Current source review snapshot

48 rejected / 1913 episodes; 44 source candidates / 1807 episodes. Immutable source snapshot includes exact show/source/history digests and episode count with no title, descriptions or source corpus. Holds: MasterPiece (thin local source), PRISMATIC (music language ambiguity), Crime Junkie and Décryptage (active legacy jobs). Dynamic current readiness query additionally found Rest Is Classified with 2 active legacy items and 27 selected no-job pilot items across 9 shows. Source list is not an executable allocation: only **34 / 1161 episodes pass these preliminary job/shared-video checks**, before all other live preflight. Existing targeted work-item rows are locked before active/pending checks; no global pause or cancellation of paid work. Old selected no-job items are intentionally held until independently reviewed and worker fencing proves they cannot be claimed.

32 prior RSS URL history rows: 13 direct HTTP redirect/publisher new-feed links; 19 heuristic match/repair aliases across 10 shows need independent verification. Never block a domain, name, or guessed platform ID. Only exact current feed and direct reviewed aliases inserted, with independently confirmed provider IDs for David Senra and Lex Fridman. Other provider identifiers, including weak David Guetta Spotify match, reported only. A future real purge must resolve/report the remaining reimport identity uncertainty before claiming full no-reimport. New-FEED label-only import protection remains separate from source identity.

Of 1773 stored foreign episode-YouTube links, 235 confirmed and 1538 candidate/rejected. Candidate/rejected associations are scoped data and removed, never grounds to erase unrelated global video data. Confirmed video IDs get separate explicit controls; shared/cross-show video or rule references abort. The current cross-podcast confirmed-video join found no overlaps. Global people, companies, topics and topic clusters are not purge targets; snapshot/verify exact related entity rows. Later orphan-entity cleaning requires independent no-HU/shared proof.

132 literal dependency predicates plus actual schema inspection for unaccounted scoped keys, including direct IDs, historical backups, source queues, episode/transcript/embedding/AI derived data, verified-video metadata, and exact rerank cache IDs. Mixed benchmark JSON is a hold for separate reviewed cleanup. Terminal provider job accounting rows remain. Child-first order derived from actual FK graph; cyclic/unknown scopes abort. Bounded timeout is intentional; split further if necessary, never widen or ignore a failed check.

## Verification and release boundary

Isolated PGlite test executed the exact generator against a fixture with 141 synthetic source/dependent tables plus shared entity controls. Plan-only, exact digest rehearsal, full rollback and reimport probes passed; active work, unexpected new relation, changed dependency digest failed closed. Shared HU person mention, organization/topic/cluster and terminal provider jobs remained. Run `PGLITE_MODULE=/path/to/pglite/dist/index.js node scripts/test-foreign-purge-bounded-rehearsal.mjs`; test works in disposable temp copy only.

Actual managed PostgreSQL stage still required. Real commit is not part of this artifact: need same exact reviewed source scope, new live dependency manifest, managed scoped worker fencing against late non-FK writers, no active lease, review of verified feed/provider aliases, and temporary secure recoverable backup removed after successful verification. Keep only exact normalized block identifiers and minimal decision/count audit, do not persist full source evidence/episode data. Preserve shared HU data; do not make a whole-database backup for this scope. No generic destructive cleanup endpoint or automatic commit is enabled.
