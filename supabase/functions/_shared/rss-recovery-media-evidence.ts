// Conservative positive evidence for replacing an already registered podcast feed.
// Missing evidence is a manual review outcome, not a rejection of a podcast.
// Complete item/entry only: never count filenames or MIME strings in descriptions.
export function hasPodcastMediaEvidence(xml: string): boolean {
  const clean = xml.replace(/<!--[^]*?-->/g, "").replace(/<!\[CDATA\[[^]*?\]\]>/g, "");
  const items = clean.matchAll(/<(item|entry)\b[^>]*>([^]*?)<\/\1\s*>/gi);
  for (const item of items) {
    for (const tag of item[2].matchAll(/<(enclosure|link|media:content)\b([^>]*)>/gi)) {
      const attr: Record<string,string> = {};
      for (const a of tag[2].matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)) attr[a[1].toLowerCase()] = a[3];
      const kind = tag[1].toLowerCase();
      if (kind === "link" && attr.rel?.toLowerCase() !== "enclosure") continue;
      const url = attr.url || attr.href || "";
      if (!/^https?:\/\//i.test(url)) continue;
      const mime = (attr.type || "").toLowerCase().split(";")[0].trim();
      if (/^(audio|video)\/[a-z0-9.+-]+$/.test(mime)) return true;
      // Some real publishers omit MIME or serve an octet-stream. A media extension
      // on an enclosure URL is sufficient, not an article URL or image.
      if ((!mime || mime === "application/octet-stream") &&
          /\.(mp3|m4a|aac|ogg|opus|wav|flac|mp4|m4v|webm)(?:[?#]|$)/i.test(url)) return true;
    }
  }
  return false;
}
export function canAutoRecoverFeed(confidence: number, mediaEvidence: boolean): boolean {
  return Number.isFinite(confidence) && confidence >= .85 && mediaEvidence;
}

// Mirror the exact Gondola SQL fence in the normal RSS candidate path so an
// article cannot abort an entire mixed-media upsert chunk or starve valid audio.
// This helper operates on the writer's actual parsed media representation only.
export const GONDOLA_NEWS_PODCAST_ID = "d96406cc-ea69-44b6-8ef8-d3bd2a401a34";
export function filterGondolaNewsCandidates<T extends { guid?: string | null; audio_url?: string | null }>(podcastId: unknown, items: T[]): T[] {
  if (podcastId !== GONDOLA_NEWS_PODCAST_ID) return items;
  return items.filter(item => !(/^https?:\/\/gondola[.]hu\/(hirek|cikkek)\/[0-9]+$/.test(item.guid || "") && !item.audio_url?.trim()));
}
