// One image per episode for og:image, twitter:image, schema.org and the visible cover.
// Pure (no Deno / browser APIs): used by prerender, the image audit and the website.
// Returns the ORIGINAL catalogue URL — never a downscaled thumbnail — and reports
// dimensions only when they were really measured (episode_image_audit.checks).

export const LARGE_IMAGE_MIN_WIDTH = 1200;

export type ImageSource = "episode" | "podcast" | "youtube_confirmed";
export type ImageCheck = {
  url: string;
  source: ImageSource;
  status: "ok" | "small" | "failed";
  width?: number | null;
  height?: number | null;
  content_type?: string | null;
  bytes?: number | null;
  error?: string | null;
};
export type EditorialImage = {
  url: string | null;
  source: ImageSource | "none";
  width?: number;
  height?: number;
};

export function cleanImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/&amp;/g, "&").trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : null;
}

export function classifyImageWidth(width: number | null | undefined): "ok" | "small" {
  return Number(width) >= LARGE_IMAGE_MIN_WIDTH ? "ok" : "small";
}

function checkFor(checks: ImageCheck[], url: string | null): ImageCheck | null {
  if (!url) return null;
  return checks.find((c) => c && cleanImageUrl(c.url) === url) || null;
}

function withDims(url: string, source: ImageSource, c: ImageCheck | null): EditorialImage {
  const w = Number(c?.width), h = Number(c?.height);
  return c && c.status !== "failed" && w > 0 && h > 0 ? { url, source, width: w, height: h } : { url, source };
}

/**
 * Order: the episode's own catalogue image; a measured ≥1200px image of the
 * episode's confirmed YouTube video only when the own image is missing or was
 * measured small / unreachable; otherwise the show image as an honest fallback.
 */
export function selectEpisodeEditorialImage(input: {
  episodeImage?: string | null;
  podcastImage?: string | null;
  checks?: unknown;
}): EditorialImage {
  const checks = (Array.isArray(input.checks) ? input.checks : []) as ImageCheck[];
  const ep = cleanImageUrl(input.episodeImage);
  const pod = cleanImageUrl(input.podcastImage);
  const epCheck = checkFor(checks, ep);
  const podCheck = checkFor(checks, pod);
  const yt = checks.find((c) => c && c.source === "youtube_confirmed" && c.status === "ok"
    && Number(c.width) >= LARGE_IMAGE_MIN_WIDTH && cleanImageUrl(c.url)) || null;
  const ytUrl = yt ? cleanImageUrl(yt.url) : null;

  if (ep && (!epCheck || epCheck.status === "ok")) return withDims(ep, "episode", epCheck);
  if (ytUrl) return withDims(ytUrl, "youtube_confirmed", yt);
  if (ep && epCheck?.status === "small") return withDims(ep, "episode", epCheck);
  if (pod && podCheck?.status !== "failed") return withDims(pod, "podcast", podCheck);
  if (ep) return { url: ep, source: "episode" };
  if (pod) return { url: pod, source: "podcast" };
  return { url: null, source: "none" };
}
