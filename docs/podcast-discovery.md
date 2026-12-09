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
