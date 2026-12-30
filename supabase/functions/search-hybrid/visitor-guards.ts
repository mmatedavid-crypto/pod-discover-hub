// Visitor-safety and cost guards for search-hybrid. Pure helpers (no Deno / network
// imports) so they can be regression-tested offline: src/test/searchHybridVisitorGuards.test.ts

const finiteOrNull = (v: unknown): number | null => {
  if (typeof v !== "number" && typeof v !== "string") return null;
  if (typeof v === "string" && !v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type RecentCandidate = {
  episode_id: string;
  score: number | string;
  lex_rank: number | null;
  sem_rank: number | null;
};

/** A successful empty window is []. On failure return null and keep the all-time candidates. */
export async function fetchRecentCandidates(
  start: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }>,
  timeoutMs: number,
): Promise<RecentCandidate[] | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null); // Bound the wait even if the transport ignores cancellation.
      controller.abort();
    }, timeoutMs);
  });
  try {
    const result = await Promise.race([start(controller.signal), deadline]);
    if (!result || result.error != null || !Array.isArray(result.data)) return null;
    const valid = result.data.every((r) =>
      typeof r?.episode_id === "string" && r.episode_id.trim() && finiteOrNull(r.score) !== null &&
      (r.lex_rank === null || Number.isInteger(r.lex_rank)) && (r.sem_rank === null || Number.isInteger(r.sem_rank))
    );
    return valid ? result.data : null;
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export type PublicChunkMatch = {
  source: "chunk";
  similarity: number;
  chunk_idx: number | null;
  timestamp_start_seconds: number | null;
  timestamp_end_seconds: number | null;
};

/**
 * The only chunk fields a visitor may receive. Built from an explicit allowlist:
 * transcript/chunk text, the transcript model, segment indexes and chunking
 * metadata are private and never copied, whatever the chunk RPC returns.
 */
export function publicChunkMatch(c: any): PublicChunkMatch {
  return {
    source: "chunk",
    similarity: finiteOrNull(c?.similarity) ?? 0,
    chunk_idx: finiteOrNull(c?.chunk_idx),
    timestamp_start_seconds: finiteOrNull(c?.timestamp_start_seconds),
    timestamp_end_seconds: finiteOrNull(c?.timestamp_end_seconds),
  };
}

/** Cohere reranking (and its over-budget degrade mark) only for requests that want reranking. */
export function cohereRerankAllowed(wantRerank: boolean, cohereFlag: boolean): boolean {
  return wantRerank === true && cohereFlag === true;
}

/** `reranked` in the response: any reranker that actually reordered the list. */
export function rerankedFlag(s: { rerankResult: unknown; verification: unknown; cohereRerankUsed: boolean }): boolean {
  return !!s.rerankResult || !!s.verification || s.cohereRerankUsed === true;
}

export type SearchCacheState = {
  understanding: any | null;
  embedding: number[] | null;
  cacheHit: boolean;
  cachedRerank: { ids: string[]; why: Record<string, string> } | null;
  cachedVerify: Record<string, any> | null;
};

export const EMPTY_CACHE_STATE: SearchCacheState = {
  understanding: null, embedding: null, cacheHit: false, cachedRerank: null, cachedVerify: null,
};

/** Freshness + version validation of one search_query_cache row (7 days understanding, 24 h rerank/verify). */
export function evaluateSearchCache(
  cached: any,
  o: { now: number; understandingVersion: number; rankingVersion: number; verifyCacheVersion: number; complexShape: boolean },
): SearchCacheState {
  const out: SearchCacheState = { ...EMPTY_CACHE_STATE };
  if (!cached) return out;
  // Cache rows carry their ranking/understanding version inside the JSON blob. When the
  // policy version bumps, older rows are ignored so bad rankings don't survive a logic change.
  const cuv = (cached.understanding as any)?.__uv;
  const understandingFresh = cached.updated_at
    && o.now - new Date(cached.updated_at).getTime() < 7 * 24 * 3600 * 1000
    && (cuv === undefined || Number(cuv) >= o.understandingVersion)
    // Complex searches need the concept-aware reading; older rows lack it.
    && (!o.complexShape || (cached.understanding as any)?.mode === "complex");
  if (understandingFresh) {
    out.understanding = cached.understanding;
    if (typeof cached.embedding === "string") {
      try {
        const arr = JSON.parse(cached.embedding);
        if (Array.isArray(arr) && arr.length === 768) out.embedding = arr as number[];
      } catch { /* ignore */ }
    } else if (Array.isArray(cached.embedding) && cached.embedding.length === 768) {
      out.embedding = cached.embedding as number[];
    }
    out.cacheHit = true;
  }
  const rv = cached.rerank as any;
  const crv = rv?.__rv;
  const rerankRecent = !!cached.rerank_updated_at
    && o.now - new Date(cached.rerank_updated_at).getTime() < 24 * 3600 * 1000;
  const rerankFresh = rv && rerankRecent && (crv === undefined ? false : Number(crv) >= o.rankingVersion);
  if (rv?.verify && typeof rv.verify === "object" && Number(rv.__vv) === o.verifyCacheVersion && rerankRecent) {
    out.cachedVerify = rv.verify;
  }
  if (rerankFresh && Array.isArray(rv?.ids) && rv.ids.length) {
    out.cachedRerank = { ids: rv.ids, why: (rv.why && typeof rv.why === "object") ? rv.why : {} };
  }
  return out;
}

/** Ticker searches drop a cached understanding that names no company (unless the symbol has aliases). */
export function tickerUnderstandingUsable(understanding: any, isTickerQ: boolean, symbolAliasCount: number): boolean {
  if (!understanding) return false;
  if (!isTickerQ) return true;
  const hasCompany = (understanding.entities || []).some((e: unknown) => typeof e === "string" && e.includes(" "));
  return hasCompany || symbolAliasCount > 0;
}

/** Wraps a starter so the underlying call happens at most once per request. */
export function lazyOnce<T>(fn: () => Promise<T>): (() => Promise<T>) & { started: () => boolean } {
  let p: Promise<T> | null = null;
  const start = (() => (p ??= fn())) as (() => Promise<T>) & { started: () => boolean };
  start.started = () => p !== null;
  return start;
}

/**
 * Starts the base understand / embed calls early (parallel with the pin chain) only
 * for the values the cache does not supply. Waits at most `waitMs` for the cache read;
 * if it is slower, both start as before so cold queries keep their parallelism.
 * Never rejects.
 */
export async function gateSpeculativeStarts(o: {
  cacheState: Promise<SearchCacheState>;
  waitMs: number;
  needUnderstand: (c: SearchCacheState) => boolean;
  needEmbed: (c: SearchCacheState) => boolean;
  startUnderstand: () => Promise<unknown>;
  startEmbed: () => Promise<unknown>;
}): Promise<"cache" | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), o.waitMs); });
  let state: SearchCacheState | null = null;
  try {
    state = await Promise.race([o.cacheState.catch(() => EMPTY_CACHE_STATE), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
  const swallow = (p: Promise<unknown>) => { p.catch(() => {}); };
  if (!state) {
    swallow(o.startUnderstand());
    swallow(o.startEmbed());
    return "timeout";
  }
  if (o.needUnderstand(state)) swallow(o.startUnderstand());
  if (o.needEmbed(state)) swallow(o.startEmbed());
  return "cache";
}

/** Whether the cache row is rewritten (new understanding/embedding) rather than only counted as a hit. */
export function shouldRewriteCacheRow(s: { cacheHit: boolean; understandingRecomputed: boolean }): boolean {
  return !s.cacheHit || s.understandingRecomputed;
}

/**
 * Counts a cache hit: atomic `hits + 1` in the database, `updated_at` untouched so the
 * row still expires, and nothing about the cached query is returned.
 */
export function recordSearchCacheHit(supa: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown> }, qNorm: string): Promise<void> {
  return Promise.resolve(supa.rpc("record_search_cache_hit_v1", { p_q_norm: qNorm })).then(() => {}, () => {});
}
