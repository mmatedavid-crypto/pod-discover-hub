# No-credit direct Wave2 scalable reviewed bulk 182

Draft only. No managed Lovable agent, external provider call, DDL, production write or deployment by reviewer. This follows exact PR96 and PR97, not overlapping those scopes. It is intentionally **182 distinct episodes**, not another six-item pilot. Small transactions of 43–48 rows rather than one huge transaction/database lock. All 182 selected actual production preflights returned true for current source+context, same provider result SHA/fingerprint, current arrays, full protected row digest, exact source quotation, no article candidate, current entity version, card eligible, and no other committed entity audit. Reviewer screened all 200 initial selected source quote/title/label pairs, held 18 for ambiguous sponsor/product/publisher, vague title/work/format terms. No new person identity, organization identity, taxonomy, classification or paid inference.

## Fixed batches

| Batch | Exact episodes | Action | Audit key suffix |
|---|---:|---|---|
| org-a | 48 | canonical existing organization mentioned relation + typed/legacy array and card/search | bulk_org_a_v3_audit |
| org-b | 47 | same | bulk_org_b_v3_audit |
| topic-a | 44 | source-verified raw topical tag, card/FTS/recommendation input | bulk_topic_a_v3_audit |
| topic-b | 43 | same | bulk_topic_b_v3_audit |

All audit keys prefix `rss_wave2_reviewed_entity_direct_`. No overlap between four batches, or previously reviewed 32/16. Organization relation explicitly "mentioned", not primary, no fabricated identity or inferred role. Existing verified public organizations, literal full name boundary in actual publisher quote, no promo/sponsor/affiliate signal, repeated identical quote at most once. Typed/legacy arrays and authoritative evidence preserved by append only. No new canonical topic map in raw lane; new taxonomy/alias and canonical relation need exact separately reviewed PR97 pattern. Topic raw tags are meaningful exact 1–4-word source title phrases, also directly present in quote; no existing person/org subphrase, no canonical alias, no generic promo/format/name label/no duplicate, not entire title, only current eligible Hungarian source. Each label adds value to lexical card/search/recommendation use, not a claim that new pages or Google rankings immediately improve.

## Reproduce selection and scalable use

PR97 read-only queue measured 615 verified existing org authorities with exact source quote; stricter shape/no promo/no repeated footer/identity/typed array absence and live full input: 211 proposals /205 distinct episodes. Raw title exact quote plus shape guards: 495 proposals/473 distinct episodes. 706 strict candidates before final dedupe and reviewer quality screening. Prior exact accepted links already satisfy 6,490 person proposals, no need to add them again. In this followup `scripts/read-wave2-bulk-org-manifest100.sql` selects highest-visibility 100 distinct candidates ordered by existing canonical org gated count and publication date; `scripts/read-wave2-bulk-topic-manifest100.sql` selects recent 100 distinct exact raw tags, excludes selected org/32 IDs and known person/org name n-grams. Reviewer manually rejected five org and 13 raw tag ambiguous items; actual fixed manifest in each rehearsal script. Additional candidate rows not selected can be similarly screened and batched; after all retained exact eligible cohorts, review contextual/identity unresolved and protected replace/remove lanes separately. Do not consume new provider credit. Existing text/summary/SEO source edits by root may happen in parallel; every new manifest rechecks actual source/result and field-specific prior audit chain.

## Exact operating sequence

For each independently approved batch, run SELECT-only `scripts/preflight-wave2-entity-bulk-<batch>.sql` first. Exact `scripts/rehearse-wave2-entity-bulk-<batch>.sql` defaults to one atomic DO block with deliberate rollback-only exception. The sole success markers:

`WAVE2_ENTITY_BULK_ORG_A_REHEARSAL_PASSED_ROLLBACK_REQUIRED person=0 org=48 topic=0 public_proofs=48 audit_rows=48`

`WAVE2_ENTITY_BULK_ORG_B_REHEARSAL_PASSED_ROLLBACK_REQUIRED person=0 org=47 topic=0 public_proofs=47 audit_rows=47`

`WAVE2_ENTITY_BULK_TOPIC_A_REHEARSAL_PASSED_ROLLBACK_REQUIRED person=0 org=0 topic=44 public_proofs=44 audit_rows=44`

`WAVE2_ENTITY_BULK_TOPIC_B_REHEARSAL_PASSED_ROLLBACK_REQUIRED person=0 org=0 topic=43 public_proofs=43 audit_rows=43`

Any other error fails. Independently read back all original exact rows, cards, canonical maps and confirm absent audit before apply. If rollback and current source CAS verified, owner-authorized apply copy changes ONLY run_mode from rollback_rehearsal to apply and approval_ref from rollback_only to actual owner reference. A single failed guard aborts its entire 43–48-row batch, not all four; review any drift, do not bypass. Existing private app_settings audit stores exact inserted relation IDs, before/after fields and source/result/clean fingerprint. The new map source is `wave2_exact_org_bulk_v3`. No root-global recompute, queue, or paid search request; actual card and FTS triggers verify inside transaction. `episode_organization_map` canonical existing entity relation immediately feeds entity page and live search anchor; scheduled normal org counts refresh later. Raw tags feed card/FTS and live topic overlap recommendation; no new canonical topic relationship. Existing derived state/other person links/topic maps/other org maps/summary/title/SEO untouched. Earlier non-target summary/title/SEO changes require exact same-source/result/clean before→after verified existing active private audit, not arbitrary drift. Existing committed entity audit for an episode blocks replay until separately reviewed exact chain. Exact `scripts/rollback-wave2-entity-bulk-<batch>.sql` guards same source+after fields and relation IDs, undo only intended fields/maps, preserves current unrelated text and derived state. Explicit rollback ref required. 

## Evidence

Four actual SELECT-only preflights 48/48, 47/47, 44/44, 43/43 all true. Portable local PGlite exact SQL fixture for each batch: success deliberate rollback marker, all data/card snapshots restored, unauthorized previous text edit rejected, exact prior text audit allowed without overwrite, existing prior entity audit rejected, explicit fixture apply counts and exact undo restored original data/cards, related topic maps unchanged. No person routine called in these bulk scopes. All four tests passed with the exact committed scripts, synthetic source/result hashes only. Real production rollback unrun by reviewer, root must perform separately. 
 `PGLITE_MODULE=/path/to/pglite/dist/index.js node scripts/test-wave2-entity-bulk182.mjs org-a` (also org-b, topic-a, topic-b).
