# Podiverzum — live data reuse audit, 2026-12-27

Read-only production SQL observations around 11:05 UTC and code inspection at 7455b5cf. No schema, settings, publication, paid generation or data changes. Counts below are exact table counts, not stale planner estimates. They are dataset coverage, not necessarily fresh/publicly eligible content; cross-dataset rows overlap.

| Dataset | Rows | Distinct episodes | Observed use / constraint |
|---|---:|---:|---|
| episode_embeddings | 164,121 | 164,121 | Hybrid search and related-episode RPCs. Runner enabled; keep incremental hash gate. |
| episode_chunks | 146,411 | 145,825 | All google/gemini-embedding-001 / char_window_v1, zero timestamped rows. Search v13 chunk augmentation currently OFF; chunk embedding runner OFF. SQL recommendation consumers must be checked before saying unused or deleting. |
| episode_transcripts (ok) | 7,496 | 7,483 | Source selection, server-side evidence, gated answer generation; all rss_public_index_only and public_display=false. No text redistribution. |
| episode_transcript_lexical_chunks | 1,009 | 45 | Server-only pilot. Exact-phrase search RPC exists; no production visitor search caller found in edge/frontend code. No blanket rights expansion. |
| episode_chapters | 51,203 | 4,685 | SmartPlayerChapters; actual player benefit. |
| episode_ai_classifications | 149,867 | 149,867 | Search and TopicDetailPage; subject to quality/freshness review. |
| episode_youtube_links confirmed | 19,183 | 19,179 | Source matching, chapters, video metadata; duplicate matches are not extra episodes. |
| episode_spotify_meta | 137,876 | 137,876 | Source matching, source gains, audio source repair; current policy only uses verified matches. |
| episode_answers_public | 114 | 39 | Public answer pilot, UI + prerender, source-backed; do not expose raw private excerpts. |

## Three concrete improvements

1. **Rights-safe exact search first, no new model calls.** The current lexical index target rules (accepted Hungarian, current transcript >=900 chars, index-eligible rights, latest transcript per episode) find 7,417 episodes: 138 publisher-RSS (45 currently indexed), 7,262 YouTube captions (0 indexed), 17 others (0). Source comes from `transcript_source_class_v1(model)`, not the source field (currently null). Only 93 publisher-supplied candidates remain under this rule. Inspect current source provenance and policy; use existing idempotent index RPC in bounded groups only for publisher-RSS entries, initially in rollback rehearsal; never weaken the class/rights gate. The YouTube cohort remains excluded pending explicit provenance/rights policy, as in October pilot. Build a server-side exact-phrase branch integration returning only IDs and safe labels, hydrate through existing public visibility filters, never publish transcript paragraphs or claim timestamp availability. Measure precision against known exact phrase, absent phrase, accent handling, cross-chunk boundaries and name false positives; compare current RSS/clean-text exact mode to proposed safe expansion. No new AI calls or public rollout before passing. 

2. **Do not re-enable large chunk augmentation or regenerate ~146k vectors blindly.** The live `search_engine` is v13, `chunk_aug_enabled=false`, quality guard enabled; `embed_episode_chunks_controls.enabled=false`. Every existing chunk has char_window_v1, no timestamp_start_seconds. This is meaningful partially underused investment, not evidence that the tables are wholly unused. Existing similarity RPCs can depend on chunks. Code explicitly gates search chunk expansion until timestamped quality gates green. Check actual live SQL dependency and freshness before investigating any savings, do not delete, do not re-enable for cosmetic search coverage. For a low-cost prototype, compare existing episode embedding recommendations and keyword exact mode vs chunk expansion on a fixed offline relevance benchmark. Use timestamped publisher chapter data where verified, not invented offsets. Keep default OFF unless incremental relevance lift and latency acceptable.

3. **Expose the real product benefit of approved existing data without inventing features.** 4,685 episodes already have chapter rows. Verify chapter usability on high-traffic episodes, whether chapters open on mobile and seek against correct audio, and provenance/public-display rules. Add measurable chapter discoverability (existing player controls, actual seek analytics) only if verified. Public answers cover 39 episodes, not entire corpus. Use source-backed pilot, not automatic publication of 7,483 transcripts. Prefer improving precision and navigation of existing person/org/topic links while paid editorial review settles; no new model calls for unchanged input.

## Measure actual use

First-party player event aggregates over 28 days, raw event/session counts, no bot filter applied here:
- play_start: 4,445 events / 3,194 distinct tab sessions
- play_25: 1,720 / 1,348
- completed: 723 / 534
- external_open: 135 / 118
- play_seek: 5,462 / 1,109

These are not unique people, external opens are not listening, and separate totals are not a measured funnel. Next measure event sequence with shared tab ID, overlap with no-bot landing sessions, and distinguish chapter seeks from generic scrubbing. Use public search exact phrase precision, speed and human search-to-result opens as acceptance metrics. Existing raw analytics definitions in docs/analytics-measurement.md.

## Code trace

- `supabase/functions/search-hybrid/index.ts`: v13 app settings gate, name query disables chunk augment, speculative chunk RPC only when enabled.
- `src/components/SimilarEpisodes.tsx`, `src/components/smart-player/RelatedEpisodes.tsx`, `SmartPlayerProvider.tsx`: related-episode RPCs.
- `src/components/smart-player/SmartPlayerChapters.tsx`: chapter consumer.
- `src/components/EpisodeAnswers.tsx`, `supabase/functions/prerender/index.ts`: safe public answer view.
- `docs/clean-text-repair-2026-10-21.md`: existing transcript lexical pilot, explicit source-class limits; `scripts/test-spotify-transcript-sql.mjs`: existing rights, phrase and idempotence SQL tests.
- `transcript_lexical_index_targets_v1`, `search_transcript_lexical_v1`, `transcript_source_class_v1`: checked live PostgreSQL function definitions; no public grants changes.

This audit does not claim that dormant data should be monetized, displayed, or regenerated without rights, source evidence, and measured utility. No settings have been changed.
