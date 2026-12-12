// YouTube videos.batchGetStats — the statistics-only endpoint (dedicated quota,
// 1 unit per call, ≤50 known video IDs). Shared by the two statistics-only
// collectors. No fallback to videos.list. Never logs or returns the key or URL.
export const YT_BATCH_STATS_URL = "https://youtube.googleapis.com/youtube/v3/videos:batchGetStats";
export const YT_BATCH_STATS_MAX_IDS = 50;

export type BatchStatsResult =
  | { ok: true; status: number; views: Map<string, number>; missing: string[]; invalid: string[] }
  | { ok: false; status: number; stop: boolean; error: string };

/** A real count only: non-negative safe integer given as digits or a number. Otherwise null. */
export function parseViewCount(v: unknown): number | null {
  let n: number;
  if (typeof v === "string") {
    if (!/^\d{1,16}$/.test(v)) return null;
    n = Number(v);
  } else if (typeof v === "number") {
    n = v;
  } else return null;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function buildBatchStatsUrl(ids: string[], key: string): string {
  const p = new URLSearchParams({ part: "statistics", id: ids.join(","), key });
  return `${YT_BATCH_STATS_URL}?${p.toString()}`;
}

/** Splits one response into real counts, omitted IDs and items with an unusable count. */
export function readBatchStats(ids: string[], payload: unknown) {
  const wanted = new Set(ids);
  const views = new Map<string, number>();
  const bad = new Set<string>();
  const items = Array.isArray((payload as any)?.items) ? (payload as any).items : [];
  for (const it of items) {
    const id = it?.id;
    if (typeof id !== "string" || !wanted.has(id) || views.has(id)) continue; // not ours / repeated
    const n = parseViewCount(it?.statistics?.viewCount);
    if (n === null) bad.add(id);
    else { views.set(id, n); bad.delete(id); }
  }
  const invalid = [...bad];
  const missing = ids.filter((id) => !views.has(id) && !bad.has(id));
  return { views, missing, invalid };
}

/** One API call for ≤50 IDs. `stop` is true on 403/429 (quota/auth): the caller must end its run. */
export async function fetchVideoViewCounts(
  ids: string[],
  key: string | undefined | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 12000,
): Promise<BatchStatsResult> {
  if (!key) return { ok: false, status: 0, stop: true, error: "youtube_api_key_missing" };
  const batch = [...new Set(ids)];
  if (!batch.length) return { ok: true, status: 200, views: new Map(), missing: [], invalid: [] };
  if (batch.length > YT_BATCH_STATS_MAX_IDS) return { ok: false, status: 0, stop: true, error: "youtube_batch_too_large" };
  let r: Response;
  // finite wait: a hanging call must not outlive the run's lease
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), Math.min(Math.max(timeoutMs, 1000), 30000));
  try {
    r = await fetchImpl(buildBatchStatsUrl(batch, key), { signal: ctl.signal });
  } catch {
    clearTimeout(timer);
    return { ok: false, status: 0, stop: false, error: "youtube_network_error" }; // also a timeout; the message may hold the URL
  }
  if (!r.ok) {
    let reason = "";
    try {
      const j = await r.json();
      reason = String(j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 60);
    } catch { /* no usable body */ }
    clearTimeout(timer);
    return { ok: false, status: r.status, stop: r.status === 403 || r.status === 429, error: `youtube_http_${r.status}${reason ? `_${reason}` : ""}` };
  }
  let payload: unknown;
  try { payload = await r.json(); } catch {
    clearTimeout(timer);
    return { ok: false, status: r.status, stop: false, error: "youtube_bad_response" };
  }
  clearTimeout(timer);
  return { ok: true, status: r.status, ...readBatchStats(batch, payload) };
}
