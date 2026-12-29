## TrendRadar early discovery (owner-approved 2026-12-12)
- [x] Private channel registry, inventory, exact video checkpoints and immutable attribution; tracked migrations and rollback-only SQL tests.
- [x] WebSub callback, bounded fallback, metadata validation, shared quotas and collector integration; focused tests.
- [x] Full real fallback sweep (713/713 attempted, 710 successful), Google-confirmed subscriptions, unmatched D1 collection, original observations/conflicts and independent review exercised. Registry automatically grew to 714; 711 successful feeds.
- [x] Aggregate radar UI verified in preview and on podiverzum.hu; three functions deployed, 16 Deno + 15 Vitest tests and rollback-only SQL suite passed.
- [x] Indexed attribution (0213/0214): scheduled runs after it completed without the earlier timeout.
- [x] Independent-review correction pass (0215/0216, 11 findings): 21 Deno tests + rollback SQL suite ALL_PASS; three functions redeployed. See docs/trendradar-early-discovery.md.
- [ ] Still unobserved live: a genuinely new later-episode promotion, a real lease renewal (first leases expire ~2026-12-22), a real clock revision and a real multi-page uploads gap. Waits on real events; covered by rollback tests only.

# Traffic-led improvements

## Owner-approved production fixes (2026-12-01)
- [x] JUHI supplemental sign-off: verified UULF long-form feed registered by data-only CAS; all four existing #25–28 IDs preserved with no audio; browser and deployed prerender latest #28 agree; 10 tests pass, including repeat ingestion, Shorts-link exclusion and later exact RSS audio reconciliation. No function or Worker changes needed.
- [ ] JUHI first production poll of the newly registered UULF source: waits on existing authorized scheduler; direct manual fetch returned 403 without an authenticated session. No credentials accessed or cadence changed.
- [x] JUHI original FLEX playlist registered alongside stale audio RSS; missing #25–28 imported through normal ingestion, latest #28 verified; 20 demand-show feeds audited, Balázsék 15 missing items imported; bounded future polls preserve source availability distinctions.
- [x] Full HU catalogue title/date scan: 181 candidate pairs; Saját Tőke 15 publisher-page equivalents mapped with 30 records preserved. Five independently reviewed groups landed in parallel; Worker mirrors match all 29 current aliases. Ambiguous/cross-post candidates remain separate.
- [x] Vincze guest corrected; bounded 500 source-conflict sample plus all 9 priority conflicts checked. Six publisher-proven participant corrections applied; Dr. Németh already correctly displayed, uncertain cases unchanged.
- [x] Exact identity-scoped Fabók title verified in client/prerender; other title-trial membership and controls unchanged.
- [x] 36 focused tests, build OK, transactional protection postconditions, 12 function deploys plus final poller redeploy; production mobile Saját Tőke 301s, takedown 410, Veréb 301 and sitemap canonical entries verified.
- [ ] Owner web publication and final Worker source release: no Cloudflare deployment connection here; production currently has working redirects, but parity with this final repository upload is not certified.

## Owner-approved catalogue cleanup (2026-11-27)
- [x] Bounded visible-copy deduplication: subtitle occurs once in tested browser/crawler headers; adjacent counts and redundant shows omitted, empty-category and role regressions covered; 28 tests and build pass, prerender deployed; no data or Worker changes.
- [x] Final shared person-page Hungarian editorial QA: 18 focused tests, desktop/mobile and deployed prerender verified; person-only Worker cache namespace ready for owner deployment.
- [x] Durably exclude the one removed Szélsőközép item from ingestion and sitemaps; transactional guard tests pass, public URL stays 404, 976 unrelated show episodes remain.
- [x] Apply only the verified Veréb identity merge; both archive episodes and accepted searchable aliases preserved, crawler redirect deployed and Worker one-hop redirect tested.
- [x] Protect Pápai Anita's reviewed guest link and verify both directions, including automated-update rollback tests.
- [x] Share grounded Hungarian person-page formatting between React and prerender; five real pages match, mobile has no overflow, 30 focused tests and preview build pass.
- [x] Apply migrations 0179–0180, deploy all 13 affected functions and regenerate live sitemaps; verify no forbidden URLs and commit.
- [ ] Owner website publication and Cloudflare HU Worker deployment: source is ready; current normal-browser alias URL still returns 200, crawler returns 301. Cloudflare connector is unavailable in this workspace; no Cloudflare mutation was made.

## Targeted playback recovery (2026-11-25)
- [x] Deduplicate terminal errors per attempt, reload on deliberate retry with position preservation, and offer safe distinct episode/platform links next to the main button and in both player views.
- [x] Focused successful/error/retry tests, real episode playback and recovery, one external_open per click, desktop/mobile and expanded UI verified; preview build OK.

## Visitor-first processing
- [x] Apply visitor-first priority without changing AI models or quality gates: maintenance before relevance before Astra; public and newest relationships first.
- [x] Verify configured controls and priority behavior; keep credit pause intact. Three focused tests passed; both deployed bulk runners returned higher_priority_work:seo_jobs_pending without paid AI calls. No credit recovery or complete processing run attempted.

- [x] Compare visits, Google traffic and listening across complete weeks.
- [x] Unify page/player session attribution without rewriting historical events.
- [x] Test the shared session and verify page-to-play attribution in the preview (7 focused tests passed; actual play_start matched landing ID).
- [x] Summarize measured growth, limitations and next priorities (two unrelated legacy static tests conflict with the existing trusted-HU gate; unchanged).
## Person name search (2026-10-20)
- [x] Person-first indexed name search with role/evidence ordering, ambiguity marking and homonym disambiguation; deployed `search-hybrid`; clean-text name index added.
- [x] Read-only relationship backlog audit and human review order (docs/person-search-evidence-2026-10-20.md).
- [ ] Publish the frontend so visitors see evidence labels and the same-name notice (waits on user publish).

## OpenAI Batch person review (2026-10-20)
- [x] Batch adapter, RPCs, admin dry-run page, golden labelling, tests, deploy (no paid call).
- [ ] Owner adds a NEW/rotated OPENAI_API_KEY in Secrets (blocked: owner action).
- [ ] Owner labels 100-200 goldens, then authorizes golden model comparison and a 1,000-2,000 pair pilot with daily/total caps (blocked: owner authorization).
- [ ] After pilot gates pass: scheduled polling and escalation enablement (planned).

## Clean-text + best-source repair (2026-10-20, before mass person GPT)
- [x] Harden clean-text runner: shared validator, no empty/overcut "done", keep prior good text, bounded retry/quarantine.
- [x] Best-source runner: incremental change detection for new transcripts on done episodes, bounded indexed batches, no full-table load.
- [x] Stage/dry-run + backup/rollback; 43-record canary applied 2026-10-21 (batch 5f25cffd-e041-4f91-a60f-fd8a953a2009).
- [x] Gemini AI trim off for this fix; optional OpenAI extract-only adapter stays disabled.
- [x] Tests, deploy, canary report (docs/clean-text-repair-2026-10-21.md); 15-min best-source cron (jobid 193, limit 40).
- [ ] Public episode pages do not read cleaned text (table is admin-only); exposing non-transcript clean text needs owner decision.
- [ ] Remaining ~406 canary-eligible empty records: next canary only on owner approval.
- [ ] Person GPT tick (cron 189) paused until clean-text repair is done; resume only on owner approval.

## Verified YouTube → clean text → search (2026-10-21)
- [x] Informative-gain comparison (boilerplate/CTA/sponsor/recurring blocks excluded), v5 source policy, tests.
- [x] Fix frozen best-source cursors; per-feed progress and failure telemetry.
- [x] Staged 2,790-target queue, full read-only dry run, 40-episode reviewed canary (batch 8e365da4-f9db-4bbc-90f7-4fc6506fb358), search check 24/24.
- [x] Bounded automatic backfill (20/run) and backed-up YouTube re-clean (10/run, 150/day) enabled.
- [x] Public display of cleaned YouTube/Spotify text with source link (owner decision 2026-10-21; crawler HTML live).
- [ ] Frontend publish so visitors see it (waits on user publish).
- [x] Crawler HTML no longer shows transcript excerpts (2026-10-24; owner no-public-transcript rule).
- [ ] Re-embed changed clean text for semantic search (blocked: paid embeddings need owner budget).

## YouTube pairing → best source fast lane (2026-10-21 12:00 UTC)
- [x] Change-only, race-safe YouTube link writes (no-op rescans write nothing; confirmed links sticky; manual links protected; episodes touched only on winner change).
- [x] View/caption refreshes tracked in `metadata_refreshed_at`, never `updated_at`.
- [x] Durable fast-lane queue for new/changed confirmed pairs (trigger, lease, change_seq ack, backoff, dead letters) ahead of archive backfill; re-clean cap reserve for fast lane.
- [x] Source-change refresh / RSS revert for automatic YouTube re-cleans (reviewed canaries protected).
- [x] 17 early automatic texts re-checked; 3 with leftover promo/hashtags corrected (batch e65d674c-158c-4871-9c82-d359392c5d41).
- [x] Best-source cron 193 moved to :07/:22/:37/:52 (off the top-of-hour peak; runs right after pairing).
- [ ] First naturally arriving youtube_better new pair through the fast lane (waits on a real new pair; verified with fast-lane runs so far only for RSS-preferred pairs).

## Spotify descriptions + internal transcript use (2026-10-21 14:00 UTC)
- [x] Spotify sync verified with real API telemetry; 25 duplicate shows recorded instead of failing every run; 11 shows removed from Spotify (404) backed off; episode sync incremental, no-op re-syncs no longer bump `updated_at`.
- [x] Informative RSS–Spotify comparison (promo/CTA/sponsor/back-catalogue removed, RSS facts preserved), full read-only run over 1,058 candidates, 45-episode manual review, 30-episode backed-up canary (batches f8d5412b-ca9b-44d3-b3df-938bdc74c35c, 6af44eed-f0e3-453e-a58f-c4d099c11a1c).
- [x] Server-only transcript word index (no text) + strict phrase lookup + read-only person-evidence check; 45 publisher-RSS transcripts indexed.
- [x] Automatic Spotify backfill/re-clean lane ON (owner OK 2026-10-21): 3 targets/run, 3 re-cleans/run, 20/day; legacy v5 selections re-checked; Spotify meta made server-only.
- [ ] Indexing ~7,081 YouTube-caption transcripts: needs owner/legal decision on caption provenance.
- [ ] Using transcript index in visitor search ranking and in person-link review: not wired; needs owner decision.

## Phase 1 — clean-text restoration (2026-10-21 15:30 UTC)
- [x] Read-only full HU audit with exclusive categories and do-not-fix markers (docs/clean-text-phase1-2026-10-21.md).
- [x] Name/timecode-preserving cleaner + RSS repair planner, dry-run/canary actions, tests, deploy.
- [x] Live dry run of all empty/overcut/missing (1,703 fixable); reviewed 38-episode canary (3 batches).
- [x] 471 missing/skipped episodes with verified Spotify/YouTube text handed to the capped lanes.
- [x] Bounded background lane for the remaining RSS-fixable rows (durable repair queue, cron 195).
- [x] Old YouTube-derived texts with RSS as best source: owner OK 2026-10-21; audited and handled by the legacy lane (see below).

## Durable clean-text repair queue (2026-10-21)
- [x] Queue table, seed/reconcile, lease/backoff/dead letter, RSS-change trigger, function + adaptive cron 195, gates, tests, deploy.
- [x] 1 388 episodes repaired with backups; empty 5 236→4 520, over-trimmed 2 763→1 379.
- [x] Expired leases explained (old CPU-killed runs, reclaimed 40/run in priority order); open 302 → 222 by 18:11 UTC.
- [x] Remaining open RSS rows finished 2026-10-21 20:30 UTC (owner lifted daily caps for the evening; caps restored 20:55 UTC).
- [x] Full read-only audit of 1 941 legacy ytdesc texts (provenance, identity, content); planner, tests, 36-episode canary (c5bc1948-00dc-464d-8e02-d38a617de86a), rollback test, automatic legacy lane (≤40/run, ≤300 writes/day) in cron 195.
- [x] Legacy lane fully evaluated 2026-10-21 20:40 UTC (0 open).
- [x] Waiting verified YouTube/Spotify re-cleans drained to the code maximums (YouTube 500/day, Spotify 300/day) on 2026-10-21.
- [ ] 9 YouTube + 38 Spotify re-cleans left; they go through on the normal daily caps (runs on its own).
- [x] Legacy review rows (499): 3-step resolution 2026-10-21 (merge 59, RSS replace 10, attribution 129, safe-internal/kept 251, protected 16, quarantine 3; one-off AI $0.41, switched off).
- [ ] 31 legacy rows still need_review (19 texts with URL fragments need a YouTube re-clean, 9 AI-uncertain, 2 unverified names, 1 low-info) + ≈150 gated RSS rows + quarantine (blocked: owner review).

## Pipeline repair (2026-10-24, owner "Rendbe tudod hozni?") — docs/pipeline-repair-2026-10-24.md
- [x] A: best-source CPU root cause fixed, run log/stages, isolation + finite retry, 36 dead re-queued once, 12 ok / 0 killed runs.
- [x] B: content fingerprint → per-episode derivation state, bounded dispatch in existing runners; exact provenance, serialized marking, atomic apply (review fixes).
- [x] C: original 20 + 167 mixed episodes through clean → entity/topic/SEO with hash; second runs no-op.
- [x] D: bot HTML = approved visitor description (no transcript, no dropped words).
- [x] E: Google Indexing API safe no-op; nothing marked indexed.
- [x] Health: real completions vs dispatch, freshness, intentional pauses (admin panel + snapshot).
- [x] Person extractor: unchanged inputs skipped, judged mentions protected.
- [ ] ~3 000 stale derived results drain at 300/day within existing budgets (runs on its own).
- [ ] Paid person review (cron 189) stays paused (blocked: owner decision); D/E-tier topics excluded by policy (blocked: owner decision).
- [ ] Older topic extraction errors (~8 800) not re-run (blocked: would be a broad AI backfill; owner decision).
- [x] Homonym person links: recommendations, episode person links/JSON-LD and person-page roles use only verified identities (2026-10-24 follow-up).
- [x] smart_player_discover ambiguity error fixed (player discovery no longer falls back to unrelated episodes).
- [x] Episode card person chips resolve per episode (batched); verified people no longer list same-name unreviewed episodes.
- [ ] Podcast-level chips (PodcastEntitiesCompact) and trending entities still resolve by name (aggregated, not per episode).
- [ ] Publish the frontend (recommendation, person-link and admin panel changes) (waits on user publish).
- [x] 24h catch-up mode (owner 2026-10-24): raised dispatch + verified YT/SP re-clean quotas with audited auto-restore; dispatcher set-based; topic waiting churn fixed.
- [x] Owner throughput raise 17:06 UTC (enqueue every minute, batch 30–60 adaptive, SEO/entity every 3 min, topic/source every 5 min) inside the catch-up; dispatch query fixed (0095/0096).
- [ ] Catch-up drains on its own until 2026-10-25 15:33 UTC (or earlier when nothing eligible or queued is left).


## AI-asszisztensek podcast-almanachja (2026-10-24)
- [x] (5) AI-forgalom mérése: admin analytics panel szerveroldali aggregálással (forrás, epizód/műsor-érkezés, lejátszás, heti trend, érkezési oldalak).
- [x] (1) llms.txt átírva almanach-bemutatkozásra (szekciók, ajánlási szabályok, MCP, sitemap).
- [x] (2) MCP élesben működik (6 eszköz, public read-only); find_mentions / get_episode_context névrokon-kapu a személyoldallal egyezően.
- [ ] Publikálás szükséges (llms.txt, admin panel, MCP névrokon-javítás) — tulajdonosi publish.
- [ ] Később: botoknak a /kereses oldal csak üres vázat ad; válaszra kész oldalak (3); gazdagabb háttéradatok (4); AI-crawler látogatások mérése a CF workerben.

## Owner requests 2026-10-25 20:10 UTC
- [x] Lock Astra start to scheduler/admin only.
- [x] Person-check budget +$10 (total $20.09, 240k requests, daily $10).
- [ ] Astra advisory review of the 302 waiting clean-text rows: running on its own every 3 min, no longer held by the visitor gate (owner 2026-10-25 22:10 UTC); ~$0.014/row, cap $8 total / $5 day; scheduler removes itself after drain.
- [x] Both Astra jobs exempt from the visitor-first gate (owner decision); cost caps unchanged.
- [ ] Owner list from Astra's recommendations (waits on the review above).
- [x] Publish requested 2026-10-25 20:21 UTC.

## Database status review (2026-10-27)
- [x] SEO podcast-description jobs could never finish after a final failure and retried every 30 min; fixed, stuck job closed.
- [ ] Person–episode OpenAI batch paused: OpenAI account billing hard limit reached (blocked: owner raises/tops up the OpenAI account limit); 13,920 pairs waiting.
- [ ] 47 shows labelled HU but detected English/other sit in language review (1,276 episodes held, not public) (blocked: owner language decision).
- [ ] Topic catch-up (~26.8k pending, ~8.6k/day) and search re-embed (~133k, ≤900/h) run on their own; expected done ≈ early November.

## Global search & recommendation quality (2026-10-27)
- [x] AI-graded whole-set measurement (`search-quality-eval`): 557 searches (golden + visitor + Google queries) and 288 recommendations, 30% holdout, calibration sample, $1.5 cap.
- [x] Baseline run finished (557 searches: top-1 on target 61.6%, top-1 off topic 17.8%; recommendations 13.2% empty).
- [x] Recommendations: bounded other-show fallback when the normal lookup is empty (empty 13.2% → 0%, top-3 precision +8–9 points incl. holdout).
- [ ] Search: whole-word catalog matches + show pin only on whole-word title match — after-measurement running; keep only if whole set improves with no query-type regression.
- [ ] Next classes: keyword-only matches on broad single words, natural questions matching filler words ("hogyan"), gibberish returning results.
- [x] Weekly measurement (Mon 02:40 UTC, $1.5 cap) + Telegram alert on regression; trend on the admin search test page.
- [ ] Re-measure after the old-vector rebuild finishes (~6 days).

## Intelligent search for sentence-like queries (2026-10-27)
- [x] Names / show titles / short topics keep the existing path (owner condition).
- [x] AI concepts replace the hand-written synonym list for complex searches.
- [x] Meaning-first ranking for complex searches.
- [ ] In-episode passage search: not possible yet (only one summary chunk per episode, no passage index; transcripts private) — needs owner decision on building passage chunks.
- [x] Final AI relevance check of top 24 (public metadata only), cached per query.
- [x] Honest "nothing really matches" result + search-page message (frontend needs publish).
- [x] Full 557-search measurement vs. "After 3": holdout top-1 60.2%→62.7%, off-topic share 26.2%→23.6%; questions top-1 63%→72%; names and show titles unchanged; no regressions flagged.
- [ ] Frontend publish so visitors see the honest "nothing really matches" message (waits on user publish).

## Paid public search cost cap (2026-10-30)
- [x] Daily server-side call cap for the AI parts of search, AI answer and suggestions (over the cap: free lexical search / plain fallback); trusted agent search exempt.

## Evidence-pack person review + central OpenAI budget (2026-11-14)
- [x] Central external AI budget (100 USD grant, 5 USD pilot, legacy cap = old authorization remainder, daily 10, expires 2026-11-30), job triggers, fail-closed; guard self-tests passed.
- [x] Pair work states for all 305,905 HU person–episode pairs (hourly re-check, cron 238); public links untouched.
- [x] Escalation (old 2nd round) new submissions paused; in-flight results ingested.
- [x] Evidence-pack shadow pilot: 673 sampled pairs, 600 sent (luna 600, sol 313), 0.61 USD actual; gate = insufficient_references; pilot stopped itself.
- [ ] Owner labels ≥100 pilot pairs in the admin page (blocked: human references; AI labels are not accepted as truth).
- [ ] If the gate passes: build the reviewed apply path from passed classes to public links and open the bulk lane (not built; needs gate pass).
- [ ] Old 1st-round lane still lists all aliases regardless of status (kept to avoid re-billing in-flight items; fix with next policy version).
- [ ] Same-name review (9,813 pairs / 1,584 people) could be resolved per person instead of per pair (planned).

## Audit fixes A–E (owner 2026-11-14 15:43 UTC; item 2 "search-quality system self-fixes" explicitly skipped)
- [x] A) Measurement: GSC importer totals/paging/backfill + coverage; bot vs all traffic in admin; page/player event quality (dup route, dwell 0, referrer, seek noise); comparison labels.
- [x] B) Person pages: one eligibility rule for list/count/prerender/canonical; batched query; empty-state; regression test.
- [x] C) Playback: playback_error causes; player race/fallback fixes; missing media only from real RSS; embedding refresh by content hash.
- [x] D) Search: exact podcast/person/title regressions (Tölgyfa Podcast), zero-result visitor queries, latency smoke.
- [x] E) Recommendations: homepage/evergreen show+topic diversity, episode-page relevance first.
- [x] Final checklist + person pilot status (job/batch IDs, gate, cost).

## Show-host rules live (owner request 2026-11-14 22:10)
- [x] Version the show-host rule tables/functions/triggers in a migration; strict grants/RLS; revoke mutators from readonly_codex
- [x] Rule metadata: source hash, verified date, owner_confirmed only where the owner stated it, stored_series vs dated scope
- [x] Episode-level contradiction (host absent/replaced) blocks inheritance; undo existing contradicted pairs
- [x] Partizán "Vétó" sub-show pattern word-bounded ("A Vétón túl" excluded); undo those pairs
- [x] Reversible undo for show-host resolutions (audited)
- [x] Status sorter and role-label lane never reopen resolved_show_host pairs
- [x] Live backfill by episode count; daily reconcile; SQL tests (idempotent, Bochkor TV/radio, Ráskó pre-2024, homonym other show, collection channel, manual contradiction, new episode auto, no double count)

## Owner batch 2 + status update (2026-11-14 22:24 / 22:44)
- [x] Episode-credit rules live (Esti mese narrator, Petra mese performer, Meseóra guest/host lines, Igeidő preacher, TT Extra 🗣️ list) + feed-credit correction, audit, undo, tests
- [x] Owner-checked sources stored on 7térítő / Haza és haladás / Káoszkapitány / Meseposta / Vétó / TT Extra rules
- [x] Verify the live show-host engine (rules, resolutions, match/apply, protect triggers, 3 claim guards) is intact and versioned in migrations
- [x] Admin view: show resolved_show_host and resolved_feed_credit_not_episode as closed (not pending), with rule/source

## Other session's live identity work (owner 2026-11-14 23:28: save and integrate)
- [x] Version the live identity merge system, name-variant rules, credit-policy correction and changed lane functions (verbatim, idempotent)
- [x] Follow the owner correction everywhere: no absence closures (rules file, tests, admin copy, notes)
- [x] Admin overview of merges, kept-apart namesakes, name-form rules, repair runs; SQL checks for merge guards

## Duplicate show consolidation, paginated annual archives & 10-show active trial (2026-11-27)
- [x] Reversible canonical/alias mappings for 17 lossless duplicate show groups (22 alias shows, 2,179 episode mappings, zero deletes, Gombapresszó & Saját Tőke kept unmerged)
- [x] Sync both Cloudflare Worker mirrors verbatim from live `podcast_canonical_mappings` (22 active aliases) + exact HTTP 410 Gone for `/podcast/szelsokozep/valtozas-es-batorsag-coming-out-szelsokozep-produkcio` across all UAs
- [x] Paginated annual archives (no 200 cap, 100/page, `/podcast/:slug/epizodok/:year/oldal/:page`, strict 404 on invalid/out-of-range, sitemap indexed archives via scheduled `refresh-sitemap`)
- [x] 10-show active title + latest episode trial with React/prerender/JSON-LD parity and real player CTA (controls & Öt excluded)
- [ ] Web bundle publish and production Cloudflare Worker release (handled by owner)

## Summary, episode image and Heti (2026-12-08; review follow-up 2026-12-09)
- [x] Store summaries without the 280-character cut; one-time restore drain completed and unscheduled itself. 41,940 backups, of which 16,224 recorded generating-job hashes were verified. 180 later successful SEO jobs read back, zero ellipsis endings.
- [x] Review fixes: sentence-initial names, single-digit numbers, short and headline quotations; original-image mode in episode cover and same cover in crawler HTML. 26 targeted tests pass; browser and deployed prerender match; both affected functions deployed.
- [x] Repair-path corrections (2026-12-09): lock order clean text → state → episode in restore/replace/undo/regenerate; failed rows recorded and retried, "done" needs scan exhausted + no unresolved failure; UTF-16-exact legacy cut check (JS/SQL vectors identical); SQL test file ALL_PASS, 16 unit tests pass. Full re-check: 0 of the existing restorations fail the exact check; residual pass over 194 rows: +1 restored, 0 failures.
- [x] Targeted regeneration (2026-12-09, real scheduled generator runs 07:30 and 08:00 UTC): 114 summary-only repair jobs, 110 regenerated (all read back: full text live, title/description/state unchanged, none ends in an ellipsis, total cost about $0.03), 4 refused by the Hungarian-language check. Remaining 83 ellipsis endings: 74 protected (blocked / transcript-based) by design, 4 language-refused, 5 without usable cleaned text. Known side effect: the 4 failed jobs marked their episodes blocked; fixed for future repairs, two rows that did not exist before were removed, two existing rows (503f7adf…, 1214a512…) stay blocked because their previous value was not recorded.
- [ ] Heti: the stored pilot draft is on hold and does not pass the current stricter checker (ordinary sentence-opening word "Egymástól" is treated as a possible name); not re-published. First scheduled article with the stricter checker (Monday 06:30 UTC) not yet observed.
- [ ] Legacy restoration provenance: 25,590 exact-output-only and 126 state-only restorations lack a recorded generating-job source hash; these are NOT hash-verified. Requires source reconciliation or guarded rollback, not a claim that the full provenance requirement is complete.
- [ ] Heti pilot final publication: the previously published pilot currently reads back as draft (2026-12-09). Do not overwrite a subsequent publication decision without checking it.
- [ ] Website publication: original-image mode is verified in preview, not published to the website. Waiting on normal website publication.

## TrendRadar milestone ledger (2026-12-09)
- Live, under verification: first manual run stored 2 real measurements; scheduled 21:02 UTC run was a clean no-op. Latest 22:17 UTC scheduled run is a clean no-op with zero API calls. Still to confirm: three consecutive scheduled runs that store real checkpoints (next due 22:51 UTC → 23:02 run), and the 02:41 UTC cleanup run.
- [x] Owner removed measurement expiry for this non-public test; no historical counts were deleted. Accepted historical tolerances: D1/D3/D7 ±12h, D30 ±2d; live measurements keep the checkpoint..+60 min rule.
- [x] Twenty-video live vidIQ coverage pilot (100 credits, no ledger writes): with the former D1 ±6h rule, 54/80 milestones fillable; D1 20%, D3 85%, D7 70%, D30 95%; one video had no history. Owner later approved D1 ±12h (estimated sample coverage: D1 ~90%, all milestones ~85%).
- [ ] Historical vidIQ import is not built and has only 10 credits left; needs owner credit decision.

## New Hungarian show discovery (2026-12-09)
- [x] Private evidence/review ledger and bounded Podcast Index, approved-studio, YouTube launch-search and announcement lanes; same ingestion and shared quota gates.
- [x] Migrations, deployment, 33 focused regressions and rolled-back SQL access/quota/idempotence/evidence tests; real source calls and first 15 normal-pipeline imports verified.
- [x] Hardened-series production recheck: Viszony has 4 verified full episodes, repeated announcements insert zero leads; incremental Podcast Index dry run returns HTTP 200 with zero writes. 400-feed duplicate lookup EXPLAIN: 734 ms. Independent review findings fixed.
- [ ] Three actual scheduled discovery completions with persistent progress: waits on 00:37 / 06:37 / 12:37 UTC scheduler windows. Status: deployed, under verification.

## Done (2026-12-27)
- [x] Literary-author guard + same-show episode alias fix: migration 0230 applied 2026-12-21; follow-up commits 819cd7e4 / fe17e20e are on main.
- [x] PR #26 deployment (main 340703d0): rehearsed in a rolled-back transaction, applied as 0231 + 0232 (byte-identical to the two supabase/migrations files), deployed clean-text-repair and person-relevance-openai-batch, gates verified disabled, fixture CAS/rollback suite ALL_PASS (rolled back).

## Open (2026-12-27)
- [ ] Owner decision: clean-text-repair/index.ts line 94 has a type-check error (TS2345, `unknown` passed to a regex test); deployed as written, fix belongs in GitHub.
- [ ] Owner decision: legacy_editorial_review_apply_log.job_id has no covering index (performance advisor, info level).

## Release 2 (2026-12-27, main e4caaa40)
- [x] Six migrations applied atomically as 0233 (controls disabled, guard block), five functions deployed; committed staging suites and type-hold fixture passed in a rolled-back run.
- [x] Reader name clash ("kind" ambiguous, also hit the promo reader) fixed by 0234 (main 967af356); read smoke and the blocked lease/cap/verifier/dedup/apply/rollback fixtures passed in a rolled-back run 2026-12-27 10:15 UTC.
- [ ] Promo lane stays off: provider check with the explicit expected organization returned 200 but the reported organization is not an org-* ID and does not match — owner/root to verify the account before any grant.

## Release 3 (2026-12-27, main 9245c739)
- [x] 0235 publisher transcript exact search applied (byte-identical to 20261227113000); flag absent/off; rolled-back rehearsal passed (135/135 known phrases, rights/stale/alias exclusions, anon/auth denied).
- [x] Corrected recommendation migration (main 8434b81d, PR41: three creation-time hnsw settings removed) applied standalone in a fresh session as 0236, byte-identical; live anon check on six fixtures returned 6/3/6/4/1/4 on both routes, no chunk-scored rows, optional lane setting absent.
- [x] search-hybrid deployed from main 8434b81d; exact-search flag and staging ref remain absent until the owner's independent verification.

## Release 4 (2026-12-27, main 763d14f3, PR42)
- [x] 0237 person page canonical display applied (byte-identical to 20261227130500); rolled-back rehearsal passed: Zimon 6→4 ep / 4→2 shows, Soltész 3→3 with role conflict kept, four others unchanged, same access list, no added rows on the 40 largest profiles.
- [x] prerender deployed from main 763d14f3; frontend publish requested.

## Release 5 (2026-12-27, main 91f6c166, PR43)
- [x] First 23 reviewed, source-linked person profiles published (frontend) and prerender deployed (source SHA-256 76856e5d…be47); no SQL or data change. Crawler and visitor checks passed 23/23, non-reviewed page shows no reviewed section.
- [ ] Owner decision: 10 older static tests (pageConsistencyStatic 8, personIdentityRecommendations 2) fail identically before and after this release; fix belongs in GitHub.

## Release 7 (2026-12-27, main ff0abaa5, PR45)
- [x] 0238 award reviewed guest pairs applied (byte-identical to 20261227203000, SHA-256 d5ed5520…b070): six service-only functions, no data applied. Rolled-back rehearsal passed: both dry-runs ready, apply gave three verified guest links, 23 refusal cases, reverse-order undo restored mention/disposition/identity state.
- [ ] Root: canary apply of the two Kun Bálint links after independent preflight. Known from rehearsal: undo recomputes the profile counts (participant/guest 0→1) instead of restoring the cached values; the accepted disposition row is not shielded from a later automated rewrite (the mention row is); two-session lock contention was not exercised.

## Release 9 (2026-12-27, main ecaf33c6, PR47)
- [x] 0239 award reviewed guest hardening applied (byte-identical to 20261227211500, SHA-256 ba336a7b…bcf1): apply/undo no longer refresh profile counts, reviewed dispositions shielded from automated rewrites, seven functions owner + service_role only. No data written. Rolled-back rehearsal passed with 0 failures, including a real second-session lock on the pair.
- [ ] Root: canary apply after independent preflight. Known from rehearsal: an automated DELETE of the reviewed disposition or mention row is not blocked (the guard covers UPDATE only); with the undo switch on, a direct write of the exact audited before-state is accepted outside the undo function; row-lock contention (`busy_retry`) was not exercised with a second session.

## Release 10 (2026-12-27, main cd2e19a4, PR48 + PR49) — BLOCKED, nothing applied or deployed
- [ ] PR49 Csernus identity merge migration (20261227220000, SHA-256 0de79853…a8ab) NOT applied. Real-PG rolled-back rehearsal: dry-run `ready` (scope hash 492287e7… matched, 20+3=23), but the real apply raised `relationship changed beyond rekey: links` in both the repo staging script and as service_role. Cause: canonical episode edf65f0d… has two accepted mention rows tied on verified/score/confidence (`mentioned` vs `subject`); `person_public_episode_links_v1` picks one arbitrarily, and the pick flips when the four source rows move. Needs a fixed migration from root (the scope hash itself depends on that arbitrary pick).
- [ ] PR48 crawler role headings/labels: 25 focused tests and build pass, not deployed (deploy was conditional on PR49 passing); waits on root's go-ahead.

## Release 11 (2026-12-27, main 8b49bb4c, PR48–PR52) — deployed; Csernus canary pending root
- Deployed: prerender edge (submitted source SHA-256 33004ada…1303) + frontend publish (live bundle index-B5rEHcgc.js). Four approved pages verified as crawler and visitor (Friderikusz 2026 archive, Haftár, Stefanov, Koltai/Gaál); PR48 person title/heading copy live; registry 60 entries.
- Applied 0240_award_csernus_identity_merge (byte-identical to 20261227220000, SHA-256 af01916e…194e): declarations only, no identity/link/cache write. Real-PG rollback rehearsal 88/88.
- Open (root decision): Csernus canary. Notes for it: undo changes the old profile's updated_at, so a re-apply after undo is refused (exact_scope_changed) and would need a new scope hash; the tie winner did not flip in this rehearsal, so the flip path was verified by computation only.
- Defect resolved: Release 10 "relationship changed beyond rekey: links" (tie on episode edf65f0d) — apply now passes on the real database.

## Release 14 (2026-12-28, main 92f95443) — PAUSED by owner message, nothing applied or deployed
- [ ] Access-right fix prepared in the repo (commit d3ad766c: durable-language migration no longer names the platform role and limits the service role to read/add/delete on the blocked-identity list). Rolled-back trial with the fix was not run; resume only on the owner's word.

## RSS wave 2 review-only (2026-12-28, main 3732fc59, PR67) — applied + deployed, lane switched off
- [x] 0241_rss_wave2_review_only applied (byte-identical to 20261228100500, SHA-256 2779a228…0a68); person-relevance-openai-batch deployed (submitted source SHA-256 4ede6ad7…9c99). Rolled-back real-DB trial: 0 failures / 59 checks. No controls row, no wave jobs, no ledger rows, no provider call.
- [ ] Root: admin-only checks I could not run (no admin session in this sandbox): `rss_wave2_provider_preflight` (GET /models), `rss_wave2_status`, and the older status actions through the function.
- [x] NULL file/batch transition findings fixed by the tracked 0242 follow-up; real-PG trial confirms both refused without state changes. Show-lane performance still needs bounded groups (prior measurement ~260 ms/show); no controls enabled.

## RSS wave 2 null-safe + scheduler follow-up (main 7a5ba94e, PR68 + PR70)
- [x] 0242_rss_wave2_null_safe_transition applied byte-identical to 20261228104500 (SHA-256 63d4bfc8…a8fcb); original 0241 not reapplied. Only person-relevance-openai-batch deployed (submitted source SHA-256 8a7f6088…45d67); helpers unchanged.
- [x] Local tests 6/6 + scheduler auth 2/2, Deno check clean. Real-PG rollback trial: fails=[], findings_count=0, 81/81 adverse calls denied with identical jobs/items/ledger; 66 other checks passed. Normal chain, conservative unknown-cost settlement, live RSS sources, expiry/cap/CAS guards and original ACL/RLS verified.
- [x] Live: zero controls/jobs/items/wave-ledger/probes; anon/auth no RPC execution, service allowed, RLS on. Five outside requests (anon, wrong token, wrong trigger, anon bearer) returned 403. Legacy 4 ingested, promo 30 ingested. No provider request, settings write, frontend, purge or Release14 deployment.
- [ ] Root: use the existing trusted scheduler credential server-side to call rss_wave2_status and rss_wave2_provider_preflight with exact trigger rss_wave2_scheduler. No valid scheduler caller was available in this sandbox; GET /models and funded-org/model match remain unverified. No credential was read or extracted.
- [x] Independent code review completed clean with zero findings.

## Wave2 Sol "low" contract + first-canary gate (PR72, 2026-12-28)
- [x] 0243_rss_wave2_sol_low_canary applied byte-identical to 20261228202500 (SHA-256 23abe6db…54df); only reserve/transition bodies changed. Only person-relevance-openai-batch deployed (submitted source SHA-256 e8b9d8e8…e571). Rolled-back real-PG rehearsal: 0 failures, 0 findings, 83/83 denied calls with identical state. Lane left OFF; no provider call.
- [ ] Root: scheduler-scoped `rss_wave2_status` and `rss_wave2_error_diagnostics` (no trusted scheduler caller in this sandbox), then decide the 3–5 row canary.

## Top100 SEO rounds 2–4 + verified text article (PR65, 2026-12-28)
- [x] Main f4755286 (PR65 head dbd58b1e). Deployed only `prerender` (submitted source SHA-256 e97e5666…c0f9) and published the frontend (live bundle index-CZNMzaVA.js). 25/25 live source guards, preview and live 27 pages × desktop/mobile, Googlebot before/after compared. No DB, migration, data, other edge, paid call.

## Durable Hungarian-language catalogue guard (PR69, 2026-12-28)
- [x] 0244_durable_show_language_ingest applied byte-identical to 20261227233000 (SHA-256 1eeb7c23…e375) from main ee0842e0. Real-database rollback rehearsal: 0 failed / 61 passed. No data changed or deleted; 20261227215000 and the old purge scripts not applied.
- [ ] Root: the three new read policies call auth.uid() unwrapped (performance advisor warning, measured impact small); automation can re-accept a manually rejected show when its stored evidence carries content proof; the two accepted shows without a feed language look foreign by name (the-real-deal-a-real-madrid-podcast, c-r-e-a-m-the-tdc-podcast).

## PR90 reviewed-text bounded batches (2026-12-29) — SUPERSEDED by owner
- [x] Only local fixture tests ran (69/69, 8/8 broken variants caught); no live rehearsal, install or data change. Stage key removed by root; task closed.

## R33 Gondola text-article clean-up (2026-12-29) — PAUSED by owner after 550 removed
- [x] 550 of 662 text-only articles removed in 11 verified groups; 3 real audio episodes untouched.
- [ ] Remaining 112 set aside by owner: 107 prepared in three groups with private recovery bundles, 5 held because of 7 `person_pair_dispositions` rows outside the documented 23-table scope.

## R34 episode description + Filmbarátok chapters release (2026-12-29, main e93d02ac, PR93 + PR94)
- [x] Deployed only `prerender` (submitted source SHA-256 b3a56b0a…1463) and published the frontend (live bundle index-dtDiV1hK.js). Build OK, 60/60 focused tests, Deno check 72 errors before and after (same set). Live: #511 full 159-char description without name suffix, #341 chapters aligned (22:04 Bosszúállók, 2:09:40 Dűne) for crawler and visitor on desktop and phone; `?t=1324` and `?t=7780` seek confirmed.
- [ ] Not confirmed: a click on a chapter row moving the player (no audio loaded in the headless check; the click handler is unchanged by this release). Pre-existing: 7 `pageConsistencyStatic` and 1 `pipelineRepair20261024` test fail before and after.
