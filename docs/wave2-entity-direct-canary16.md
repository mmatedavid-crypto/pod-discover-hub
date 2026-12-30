# Wave2 exact no-provider entity/topic direct canary 16

Draft only; no managed Lovable agent, no paid API, no DDL or live mutation by the reviewer. This is a one-time exact 16-episode scope based on returned Wave2 `proposed` outputs and current actual production source, not generic automatic acceptance of all proposals.

## Read-only current findings

* 19,599 person additions / 12,225 episodes. 16,361 exact existing public-name matches; 3,182 explicit quoted role markers in the real publisher source; 1,155 pass deployed identity/pair guard; 496 also same-show identity anchor, mostly repeated host names. Only the six exact guest canaries below are proposed now; each has prior accepted same-show evidence including independent reviewed sources, no existing pair/disposition, no active lease, no canonical redirection, no homonym/identity/visibility flag, exactly current source proof, and at most one repeated description in latest 400 episodes. Do not assume unknown persons, a surname or nickname, a listed topic/production credit, or a repeated host footer is a participant.
* 3,390 organization additions / 2,937 episodes. 988 exact known public/indexable non-held unique existing identities without a canonical mapping; 13 title-bounded name + literal evidence; nine source-authoritative identities. Four unambiguous examples selected. Do not turn publishers/sponsors/product names into an organization merely because they occur; don't create or merge entities in this lane. 
* 10,972 topic additions / 9,282 episodes. 696 title-boundary + literal evidence + source-current and absence/identity checks in 658 episodes, 611 labels. Semantic review needed (full title and incidental context aren't good tags). 222 exact public taxonomy alias matches. The 18 obvious title matches already have existing canonical topic map, so avoid duplicate taxonomy. Four canonical titles with map and two obvious raw subject tags chosen. Raw tags do not create canonical landing pages.
* All 16 exact current read-only preflight rows: proposal job ingested, original result SHA and fingerprint, raw and cleaned source proof, current full protected-row digest, unchanged current candidate arrays/text, direct literal evidence, no article candidate, existing public card, entity version 5. No wider person/organization/topic edit is authorized. Actual roles/name checks for the six guests individually passed.

## Manifest

| Lane | Episode UUID | Verified addition | Existing entity/topic UUID |
|---|---|---|---|
| topic | 0dcab397-fe05-41d7-8e71-4edffbbc6595 | európai unió | 65561128-bca0-4085-a87a-5ca98eb23baf |
| topic | 0f45b8d2-5a27-4b9d-ae0f-da13faa38df8 | betegjogok | raw subject only |
| topic | 0fa0b375-5a59-48c0-90f6-83bf0774168a | ivartalanítás | raw subject only |
| organization | 11cb4611-d2ac-4c31-933b-4988c835263d | Pázmány Péter Katolikus Egyetem | 9391f390-c8c2-4cb6-9f5b-6bbf7e0e3d6e |
| topic | 18d1a2a5-1e58-4642-8b49-587d55ac6794 | meditáció | a622dbbe-53da-4c67-968f-868af1206722 |
| person | 21262cb5-409f-40b3-8d0e-2f5c0ef1dcca | Fodor Gabriella | 24ffe5b9-9cb8-4431-972d-48e92ec3a7f7 |
| organization | 61429e9f-2bbe-4916-b08b-c96537bf5bae | Real Madrid | 4a77df5c-d798-449a-9889-95543c65199f |
| organization | 7056a57d-d4b8-48e5-a13e-722ade758ddd | Semmelweis Egyetem | 40e49d78-ad91-4682-8092-dde57eda9eee |
| topic | 8cbfe9a9-5902-4a2b-9376-818951b8b07b | magyar kultúra | bc202730-69c6-42a5-91bb-9034d59dbdc5 |
| person | 8fd5b4b1-c3d3-475b-a931-fca2aa939eae | Baranyi Tamás | ab7ada90-857d-4b6f-a428-48f9d8857399 |
| person | a74c1d48-bedd-400e-af72-e8d2369c4e09 | Szepesi Bertold | 5eb5dff2-a4b5-452d-ae93-12dfc92475bd |
| person | af392c83-2ea2-46b3-b088-93956f98d8c2 | Mayer Zoltán | d08d82bf-14eb-4b77-ab9b-db1c3da22868 |
| topic | ba702278-6fa7-417b-9bab-fc0fdeebce28 | mesterséges intelligencia | aedbcb0d-7219-4c94-9dc2-75324fc25d40 |
| organization | c69ffef5-95a3-4bab-a064-ed129282f3e8 | Google | 7edf1071-ec88-472c-b71a-c39583f6a38f |
| person | d1a4f3a7-552f-4d34-9717-62c46857c081 | Borsódi Hajnalka | 0fdda382-789f-4dc4-aeea-00540181b6cf |
| person | e4aea023-6054-496c-91c1-7a5058562e25 | Simics Judit | f7150cac-69fd-4311-95c2-6d43e341a32e |

Exact source, field, fingerprint, SHA, clean hash, protected hash and relevant prior data in the SQL manifest. No source modification or new person/org/taxonomy row. 

## How to run

Use only reviewed head; start with SELECT-only `scripts/preflight-wave2-entity-direct-canary16.sql`, then the exact `scripts/rehearse-wave2-entity-direct-canary16.sql` with default rollback-only mode. The one atomic DO block deliberately ends in exception:
```
WAVE2_ENTITY_CANARY16_REHEARSAL_PASSED_ROLLBACK_REQUIRED person=6 org=4 topic=6 public_proofs=16 audit_rows=16
```
An unrelated exception is failure. Independently recheck all 16 current rows, no new person links/org map/tags or audit row, preserved original article/source/summary/SEO and old relationships. Existing PostgreSQL identity routine is deployed actual, not a new service. Rehearsal not yet run on live managed DB by reviewer.

Only after successful exact rollback rehearsal and independent readback, with owner approval for this reviewed direct scope: create the apply copy by changing only `run_mode` from `rollback_rehearsal` to `apply` and `approval_ref` from `rollback_only` to the concrete approved reference. One transaction, all 16 or nothing. The private RLS-protected existing `app_settings` key `rss_wave2_reviewed_entity_direct_canary16_v1_audit` stores exact before/after selected fields, source identity/result, canonical role audit IDs and inserted mapping IDs. Snapshot fields outside the target remain untouched. Replay blocked. Existing text changes pass only when each changed field matches exact previously applied same source/result/clean hash before→after in `wave2_audit_private.field_canary_log`, `title_bulk_log`, or `app_settings` direct-text audit key with `state=applied_atomic`. Unrelated or chained unknown state is held; no almost-equal bypass. We intentionally preserve the existing derivation state, no inflated "fully current" claim, no auto AI job enqueue.

For exact reversible undo (after a committed apply), `scripts/rollback-wave2-entity-direct-canary16.sql` requires explicit rollback ref, same source/current proposal, exact applied fields/current relation, exact prior adjacent map hashes. Calls existing person undo only for the recorded audit ID; removes only new org map and added arrays via exact CAS, restores prior topics, does not overwrite later independently changed SEO/summary or derivation. Changed later entity state requires new review. No wholesale cleanup. 

## Public use of the results

- **Persons:** `apply_person_role_label_v1` checks current `person_role_label_block_v1`, identity anchor, literal source quote/hash, same-name forms, repeated footer, pair lock, active lease; adds `person_episode_mentions` role guest/participant with accepted canonical source and `person_pair_lane_audit`. `person_public_episode_links_v1` has page_role=participant, mention_type=guest, verified=true. Verified by `get_person_page_episodes_v1`, `get_episode_person_links_v1` and `verified_episode_person_ids_v1`; the latter drives related-episode recommendation overlap (20261227123000 migration). `search-hybrid.resolveAnchorEpisodeRows` reads the canonical person mention. No unsafe append to flat people names and no biography alteration. Existing cron `person-episode-counts-refresh` at :23 calls `refresh_person_episode_counts_v1`; verify actual affected counts after it, don't globally recompute activation solely for this canary.
- **Organizations:** append typed JSON entry with exact publisher evidence in `episodes.organizations` and matching `entity_extraction_evidence.organizations` preserving all prior fields; the legacy `companies` array is explicitly all organization names per current entity-backfill implementation, so append canonical existing name. The `episode_organization_map` explicit 'mentioned' source (not fabricated primary) adds correct entity page and hybrid search anchor. Existing organizations-backfill ignoreDuplicates preserves this map on current sources; scheduled `recompute_org_gated_counts` reads the public accepted rows and refreshes counts. Existing entity-backfill runner selects entity version <5; canary all version5, no new job sent. If future source edits rerun full entity extraction, legitimate derived edits may supersede this evidence; check later, do not globally weaken source guards.
- **Topics:** exact raw tags append to `episodes.topics`; `episode_cards_sync_trg` and `trg_episodes_search_text` / `trg_episodes_search_refresh` synchronously project tags and lexical FTS. Recommendations read topic overlap arrays; no provider re-embedding or semantic quality promise. Four canonical map rows already existed and remain unchanged, two raw labels improve lexical cards/recommendations but do not make new SEO pages. `topic_episodes` reads current canonical reviews/map/slug map; canonical mapping additions require separately verified topic relevance, not arbitrary alias. Never use `apply_episode_topics_v1` to add a single label (it replaces all extracted topic rows).
- Actual repo `supabase/functions/entity-backfill-runner/index.ts` calls `apply_episode_entities_v1`; that routine deletes all machine-built episode_organization_map and replaces input fields/evidence, so DO NOT invoke it with a partial Wave2 correction. Existing person and topic schedules may work independently; no call to them in this canary.

After committed apply, independently read six verified public guest links, exact four org mappings/public cards/search tsv, six card/topics/search tsv, unchanged old topic/other map hashes, audit sixteen, and public page routes. Match canonical page via the read-only query, check counts after normal cron. Cached search ranking/semantic reranking may lag; avoid invoking paid hybrid search, no cache-wide flush. Existing query cache understanding/semantic and rerank entries may not immediately incorporate changed relationships; entity anchor lookups live. Future audit cohort can be chunked by 25-50 explicit reviewed manifest IDs, field-specific current source/clean and results CAS, all-or-nothing small transaction; count already applied and stale separately, never force held results. No new external provider needed.

## Test results

Local PGlite in-memory exact SQL fixture with synthetic source hashes and stubbed existing deployed role RPC (not reimplementation claim): positive rollback exception, all sixteen source/episode/card/relationship data restored; unproven prior text drift denied; exact same-proposal earlier audit permits rollback while preserving text; existing manually rejected person pair denied; fixture apply 6 guest/4 org/6 topic; explicit undo restores all source fields/cards and canonical maps. Real deployed RPC source and public view inspected separately; current actual read-only preflight 16/16. Test with `PGLITE_MODULE=... node scripts/test-wave2-entity-direct-canary16.mjs`. No managed test or live write by reviewer.
