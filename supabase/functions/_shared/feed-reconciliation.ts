import { newestFirst } from "./feed-item-policy.ts";
import { episodeIsExcluded } from "./episode-ingest-exclusion.ts";

type Item = { title: string; published?: string | null; guid?: string | null; link?: string | null; audio_url?: string | null; slug?: string | null };

export function releasedFeedItems<T extends Item>(items: T[], exclusions: Parameters<typeof episodeIsExcluded>[0], podcastId: string, now = Date.now()): T[] {
  return newestFirst(items).filter(item => {
    const date = item.published ? Date.parse(item.published) : NaN;
    return Boolean(item.title) && (!Number.isFinite(date) || date <= now) && !episodeIsExcluded(exclusions, podcastId, item);
  });
}

export function titlePublishedKey(title: string, published: string): string {
  const date = Date.parse(published);
  return `${title.trim().replace(/\s+/g, " ").toLowerCase()}|${Number.isFinite(date) ? new Date(date).toISOString() : published}`;
}

export function feedReconciliationStatus(missing: number, lookupFailed: boolean): "unverified" | "missing_items" | "in_sync" {
  return lookupFailed ? "unverified" : missing > 0 ? "missing_items" : "in_sync";
}

export function verifiedNativePlaylistFeed(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const playlist = url.searchParams.get("playlist_id");
    if (url.origin !== "https://www.youtube.com" || url.pathname !== "/feeds/videos.xml" ||
      url.username || url.password || url.hash || [...url.searchParams.keys()].length !== 1 ||
      !playlist || !/^[A-Za-z0-9_-]{10,80}$/.test(playlist)) return null;
    return url.toString();
  } catch { return null; }
}