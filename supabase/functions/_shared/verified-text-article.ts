// One verified publisher text article in an otherwise mixed audio/text feed.
// This does not classify the show or alter catalogue data or canonical/index policy.
// Require all media fields to be present in the input, but empty, plus exact source identity.
const ID = "0d388f97-9906-4bee-ad8e-4056de4ce40a";
const PARENT = "0ea2df6e-2c58-4b86-8125-26e03af56467";
const SLUG = "a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania-tartania";
const SHOW = "infostart-hu-osszes-hir";
const SOURCE = "https://infostart.hu/kulfold/2026/12/25/a-fo-hadur-atadta-fianak-a-parancsnoksagot-europanak-van-mitol-tartania";
const SOURCE_TITLE = "A fő hadúr átadta fiának a parancsnokságot, Európának van mitől tartania";
const SOURCE_SHA256 = "aabef21ba1a31d352c1cc6dc70a6ef613e5dec8efd8ff8d42ca97031142d0cae";
const OLD_TITLE = "Hatalomátadás Líbiában: mi várható a Haftár-dinasztiától? - Infostart";
const OLD_DESCRIPTION = "🎧▶️ Hallgasd ingyen: Halifa Haftár átadta a Líbiai Nemzeti Hadsereg főparancsnokságát fiának. A hatalomátadás következményeit és a líbiai instabilitást…";
const TITLE = "Halifa Haftár és Szaddám Haftár: líbiai parancsnokváltás";
const DESCRIPTION = "Halifa Haftár fiának, Szaddám Haftárnak adta át a Líbiai Nemzeti Hadsereg főparancsnokságát. Az Infostart híre az utódlásról és Líbia megosztottságáról.";
const MEDIA_FIELDS = ["audio_url", "youtube_url", "youtube_video_id", "spotify_url", "apple_url"] as const;
export type VerifiedTextArticle = {
  title: string; description: string; heading: string; context: string; sourceLabel: string; sourceUrl: string;
  sourceTitle: string; notice: string; publishedLabel: string; publishedDate: string; canonical: string;
  schema: Record<string, unknown>;
};

export async function resolveVerifiedTextArticle(
  ep: Record<string, unknown> | null | undefined,
  pod: Record<string, unknown> | null | undefined,
): Promise<VerifiedTextArticle | null> {
  if (!ep || !pod || ep.id !== ID || ep.podcast_id !== PARENT || pod.id !== PARENT ||
      ep.slug !== SLUG || pod.slug !== SHOW || pod.language_decision !== "accept_hungarian" ||
      pod.rss_status !== "active" || ep.is_prefetch_placeholder !== false ||
      ep.title !== SOURCE_TITLE || ep.episode_url !== SOURCE ||
      typeof ep.published_at !== "string" || Date.parse(ep.published_at) !== Date.parse("2026-12-25T07:40:00Z") ||
      typeof ep.description !== "string" || !MEDIA_FIELDS.every(k =>
        Object.prototype.hasOwnProperty.call(ep,k) && (ep[k] === null || (typeof ep[k] === "string" && !ep[k].trim()))
      )) return null;
  try {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ep.description)));
    if (Array.from(digest, b => b.toString(16).padStart(2,"0")).join("") !== SOURCE_SHA256) return null;
  } catch { return null; }
  // Existing measured SEO copy stays exactly the same; a subsequent editorial change
  // is never overwritten by the old trial. The actual article classification is source-based.
  // Evaluate the two fields independently: changing one must not resurrect the
  // obsolete value of its untouched counterpart. Do not promise playable media.
  const safeFutureField = (value: unknown, oldValue: string, fallback: string): string => {
    if (typeof value !== "string" || value.trim() === oldValue || !value.trim() ||
        /[<>\u0000-\u001f]|🎧|▶|hallgasd|hallgassa|(?:meg)?hallgathat[óo]|lejátszhat[óo]/iu.test(value)) return fallback;
    return value.trim();
  };
  const title = safeFutureField(ep.seo_title, OLD_TITLE, TITLE);
  const description = safeFutureField(ep.seo_description, OLD_DESCRIPTION, DESCRIPTION);
  const canonical = `https://podiverzum.hu/podcast/${SHOW}/${SLUG}`;
  return {
    title,description,heading:TITLE,context:DESCRIPTION,sourceTitle:SOURCE_TITLE,
    sourceLabel:"Az eredeti Infostart-cikk megnyitása",sourceUrl:SOURCE,
    notice:"Ez egy szöveges hír az Infostart hírfolyamából; nem tartozik hozzá lejátszható hang- vagy videófelvétel a Podiverzumon.",publishedLabel:"2026. december 25.",publishedDate:"2026-12-25",canonical,
    schema: {
      "@context":"https://schema.org","@type":"WebPage",name:TITLE,
      description:DESCRIPTION,url:canonical,inLanguage:"hu-HU",
      isBasedOn:SOURCE,
    },
  };
}
