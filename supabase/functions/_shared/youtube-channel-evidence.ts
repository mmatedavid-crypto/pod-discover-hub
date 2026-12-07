// Pure rules for confirming a podcast's YouTube channel.
// A channel is confirmed only when show/publisher evidence (channel title
// match, or an explicit link in the publisher's own feed/site) agrees with
// precise episode-title matches on that channel. Title alone, or one opinion,
// only ever produces a review candidate.
import { normHu, titleFeatures, titleSimFeatures } from "./title-similarity.ts";

const AGGREGATOR_HOSTS = [
  "apple.com", "spotify.com", "anchor.fm", "rss.com", "spreaker.com", "soundcloud.com",
  "buzzsprout.com", "redcircle.com", "podbean.com", "megaphone.fm", "transistor.fm",
  "simplecast.com", "captivate.fm", "zencastr.com", "hearthis.at", "feedburner.com",
  "libsyn.com", "acast.com", "podomatic.com", "castbox.fm", "mixcloud.com", "google.com",
  "facebook.com", "instagram.com", "tiktok.com", "twitter.com", "x.com", "patreon.com",
  "omnycontent.com", "omny.fm", "audioboom.com", "ivoox.com", "podiverzum.hu",
];

export function hostOf(url: string | null | undefined): string {
  try { return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

/** Hosting platforms and social sites are never a publisher's own site. */
export function isAggregatorHost(url: string | null | undefined): boolean {
  const h = hostOf(url);
  if (!h) return true;
  return AGGREGATOR_HOSTS.some((a) => h === a || h.endsWith(`.${a}`));
}

export function isYoutubeHost(url: string | null | undefined): boolean {
  const h = hostOf(url);
  return h === "youtube.com" || h.endsWith(".youtube.com") || h === "youtu.be";
}

export type ChannelRef = { kind: "id" | "handle" | "user" | "playlist"; value: string; count: number };

const RESERVED_HANDLES = new Set(["youtube", "youtubemusic", "youtubecreators", "teamyoutube"]);

/** Explicit channel / handle / user / playlist links found in publisher text. */
export function extractYoutubeChannelRefs(text: string, max = 3): ChannelRef[] {
  const found = new Map<string, ChannelRef>();
  const add = (kind: ChannelRef["kind"], value: string) => {
    const key = `${kind}:${kind === "id" || kind === "playlist" ? value : value.toLowerCase()}`;
    const cur = found.get(key);
    if (cur) cur.count++; else found.set(key, { kind, value, count: 1 });
  };
  const t = String(text || "");
  for (const m of t.matchAll(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/g)) add("id", m[1]);
  for (const m of t.matchAll(/youtube\.com\/@([A-Za-z0-9_.-]{3,30})/g)) {
    const h = m[1].replace(/[.-]+$/, "");
    if (h.length >= 3 && !RESERVED_HANDLES.has(h.toLowerCase())) add("handle", h);
  }
  for (const m of t.matchAll(/youtube\.com\/user\/([A-Za-z0-9_-]{3,40})/g)) add("user", m[1]);
  for (const m of t.matchAll(/youtube\.com\/playlist\?(?:[^"'<>\s]*?(?:&amp;|&))?list=(PL[A-Za-z0-9_-]{10,40})/g)) add("playlist", m[1]);
  return [...found.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).slice(0, max);
}

export function uploadsPlaylistId(channelId: string): string {
  return `UU${channelId.slice(2)}`;
}

type Ep = { title: string | null; published_at?: string | null };
type Vid = { title: string | null; publishedAt?: string | null };

function dayGap(a?: string | null, b?: string | null): number | null {
  const x = Date.parse(String(a || "")), y = Date.parse(String(b || ""));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return Math.abs(x - y) / 86400000;
}

/**
 * Counts RSS episodes whose title precisely matches a distinct channel video.
 * Short or repeated titles ("1. rész") are ignored; a match needs equal or
 * containing normalized titles (or similarity ≥ 0.9) and, when both dates are
 * known, publication within 45 days unless the long titles are identical.
 */
export function preciseEpisodeMatches(episodes: Ep[], videos: Vid[]): { matches: number; examples: Array<{ episode: string; video: string }> } {
  const seen = new Map<string, number>();
  for (const e of episodes) { const n = normHu(e.title || ""); seen.set(n, (seen.get(n) || 0) + 1); }
  const vids = videos.map((v) => ({ v, n: normHu(v.title || ""), f: titleFeatures(v.title || ""), used: false }));
  const examples: Array<{ episode: string; video: string }> = [];
  let matches = 0;
  for (const e of episodes) {
    const n = normHu(e.title || "");
    if (n.length < 12 || n.split(" ").length < 2 || (seen.get(n) || 0) > 1) continue;
    const f = titleFeatures(e.title || "");
    for (const c of vids) {
      if (c.used || c.n.length < 12) continue;
      const identical = c.n === n;
      const contains = !identical && n.length >= 15 && c.n.length >= 15 && (c.n.includes(n) || n.includes(c.n));
      if (!identical && !contains && titleSimFeatures(f, c.f) < 0.9) continue;
      const gap = dayGap(e.published_at, c.v.publishedAt);
      if (gap !== null && gap > 45 && !(identical && n.length >= 25)) continue;
      c.used = true;
      matches++;
      if (examples.length < 3) examples.push({ episode: String(e.title), video: String(c.v.title) });
      break;
    }
  }
  return { matches, examples };
}

export type ShowEvidence = "channel_title" | "rss_feed_link" | "rss_video_link" | "publisher_site_link" | "publisher_name";
export const MIN_EPISODE_MATCHES: Record<ShowEvidence, number> = { channel_title: 2, rss_feed_link: 2, rss_video_link: 2, publisher_site_link: 3, publisher_name: 3 };

/** Mirror of the checks in apply_youtube_channel_evidence_v1. */
export function channelEvidenceDecision(i: {
  showEvidence: ShowEvidence | null; titleScore?: number; autoThreshold?: number; episodeMatches: number;
  publisherScore?: number; linkedVideoMatches?: number;
}): { confirm: boolean; reason: string } {
  if (!i.showEvidence) return { confirm: false, reason: "no_show_evidence" };
  if (i.showEvidence === "channel_title" && Number(i.titleScore || 0) < Math.max(0.85, Number(i.autoThreshold || 0.85))) return { confirm: false, reason: "title_too_weak" };
  if (i.showEvidence === "publisher_name" && Number(i.publisherScore || 0) < 0.9) return { confirm: false, reason: "publisher_name_too_weak" };
  if (i.showEvidence === "rss_video_link" && Number(i.linkedVideoMatches || 0) < 2) return { confirm: false, reason: "too_few_linked_video_matches" };
  if (i.episodeMatches < MIN_EPISODE_MATCHES[i.showEvidence]) return { confirm: false, reason: "too_few_episode_matches" };
  return { confirm: true, reason: "show_evidence_and_episode_matches" };
}

/** Distinct YouTube video IDs linked or embedded in publisher text, in order of appearance. */
export function extractYoutubeVideoIds(text: string, max = 40): string[] {
  const out: string[] = [];
  const re = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^"'<>\s]*?(?:&amp;|&))?v=|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/g;
  for (const m of String(text || "").matchAll(re)) {
    if (m[1] === "videoseries" || out.includes(m[1])) continue;
    out.push(m[1]);
    if (out.length >= max) break;
  }
  return out;
}

/** The publisher name a feed declares for the whole show (channel-level itunes:author). */
export function feedPublisherName(xml: string): string {
  const t = String(xml || "");
  const cut = t.search(/<item[\s>]/i);
  const head = cut >= 0 ? t.slice(0, cut) : t.slice(0, 20000);
  const m = head.match(/<itunes:author[^>]*>([\s\S]{1,300}?)<\/itunes:author>/i);
  if (!m) return "";
  return m[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
}

/**
 * Google counts search.list in its own daily bucket (calls) and everything
 * else in the shared unit pool. Older counters stored one combined `units`
 * figure that charged 100 per search; the non-search part is recovered from it.
 */
export function splitYoutubeUsage(v: any): { searches: number; other: number; searchBlocked: string; generalBlocked: string } {
  const searches = Math.max(0, Number(v?.searches || 0));
  const other = v?.other_units != null ? Math.max(0, Number(v.other_units) || 0) : Math.max(0, Number(v?.units || 0) - 100 * searches);
  const legacy = String(v?.blocked_reason || ""); // old format could not tell the buckets apart: stop both
  return { searches, other, searchBlocked: String(v?.search_blocked_reason || legacy), generalBlocked: String(v?.general_blocked_reason || legacy) };
}

/** Google resets YouTube quota at midnight Pacific time. */
export function pacificDay(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value || "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}
