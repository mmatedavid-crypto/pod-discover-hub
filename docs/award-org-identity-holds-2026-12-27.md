# Nine additional persons incorrectly classified as organizations

Zero-credit read-only cross-check: exact normalized-name join between active public organization profile and verified Wikidata person record (canonical ID unchanged). Reviewed all 22 underlying publisher title/RSS references around the exact name: each denotes a person (writer, director, performer, politician, analyst), not a legal organization or party. Independent institutional/source pages corroborate public identities. No model-only negative verdict. No destructive merge, deletion, or change to person records.

| Organization profile | Current erroneous type | Links preserved | Independent role source |
|---|---|---:|---|
| David Lynch | other | 3 | [identity source](https://www.oscars.org/governors-awards/2019/david-lynch) |
| Dobrev Klára | party | 1 | [identity source](https://www.europarl.europa.eu/meps/hu/197579/KLARA_DOBREV/cv) |
| Guy Ritchie | other | 3 | [identity source](https://www.screenuk.org/profile/guy-ritchie/) |
| Gyöngyösi Márton | party | 1 | [identity source](https://www.europarl.europa.eu/meps/hu/198063/MARTON_GYONGYOSI/history/9) |
| James Clear | other | 4 | [identity source](https://jamesclear.com/about) |
| Jászi Oszkár | party | 1 | [identity source](https://www.nekb.gov.hu/nemzeti-sirkert/budapest/farkasreti-temeto/jaszi-oszkar-1881-ig-jakubovits-oszkar) |
| Kéri László | other | 5 | [identity source](https://kontroll.hu/szerzo/keri-laszlo) |
| Toroczkai László | party | 1 | [identity source](https://vtr.valasztas.hu/ogy2026/jelolo-szervezetek/jeloltek/7931647) |
| Valcz Péter | other | 3 | [identity source](https://jokaiszinhaz.hu/hu/tarsulat/valcz-peter--6747.html) |

Three person profile records (Dobrev Klára, Kéri László, Toroczkai László) carry a human identity-review flag even though verified Wikidata exists. The flag is preserved; no person record is modified or resolution inferred from the name match. The organization hold is based on explicit person roles in original publisher content and independent official identity (European Parliament, Kontroll, National Election Office respectively). Four politics-related erroneous organization profiles currently use party type; this corrects taxonomy, not political editorial treatment. The actual party profiles and all episode links remain untouched.

Live read-only preflight: all nine organization fingerprints, complete original episode map/title/RSS fingerprint, link counts and verified person fingerprints matched; all nine public/indexable/browsable, no manual seed/editorial-priority/active hold/release/Astra verdict. 9/9 ready, 22 original links. This is separate from previous Elon Musk (5) and Agatha Christie (9) fixtures in #25; total 11 wrong organization profiles and 36 links if both scopes deployed. No claim these are all visible in a particular ranked result, only current org index/browse eligibility confirmed.

Migration `supabase/migrations/20261227095700_award_org_identity_holds.sql` merely defines narrow service-role functions; no data write on migration. It locks and verifies source/org/person full fingerprints, holds out indexability/hub eligibility via existing quality hold mechanism; the public record stays available for later correct reclassification, all source links preserved. Entire before row and exact after hash stored in existing audit, no fake Astra verdict. Undo only own exact audit run, newer audit/edit/source/person/association changes skip, restores all original fields except current touch timestamp. Uses same advisory lock as prior scope.

**Not deployed or staged.** Isolated clone only: run `scripts/test-award-org-identity-holds-staging.sql` inside rollback transaction to verify 9 holds, 22 map links, unchanged persons, stale later edit skips, exact undo. Then authorized managed migration and explicit run UUID:
```sql
SELECT public.award_org_identity_hold_v2('RUN_UUID',true);
-- after 9 ready and operator approval:
SELECT public.award_org_identity_hold_v2('RUN_UUID',false);
-- undo dry run, then only authorized undo:
SELECT public.award_org_identity_undo_v2('RUN_UUID',true);
```
If actual dry-run fewer than nine, skip stale/protected rather than regenerating fingerprints without source review. No OpenAI calls, uploads, grant, database changes or deployment performed.
