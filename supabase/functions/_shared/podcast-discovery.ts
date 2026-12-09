// Pure rules of the private new-show discovery pipeline (podcast-discovery edge function).
// No network, no database: everything here is unit-tested in src/test/podcastDiscovery.test.ts.

export type DiscoverySource = { id: string; url: string; publisher: string; showLink?: RegExp; excludeSlugs?: string[] };

/** Approved studio / network portfolio pages. Only these URLs are ever fetched by the source-page lane. */
export const DISCOVERY_SOURCES: DiscoverySource[] = [
  { id: "betone-podcasts", url: "https://betone.hu/podcast/", publisher: "Betone", showLink: /^https:\/\/betone\.hu\/podcast\/([a-z0-9-]+)\/$/, excludeSlugs: ["tema", "page"] },
  { id: "betone-network", url: "https://betonenetwork.hu/", publisher: "Betone Network" },
  { id: "vxp-podcasts", url: "https://vxp.hu/podcast.html", publisher: "VXP" },
  { id: "betone-studio", url: "https://studio.betone.hu/", publisher: "Betone Studio" },
];

export const DEFAULT_LAUNCH_TERMS = [
  "új podcast első epizód", "podcast első adás", "podcast 1. rész",
  "új műsor indul podcast", "podcast premier első rész", "elindult az új podcast",
];

export function normTitle(s: string): string {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

export function isHungarianTag(lang: unknown): boolean {
  return /^hu(\b|[-_])/i.test(String(lang || "").trim());
}

const HU_WORDS = new Set(("és hogy egy nem is van vagy mint csak már még ami aki ezt azt meg mert hanem akkor lesz volt műsor adás rész beszélgetés epizód " +
  "vendég című magyar új első szól minden velünk hallgasd arról amely között után előtt nagy mit miért hogyan itt most lehet kell ahol pedig mi ti ők").split(" "));
const FOREIGN_WORDS = new Set(("the and of with for you this that from your are was und der die das mit für nicht que los las para por una con et les des " +
  "pour dans il di che per non si je na se sa pre ako și la cu pentru este").split(" "));

export type LanguageEvidence = { declared: string | null; hu_words: number; foreign_words: number; hu_letters: number; verdict: "hungarian" | "not_hungarian" | "uncertain" };

/** Text evidence only. A declared language tag is recorded but never decides on its own. */
export function hungarianEvidence(text: string, declared?: unknown): LanguageEvidence {
  const t = String(text || "").toLowerCase();
  const words = t.split(/[^\p{L}]+/u).filter(Boolean);
  const hu = new Set<string>(); const fo = new Set<string>();
  for (const w of words) { if (HU_WORDS.has(w)) hu.add(w); else if (FOREIGN_WORDS.has(w)) fo.add(w); }
  const huLetters = (t.match(/[őű]/g) || []).length;
  const letters = (t.match(/\p{L}/gu) || []).length;
  const nonLatin = (t.match(/[^\p{Script=Latin}\P{L}]/gu) || []).length;
  let verdict: LanguageEvidence["verdict"] = "uncertain";
  // Another script (Chinese, Cyrillic, Arabic…) or a long text without a single Hungarian function word is not Hungarian.
  if (letters >= 6 && nonLatin / letters > 0.3) verdict = "not_hungarian";
  else if ((hu.size >= 3 || (huLetters >= 1 && hu.size >= 1)) && hu.size > fo.size) verdict = "hungarian";
  else if (fo.size >= 3 && hu.size <= 1 && huLetters === 0) verdict = "not_hungarian";
  else if (words.length >= 30 && hu.size <= 1 && huLetters === 0) verdict = "not_hungarian";
  return { declared: declared ? String(declared).slice(0, 12) : null, hu_words: hu.size, foreign_words: fo.size, hu_letters: huLetters, verdict };
}

export function parseIsoDuration(iso: unknown): number | null {
  const m = String(iso || "").match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m || !String(iso || "").length) return null;
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0);
}

/** Shorts, trailers, teasers and live placeholders are not full episodes. Null means the video may be an episode. */
export function videoRejectReason(v: { title: string; durationSec: number | null; live?: string | null }, minSeconds: number): string | null {
  if (v.live && v.live !== "none") return "live_or_upcoming";
  if (v.durationSec == null) return "no_duration";
  if (v.durationSec < minSeconds) return "too_short";
  if (/#shorts?\b|\b(előzetes|elozetes|trailer|teaser|beharangozó|beharangozo|promó|promo|ajánló|ajanlo|kedvcsináló)\b/i.test(v.title)) return "promo_title";
  return null;
}

/** Explicit publisher wording that a series starts here. Evidence for review, never proof on its own. */
export function launchMarker(text: string): boolean {
  return /(^|[^\p{L}\d])(1\.\s*(rész|resz|epizód|epizod|adás|adas)|első\s+(rész|epizód|adás)|#\s?0?1(?!\d)|e0?1(?!\d)|s0?1\s?e0?1(?!\d)|ep\.?\s?0?1(?!\d)|új\s+podcast|új\s+műsor|premier|elindult|indul\s+a)/iu.test(String(text || ""));
}

const GENERIC_PLAYLISTS = new Set(["podcast", "podcastok", "podcasts", "videok", "videos", "osszes", "osszes video", "shorts", "uploads", "feltoltesek",
  "interjuk", "interju", "musorok", "live", "elo", "teljes adasok", "adasok", "epizodok", "kedvencek", "favorites", "music", "zene"]);

export type PlaylistRef = { id: string; title: string; itemCount: number; publishedAt: string | null };

/** The series a video belongs to: the channel playlist whose whole name appears in the video title. Longest name wins. */
export function pickSeriesPlaylist(videoTitle: string, playlists: PlaylistRef[]): PlaylistRef | null {
  const vt = ` ${normTitle(videoTitle)} `;
  let best: PlaylistRef | null = null; let bestLen = 0;
  for (const p of playlists) {
    const pt = normTitle(p.title);
    if (pt.length < 4 || GENERIC_PLAYLISTS.has(pt)) continue;
    if (vt.includes(` ${pt} `) && pt.length > bestLen) { best = p; bestLen = pt.length; }
  }
  return best;
}

export function rssKey(url: string): string {
  let u = String(url || "").trim().replace(/^https?:\/\//i, "");
  const slash = u.indexOf("/");
  const host = (slash >= 0 ? u.slice(0, slash) : u).toLowerCase().replace(/^www\./, "");
  let rest = slash >= 0 ? u.slice(slash) : "/";
  const q = rest.indexOf("?");
  let path = q >= 0 ? rest.slice(0, q) : rest; const query = q >= 0 ? rest.slice(q) : "";
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return `rss:${host}${path}${query}`.slice(0, 500);
}

export type PageShow = { title: string; url: string; slug: string };
export type PageLeads = { shows: PageShow[]; spotifyIds: string[]; appleIds: string[] };

function cleanLinkText(raw: string): string {
  return raw.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\*\*|__|\\/g, " ").replace(/\s+Original\s*$/i, " ").replace(/\s+/g, " ").trim();
}

/** Deterministic extraction from an approved page: show links, Spotify show ids, Apple ids. Page text is data, never instructions. */
export function extractPageLeads(markdown: string, links: string[], source: DiscoverySource): PageLeads {
  const shows = new Map<string, PageShow>();
  if (source.showLink) {
    const re = /\[((?:!\[[^\]]*\]\([^)]*\)|[^\[\]])*)\]\((https?:\/\/[^)\s]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(String(markdown || ""))) !== null) {
      const sm = m[2].match(source.showLink);
      if (!sm) continue;
      const slug = sm[1];
      if ((source.excludeSlugs || []).includes(slug)) continue;
      const title = cleanLinkText(m[1]);
      if (title.length < 2 || title.length > 120 || /^original$/i.test(title) || shows.has(slug)) continue;
      shows.set(slug, { title, url: m[2], slug });
    }
  }
  const all = [...(links || []), ...(String(markdown || "").match(/https?:\/\/[^\s)"'<>]+/g) || [])];
  const spotify = new Set<string>(); const apple = new Set<string>();
  for (const l of all) {
    const s = String(l).match(/open\.spotify\.com\/show\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/); if (s) spotify.add(s[1]);
    const a = String(l).match(/podcasts\.apple\.com\/[a-z]{2}\/podcast\/[^/?#]*\/id(\d{6,12})(?!\d)/); if (a) apple.add(a[1]);
  }
  return { shows: [...shows.values()].slice(0, 200), spotifyIds: [...spotify].slice(0, 100), appleIds: [...apple].slice(0, 100) };
}

export type PiFeed = { id?: number; url?: string; title?: string; description?: string; language?: string; dead?: number; author?: string };

/** Feeds whose name is exactly the wanted show name, alive and Hungarian. One hit is a resolution; more is ambiguity. */
export function exactTitleFeeds(title: string, feeds: PiFeed[]): PiFeed[] {
  const want = normTitle(title);
  if (want.length < 3) return [];
  return (feeds || []).filter((f) => f?.url && f.dead !== 1 && normTitle(f.title || "") === want &&
    (isHungarianTag(f.language) || hungarianEvidence(`${f.title || ""} ${f.description || ""}`).verdict === "hungarian"));
}

/** Verified YouTube series without a feed: what the ledger may say about it. */
export function seriesDecision(a: { itemCount: number; isNewLaunch: boolean; channelKnownShows: number }): { decision: "new" | "needs_review"; reason: string } {
  if (a.channelKnownShows > 0) return { decision: "needs_review", reason: "distinct_series_on_known_show_channel" };
  if (a.itemCount < 2) return { decision: "needs_review", reason: "single_episode_so_far" };
  if (!a.isNewLaunch) return { decision: "needs_review", reason: "series_older_than_launch_window" };
  return { decision: "new", reason: "verified_youtube_series_no_feed" };
}

/** RSS candidate: the normal import gate stays the authority; discovery only refuses clear non-Hungarian text. */
export function rssDecision(declaredLang: unknown, ev: LanguageEvidence): { decision: "ready_for_existing_ingest" | "needs_review" | "rejected_language"; reason: string } {
  if (ev.verdict === "not_hungarian") return { decision: "rejected_language", reason: "text_not_hungarian" };
  if (String(declaredLang || "").trim() && !isHungarianTag(declaredLang) && ev.verdict !== "hungarian") return { decision: "rejected_language", reason: "declared_non_hungarian" };
  if (isHungarianTag(declaredLang) || ev.verdict === "hungarian") return { decision: "ready_for_existing_ingest", reason: isHungarianTag(declaredLang) ? "declared_hungarian" : "text_hungarian" };
  return { decision: "needs_review", reason: "language_uncertain" };
}

/** After two failures in a row a lane waits (3h, 6h, 12h … 48h) instead of repeating the same failure every run. */
export function laneBackoffMs(consecutiveFailures: number): number {
  if (consecutiveFailures < 2) return 0;
  return Math.min(48, 3 * 2 ** (consecutiveFailures - 2)) * 3_600_000;
}

export function isWithinDays(iso: string | number | null | undefined, days: number, now: number = Date.now()): boolean {
  if (iso == null || iso === "") return false;
  const t = typeof iso === "number" ? iso : Date.parse(iso);
  return Number.isFinite(t) && t <= now && now - t <= days * 86_400_000;
}

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", ouml: "ö", odblac: "ő", uacute: "ú", uuml: "ü", udblac: "ű",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Ouml: "Ö", Odblac: "Ő", Uacute: "Ú", Uuml: "Ü", Udblac: "Ű" };
function decodeEntities(t: string): string {
  return t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 31 && n < 0x10ffff ? String.fromCodePoint(n) : " "; }
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Server-rendered HTML of an approved page → the same link list the extractor reads. Only http(s) links survive. */
export function htmlToLinkList(html: string, baseUrl: string): { markdown: string; links: string[] } {
  const body = String(html || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, " ");
  const re = /<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const lines: string[] = []; const links: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null && links.length < 3000) {
    let url: URL;
    try { url = new URL(decodeEntities(m[1].trim()), baseUrl); } catch { continue; }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, " ")).replace(/[\[\]()]/g, " ").replace(/\s+/g, " ").trim();
    links.push(url.toString());
    lines.push(`[${text}](${url.toString()})`);
  }
  return { markdown: lines.join("\n"), links };
}

/** Completed discoveries are durable even when a later API call refuses quota or fails. */
export async function withDurableDiscoveryProgress<T>(work: () => Promise<T>, persist: () => Promise<void>): Promise<T> {
  try { return await work(); } finally { await persist(); }
}

/** A positive catalogue identity always beats a differently named YouTube playlist. */
export function announcementKnownIdentity(match: { podcast_id?: string | null; umbrella_podcast_id?: string | null; how?: string; umbrella_episodes?: number }) {
  if (match.podcast_id) return { id: match.podcast_id, reason: `known_by_${match.how || "catalogue"}` };
  if (match.umbrella_podcast_id) return { id: match.umbrella_podcast_id, reason: `series_inside_known_feed:${match.umbrella_episodes || 0}_episodes` };
  return null;
}
