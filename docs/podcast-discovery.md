# New-show discovery (private)

Finds Hungarian shows that are not in the catalogue yet. It is separate from YouTube pairing of known shows.

## What it does
- **Podcast Index lane** – reads the Hungarian feeds updated since the last run (`recent/feeds?lang=hu`, the response carries each feed's oldest and newest episode time) and the feeds newly added to the index (`recent/newfeeds`; that endpoint ignores `since` and `lang`, returns at most the newest 1000 feeds of the last 24 h, so the language is taken from each row). Unknown feeds become leads; a feed whose first episode is within `new_launch_days` counts as a new launch.
- **Approved studio pages** – one page per run from the fixed list in `_shared/podcast-discovery.ts`. The page is fetched directly and only its links are read (show links, Spotify and Apple show ids). No AI, no crawl. A named show gets a feed only by an exact, alive, Hungarian Podcast Index title match (or its Apple feed).
- **YouTube launch search** – at most `max_searches_per_day` (hard limit 4) searches per Pacific day with rotating launch terms. A series is verified against actual public, full-length Hungarian videos in its playlist, not the item count. At least two verified episodes and a recent first episode are needed for a new-series decision; incomplete or ambiguous series remain review-only. A series with no feed stays a private lead.
- **Announcements** – owner-supplied launch pages are fetched and must contain the show name; a named video is verified the same way.
- **Ingest** – ready RSS leads (new launches first, at most `max_stage_per_run`) are written to `pi_feed_staging`; the existing import job decides. The ledger then reads back `imported` / `rejected_by_pipeline`.

## What it never does
It never sets a language decision, never creates a show or an episode, never invents a feed, and never re-opens a feed the import pipeline already decided.

## Shared YouTube quota
`youtube-channel-scout` is the only writer of the daily counter `youtube_api_usage_<pacific day>`. Discovery takes the scout's run lease, then reserves every call with `reserve_youtube_discovery_units_v1`, which increments that same counter and refuses when the scout's own caps (`max_searches_per_day`, `max_other_units_per_day`) would be exceeded. A quota refusal from Google is recorded in the same counter and stops both workers' searches for the day.

## Data
- `podcast_discovery_leads` – one row per candidate; `decision` is one of `new`, `known`, `needs_review`, `ready_for_existing_ingest`, `staged`, `imported`, `rejected_by_pipeline`, `rejected_language`, `rejected_not_show`, `duplicate_lead`.
- `podcast_discovery_runs` – per lane and run: scanned, truly_new, duplicates, language_rejects, eligible_imports, leads_saved, errors, YouTube calls, HTTP statuses.
- Settings: `app_settings.podcast_discovery_controls`; cursors and backoff: `app_settings.podcast_discovery_state`.
- Schedule: `podiverzum-podcast-discovery-6h` (00:37, 06:37, 12:37, 18:37 UTC). A lane that fails twice in a row waits 3 h, 6 h … 48 h; a refusal (403/429/402) waits 12 h.

## Bounded rollout and rollback
Pause only discovery with `podcast_discovery_controls.enabled=false` or pause cron job 290; keep the earlier controls and all other jobs unchanged. Leads and run records remain private for evidence. Discovery never rewrites existing catalogue rows; any import rollback uses the normal catalogue protections, not a mass delete. Each lane is independent and a failed lane cannot stop the others.

## Launch evidence caveat
Podcast Index's oldest available feed item is evidence for the earliest **available** episode, not proof that an old show never published before that date. `is_new_launch` indicates a recent first available episode, not a fabricated historical launch date. Exact publisher launch dates, where verified, are separate evidence. A recently created playlist of old uploads is not a new launch; video series evidence uses actual public, full-length episode metadata, not a playlist's item count.

Completed leads are saved even when a later API call exhausts quota; completed search cursors survive graceful stops. Two consecutive errors create a deduplicated event in the existing queue-health records and apply bounded backoff.

## Verified rollout — 2026-12-09 22:17 UTC
- Applied migrations 0202–0204; deployed only `podcast-discovery`. No frontend publication or pairing/TrendRadar changes.
- Catalogue accepted-HU count 1592 → 1607: all 15 staged candidates were imported by the existing scheduled importer and have real episodes. These are new catalogue entries; earliest available feed dates alone do not prove a historical launch.
- First Podcast Index run: `/recent/feeds` HTTP 200 (401 HU feeds), `/recent/newfeeds` HTTP 200 (1000 global rows, 1 HU candidate); 363 duplicates, 39 private unknown-feed leads, 3 language rejects, 36 eligible for normal ingestion, first 15 staged. Incremental repeat dry-run: HTTP 200, 42 recent HU feeds, 41 duplicates, 2 candidates, zero writes.
- Betone portfolio HTTP 200: 79 shows listed, 44 duplicates including resolved-feed matches, 42 private records (41 page references + 1 RSS resolution); no verified recent launch from this page. Firecrawl originally returned 402; approved pages now use direct safe fetch, no paid scraping.
- YouTube: two bounded searches, HTTP 200; first 25 hits (10 short, 10 language rejects, 2 duplicates, zero new series), second 25 hits (4 short, 2 duplicates, 2 review-only leads, zero new series). Discovery reserved 2 searches and 19 other units total, including announcement verification. Shared cap stays 75 searches/day, discovery share 3/day. No AI calls.
- ZAJ: known series inside Müpa Podcast (4 existing episodes); no duplicate catalogue entry. Viszony Marsi Anikóval: private `new` lead, official playlist `PLdgQjMw5bnCw`, 4 actual full episodes verified by video metadata (5 playlist items), no RSS invented or catalogue entry created. Repeated announcement check saved zero new records.
- Tests: 33 focused tests pass; rolled-back SQL access/quota/idempotency/evidence checks return ALL_PASS; build OK. Representative 400-feed private matching EXPLAIN: 734 ms. Anonymous/invalid callers receive 403; all private tables have RLS and no anon/authenticated access.
- Cron 290: one active `podiverzum-podcast-discovery-6h`, authenticated by the existing scheduler token, at 00:37 / 06:37 / 12:37 / 18:37 UTC (140 s timeout). First scheduled discovery run is 2026-12-10 00:37 UTC. Three real scheduled completions remain unverified.
- TrendRadar preserved: 21:47 / 22:02 / 22:17 UTC callbacks each return HTTP 200 with zero due records and zero API calls; next exact checkpoint 22:51:40 UTC. Its real-checkpoint and 02:41 cleanup verification remain pending, not reported complete.
