// Measured Google landing-page trials. This is presentation metadata,
// not an episode/database repair: existing AI summary, roles, body and schema
// are untouched. Disable automatically on any source or SEO change, expiry,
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
];

type Episode = {
  id?: unknown; slug?: unknown; title?: unknown; episode_url?: unknown;
  description?: unknown; ai_summary_source?: unknown; is_prefetch_placeholder?: unknown; published_at?: unknown;
  seo_title?: unknown; seo_description?: unknown;
};
type Podcast = { slug?: unknown; language_decision?: unknown; rss_status?: unknown };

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
