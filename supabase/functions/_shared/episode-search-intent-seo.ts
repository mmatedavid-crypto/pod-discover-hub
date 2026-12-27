// Three measured Google landing-page trials. This is presentation metadata,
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
];

type Episode = {
  id?: unknown; slug?: unknown; title?: unknown; episode_url?: unknown;
  description?: unknown; ai_summary_source?: unknown; is_prefetch_placeholder?: unknown;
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
      episode.ai_summary_source !== "description" ||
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
