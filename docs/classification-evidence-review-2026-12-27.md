# December 27 classification evidence review (HU)

Scope: repair suspect historical person/organization/topic links without declaring every missing entity a bug. This branch is **read-only review tooling**, plus a prospective topic-candidate source fix. No production writes, model requests, grant changes, or Lovable invocations were made. GitHub commit is not deployment.

## Verified database measurements, December 27 2026 UTC

| Population | Count | Interpretation |
|---|---:|---|
| Person primary needs_review | 109,379 | Repeating the same insufficient evidence is not a correction |
| Person second pass needs_review | 6,056 | Already tried; do not blindly repay |
| No validation / pending person rows | 69,930 | Not necessarily eligible; pair dispositions differ |
| Person batch candidate pool (rows / public person) | 34,681 / 24,305 | Pool may be stale; first-round pending disposition only 312 |
| Person pair dispositions insufficient_evidence / source_needed | 102,772 / 3,740 | Source research or abstain, not absence-based rejection |
| Person pair dispositions evidence_pending / human_identity_review | 22,605 / 7,705 | Distinct lanes; don't conflate with 34k pool |
| Public accepted AI person links with source=ai_summary | 2,835 pairs / 2,019 episodes | Narrow, measurable suspect cohort, not demonstrated wrong |
| After protecting manual/ambiguous/human identity rows | **1,779 pairs / 1,403 episodes** | 1,056 protected; all review-only |
| Existing person accepted AI public links with profile risk | 13,650 | Broader diagnostic; person_link_trusted_v1 already blocks many, not 13,650 verified visitor-facing bugs |
| Topic maps title_match / ai_topic | 175,868 / 118,329 | Source provenance varies; not count of mistakes |
| Topic reviews accepted / rejected / needs_review | 1,892 / 741 / 5,069 | Legacy review uses AI summary preferentially; don't reuse as ground truth |
| Rejected topic reviews still in episode_topic_map | 46 | Verified current topic_episodes RPC excludes rejected reviews; no blind deletion |
| Health hub links where raw label is gyógyulás | 145 | 70 title_match; 12 raw title/RSS spiritual context marker, not automatically irrelevant |
| Post-2024 episodes tagged választások 2024 without literal 2024 in RSS/title | 1 | Known 444 case; raw array needs exact old-state CAS, protected from automatic apply |
| Public/browsable org hold verdict 'hold' | 0 | Existing hold RPC has no ready candidates |
| Current org verdict awaiting second opinion | 7 | 29 protected, 49 second opinion real, 1 internal, 1 other; retain until evidence |
| Current org verdict not reviewed | 1,378 | Public/indexable or browsable, not necessarily incorrect |

The person pool, mentions and dispositions are different populations and must not be added. Live controls: person_relevance_openai_batch and topic judge disabled; person old second review was owner-paused after 87% uncertainty. Topic extractor uses a distinct Gemini/Lovable path; this PR does not turn it on or off.

The canary query in `scripts/classification-review-select.sql` returned 10 source-relevant person episodes (13 links, 4 protected) and 10 topic episodes (10 links, 0 protected). It is bounded to 200 episodes; change cursor from final episode_id; do not rerun huge raw-text joins. No source text leaves the private managed read in this preflight. Existing `episodes` duplicate key or heading text does not prove a role. There is no 160k prevalence estimate.

## Source and public-route defects

* Zarándok podcast Mijo Barada episode: the actual mapped topic is `egeszseg:title_match`, raw labels include `gyógyulás` and `hit`. Kiadói source https://zarandok.ma/a-mi-harcunk-nem-test-es-ver-ellen-van-mijo-barada-a-zarandok-podcastben/ distinguishes the host Harasztovics Arnold from guest Mijo Barada and discusses spiritual healing. Spiritual and clinical topics can coexist; don't remove the global gyógyulás alias or all medical labels. Review the 145 specific connections.
* 444 2026 episode https://444.hu/2026/12/21/kartyavarkent-omlott-ossze-a-rendszer-amit-mozdithatatlannak-hittunk has actual raw topic tag választások 2024; no literal 2024 in stored RSS/title. The topic map itself is magyar-politika. Review raw tag separately; changing only topic map cannot fix the raw array chip.
* Existing topic-candidates-runner chose `ai_summary || description`, source_hash included only first 500 characters, and negative-hint/no-positive could immediately create a rejected review. A hallucinated description could thus be recycled as topic proof. Prospective fix in this PR chooses publisher title/RSS, full versioned hash, and negative hints **only nominate review**, not hard rejection. Derived search_text/vector can nominate candidates but never become evidence.
* The old disabled topic-judge-runner separately prefers AI summary as evidence. Do not enable it as a shortcut; the new reviewed packet is the proposed replacement preparation path.

## Bulk review packet and cost envelope

`scripts/legacy-classification-review.mjs` groups up to 8 known candidate links per episode, selects publisher title/raw RSS and only independently verified deterministic_v4 RSS clean state (matched current hash and valid status), excludes protected/expected-old-unknown rows, and enforces bounded text. Existing source relations and names are sent, previous AI claims, old fingerprints, protected/excluded rows, generated summaries/SEO and raw transcripts are not. Exact quoted source + known candidate anchor required, role change requires explicit role words; an item omitted from source cannot be rejected. Every decision is review-only; a second distinct-model judgment sees the same source independently. Disagreement or stale source/old state cannot be applied. Health versus spiritual helper is a triage signal, not public decision.

Prepare both Responses Batch requests offline, reserve both before submission (including failure/reconciliation and validated output caps); `store:false` is not batch file expiry. Use actual current price sheet before reserving; examples assume Batch primary Luna $0.05/$0.25 and independent Terra $0.50/$2.50 per million input/output tokens. With example input (two links) both passes conservative byte-based ceiling $0.006281. Per actual packet calculate from serialized request and 1,600 output max (plus 1,024 token overhead per pass), not extrapolate the example. 1,403 packets at hard 32k source packet byte limit + schema overhead are roughly under $36 before any approved retry; actual budget must use serialized request sum. Neither grant balance nor scope for this wider lane verified. $5 first-861 editorial authorization does not cover this lane. No external API or paid Lovable calls are embedded in the offline CLI.

Actual preparation and apply gates:

1. Select the bounded worklist; save IDs/expected-old snapshots privately (never commit raw content or private snapshots). For exact episode raw title/RSS/current verified clean hash use actual managed connector/RPC; compare old-row hash and candidate identity. Ensure source attached by publisher and verified clean status.
2. Run tests `node scripts/test-legacy-classification-review.mjs` and `node scripts/test-topic-publisher-evidence.mjs` (Node 24; tested here by inline pipe because checkout read-only). Validate independent holdout of explicit publisher labels, legitimate historical/clinical context and identity risk negatives. Do not promote AI response to human golden.
3. No new transport yet. The person-relevance-openai-batch worker has leases/reservation/reconciliation but accepts only pending rows; relationship-policy v2 is currently shadow, not public application. Don't overwrite accepted rows through it. Wire the shared external AI budget ledger with separate scope, exact provenance, 72h file expiry/cleanup and per-run bounded cap; then validate actual OpenAI API's Personal organization and authorized ceiling. 
4. No automatic public application yet. Organization holds only via existing apply_org_quality_holds_v1 (two opinions, protected types, pre-state, release), no direct hide/update. Person evidence corrections need audited CAS against exact previous role/relevance/identity and source hash, reversible through existing validated role/source rule lanes only where matching semantics. Topic extraction uses apply_episode_topics_v1 for complete source-verified new results; never overwrite full arrays from one link verdict; a raw-label correction needs separate expected-old CAS/rollback. No change if exact source is stale or identity uncertain. Repo managed Lovable sync/deployment only, do not use CLI/CI or direct DDL.
5. Report source-resolved candidates, verified actual public corrections (not jobs labeled applied) separately. If no qualifying fix, abstain.

No automatic claims of applied corrections. This is a safe scaled review package and prospective candidate guard, not a production runner.
