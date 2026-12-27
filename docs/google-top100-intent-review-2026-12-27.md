# Google top-100 intent improvements — 2026-12-27

Scope: six *actual* page-level Search Console top-100 URLs, final 2026-11-28 through 2026-12-25 (not the incomplete disclosed query-page aggregate). Total **1,301 impressions / 14 clicks** in the window; GSC page ranks and positions below are historical, not promises. No database or ranking-policy edits, no AI calls, no provider usage. The same source-reviewed metadata and visible copy applies to visitor and crawler.

| Page | Rank | Impressions | Clicks | Pos. | New title (brand appended) |
| --- | ---: | ---: | ---: | ---: | --- |
| /podcast/neked-ugatok | 46 | 212 | 1 | 7.32 | Neked Ugatok! – Korom Gábor kutyás podcastje |
| /podcast/vilagszam-inforadio-infostart-hu | 52 | 195 | 0 | 8.33 | Világszám – az InfoRádió utazási magazinja |
| /podcast/podkedd | 66 | 171 | 6 | 4.50 | PODkedd podcast – 2013-ban indult műsor adásai |
| /podcast/marosvasarhely-hit-gyulekezete | 68 | 170 | 1 | 7.65 | Marosvásárhely Hit Gyülekezete – prédikációk |
| /podcast/ot | 86 | 150 | 0 | 9.04 | Öt podcast – politikai vitaműsor és adások |
| /toplista | 21 | 403 | 6 | 7.83 | Magyar podcast toplista – legnépszerűbb műsorok |

Existing show baseline: stable count-only titles (Világszám and Öt observed), or Neked Ugatok's moving latest-episode title with a seasonal special. Existing snippets can use stale summaries or generic AI/CTA copy. This is a source-specific intro with direct publisher link, actual latest indexed episode and published date, and existing archive/search navigation retained. For the older Podkedd and Öt collections, the visible badge is **Korábbi adások**, not “Frissül”; the actual last indexed episodes at the review were 2018-05-08 and 2026-05-27. No claim that publishing ceased elsewhere. Neked's prior active-show trial still has its existing latest episode widget and tracking, but its title/description change, so comparisons spanning this intervention are confounded. No modifications to other pilot or control shows.

Disclosed query evidence: Neked Ugatok podcast (70) / neked ugatok (45); InfoRádió Világszám (93) / Világszám InfoRádió (15); PODkedd (86); Öt podcast (75) / ot podcast (21); Marosvásárhely search “fodor sándor marosvásárhely élő közvetítés” (56). These are partial query rows, not full page counts. The Maros page explicitly distinguishes on-demand recordings from live broadcasts, directs readers to the actual church channel for live content, and shows a Fodor Sándor recording link only when a current public indexed title with his name is present. No claim of live streaming on Podiverzum.

Publisher/primary evidence checked Dec27:
- Neked: https://kutyasuli.hu/korom-gabor/ and publisher channel https://www.youtube.com/channel/UC4RSvxQ4i5n5N-m4jlH_WoQ ; actual source RSS title/description identifies Korom Gábor and dogs/people, actual episode titles include second dog and canine evolution. 
- Világszám: https://infostart.hu/inforadio/vilagszam ; program travel-magazine scope and destinations/hotels/food. The indexed last item's RSS publish date 2026-12-23 is not falsely described as the broadcast date (title refers to Dec26).
- PODkedd: publisher listing https://podcasts.apple.com/hu/podcast/podkedd/id1057673133?l=hu ; actual latest E200 thanks listeners for five years; E193 is titled with VR/3D/Twitch. No current weekly-release claim.
- Marosvásárhely: https://www.youtube.com/channel/UCR21igJWhy3chYS9e7pKw5A and https://podcasts.apple.com/hu/podcast/marosv%C3%A1s%C3%A1rhely-hit-gy%C3%BClekezete/id1675945826?l=hu ; actual RSS titles of Fodor Sándor recordings verified.
- Öt: https://www.atv.hu/musor/ot and dated publisher listing https://podcasts.apple.com/hu/podcast/%C3%B6t-brut%C3%A1lis-vita-a-st%C3%BAdi%C3%B3ban-hont-%C3%A9s-d%C3%A9v%C3%A9nyi/id1778078319?i=1000700265564&l=hu ; panel lineups changed. No static current participant list or freshness claim.

All five are guarded by exact podcast UUID, slug, raw title, displayed title, RSS URL, raw RSS description, accepted Hungarian and active RSS. Any source drift or identity mismatch returns the existing behavior. Existing canonical redirects, episode visibility/alias filters, role/index gates unchanged. The source-reviewed header uses actual currently fetched published episode titles/dates; no arbitrary links.

## Toplista

Previously both React and crawler represented all three sources as official charts, called the list “first absolute,” and promised daily freshness. Actual `chart-fetcher` and `get_trending_podcasts` behavior: Apple official HU chart; Spotify search-result RRF proxy; YouTube tracked channel 7-day view delta proxy (subscriber-count fallback). Rank prioritizes number of represented sources, then RRF sum, then best rank. The source fetch and rankings are unchanged. Both renderers now use the same title, description, intro and methodology; explain Spotify/YouTube proxy and no listener-count claim, actual row count, latest included measurement (max valid row date, Europe/Budapest), same 50-row list cap, preserve source badges and filtering. Dec27 05:00:07 snapshot verified by independent DB read; exact date is dynamic rather than hardcoded.

## Verification & rollout

`node --test scripts/test-reviewed-show-intent.mjs` with existing TypeScript dependency tests all exact fixture identities, source drift, index exclusions, old dates, future/placeholder/path injection, source links, Fodor selection, and actual extracted `buildPodcast` and `buildToplistaHub` entry functions with mocked service DB and shell. React consumer metadata/header wiring and TypeScript transpilation of exact full React/crawler files, strict typecheck of helpers. Before publication verify live Googlebot and customer view, matching title/description, source and genuine episode link, unchanged canonical/noindex/redirect and exactly 50 toplista entries. Check six frozen URLs in the next finalized 28-day page snapshot alongside each disclosed query, not property-average rank or click guarantees. This is a draft PR only.
