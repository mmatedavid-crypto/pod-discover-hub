// Measured Google landing-page trials. This is presentation metadata,
// not an episode/database repair: existing AI summary, roles and schema are untouched.
// Scoped navigation is validated against current catalogue records separately. Disable automatically on any source or SEO change, expiry,
// non-HU/inactive/placeholder, or unavailable crypto. No model/API calls.
export type EpisodeIntentTrial = Readonly<{
  id: string;
  podcastSlug: string;
  slug: string;
  sourceTitle: string;
  sourceUrl: string;
  descriptionSha256: string;
  // New reviewed entries pin the original release timestamp and summary origin.
  // The actual copy uses publisher title/RSS description only, never AI/transcript text.
  sourcePublishedAt?: string;
  expectedSummarySource?: "description" | "transcript" | null;
  oldSeoTitle: string;
  oldSeoDescription: string;
  title: string;
  description: string;
}>;

// Review Search Console performance before extending; no permanent hardcoded
// override. A subsequent verified batch/manual SEO change wins immediately.
export const EPISODE_INTENT_TRIAL_END = "2027-01-31T23:59:59Z";
export const EPISODE_INTENT_TRIALS: readonly EpisodeIntentTrial[] = [
  {
    id: "0d388f97-9906-4bee-ad8e-4056de4ce40a",
    podcastSlug: "infostart-hu-osszes-hir",
    slug: "a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania-tartania",
    sourceTitle: "A fő hadúr átadta fiának a parancsnokságot, Európának van mitől tartania",
    sourceUrl: "https://infostart.hu/kulfold/2026/12/25/a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania",
    descriptionSha256: "aabef21ba1a31d352c1cc6dc70a6ef613e5dec8efd8ff8d42ca97031142d0cae",
    oldSeoTitle: "Hatalomátadás Líbiában: mi várható a Haftár-dinasztiától? - Infostart",
    oldSeoDescription: "🎧▶️ Hallgasd ingyen: Halifa Haftár átadta a Líbiai Nemzeti Hadsereg főparancsnokságát fiának. A hatalomátadás következményeit és a líbiai instabilitást…",
    title: "Halifa Haftár és Szaddám Haftár: líbiai parancsnokváltás",
    description: "Halifa Haftár fiának, Szaddám Haftárnak adta át a Líbiai Nemzeti Hadsereg főparancsnokságát. Az Infostart híre az utódlásról és Líbia megosztottságáról.",
  },
  {
    id: "3db28165-1df3-49ae-a992-c5f97536481a",
    podcastSlug: "a-legjobbakkal-kossetek-baratsagot",
    slug: "a-tudomany-vezetett-a-spiritualitas-fele-beszelgetes-stefanov-antoniaval-a6934474",
    sourceTitle: "A tudomány vezetett a spiritualitás felé – beszélgetés Stefanov Antóniával",
    sourceUrl: "https://podcasters.spotify.com/pod/show/buddhafm6/episodes/A-tudomny-vezetett-a-spiritualits-fel--beszlgets-Stefanov-Antnival-e3o662u",
    descriptionSha256: "dce54a640274c029fcd2190a9d0d9db6cc683a68cbb578031c093be400682526",
    oldSeoTitle: "Stefanov Antónia neurobiológus: tudomány és spiritualitás",
    oldSeoDescription: "🎧▶️ Hallgasd ingyen: A Berkeley-n kutató neurobiológus az agykutatástól a spiritualitásig és az Ótestamentumig vezető útjáról mesél. Hallgasd meg a…",
    title: "Stefanov Antónia neurobiológus: útja a spiritualitáshoz",
    description: "Stefanov Antónia neurobiológus az agy és a retina kutatásáról, valamint saját spirituális érdeklődésének kialakulásáról beszélget Bende Zsuzsannával.",
  },
  {
    id: "423f173d-8c2b-4c9d-bd07-e98d6e4c7f61",
    podcastSlug: "best-sztarbeszelgetesek-best-magazin",
    slug: "koltai-robert-es-parja-gaal-ildiko-eletuk-legnehezebb-even-vannak-tul-2929bff3",
    sourceTitle: "Koltai Róbert és párja, Gaál Ildikó: Életük legnehezebb évén vannak túl",
    sourceUrl: "https://best-sztarbeszelgetesek-bestmagazin.simplecast.com/episodes/koltai-robert-es-parja-gaal-ildiko-eletuk-legnehezebb-even-vannak-tul-F_miUf7o",
    descriptionSha256: "87113bf7fe2e258d582b24d92bb0a11af443add460b0986ecdad9978bd60b033",
    oldSeoTitle: "Koltai Róbert és párja, Gaál Ildikó | Best podcast",
    oldSeoDescription: "🎧▶️ Hallgasd ingyen: Koltai Róbert és Gaál Ildikó egy évtizedes együttélésről és életük legnehezebb évéről beszélnek a Best podcastjában. Ismerd meg a…",
    title: "Koltai Róbert párja, Gaál Ildikó – közös interjú | Best",
    description: "A Best közös interjúja Koltai Róbert és párja, Gaál Ildikó kapcsolatáról, közös munkájukról és családi életükről, tíz év együttélés után.",
  },
  {
    "id": "41af619d-af5e-4552-a284-8246356d8f90",
    "podcastSlug": "mahlzeit-podcast",
    "slug": "ennyit-keres-egy-19-eves-magyar-rapper-hazetomika-80f65d14",
    "sourceTitle": "Ennyit keres egy 19 éves magyar rapper (hazetomika)",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/kristof-lemke/episodes/Ennyit-keres-egy-19-ves-magyar-rapper-hazetomika-e3mpmdd",
    "descriptionSha256": "1393e2e5238737720b6966a232edc8848fa373aa7a544d253cf8c5ad87ab223c",
    "sourcePublishedAt": "2026-07-31T10:57:08.000Z",
    "expectedSummarySource": "transcript",
    "oldSeoTitle": "Hazetomika hány éves? A 19 éves rapper a Mahlzeit adásában",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Hány éves hazetomika? A 19 éves dunaújvárosi trap előadó a fellépési díjáról, pénzfüggőségről és amerikai terveiről beszél a…",
    "title": "Hazetomika hány éves? A 2026. júliusi Mahlzeit-interjú",
    "description": "A dunaújvárosi rapper 19 éves volt a 2026. július 31-i adásban. Fellépéseiről, a magyar trapről és amerikai terveiről beszélgettek."
  },
  {
    "id": "37568054-6af9-4740-ad12-960d93863d61",
    "podcastSlug": "partizan",
    "slug": "csunyan-hangzik-de-arucikkek-vagyunk-akikbol-penzt-akarnak-csinalni-interju-scha-d74db1f1",
    "sourceTitle": "“Csúnyán hangzik, de árucikkek vagyunk, akikből pénzt akarnak csinálni\" | Interjú Schäfer Andrással",
    "sourceUrl": "https://rss.com/podcasts/partizan-podcast/3362186",
    "descriptionSha256": "b60d8d439ebdbff3f4cdf869b7a158d161116d1f3efe1cfa0cedebc6e7be77d1",
    "sourcePublishedAt": "2026-11-28T07:00:00.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Schäfer András-interjú a Partizánban | Podiverzum",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Schäfer András berlini életútinterjúja a Partizánban: felvidéki és olasz időszak, Union Berlin és a profi futball háttere. Hallgasd meg…",
    "title": "Schäfer András: Union Berlin, DAC, Olaszország | Partizán",
    "description": "A Partizán berlini életútinterjúja Schäfer Andrással olaszországi és DAC-os éveiről, az Union Berlinről, a profi futballról és a politikáról."
  },
  {
    "id": "d19349c3-04b2-42e9-a347-5aeb874ad098",
    "podcastSlug": "smonca",
    "slug": "redei-eva-5c551747",
    "sourceTitle": "Rédei Éva",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/mazsike/episodes/Rdei-va-e3k6nd5",
    "descriptionSha256": "da6156d1c1bcfa17613a86e4ace36e5c21dc74e1eef51c5e69615b8943ea17b1",
    "sourcePublishedAt": "2026-06-01T18:25:18.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Rédei Éva interjú: Láng Téka és Pozsonyi Piknik | Smonca",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: A Láng Téka vezetője mesél a könyvesbolt jövőjéről, a Pozsonyi Piknikről, utódlásról és liberalizmusról. Hallgasd meg a beszélgetést!",
    "title": "Rédei Éva, a Láng Téka alapítója – Smonca interjú",
    "description": "Rédei Éva Dohi Gabriellával beszélget a könyvesboltról, a Pozsonyi Piknikről, a könyvszakma utódlásáról és a zsidó kulturális életről."
  },
  {
    "id": "a1783d18-749d-42cb-a56f-d20e8ccd2127",
    "podcastSlug": "kontroll-eljott-az-ideje",
    "slug": "hallerne-nagy-aniko-magyar-peter-nem-onceluan-hangos-hanem-fel-akar-valamit-hang-c0331437",
    "sourceTitle": "Hallerné Nagy Anikó: „Magyar Péter nem öncélúan hangos, hanem fel akar valamit hangosítani”",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/kontrollhu/episodes/Hallern-Nagy-Anik-Magyar-Pter-nem-nclan-hangos--hanem-fel-akar-valamit-hangostani-e3slsvo",
    "descriptionSha256": "22fd73377ff25b4a60281a965a6311ff25a352441904f51b60f820135f5edc5e",
    "sourcePublishedAt": "2026-11-19T10:05:28.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Buda Barbara: Kontroll – Vendég: Hallerné Nagy Anikó",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: A Kontrollban Hallerné Nagy Anikó és Buda Barbara a parlamenti ülésvezetésről, a Tisza Szigetekről és Magyar Péterről beszélget.…",
    "title": "Buda Barbara interjúja Hallerné Nagy Anikóval | Kontroll",
    "description": "Buda Barbara a Kontrollban Hallerné Nagy Anikót kérdezi a parlamenti ülésvezetésről, a Házszabályról, Magyar Péterről és a Tisza Szigetekről."
  },
  {
    "id": "296a5442-3e94-4104-a942-44827a612649",
    "podcastSlug": "trader-rock-forex-podcast",
    "slug": "beszelgetes-lassu-henrikkel-a-tozsdeturbo-alapitojaval-29767aa1",
    "sourceTitle": "Beszélgetés Lassu Henrikkel, a Tőzsdeturbó alapítójával",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/trader-rock/episodes/Beszlgets-Lassu-Henrikkel--a-Tzsdeturb-alaptjval-e3nlcdm",
    "descriptionSha256": "6a5324fbaf2598263bfc761fb86f1d69db06e6f7c945fe121242cdd24c1ba95e",
    "sourcePublishedAt": "2026-08-21T08:06:12.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Lassu Henrik: Tőzsdeturbó és kereskedés | Trader Rock",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Lassu Henrik, a Tőzsdeturbó alapítója osztja meg tapasztalatait és tanácsait a tőzsdei kereskedésről és oktatásról. Hallgasd meg a…",
    "title": "Lassu Henrik, a Tőzsdeturbó alapítója | Trader Rock",
    "description": "A Trader Rock Forex Podcast 3. évadának 9. része: beszélgetés Lassu Henrikkel, a Tőzsdeturbó alapítójával. A kiadó adáslinkje és eredeti leírása."
  },
  {
    "id": "ba58200f-edc2-470a-9865-ef33fe2fec57",
    "podcastSlug": "dr-balsai-tamas-es-a-perfect-smile-fogaszat-csapatanak-hivatalos-podcast-csatorn",
    "slug": "mit-valasszunk-egy-etteremben-utazas-kozben-vagy-all-inclusive-ellatasnal-ha-min",
    "sourceTitle": "Mit válasszunk egy étteremben, utazás közben vagy all inclusive ellátásnál, ha mindenki más zabál? // Dr. Balsai (Perfect Smile Podcast) 44. epizód",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/balsaipodcast/episodes/Mit-vlasszunk-egy-tteremben--utazs-kzben-vagy-all-inclusive-elltsnl--ha-mindenki-ms-zabl---Dr--Balsai-Perfect-Smile-Podcast-44--epizd-e2tmein",
    "descriptionSha256": "3f0618a52f780736c8f105bd785f855dd8842f3b16369489b0487293547e59e5",
    "sourcePublishedAt": "2025-01-19T12:18:57.000Z",
    "expectedSummarySource": null,
    "oldSeoTitle": "Dr. Balsai Tamás: Étrend étteremben és utazás alatt",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Hogyan tartsuk az étrendet étteremben és utazáskor? Dr. Balsai Tamás tanácsai a tudatos táplálkozás és az élvezetek egyensúlyához.…",
    "title": "Dr. Balsai Tamás: étrend étteremben és utazáskor",
    "description": "A Perfect Smile Podcast 44. részében Dr. Balsai Tamás az éttermi, utazás alatti és all inclusive étkezésről, valamint a családi vacsorákról beszél."
  },
  {
    "id": "ea395bff-f4b6-4697-b450-1674e35374d9",
    "podcastSlug": "balazsek",
    "slug": "2026-12-18-pentek-balazsek-teljes-adas-59479935",
    "sourceTitle": "2026 12 18 Péntek Balázsék (Teljes adás)",
    "sourceUrl": "https://soundcloud.com/balazsek/2026-12-18-adas",
    "descriptionSha256": "55e2057e107a189b494d1abc11a15cabbd151a95a068562b88ecb444d6bbc40b",
    "sourcePublishedAt": "2026-12-18T09:40:55.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Balázsék - 2026. december 18. (Teljes adás)",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: A Balázsék 2026. december 18-i adásában a műsorvezetők a teraszon tervezett disznóvágás témáját járják körül. Hallgassa meg a teljes…",
    "title": "Balázsék disznóvágása 2026 – december 18., teljes adás",
    "description": "A Rádió 1 Balázsék műsorának 2026. december 18-i teljes adása: a teraszon rendezett év végi disznóvágás."
  },
  {
    "id": "367618cd-ade1-40f5-9a61-806ab5d36d78",
    "podcastSlug": "balazsek",
    "slug": "1-disznovagas",
    "sourceTitle": "1 - Disznóvágás",
    "sourceUrl": "https://soundcloud.com/balazsek/9fb7bab2-9550-4b37-833a-15c7a889bda0",
    "descriptionSha256": "f47b63f0f9b407fa1e9643cb49c5be892954e732b2b46fa3e6391082b222e597",
    "sourcePublishedAt": "2025-12-19T09:38:19.000Z",
    "expectedSummarySource": null,
    "oldSeoTitle": "Balázsék: Disznóvágás podcast adás",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Hallgasd meg a Balázsék reggeli műsor Disznóvágás című adását online a Podiverzumon. Indítsd el az epizódot most!",
    "title": "Balázsék disznóvágása 2025 – 1. rész, december 19.",
    "description": "A Balázsék 2025. december 19-i disznóvágós műsorának első része. Ez a 2025-ös felvétel, nem a 2026-os teljes adás."
  },
  {
    "id": "98c3fc83-8da7-47b1-b0d7-b339409844f9",
    "podcastSlug": "balazsek",
    "slug": "2-disznovagas",
    "sourceTitle": "2 - Disznóvágás",
    "sourceUrl": "https://soundcloud.com/balazsek/6b0b2996-437d-45ae-9c3f-ac58e1e7be10",
    "descriptionSha256": "ba7252d780c414cdd5c4eb38110d3c5cef42497a73afc75b01501209ff14361b",
    "sourcePublishedAt": "2025-12-19T09:38:19.000Z",
    "expectedSummarySource": null,
    "oldSeoTitle": "Balázsék: Disznóvágás | Teljes podcast adás",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Hallgasd meg a Balázsék reggeli rádióműsor Disznóvágás című epizódját online a Podiverzumon. Indítsd el a teljes adást!",
    "title": "Balázsék disznóvágása 2025 – 2. rész, december 19.",
    "description": "A Balázsék 2025. december 19-i disznóvágós műsorának második része. Ez a 2025-ös felvétel, nem a 2026-os teljes adás."
  },
  {
    "id": "d04f1d0b-56a7-4c53-80f5-772d6cee64ae",
    "podcastSlug": "kulonos-kronikak",
    "slug": "buga-gomb-mi-van-ha-nem-az-urbol-erkezett-6141da77",
    "sourceTitle": "Buga-gömb: Mi van, ha nem az űrből érkezett?",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/kulonoskronikak/episodes/Buga-gmb-Mi-van--ha-nem-az-rbl-rkezett-e3jol9t",
    "descriptionSha256": "b0ba4f7467727a263e052f0aa6e5f5315019dbe303b8935362a6e440e9a4f797",
    "sourcePublishedAt": "2026-05-22T16:54:30.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Buga-gömb: Mi van, ha nem az űrből érkezett? - Különös Krónikák",
    "oldSeoDescription": "Egy kolumbiai fémgömb rejtélyét vizsgálja a Különös Krónikák. Hidegsugárzás, tömegmanipuláció és kozmológiai anomáliák nyomai.",
    "title": "Buga-gömb: vitatott állítások és feltevések",
    "description": "A Különös Krónikák a kolumbiai Buga-gömb körüli beszámolókat, vitatott vizsgálati állításokat és az eredetéről szóló feltevéseket járja körül."
  },
  {
    "id": "8b505bda-1c65-4995-bf33-96c7e31af94a",
    "podcastSlug": "csak-szabadon-podcast",
    "slug": "fur-aniko-abel-anita-nincs-kamu-csak-szabadon-acf9e9c1",
    "sourceTitle": "FÜR ANIKÓ & ÁBEL ANITA | Nincs kamu | Csak szabadon",
    "sourceUrl": "https://shows.acast.com/csak-szabadon-podcast/episodes/fur-aniko-abel-anita-nincs-kamu-csak-szabadon",
    "descriptionSha256": "9521dd90b800dc0d47162db5dcb3907efc0cacacc95a970ff7b72774f47c053a",
    "sourcePublishedAt": "2026-11-16T17:00:00.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Für Anikó az anyaságról és önelfogadásról | Csak Szabadon podcast",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Für Anikó színésznő mesél az anyaság kihívásairól, az önelfogadásról, a perfekcionizmusról és az idő múlásáról a Nincs kamu podcast…",
    "title": "Für Anikó Ábel Anita vendége – Nincs kamu",
    "description": "Für Anikó az anyaságról, a színházi munka és a család egyensúlyáról, az önelfogadásról és a múló időről beszélget Ábel Anitával."
  },
  {
    "id": "808baa5c-f0c7-47bc-ba5c-58357feb41c7",
    "podcastSlug": "csak-szabadon-podcast",
    "slug": "abel-anita-lovasz-laszlo-nincs-kamu-csak-szabadon-a2937eda",
    "sourceTitle": "Ábel Anita & Lovász László | Nincs kamu | Csak szabadon",
    "sourceUrl": "https://shows.acast.com/csak-szabadon-podcast/episodes/abel-anita-lovasz-laszlo-nincs-kamu-csak-szabadon",
    "descriptionSha256": "a7797e0ab6d01e242c7a9eea9dd6740898f4b8311f3bad5072e3db41d1fe342a",
    "sourcePublishedAt": "2026-11-30T17:00:00.000Z",
    "expectedSummarySource": "description",
    "oldSeoTitle": "Nincs kamu: Ábel Anita és Lovász László | Csak Szabadon",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Ábel Anita és Lovász László barátságról, az ötvenedik életév tanulságairól és a házasságról beszélget. Hallgasd meg az adást a…",
    "title": "Lovász László Ábel Anita vendége – Nincs kamu",
    "description": "Ábel Anita régi barátját, Lovász Lászlót kérdezi a rádiózásról, az ötvenedik életév tanulságairól és Lovász saját hosszú házasságáról."
  },
  {
    "id": "95d55c8b-9b0a-4082-b49c-fa7123e89def",
    "podcastSlug": "best-sztarbeszelgetesek-best-magazin",
    "slug": "a-humornak-nincsen-szine-neme-szarmazasa-interju-valyi-istvannal-es-lakatos-lasz",
    "sourceTitle": "„A humornak nincsen színe, neme, származása” - Interjú Vályi Istvánnal és Lakatos Lászlóval",
    "sourceUrl": "https://best-sztarbeszelgetesek-bestmagazin.simplecast.com/episodes/a-humornak-nincsen-szine-neme-szarmazasa-interju-valyi-istvannal-es-lakatos-laszloval-ZFbImufz",
    "descriptionSha256": "b91888d79045223153849ce48bb7ba66d3ee226b8d8c03ad7a7f111311a93095",
    "sourcePublishedAt": "2026-04-09T03:00:00.000Z",
    "expectedSummarySource": null,
    "oldSeoTitle": "Vályi István származása és a humor | Háttér Story podcast",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Vályi István és Lakatos László a származásról és a humor szerepéről beszélget a Háttér Story podcastban. Hallgasd meg a teljes adást!",
    "title": "Vályi István és Lakatos László – Háttér Story interjú",
    "description": "A Háttér Story podcast közös interjúja Vályi István újságíróval és Lakatos László humoristával a humor szerepéről."
  },
  {
    "id": "e6d18a8a-ad02-4d65-94c3-b3a835d86690",
    "podcastSlug": "aputest-podcast",
    "slug": "aputest-podcast-awards-2025-ezek-2025-legjobb-jatekai",
    "sourceTitle": "APUTEST Podcast Awards 2025 - Ezek 2025 legjobb játékai",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/wearethevr/episodes/APUTEST-Podcast-Awards-2025---Ezek-2025-legjobb-jtkai-e3eneg0",
    "descriptionSha256": "332acc46ee20f0caa6aa72ab907e3402676705c8332484f14509577c45bf838c",
    "sourcePublishedAt": "2025-12-17T19:00:00.000Z",
    "expectedSummarySource": "transcript",
    "oldSeoTitle": "APUTEST Awards 2025: Az év legjobb játékai",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: A közönségszavazatok alapján kiderül, mely címek lettek az év legjobb játékai az Aputest Gaming díjátadóján. Ismerd meg a nyerteseket az…",
    "title": "APUTEST Awards 2025: Az év legjobb játékai",
    "description": "A 2025. december 17-i APUTEST Podcast Awards a 2025-ös játékokról és a közönségszavazás eredményeiről számol be."
  },
  {
    "id": "6675205a-c7d4-445c-bf67-fbf96bbd4da0",
    "podcastSlug": "aputest-podcast",
    "slug": "aputest-podcast-awards-2024",
    "sourceTitle": "APUTEST PODCAST AWARDS 2024",
    "sourceUrl": "https://podcasters.spotify.com/pod/show/wearethevr/episodes/APUTEST-PODCAST-AWARDS-2024-e2sfq6v",
    "descriptionSha256": "3e7f424b041b26ad3a21b3d437f90910b269914a8bee126b6f52d8d78859681b",
    "sourcePublishedAt": "2024-12-18T13:24:27.000Z",
    "expectedSummarySource": null,
    "oldSeoTitle": "APUTEST Awards 2024: Az év játékai és díjazottjai",
    "oldSeoDescription": "🎧▶️ Hallgasd ingyen: Az év legjobb és legrosszabb játékai: díjak a zenétől a grafikáig, meglepetések, csalódások és különdíjak. Ismerd meg a nyerteseket az…",
    "title": "APUTEST Awards 2024: Az év játékai és díjazottjai",
    "description": "Az APUTEST Podcast Awards 2024. december 18-i adása: a 2024-es játékdíjak, zene, grafika, történet, meglepetések és az év játéka."
  },
];

type Episode = {
  id?: unknown; slug?: unknown; title?: unknown; episode_url?: unknown;
  description?: unknown; ai_summary_source?: unknown; is_prefetch_placeholder?: unknown; published_at?: unknown;
  seo_title?: unknown; seo_description?: unknown;
};
type Podcast = { id?: unknown; slug?: unknown; language_decision?: unknown; rss_status?: unknown };

export async function matchesEpisodeIntentTrial(
  episode: Episode,
  podcast: Podcast,
  trial: EpisodeIntentTrial,
  now = Date.now(),
): Promise<boolean> {
  if (!Number.isFinite(now) || now >= Date.parse(EPISODE_INTENT_TRIAL_END) ||
      !episode || !podcast || episode.id !== trial.id ||
      episode.slug !== trial.slug || episode.title !== trial.sourceTitle ||
      episode.episode_url !== trial.sourceUrl || podcast.slug !== trial.podcastSlug ||
      podcast.language_decision !== "accept_hungarian" ||
      podcast.rss_status === "inactive" || podcast.rss_status === "failed" ||
      (episode.is_prefetch_placeholder !== false && episode.is_prefetch_placeholder !== null) ||
      episode.ai_summary_source !== (trial.expectedSummarySource === undefined ? "description" : trial.expectedSummarySource) ||
      (trial.sourcePublishedAt !== undefined && (typeof episode.published_at !== "string" ||
        !Number.isFinite(Date.parse(trial.sourcePublishedAt)) || Date.parse(episode.published_at) !== Date.parse(trial.sourcePublishedAt))) ||
      episode.seo_title !== trial.oldSeoTitle || episode.seo_description !== trial.oldSeoDescription ||
      typeof episode.description !== "string" || !episode.description) return false;
  try {
    const bytes = new TextEncoder().encode(episode.description);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hash = [...digest].map(b => b.toString(16).padStart(2, "0")).join("");
    return hash === trial.descriptionSha256;
  } catch {
    // Older/non-secure browser or unavailable crypto: fall back, never guess.
    return false;
  }
}

export async function formatEpisodeSearchIntentSeo(
  episode: Episode,
  podcast: Podcast,
  now = Date.now(),
): Promise<{title: string; description: string} | null> {
  const trial = EPISODE_INTENT_TRIALS.find(t => t.id === episode?.id);
  if (!trial || !(await matchesEpisodeIntentTrial(episode, podcast, trial, now))) return null;
  return { title: trial.title, description: trial.description };
}

export type EpisodeIntentNavigationLink = Readonly<{ href: string; label: string; external: boolean }>;
const BALAZSEK_FULL_TARGETS = [
  {
    "id": "ba46deb6-12e9-4926-aeb7-911bf29fc9d1",
    "podcastId": "5a551e08-be6e-4f12-a4bb-7390ce726016",
    "slug": "2025-12-19-pentek-balazsek-teljes-adas",
    "title": "2025 12 19 Péntek Balázsék (Teljes adás)",
    "episodeUrl": "https://soundcloud.com/balazsek/2025-12-19-pentek-balazsek-teljes-adas",
    "descriptionSha256": "214e2780357503122e137dca23a03eb6d32395cf1aa0ed5559240db409abd9a5",
    "publishedAt": "2025-12-19T09:59:38.000Z",
    "label": "Balázsék disznóvágása – 2025. december 19., teljes adás"
  },
  {
    "id": "ea395bff-f4b6-4697-b450-1674e35374d9",
    "podcastId": "5a551e08-be6e-4f12-a4bb-7390ce726016",
    "slug": "2026-12-18-pentek-balazsek-teljes-adas-59479935",
    "title": "2026 12 18 Péntek Balázsék (Teljes adás)",
    "episodeUrl": "https://soundcloud.com/balazsek/2026-12-18-adas",
    "descriptionSha256": "55e2057e107a189b494d1abc11a15cabbd151a95a068562b88ecb444d6bbc40b",
    "publishedAt": "2026-12-18T09:40:55.000Z",
    "label": "Balázsék disznóvágása – 2026. december 18., teljes adás"
  }
] as const;
const BALAZSEK_2025_PARTS = new Set(["367618cd-ade1-40f5-9a61-806ab5d36d78","98c3fc83-8da7-47b1-b0d7-b339409844f9"]);
const APUTEST_OLD_AWARDS = new Set(["e6d18a8a-ad02-4d65-94c3-b3a835d86690","6675205a-c7d4-445c-bf67-fbf96bbd4da0"]);

// The two read-only DB operations are the existing public episode and alias lookups.
// No provider, write or arbitrary destination. We only query on four reviewed source pages.
type IntentNavigationDb = Pick<{
  from: (table: string) => any;
  rpc: (name: string, args: Record<string, unknown>) => any;
}, "from" | "rpc">;

export async function resolveEpisodeIntentNavigation(
  episode: Episode,
  podcast: Podcast,
  db: IntentNavigationDb,
  now = Date.now(),
): Promise<EpisodeIntentNavigationLink[]> {
  const id = typeof episode?.id === "string" ? episode.id : "";
  const balazsek = BALAZSEK_2025_PARTS.has(id);
  const aputest = APUTEST_OLD_AWARDS.has(id);
  if (!balazsek && !aputest) return [];
  // Same exact source and current old-field CAS as the metadata. Drift disables
  // both; no navigation from a stale or rejected/aliased source page.
  const trial = EPISODE_INTENT_TRIALS.find(t=>t.id===id);
  if (!trial || !(await matchesEpisodeIntentTrial(episode,podcast,trial,now))) return [];
  if (aputest) {
    return [{ href: "https://apa.aputest.gg/archivum/2026", label: "APUTEST Podcast Awards 2026 – a kiadó hivatalos eredményei", external: true }];
  }
  if (podcast.id !== BALAZSEK_FULL_TARGETS[0].podcastId) return [];
  try {
    const { data, error } = await db.from("episodes")
      .select("id,podcast_id,slug,title,published_at,is_prefetch_placeholder,episode_url,description")
      .eq("podcast_id",podcast.id)
      .in("id",BALAZSEK_FULL_TARGETS.map(t=>t.id));
    if (error || !Array.isArray(data)) return [];
    const links: EpisodeIntentNavigationLink[] = [];
    for (const t of BALAZSEK_FULL_TARGETS) {
      const row = data.find((e:any)=>e.id===t.id);
      if (!row || row.podcast_id !== t.podcastId || row.slug !== t.slug || row.title !== t.title ||
          row.episode_url !== t.episodeUrl || typeof row.published_at !== "string" ||
          Date.parse(row.published_at) !== Date.parse(t.publishedAt) || Date.parse(row.published_at)>now ||
          (row.is_prefetch_placeholder !== false && row.is_prefetch_placeholder !== null) ||
          typeof row.description !== "string") continue;
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(row.description)))]
        .map(b=>b.toString(16).padStart(2,"0")).join("");
      if (hash !== t.descriptionSha256) continue;
      const redirect = await db.rpc("resolve_podcast_redirect_v1",{
        p_podcast_slug: "balazsek",p_episode_slug:t.slug,p_year:null,p_page:null
      });
      if (redirect.error) continue;
      const redirectRow=Array.isArray(redirect.data)?redirect.data[0]:redirect.data;
      if (redirectRow?.redirect_path) continue;
      links.push({href:`/podcast/balazsek/${t.slug}`,label:t.label,external:false});
    }
    return links;
  } catch {
    return [];
  }
}
