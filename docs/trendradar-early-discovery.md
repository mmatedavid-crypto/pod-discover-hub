# TrendRadar early discovery — production rollout 2026-12-12

## Contract

New public videos on every trusted, paired YouTube channel of accepted Hungarian shows enter a **private** video inventory before RSS/episode matching. This is raw video discovery, not a new-show decision, episode creation, full-episode classification or ranking eligibility. Original measurements remain immutable; only a current confirmed episode link with the same channel and **exact publication clock** can receive one.

- Registry: `trendradar_channel_watch` (one row/channel; subscription capability and HMAC secret private).
- Inventory: `trendradar_video_inventory` (first sighting, official metadata, public/unknown/upcoming/unavailable state, upload/live/premiere clock, attachment).
- Checkpoints: `trendradar_video_observations` (video + configured hour unique, nullable raw count, exact original observed time, attempts, immutable valid records).
- Attachment audit: `trendradar_attribution_log` (promotion, identical existing value, conflict or clock mismatch).
- Metadata budget: `trendradar_discovery_quota` (Pacific day).
- All new tables use RLS, no visitor policies, revoked anon/authenticated/PUBLIC grants, explicit service-role grants. No private row, channel ID, token or API key appears in coverage.

## Detection and collection

`trendradar-websub-callback` is the only external-webhook endpoint. Google intent validation checks capability, topic and a recently requested known subscription; plain-text challenge + nosniff. Signed POSTs use HMAC SHA1/256/384/512 over bounded exact body bytes and constant-time comparison. Unsupported/invalid signatures are discarded and acknowledged (WebSub behaviour), never queued. DOCTYPE/entities and foreign/malformed identities are refused; no payload URL is fetched. Duplicate/title/description notifications never move first_seen, publication clocks or samples.

`trendradar-discovery`: bounded registry reconciliation, WebSub request/renewal, Atom fallback, uploads playlist for actual feed gaps, metadata validation, stored-observation attribution. Only a hub callback makes a subscription verified; request acceptance is separate. Expiration/denial/no-handshake retry are recorded. Renew before expiry, keep a current subscription valid during renewal.

Fallback: 220 channels/run, concurrency 12, 8s fetch timeout, a 50s lane budget. Each channel has a fixed phase in a 25-minute cycle, so the five-minute scheduler checks within the 30-minute target without clustering the previous sweep’s batches. Capacity is **1,320 attempts/30min**, above 713 channels; actual freshness and failures are exposed, not inferred from capacity. First successful check baselines the channel; feed gaps keep an uploads reconciliation pending until both API and ingestion succeed. Only fixed YouTube feed/topic/API URLs built from validated IDs are fetched.

Metadata: `videos.list` with snippet/contentDetails/status/liveStreamingDetails, **no statistics**; ≤50 IDs/call. Matching actual channel and public state required. The ordinary clock is snippet publishedAt; live/premiere uses actualStartTime and keeps announcement/scheduled times separately. Upcoming events are not closed just for waiting. Even an old feed timestamp must undergo one official identity check; no ongoing whole-archive statistics rescans.

`trendradar-youtube-collector` keeps statistics-only `videos:batchGetStats` through the existing shared helper. Episode and video ledgers share one run lease, a combined configured ID cap, deadline-prioritized deduplicated batches and an atomic pre-call unit reservation. The existing **2,000 stats-unit/day** cap is unchanged. No number for missing/invalid responses; real zero remains valid. Current-time recording guard and checkpoint..+60min rule unchanged. 403/429 stops the run.

Metadata own allowance: **300 units/day**, ≤6 video-metadata calls/run plus ≤3 uploads calls/run, charged against the existing scout shared other-unit cap too. Reservations serialize against the scout run lease; if it is busy they wait for another discovery run. No search.list, AI call, quota/cap increase or pairing write.

Attribution is bounded/idempotent, reads stored observations only, never calls the live recorder with forged history. It preserves time/value/source, logs conflicts, never replaces a differing valid/expired old milestone or an existing daily row. Publication-clock mismatches remain unpromoted; a later corrected confirmed link can retry. Shared channels/many links use existing deterministic eligible-link ordering.

## Operations and rollback

- Existing collector job **283**: `2-59/5 * * * *`, existing internal scheduler auth and `timeout_milliseconds=120000`. The historical job name contains “hourly”; its real cadence and page labels are five minutes.
- New managed discovery job **291**, `trendradar-early-discovery-5min`: `4-59/5 * * * *`, authenticated managed callback. `timeout_milliseconds=120000` set explicitly on 2026-12-12 20:45:10 UTC by the owner running the idempotent `supabase/ops/trendradar_discovery_cron_timeout.sql` with root database access (the agent's SQL tools cannot read or rewrite a cron command and the managed schedule tool has no timeout parameter). **Do not re-save job 291 with the managed schedule tool: it can write the command back with the 5000 ms pg_net default.** Maintain it only with that ops script and `cron.alter_job` (pause/resume: `cron.alter_job(291, active := ...)`); after any managed edit, re-run the script and its safe read-back. Each worker runs 288 times/day; frequent checks keep Cloud active even when idle.
- Existing cleanup job **284** unchanged. Retention and ranking approval unchanged.
- Real start/finish/outcome and per-lane counts live in `pipeline_runner_runs`; killed or failed runs are not called success. Feed/subscription failures have bounded backoff. Coverage/page shows safe totals and freshness, unmatched verified videos, actual collection time, settled D1 numerator/denominator, discovery delay.
- Disable early discovery with `trendradar_discovery_controls.enabled=false`; pause job291 with `cron.alter_job(291, active := false)` (not the managed schedule tool, see above). Existing episode collector still works. Restore job283 to `2-59/15 * * * *` if reverting the faster cadence. No table or measurement deletion. To roll back the worker, deploy the previous collector; existing live recorder was not weakened.

## Validation

- `DENO_NO_PACKAGE_JSON=1 deno check` the three functions.
- `DENO_NO_PACKAGE_JSON=1 deno test -A _shared/trendradar-websub_test.ts` (callback/challenge/HMAC/topic/channel/XML/body limits, metadata/live, feed gap, bounded concurrency, collector dedupe).
- `bun run test -- run src/test/trendradarMilestones.test.ts src/test/youtubeBatchStats.test.ts --maxWorkers=2` (existing exact-window/missing-count tests).
- `supabase/tests/trendradar_video_first.sql`: rollback-only SQL integration checks. Expected final exception `ALL_PASS`; fixtures never commit. Covers registry/trust removal, handshake/renewal, duplicates, conditional feed success/backoff, gap retry, metadata/old hint/upcoming/live, reservations/concurrent claims, unmatched D1/real zero/no fake numbers, immutable time/value, later attribution/conflicts/clock mismatch/multiple links and privacy.
- Browser: actual `/intelligence/trendradar` aggregate metrics and Hungarian operation labels, no private IDs.
- Live rollout measurements are listed below after readback; pure tests are not claimed as real Google observations.

### Independent validation and fixes
The independent code read covered the diff from `a52dd003`, not merely uncommitted files. Confirmed findings fixed: gap flag no longer clears on claim, old feed timestamps no longer skip metadata, upcoming events are not exhausted after 80 checks, the collector enforces one combined ID cap, zero remaining trusted channels deactivate the watch. Real rollout additionally exposed an empty-attribution timeout: attribution now skips empty work and limits matching to stored candidate IDs. One metadata apply timed out during concurrent rollback validation; subsequent scheduled execution is checked separately before sign-off.

### Real production evidence (first rollout readback)
- Bootstrap: 713 distinct trusted channels from 827 paired accepted-HU shows.
- First full fallback sweep: 713/713 attempted in four bounded batches; 710 successful, 3 HTTP404. No channel decision changed for the unavailable feeds (autórádió, Visszhang, the shared RoadMovie channel).
- Hub confirms actual subscriptions, not just accepted requests: 600/713 confirmed by 14:09 UTC; remaining initial requests continue boundedly.
- First real signed WebSub notification: video `uOS9rS_xOWA`, published 14:07:23 UTC, first seen 14:07:35.475 UTC (12.475s), subsequently identity-verified through official metadata. No artificial notification was sent to production.
- First video-first collection: HTTP200, 19 actual checkpoints stored at 14:07:48.219 UTC. Unmatched D1 examples: `n5jLDT5-cgI` (due 13:12:31, 504 views), `bfvJI1ySuc4` (due 13:15:02, 295 views), and `uRbrtfvK9Bk` (due 13:59:14, real 0). The observation times remain exactly as recorded.
- One already-matched Brain Bar video had an existing differing valid episode measurement: attachment correctly logged a conflict and kept the old value unchanged.
- Scheduled collector at 14:12 UTC: completed successfully, one additional video-first checkpoint stored. Scheduled discovery at 14:09 UTC: completed successfully, 299 additional public videos verified, no errors. Later scheduled completions are read again at sign-off.
- Live due-claim EXPLAIN on the actual inventory/checkpoint tables used `trvo_status_due` and primary-key lookups; execution 8.712ms.
- Public callback wrong-capability check: HTTP404 (not JWT401), no challenge echo. No anonymous access to the inventory is granted.
- No actual later RSS-to-episode attachment of one of the new unmatched examples has happened yet; value/time-preserving attachment is exercised by rollback-only SQL fixtures. Nothing is fabricated to claim that live step.

### Longer scheduled observation and last query correction
By 17:37 UTC: 714 watched/Google-confirmed channels (one added automatically), 711 successful and fresh fallback feeds, 99 signed notifications; 10,141 verified public videos, 35 upcoming, 2 queued. 229 valid video-first measurements (103 D1), 30 already-identical episode observations (not new promotions), 5 protected conflicts.
Discovery completed 38 good / 4 errored runs after 14:09; the errors were intermittent attribution timeouts while feed/metadata work persisted. The remaining semi-join materialized every eligible link before filtering. The parameterized existing-view lookup uses the confirmed-video index: representative EXPLAIN 235.167ms / 84,666 shared buffers before, 20.168ms / 652 total buffers after. No eligibility or observation changes. Actual 30-minute successful-check freshness is now the displayed contract (not 35 minutes).

The final indexed migration’s initial candidate alias collided with the PL/pgSQL loop record; rollback tests detected it immediately. Migration 0214 gives the candidate a distinct alias; the complete SQL suite again returned ALL_PASS. No fixtures survived. Live later promotion remains unobserved: the 30 episode acknowledgements are `already_same`, not `promoted`; only rollback fixtures exercise a newly confirmed later link. Metadata reservations: 213/300; collector units: 68/2000 at 17:40 UTC. Ranking approval remains false.


## Independent-review correction pass (2026-12-12, migrations 0215–0216)

Reviewed commit `540b30cd`. Each finding, what changed, and what proves it (`supabase/tests/trendradar_video_first.sql` = SQL, `_shared/trendradar-websub_test.ts` = Deno):

| # | Finding | Correction | Test |
|---|---|---|---|
| 1 | Collector fetched a newer count before attaching a stored one | `trendradar_milestone_claim_v2` attaches stored values under the collector lease **before** enrolment/claim, and never claims a checkpoint whose value is already stored in its window | SQL T10 (exact order: saved D1 → later link → next run) |
| 2 | Attribution kept the old owner; `already_same` ignored identity and skipped finalisation | Filled rows take episode/show/channel of the current confirmed link and log `previous_assignment`; "same" = count + time + owner; inventory finalised for `already_same` too; an owner disagreement is a logged conflict, the captured row untouched | SQL T8, T10 |
| 3 | Promotion vs enrolment insert race | `INSERT … ON CONFLICT DO NOTHING`, then locked re-read, then immutable-state handling; both workers serialise on one advisory lock (waits, never skips) | SQL T8 covers both branches; true concurrency is by construction, not simulated |
| 4 | Missing/0 lease invented, 1800 s rounded up, fixed 6 h renewal, replay extends | Callback and database refuse a missing/non-positive lease; the supplied value is stored as is; renewal lead = min(configured, half the granted lease); retry pause derives from the real expiry; one confirmation per request generation (`sub_request_gen`/`sub_verified_gen`), a repeated GET is answered but extends nothing; results carry their generation and a stale one changes nothing | Deno "hub lease"; SQL T2 (missing, 0, 1800, normal, repeat GET, delayed result) |
| 5 | Uploads gap cleared before the fetch; one page only | Gap closes only in `trendradar_uploads_page_v1` after a fetched and stored page reaches a known video / unmeasurable age / end / 10-page cap; otherwise the page token is kept; budget refusal = not attempted; malformed answer = failed read | SQL T4; Deno "uploads paging" |
| 6 | Unbounded body read | Malformed/missing signature discarded before any body byte; streamed read aborts at 1 MB | Deno "callback bounds" ×2 |
| 7 | Unsent subscription requests counted as failures | Released (`skip`): no attempt, no backoff, earlier state restored, nothing left for the hub to confirm | SQL T2 |
| 8 | Claim/record without proof | Claim needs token **and** unexpired lease; rows carry `claim_token` + clock; `trendradar_video_obs_record_v2` / `trendradar_milestone_record_v2` need the live lease, the row's own unexpired claim and the expected clock; `record_v1` (video) retired; 12 s stats timeout, 100 s run budget, `lease_lost` ends the run as an error | SQL T7 (A claim → expiry → B claim → late A); Deno "hanging statistics call" |
| 9 | Clock frozen forever | A changed feed time requests ≤3 metadata re-checks per video; a complete public same-channel answer with another past clock creates an audited revision (`trendradar_clock_revisions`), closes old open checkpoints (`clock_superseded`, claims invalidated) and schedules the new clock; captured rows never change and count for the current D1 only if observed inside its window; uniqueness is now (video, age, clock) | SQL T5, T7 |
| 10 | Premiere closed after 80 checks; closed never reopened | A known future start costs no attempt; an overdue start backs off (≤24 h); never started for 14 days → closed; a genuinely newer feed/WebSub event reopens at most twice; channel mismatch never | SQL "review #10" |
| 11 | 2×limit IDs | One deadline-sorted, de-duplicated list capped at the common limit; unprocessed claims are released by the owning run's finish | Deno "combined cap" |

Health: `trendradar_discovery_metrics_v1` judges D1 on the current clock; "fresh" is strictly the advertised interval (30 min, no hidden tolerance).

Callback gateway: this project deploys functions without gateway JWT verification and every internal function authenticates in code (`denyUntrustedCaller` / managed cron secret). The callback's own check is the per-subscription capability + HMAC; a real unauthenticated probe returns the handler's 404, not a gateway 401.

Rollback of this pass: redeploy the three functions from `2aa767fe`; the database changes are additive (new columns/table/functions) and can stay. `trendradar_video_obs_record_v1` would have to be restored from migration 0206 for the old collector.

Known limits after this pass: (a) the five `conflict` rows created before fix #1 keep both real values (episode ledger: the later count; private ledger: the original) — captured rows are immutable by rule, nothing was rewritten; (b) the hub echoes no request ID and the callback URL was deliberately not changed (that would create second subscriptions), so a hub confirmation is matched to the newest open request, not to a specific one; (c) concurrency of #3 is proven by locking design and single-session tests, not by a two-session race test.


## Second audit and attribution query (2026-12-12, migrations 0217–0218)

- **Attribution query (0217).** `trendradar_video_obs_promote_v1` leads from stored, not yet attached observations and looks up the confirmed link per video (`JOIN LATERAL … trendradar_milestone_eligible_v1 … LIMIT 1`). The limit counts attachable candidates only, ordered by `observed_at, id`, so unmatched videos cannot starve matched ones and the whole confirmed-link set is never scanned (the 14:04 UTC `promote` statement timeout). Empty fast path and `ON CONFLICT` + locked reread are kept. Test: T8 "starvation regression" (`promote_v1(1)` with more unmatched earlier candidates than the limit).
- **Episode claim proof (0218).** `trendradar_milestones.claim_token`; `trendradar_milestone_claim_v2` returns `pub`; `trendradar_milestone_record_v2` records only rows with this run's token, an unexpired claim and the claimed clock (others counted as `stale`); `trendradar_milestone_record_v1` is revoked from workers. Test: A1.
- **Uploads boundary.** A gap closes only at a video known before the reconciliation began (`uploads_reconcile_started_at`); failures keep the continuation, a restart after 4 failures keeps the boundary; an acknowledgement without a stored page never clears a gap. Test: T4.
- **Returning clock.** A clock that comes back after a revision gets its reachable, never captured `clock_superseded` checkpoints reopened. Test: T5.
- **Per-clock retry allowance**, **stored `window_mismatch` values suppress a duplicate stats request**, **clock guard requires the audit row**, **uploads-list times never request a re-check** (T5). The per-clock retry allowance and the `window_mismatch` suppression have no dedicated test.
- **Feed 404 channels (not covered by the Atom fallback):** autórádió `UCOy8TO1bmifsJV2SxuwAMMw`, roadmovie / RoadMovie Podcast `UCV1FqKxqaR882DhW_QDkt0A`, Visszhang `UCxBy3h3ONSQJzJhB2iXoIYg`. They stay active, hub-subscribed and are retried with backoff; pairings are untouched. Coverage is 711/714, never 100%. The uploads-list fallback was tried on all three by the real 19:09 UTC run on 2026-12-12 and YouTube answered `404 playlistNotFound` for each: these channels currently expose no public uploads list (removed, terminated or emptied), so neither fallback can see them. A hub subscription being verified does not prove the channel exists; only a real push would.
- Known, accepted: recording the two ledgers is two calls (not atomic; a failure is reported and the rows retry inside their window); the attribution advisory lock wait inside the claim is bounded only by the statement timeout; `supabase/tests/trendradar_milestones.sql` cannot be run through the migration tool any more (it inspects cron).

## Close-out pass (2026-12-12, after `ffa95832`)

- **0220** `trendradar_video_obs_promote_v1`: a `window_mismatch` value is looked at again not only when the link's clock changes but also when the link is unchanged and the video's audited clock now equals it and the stored observation time lies in that checkpoint window. Such a row passes the body's check and is attached once with its original count and time; a still wrong clock or window is not retried or logged again.
- **0220/0221** `trendradar_backfill_same_attribution_v1()`: strict, idempotent repair of the inventory `attributed_*` fields the pre-0215 `already_same` branch skipped (same count and time in a valid episode checkpoint, currently confirmed link with the same episode/podcast/channel, all three clocks equal, time in window, no other eligible episode, all three inventory fields empty). One `already_same` audit row per value with `detail.backfill = 'inventory_attribution_v1'`. Live result: 31 values / 31 videos filled, 0 `already_same` left without attribution, second run changes nothing. No count, time, checkpoint or daily snapshot was written.
- Tests: `supabase/tests/trendradar_closeout.sql` (rollback-only, `ALL_PASS`): A = 10:00-style clock A, link on B, real value in both windows → mismatch, no re-log, audited revision A→B with the link untouched, attach with original count/time, third pass no-op, a still wrong clock stays out; B = repair of the identical value only (differing count, other owner, partly filled row untouched), second run no-op.
- Page: methodology states the 1/3/7/30-day checkpoints with the five-minute due check and 60-minute window; "D1-lefedettség" shows "Mérés alatt" while no fresh window has closed.
- **Owner verification (root, 2026-12-12).** Ops script run 20:45:10 UTC; safe read-back: 283 active, `2-59/5`, explicit 120000 ms; 291 active, `4-59/5`, explicit 120000 ms; 284 active, `41 2 * * *`, unchanged; auth, target and other jobs untouched. `supabase/tests/trendradar_closeout.sql` run independently on the live database ended with the expected `ERROR P0001 ALL_PASS … line 94 RAISE` (success and rollback, not a failure). Backend read-back: 42 `already_same`, 0 missing identity, 31 backfill audit rows / 31 videos, 0 new candidates, matching SQL body, service-only grants; the 21 pure helper tests also passed. The scheduled runs after the timeout change and the published page are checked by the owner, not recorded here.
- Unchanged limits: 711/714 channels observable (three return 404 on feed and uploads list); an uploads gap is recovered up to 10 pages / 500 items, not beyond; the hub sends no request id, so confirmations are tied to our own generation counter, not cryptographically to a request.
