# No-credit Wave2 entity cohort 32 and scalable downstream queue

Draft after root confirmed PR96 actually committed 16 rows, not a replay. Existing SQL direct transaction only, no provider call/Lovable agent/DDL. Exact 32 distinct episodes absent from prior committed entity audits: 12 verified guest links, 10 existing verified organization mentions, 10 newly linked existing canonical topics (accepted publisher-source review plus canonical map plus raw tag; not merely flat tags).

Read-only deployed preflight 32/32 all current exact proposal/result/source/context/clean/protected digest/quote/card/version and no prior audit, no conflicting topic map/review/slug map. Guests all exact name and role quote, unique existing public canonical ID, established separately reviewed same-show identity anchor, no existing pair/disposition/active lease, quote repeats 0 except Dombi once. The new explicit guest labels include plural "Vendégek", first-person "Vendégem", and actual guest lists; names merely preceding "vendége" were excluded because those are hosts. Org title need not include company; publisher sentence explicitly names unique existing verified organization and substantively identifies it (actual institutional work or affiliation, not an invented primary relationship); new role remains mentioned. Ten canonical topic candidates have the literal substantive publisher quote, unique public alias, no prior map/review/slug map or negative hint, verified correct relevance. Source hash equals the exact repository `topic-publisher-candidate-v3` JavaScript serialization of full normalized title+description, independently matched SQL hash across all ten; it is not derived from an AI summary. New accepted source review and map give actual topic landing page/search anchors; existing maps and reviews unchanged. No new taxonomy, no direct classification overwrite, no paid embedding.

## Exact manifest
| Lane | Episode UUID | Label |
|---|---|---|
| person | 0595fa48-2037-4b88-af17-6b52bbecc5af | Gombos Kata |
| organization | 098a1f3c-29a5-48ee-8216-9b579f5b8c5c | Magyar Építészeti Múzeum és Műemlékvédelmi Dokumentációs Központ |
| person | 13dbe4bd-2fd4-4131-9a30-413d92b15738 | Csejtei Dezső |
| organization | 19decc10-8ce9-4ccc-a172-28ff79d055b9 | Magyar Kereskedelmi és Iparkamara |
| topic | 1c411110-7ff9-498d-8087-b6e5e3d74d09 | infláció |
| organization | 1e186718-f43d-4c92-a0da-16386e8b3899 | Hadtörténeti Intézet és Múzeum |
| organization | 2297e1ca-83ed-4dc9-aaa0-3eb80691a530 | Gazdasági Versenyhivatal |
| organization | 22fbc7a4-b009-4ab4-9180-45f7357c02d4 | Magyar Lapkiadók Egyesülete |
| topic | 25a7149e-3ca8-4155-984a-44dc550bac07 | önismeret |
| person | 293811e7-03ec-4992-a8ac-ba4f9355be14 | Dombi Tibor |
| person | 2c5f0401-ce20-4e67-ae2c-84b596efe74c | Baranyi Barnabás |
| person | 3c61f8a1-940f-41e2-9070-5cd041310f01 | Dömötör-Mátrai Beáta |
| topic | 3ffbd0a8-29b8-443d-82bb-338380d730f6 | család |
| organization | 526c6560-98d1-4791-b49b-5a259d6c1825 | Budapesti Műszaki és Gazdaságtudományi Egyetem |
| organization | 5945809b-1597-4346-873a-4134e6cee108 | Hintalovon Gyermekjogi Alapítvány |
| topic | 5c8122fe-f1aa-4ec9-8949-960dbab6b0d1 | digitalizáció |
| organization | 797718d6-eeea-4429-9aea-000013ea66fd | Kortárs Építészeti Központ |
| organization | 7c750f51-8987-4088-bc8b-8fade7f6f183 | Nemzeti Népegészségügyi és Gyógyszerészeti Központ |
| topic | 831cdb04-f1df-4c00-829a-268f4f488bd3 | mesterséges intelligencia |
| person | 87817d3b-7e39-4576-8139-b6138c6bfe9a | Görbe Márk |
| topic | 93a3afc3-b4f9-4ead-b8fd-e1754b427599 | külpolitika |
| person | 9ccecd4d-b367-4bff-92fc-3871b8073482 | Sudár Györgyi |
| person | 9f1506db-972e-44b7-bfbd-9495abf34680 | Kamarás István |
| person | a3945463-a394-4d4a-b2da-4483ae4591c7 | Balogh Károly |
| person | a42bbfdb-3ea0-4bd5-a877-5a0f783bc7b3 | Fedeles-Czeferner Dóra |
| topic | a7134ab6-7381-49ee-bdd4-50829cfd907f | magyar gazdaság |
| person | a8b9edd0-ec29-4558-bad1-430b91eec5df | Locker Dávid |
| topic | bdd538ec-485c-41e6-b831-186c672e2599 | család |
| person | bffd63a6-3097-4e00-952f-0217e3e98beb | Hárs Barna |
| topic | c21e50b4-9860-4b1b-9766-e724f6051d64 | gyereknevelés |
| organization | d557b919-fd86-4f4d-b11e-e37187f92a22 | Budapesti Corvinus Egyetem |
| topic | f0bafa45-560e-40fe-bf46-f8b6564f1ec4 | mesterséges intelligencia |

## Run and rollback
`scripts/preflight-wave2-entity-direct-canary32.sql` SELECT only; `scripts/rehearse-wave2-entity-direct-canary32.sql` one atomic DO with default rollback-only deliberate exception `WAVE2_ENTITY_CANARY32_REHEARSAL_PASSED_ROLLBACK_REQUIRED person=12 org=10 topic=10 public_proofs=32 audit_rows=32`. Any other error fails. After independent unchanged before/after readback, owner-authorized apply copy changes ONLY run_mode to apply and approval_ref to exact owner reference. Separate exact CAS rollback script restores selected arrays, only added accepted person pair / org relation / new topic map and source review. Protected original source, manual roles, other maps/reviews, text and derivation untouched. Audit `rss_wave2_reviewed_entity_direct_canary32_v2_audit`, RLS existing private app_settings, stores source/result/clean and exact before/after/insert IDs, blocks replay. Other prior entity audit episode held for separately reviewed chain. Earlier text drift allowed only via exact same proposal/clean/source active audited old→new and preserves existing text. No global counters/rebuild invocation; public canonical readers and card/FTS triggers already in live app. Existing scheduled person/org count refreshes; canonical topic list consumes accepted review/map directly. Ranked topic page may paginate old episodes; relationship is live, not a guarantee of initial visible list position or Google rankings.

Local PGlite exact wrapper fixture passed rollback+all 32 cards/data reverted, unproven prior text drift denied, exact same-proposal earlier text audit permitted, prior manual person rejection denied, prior committed entity audit and known rejected topic pair denied, apply 12+10+10 and undo exact restored fields/cards and map/review counts. Existing person role RPC represented by fixture stub; actual production canonical path and current evidence independently verified. Portable test `scripts/test-wave2-entity-direct-canary32.mjs`. Actual root rehearsal still required, no live mutation by reviewer.

## Measured systematic queue
`scripts/read-wave2-entity-candidate-queue-v2.sql` actual current full SELECT classified returned proposed items. Stable job/custom_id/ordinality + original result/source fingerprint required; no automatic destructive replace/removal or role reinterpretation. 6,490 person proposals already have canonical accepted relation; 126 explicit guest quote/113 episodes awaiting identity anchor review, 5,796 contextual roles, 6,989 unresolved identities. 615 exact known verified organization + literal quote (582 episodes) to context review, 396 contextual, 2,349 unresolved. 103 existing canonical topic map→raw-tag additions, 115 new canonical map source-review candidates, 883 raw title anchor candidate tags (827 episodes), 9,837 held alias/relevance. 149 person/3,528 org/1,316 topic replacements/removals/reclassifications require separate exact review. Already applied episodes held only for explicit field-aware audit chain, not discarded.

`scripts/read-wave2-bulk-org-exact-candidates.sql` narrowed 615 to 243 literal quote+authority and no promo, 219 nonduplicate clean shape/no repeated footer; 211 exact current proposals/205 distinct episodes. `scripts/read-wave2-bulk-raw-topic-exact-candidates.sql` narrowed to 519 shape, 495 exact current proposals/473 distinct episodes. Total 706 strict candidates before final cross-episode dedupe and semantic review. Sample 25 orgs had appropriate explicit mention source; sample 40 topic tags included useful specific search tags, some named work/title phrases/ambiguous personal references held. Raw terms do not automatically create canonical pages. Next fixed batches of 45–100 audited current IDs, not tiny 6-only work; separate stage from provider recovery and text/SEO updates. No new model needed. The bulk scripts compute source fingerprint/current fields independently before each manifest and actual application still repeats CAS/identity/source proof and public readback. No blind publication; retain unqualified results and reasons for followup review or existing authoritative no-action outcome.
