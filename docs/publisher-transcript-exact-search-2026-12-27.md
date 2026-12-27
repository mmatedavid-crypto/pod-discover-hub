# Publisher RSS transcript phrase-search pilot (default OFF)

The earlier data-reuse audit found 7,483 episodes with OK transcripts,
but only 138 publisher RSS sources eligible under the existing rights policy.
45 were indexed initially. Parent separate live index work (not this PR)
verified all 138 now indexed, 3,039 chunks, no YouTube or other class additions,
all 138 current stored SHA256 equal actual UTF-8 bytes, latest-any-status IDs
correct, Hungarian non-placeholder; raw transcript lengths 959–104,291 chars.
No new model calls, content reproduction, publication, or production writes
in this PR. Sql migration only adds server-only functions and explicit
lexical-table revocations; does NOT enable the flag or index anything.

## Feature

On a normal Hungarian visitor search, a complete single quoted phrase of
2–12 folded Latin/digit tokens (5–160 total chars, each ≤48, no silent
truncation) may find a phrase spoken inside a verified publisher transcript.
Example user input: „Hajós András” (illustrative, not a confirmed live match).
The find appears as a normal episode result with a fixed **Pontos egyezés a
kiadói átiratban** badge. No raw/excerpts, snippet, timestamps, offsets, hit
counts or identity/guest claims. Title/metadata exact results rank first,
then transcript-only additions. Existing SearchPage already shows the
server-provided exact-match badge; this PR connects the actual feature to
that UI and disables stale cache for exact searches.

No unquoted, multi-clause, mixed/free/excluded, unclosed, truncated, one-word,
other-language, crawler or trusted-agent transcript expansion. Existing exact
metadata behavior remains available for these forms. No semantic expansion or
AI answer in quoted exact mode; frontend also skips existing external
PodcastIndex staging fallback on exact, does not consume AI call quota, and
does not read/write the 10-minute search-result cache for exact queries.
Ordinary search cache, AI answer, ranking, and fallback remain unchanged.

## Current-source and visibility boundary

- Latest-any transcript is selected first, not fallback to older eligible
  version; requires OK, publisher RSS importer model, HU, index-only rights,
  public_display=false, same podcast/episode, actual 64-hex SHA256 of full
  UTF8 text, 900–300,000 chars (never truncated), active Hungarian episode,
  no placeholder, durable ingest exclusion or active same-show alias.
- The safe search uses indexed GIN first and last token hits across chunks
  of the **same current transcript ID and hash**, bounded to 200 candidate
  IDs. It rechecks current rights/provenance/hash and full-text word adjacency
  on the server. Split chunk boundaries cannot produce false positives;
  a long punctuation-separated phrase crossing chunks can still match.
  The lexical shortlist may conservatively miss unusual parser tokenization
  (e.g. email/URL terms), but never claims a phrase absent in current text.
- The SQL returns episode IDs only, bounded ≤80 (edge requests 50), and
  the edge hydrates through existing visibility and accepted-Hungarian
  filters. A failed/timed-out transcript query degrades to metadata only.
  No direct client RPC grant. Explicit revocation on lexical table plus
  existing RLS; raw transcripts are not transmitted to edge/browser.
- Client exact results are fetched anew on revisit, not cached through
  source-rights revocations or config changes. A page already rendered
  before a rights change is not rewritten retroactively.
- The separate server-only target and indexing wrappers select current
  eligible publisher RSS IDs only, at most 50, and explicitly pass
  ARRAY['publisher_rss_transcript'] to the existing indexer. Never call
  the old indexing RPC with its default both-source class list.

## Evidence and rollout gates

Existing live index is **138/138** from the parent's separately authorized
operation, so do not re-index it unnecessarily. A future index refresh should
call the narrow target picker and explicit publisher wrapper, ≤50 IDs, only
for missing/stale sources; idempotence can be rehearsed in rollback transaction.
No new vector/model requests and no YouTube rights expansion.

Offline:
- Actual disposable PGlite PostgreSQL applied original 0069 lexical index
  subset and this SQL migration; scripts/test-publisher-transcript-exact-sql.mjs
  tests current SHA, rights/class changes, latest-any, malformed/absent phrase,
  exact suffix/order, cross-chunk phrase, hidden/foreign/placeholder/excluded/
  wrong-podcast, stale/forged indexes, unindexed source, service-role execution,
  anon/auth function and direct table grants, feature flag and staging ref.
- node --experimental-strip-types --test scripts/test-publisher-transcript-exact-integration.mjs
  verifies actual pure edge gate and result merge, fixed label/no snippets,
  metadata-first priority, disabled flags, bot/mixed/single/truncated query
  refusal, visibility hydrator, exact cache/AI/PI guard.
- PGlite: install the free package in disposable test workspace; run
  PGLITE_DIR=<pglite/dist path> node scripts/test-publisher-transcript-exact-sql.mjs.

Before production enable, Lovable applies migration and deploys frontend/edge
with flag **absent or false**. Check exact live role privileges and counts.
In a rolled-back transaction enable the setting and staging reference test;
use a non-sensitive known phrase selected inside the DB, with only returned
IDs/counts in logs. Verify absent phrase, wrong suffix, case/accent, title-only
and transcript-only, revoked rights/hash mutation/new failed transcript
blocks, same-show/visibility, no raw keys, no YouTube match. Roll back flags.
Verify ordinary unquoted and mixed exact public search unchanged while
disabled. Check measured p95 latency and query plan (3500ms edge timeout);
do not enable if GIN shortlist or live current hash checks are too slow.
Only after successful staging, enable via app_settings.search_engine JSON:
publisher_transcript_exact_enabled=true,
publisher_transcript_exact_staging_ref=<verified run reference>
(preserve all other settings). No caller request body can enable it.

Repeat known exact public search in browser: badge and public episode
navigation work, no AI/PI call or timestamp label. Measure real search-result
opens and latency with existing analytics; do not publish transcript contents
or claim name identity from text. Disable flag immediately if rights,
relevance, or latency regression; no schema or data deletion necessary.
