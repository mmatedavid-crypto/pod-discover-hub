# Active show trial, wave 2

140 matched pairs, fixed in `supabase/functions/_shared/podcast-active-trial.ts` (first column variant, second unchanged control). Wave 1's 10+7 shows are kept separate. Candidate eligibility: active canonical accepted Hungarian feeds, latest released non-placeholder episode since 2026-11-28, observed landing or available search impression. Duplicate/ambiguous shows excluded. Pairing prioritized landing counts, available search impressions, Google referrals, recent publication count and category; selected from candidate set for activity; pair allocation balanced on prelaunch baseline only.

Selection window (UTC landing): 2026-11-28 through 2026-12-24 inclusive (27 days); GSC available query+page rows: 2026-11-28 through 2026-12-23 (26 days). These are selection statistics, not the final matched-length outcome baseline.

| Metric | Variant | Control |
|---|---:|---:|
| First nonbot tab session landing | 244 | 244 |
| Google-referrer landings | 33 | 34 |
| Available query+page impressions | 377 | 375 |
| Available query+page clicks | 1 | 1 |
| Recent episodes | 938 | 1168 |

Follow-up: 42 full UTC days after verified complete production publication, vs 42 full UTC days before publication excluding the deployment day; use matched final available periods for Search Console (do not report query+page rows as page totals). Report absolute numbers and change relative to matched control, first-session landing counts, play_start attempts and session-level any play_25/50/75/complete, with same show and same session and event after landing; play_playing only after publication. Track rank, active feed and release changes, holidays, GSC data completeness and uncertainty. Do not alter assignments or expand prior to evaluation. No AI generation or budget changes.
