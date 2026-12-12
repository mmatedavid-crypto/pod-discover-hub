// TrendRadar early discovery — pure helpers for the worker (metadata mapping, feed gaps, bounded pools).
// YouTube metadata comes only from the official videos.list / playlistItems.list; statistics never do
// (those stay in _shared/youtube-batch-stats.ts).
import { isChannelId, isVideoId, type AtomEntry } from "./trendradar-websub.ts";

export const YT_VIDEOS_LIST_URL = "https://youtube.googleapis.com/youtube/v3/videos";
export const YT_PLAYLIST_ITEMS_URL = "https://youtube.googleapis.com/youtube/v3/playlistItems";
export const YT_METADATA_MAX_IDS = 50;

export type VerifyRow = {
  v: string; found: boolean; ch?: string; privacy?: string; lbc?: string; pub?: string | null; sched?: string | null;
  start?: string | null; end?: string | null; dur?: number | null; title?: string | null;
};

/** ISO-8601 duration (PT1H2M3S, P1DT2H) → seconds, or null when unreadable. */
export function parseIsoDuration(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s);
  if (!m || s === "P" || s === "PT") return null;
  const n = (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0);
  return Number.isSafeInteger(n) && n >= 0 && n < 10_000_000 ? n : null;
}

const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

export function buildVideosListUrl(ids: string[], key: string): string {
  const p = new URLSearchParams({
    part: "snippet,contentDetails,status,liveStreamingDetails", id: ids.join(","), maxResults: "50", key,
    fields: "items(id,snippet(channelId,publishedAt,title,liveBroadcastContent),contentDetails(duration),status(privacyStatus,uploadStatus),liveStreamingDetails(scheduledStartTime,actualStartTime,actualEndTime))",
  });
  return `${YT_VIDEOS_LIST_URL}?${p.toString()}`;
}

/** One row per requested ID: the API's own metadata, or found=false when the API did not return it. */
export function buildVerifyRows(ids: string[], payload: unknown): VerifyRow[] {
  const wanted = new Set(ids);
  const got = new Map<string, VerifyRow>();
  const items = Array.isArray((payload as any)?.items) ? (payload as any).items : [];
  for (const it of items) {
    const id = it?.id;
    if (!isVideoId(id) || !wanted.has(id) || got.has(id)) continue;
    const ch = it?.snippet?.channelId;
    got.set(id, {
      v: id, found: true, ch: isChannelId(ch) ? ch : "",
      privacy: typeof it?.status?.privacyStatus === "string" ? it.status.privacyStatus : "",
      lbc: typeof it?.snippet?.liveBroadcastContent === "string" ? it.snippet.liveBroadcastContent : "none",
      pub: iso(it?.snippet?.publishedAt), sched: iso(it?.liveStreamingDetails?.scheduledStartTime),
      start: iso(it?.liveStreamingDetails?.actualStartTime), end: iso(it?.liveStreamingDetails?.actualEndTime),
      dur: parseIsoDuration(it?.contentDetails?.duration), title: typeof it?.snippet?.title === "string" ? it.snippet.title.slice(0, 300) : null,
    });
  }
  return ids.map((v) => got.get(v) ?? { v, found: false });
}

export type YtCall = { ok: true; status: number; payload: unknown } | { ok: false; status: number; stop: boolean; quota: boolean; error: string };

/** One official API GET. Never returns or logs the URL or key; 403/429 ask the caller to stop. */
export async function youtubeGet(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 12000): Promise<YtCall> {
  let r: Response;
  try { r = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) }); } catch {
    return { ok: false, status: 0, stop: false, quota: false, error: "youtube_network_error" };
  }
  if (!r.ok) {
    let reason = "";
    try { const j = await r.json(); reason = String(j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 60); } catch { /* no body */ }
    const quota = r.status === 429 || /quota|rateLimit|dailyLimit/i.test(reason);
    return { ok: false, status: r.status, stop: r.status === 403 || r.status === 429, quota, error: `youtube_http_${r.status}${reason ? `_${reason}` : ""}` };
  }
  try { return { ok: true, status: r.status, payload: await r.json() }; } catch {
    return { ok: false, status: r.status, stop: false, quota: false, error: "youtube_bad_response" };
  }
}

/** The channel's uploads playlist (official mapping UC… → UU…). */
export const uploadsPlaylistId = (channelId: string) => `UU${channelId.slice(2)}`;
export function buildPlaylistItemsUrl(channelId: string, key: string, pageToken?: string | null): string {
  const p = new URLSearchParams({ part: "contentDetails", playlistId: uploadsPlaylistId(channelId), maxResults: "50", key, fields: "nextPageToken,items(contentDetails(videoId,videoPublishedAt))" });
  if (pageToken && /^[A-Za-z0-9_-]{1,300}$/.test(pageToken)) p.set("pageToken", pageToken);
  return `${YT_PLAYLIST_ITEMS_URL}?${p.toString()}`;
}
/** A usable page: an items array (possibly empty). Anything else is a failed read, never an empty channel. */
export function readPlaylistPage(payload: unknown): { ok: true; items: { v: string; p: string | null }[]; next: string | null } | { ok: false } {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as any).items)) return { ok: false };
  const next = (payload as any).nextPageToken;
  return { ok: true, items: playlistToIngestItems(payload), next: typeof next === "string" && /^[A-Za-z0-9_-]{1,300}$/.test(next) ? next : null };
}
export function playlistToIngestItems(payload: unknown) {
  const out: { v: string; p: string | null }[] = [];
  const seen = new Set<string>();
  for (const it of Array.isArray((payload as any)?.items) ? (payload as any).items : []) {
    const v = it?.contentDetails?.videoId;
    if (!isVideoId(v) || seen.has(v)) continue;
    seen.add(v);
    out.push({ v, p: iso(it?.contentDetails?.videoPublishedAt) });
  }
  return out;
}

/**
 * The Atom feed holds only the newest 15 videos. When a channel we already baselined shows a full page
 * where even the oldest entry is newer than our last successful read, uploads may have scrolled past unseen.
 */
export function feedHasGap(entries: AtomEntry[], entryCount: number, baselined: boolean, lastSuccessAt: string | null): boolean {
  if (!baselined || !lastSuccessAt || entryCount < 15) return false;
  const times = entries.map((e) => (e.published ? Date.parse(e.published) : NaN)).filter((n) => !Number.isNaN(n));
  if (times.length < 15) return false;
  return Math.min(...times) > Date.parse(lastSuccessAt);
}

/** Runs fn over items with a fixed number of workers; stops handing out work once shouldStop() is true. */
export async function boundedPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>, shouldStop: () => boolean = () => false): Promise<{ done: R[]; skipped: T[] }> {
  const done: R[] = [], skipped: T[] = [];
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const item = items[i++];
      if (shouldStop()) { skipped.push(item); continue; }
      done.push(await fn(item));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker));
  return { done, skipped };
}
