# Three Google episode landing-page trials — Dec 27

Approved narrow presentation metadata adjustment for three exact episode IDs.
No database changes, model/API spend, AI summary, entity/person-role, visible
publisher title/body or structured-data claim changes. The Haftár episode
has a prepared promo editorial review; this PR does not touch that job or
its inputs. The existing original SEO fields remain the source of truth
and any change to either immediately disables the overlay.

## GSC baseline and copy (measured parent cohort)

| Episode | Impressions | Clicks | Position | New title |
|---|---:|---:|---:|---|
| Haftár | 12,856 | 33 | 10.01 | Halifa Haftár és Szaddám Haftár: líbiai parancsnokváltás |
| Stefanov Antónia | 592 | 11 | 7.24 | Stefanov Antónia neurobiológus: útja a spiritualitáshoz |
| Koltai/Gaál | 567 | 2 | 8.56 | Koltai Róbert párja, Gaál Ildikó – közös interjú \| Best |

Search intent: two full Haftár names, personal name + professional role /
specific interview topic, and relationship query "Koltai Róbert párja".
No unsupported "felesége" claim. Exact source reference: [Infostart](https://infostart.hu/kulfold/2026/12/25/a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania)
confirms handover of military command, not overall political power;
[Buddha FM](https://www.buddhafm.hu/musorajanlo/a-tudomany-vezetett-a-spiritualitas-fele-beszelgetes-stefanov-antoniaval/)
identifies neurobiological work and personal spiritual interest in Bende
Zsuzsanna's interview; [Best publisher episode](https://best-sztarbeszelgetesek-bestmagazin.simplecast.com/episodes/koltai-robert-es-parja-gaal-ildiko-eletuk-legnehezebb-even-vannak-tul-F_miUf7o?share=true)
identifies the partner, joint work and family life after ten years together.
Descriptions are original source-grounded copy, ≤160 characters; titles ≤60.
No guarantee of CTR lift.

## Guard and deployment

The shared helper is executed by React EpisodeDetail and crawler prerender
only for the three exact UUIDs, exact podcast slug, episode slug, original
title and publisher URL, current description-origin and public HU,
non-placeholder episode. SHA256 computed from exact raw RSS UTF8 bytes
must match the recorded source hash. Both old SEO fields must still match.
Any discrepancy, expiry (Jan 31 2027 UTC), unavailable crypto or later
approved metadata correction => old normal resolver, no overlay. Never
runs against a different episode by name. Rollback is deleting the three
trial rows in code; no data restoration required.

Tests passed: actual three source description bytes supplied by parent
match all three recorded SHA256, overlay yields expected title/descriptions
(56/152, 55/149, 55/137 chars). Public code fixture uses synthetic source,
not republishing entire publisher text. Test command:
node --experimental-strip-types --test scripts/test-episode-search-intent-seo.mjs.
Typecheck of helper passed. Full site deploy/live cache validation remains
operator action: inspect exact canonical HTML title/meta/OG and React
navigation on each of three pages, unchanged H1/body/schema/AI summary,
then no paid calls. Confirm pending Haftár job unchanged. Prerender cache
can persist 24 hours; purge only these canonical pages if authorized.
Monitor GSC 7- and 14-day matched page/query clicks, impressions, CTR,
positions vs baseline. Distinguish changed search demand/news decay from
snippet effects; review before Jan 31.
