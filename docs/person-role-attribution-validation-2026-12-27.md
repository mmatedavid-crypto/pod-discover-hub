# Dec 27 role-label attribution validation (no AI, no writes)

Read-only bounded 100-row mention-id keysets scanned the entire 1,779 accepted, public, unprotected legacy AI-summary person-link cohort defined by #22. Applied the existing production role-label parser to stored publisher title and RSS, original verified page where available, correctly matched Spotify/YouTube metadata from `person_role_label_platform_v1`, and only production-approved global/podcast/episode aliases. Exact production role parser, not a model. 546 had label-like source text (remaining 1,233 did not); no retrieved raw source dump is committed.

| Outcome | Original parser | Proposed parser |
| --- | ---: | ---: |
| Label without matched person | 365 | 372 |
| No parser label | 65 | 65 |
| Explicit role hits | 116 | 109 |
| Hits agree with current role | 109 | 109 |
| Hits disagree with current role | 7 | 0 |

All 109 existing agreement hits retained. The seven apparent corrections were **not** confident defects in live person links: two Pintér András links followed Pitner Gábor's host label; two dietitians followed Kerekes Anna's host label; Dr. Domján Mihály followed Zakar Anita's host label; historical I. Szulejmán appeared in the topic clause rather than the guest list; Dr. Zentai László was introduced as the conversation partner of titular interviewee Sprok Bence, not a proven guest (only show-local AI prior identity anchor; no Wiki match). Correct response is abstention, not negative identity judgment. One common parser false-positive pattern can otherwise convert a legitimate guest to host, or a historical subject to guest.

The patch prevents postpositive host label spillover to later names, cuts relative clauses from the role-list span, and abstains on ambiguous third-person possessive interview-partner labels unless an explicit host label precedes it in the same segment. Genuine list and possessive guest cases and colon-led separate labels are preserved. No new identity or role inference. 25/25 exact test-file assertions run on committed TS source using a Node24 assert harness (Vitest-like assertions), including all old tests and new multi-guest/context fixtures; final actual source replay 546/546 succeeded, no parser discrepancy remained.

**Zero proven positive corrections** in this scoped lane; do not activate the paid review solely to consume credit. The separate organization verification lane has two proven wrong-type profiles and zero-credit guarded corrections. This PR changes future parser attribution only; existing SQL source/identity/rollback checks stay intact. No live DB updates, migrations, deployment, paid calls or Lovable messages.
