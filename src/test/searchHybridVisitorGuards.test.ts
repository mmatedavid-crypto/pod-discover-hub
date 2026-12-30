import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  cohereRerankAllowed, evaluateSearchCache, gateSpeculativeStarts, lazyOnce, publicChunkMatch,
  recordSearchCacheHit, rerankedFlag, shouldRewriteCacheRow, tickerUnderstandingUsable, type SearchCacheState,
} from "../../supabase/functions/search-hybrid/visitor-guards";

const index = readFileSync("supabase/functions/search-hybrid/index.ts", "utf8");
const SENTINEL = "PRIVATE_TRANSCRIPT_SENTINEL_7f3a";
const NOW = Date.parse("2026-12-30T12:00:00Z");
const opts = { now: NOW, understandingVersion: 4, rankingVersion: 8, verifyCacheVersion: 2, complexShape: false };
const ago = (h: number) => new Date(NOW - h * 3600 * 1000).toISOString();
const emb = Array.from({ length: 768 }, () => 0.1);
const freshRow = (over: Record<string, unknown> = {}) => ({
  understanding: { intent: "topic", entities: ["OTP Bank"], __uv: 4 },
  embedding: JSON.stringify(emb), updated_at: ago(1), rerank: null, rerank_updated_at: null, ...over,
});
const gate = async (state: SearchCacheState | Promise<SearchCacheState>, extra: { isTicker?: boolean; waitMs?: number } = {}) => {
  const understand = vi.fn(async () => ({ intent: "topic" }));
  const embed = vi.fn(async () => emb);
  const startUnderstand = lazyOnce(understand);
  const startEmbed = lazyOnce(embed);
  const how = await gateSpeculativeStarts({
    cacheState: Promise.resolve(state), waitMs: extra.waitMs ?? 50,
    needUnderstand: (c) => !tickerUnderstandingUsable(c.understanding, !!extra.isTicker, 0),
    needEmbed: (c) => !c.embedding,
    startUnderstand, startEmbed,
  });
  return { how, understand, embed, startUnderstand, startEmbed };
};

describe("search-hybrid visitor payload privacy", () => {
  it("never copies chunk text, model or segment metadata into chunk_match", () => {
    const out = publicChunkMatch({
      episode_id: "e1", best_source: SENTINEL, similarity: 0.81, chunk_idx: 3,
      content_snippet: SENTINEL, content: SENTINEL, text: SENTINEL,
      timestamp_start_seconds: 1324, timestamp_end_seconds: 1390,
      segment_start_idx: 11, segment_end_idx: 14, source_transcript_model: SENTINEL, chunking_method: SENTINEL,
    });
    expect(out).toEqual({ source: "chunk", similarity: 0.81, chunk_idx: 3, timestamp_start_seconds: 1324, timestamp_end_seconds: 1390 });
    expect(JSON.stringify({ episodes: [{ id: "e1", chunk_match: out }] })).not.toContain(SENTINEL);
  });

  it("only lets numbers through, so text cannot ride in an allowed field", () => {
    const out = publicChunkMatch({ similarity: SENTINEL, chunk_idx: SENTINEL, timestamp_start_seconds: "1324", timestamp_end_seconds: { t: SENTINEL } });
    expect(out).toEqual({ source: "chunk", similarity: 0, chunk_idx: null, timestamp_start_seconds: 1324, timestamp_end_seconds: null });
  });

  it("the function builds chunk_match only through the allowlist", () => {
    expect(index).toContain("chunk_match: publicChunkMatch(c),");
    expect(index.match(/chunk_match:/g)).toHaveLength(2); // the allowlisted build + re-attaching it to the episode
    for (const banned of ["content_snippet", "source_transcript_model", "segment_start_idx", "segment_end_idx", "chunking_method"]) {
      expect(index).not.toContain(banned);
    }
  });
});

describe("search-hybrid rerank opt-out", () => {
  it("does not allow Cohere when the request opted out or is a bot", () => {
    expect(cohereRerankAllowed(false, true)).toBe(false); // rerank:false
    expect(cohereRerankAllowed(false, false)).toBe(false); // bot
    expect(cohereRerankAllowed(true, false)).toBe(false); // engine without Cohere
    expect(cohereRerankAllowed(true, true)).toBe(true);
  });

  it("guards the Cohere call, its over-budget branch, the Gemini fallback and the complex check with wantRerank", () => {
    expect(index.match(/cohereRerankAllowed\(wantRerank, FF\.cohere\)/g)).toHaveLength(2);
    expect(index).not.toMatch(/\n\s+FF\.cohere &&/);
    expect(index).not.toContain("else if (FF.cohere");
    expect(index.match(/await cohereRerank\(/g)).toHaveLength(1);
    expect(index).toContain("if (wantRerank && !cohereRerankUsed && !verification) {");
    expect(index).toContain("if (complexQuery && wantRerank && ");
    expect(index).toContain("const wantRerank = !isBot && body.rerank !== false;");
  });

  it("reports a successful Cohere rerank as reranked", () => {
    expect(rerankedFlag({ rerankResult: null, verification: null, cohereRerankUsed: true })).toBe(true);
    expect(rerankedFlag({ rerankResult: null, verification: null, cohereRerankUsed: false })).toBe(false);
    expect(rerankedFlag({ rerankResult: { ids: ["a"] }, verification: null, cohereRerankUsed: false })).toBe(true);
    expect(rerankedFlag({ rerankResult: null, verification: { checked: 3 }, cohereRerankUsed: false })).toBe(true);
    expect(index).toContain("reranked: rerankedFlag({ rerankResult, verification, cohereRerankUsed }),");
  });
});

describe("search-hybrid cache", () => {
  it("counts a hit through the atomic counter only", async () => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const from = vi.fn();
    const supa = { from, rpc: (fn: string, args: Record<string, unknown>) => { calls.push([fn, args]); return Promise.resolve({ data: null, error: null }); } };
    await recordSearchCacheHit(supa, "otp bank");
    await recordSearchCacheHit(supa, "otp bank");
    expect(calls).toEqual([
      ["record_search_cache_hit_v1", { p_q_norm: "otp bank" }],
      ["record_search_cache_hit_v1", { p_q_norm: "otp bank" }],
    ]);
    expect(from).not.toHaveBeenCalled();
    await expect(recordSearchCacheHit({ rpc: () => Promise.reject(new Error("down")) }, "x")).resolves.toBeUndefined();
  });

  it("the function no longer resets hits or updated_at on a hit, and bots still write nothing", () => {
    expect(index).not.toContain("hits: 1");
    expect(index).not.toMatch(/\.update\(\{[^}]*updated_at/);
    expect(index).toMatch(/if \(isBot\) \{\s*\/\/ skip cache write entirely\s*\} else if \(shouldRewriteCacheRow\(\{ cacheHit, understandingRecomputed \}\)\) \{/);
    expect(index).toMatch(/\} else \{\s*\/\/ Cache hit:[^\n]*\n\s*recordSearchCacheHit\(supa, qNorm\);\s*\}/);
    expect(shouldRewriteCacheRow({ cacheHit: true, understandingRecomputed: false })).toBe(false);
    expect(shouldRewriteCacheRow({ cacheHit: false, understandingRecomputed: false })).toBe(true);
    expect(shouldRewriteCacheRow({ cacheHit: true, understandingRecomputed: true })).toBe(true);
  });

  it("the counter migration is invoker, increments atomically and is service-role only", () => {
    const sql = readFileSync("drizzle/migrations/0260_record_search_cache_hit_v1.sql", "utf8");
    expect(sql).toContain("SECURITY INVOKER");
    expect(sql).toMatch(/SET search_path/);
    expect(sql).toContain("SET hits = least(coalesce(hits, 0)::bigint + 1, 2147483647)::int");
    expect(sql.replace(/^--.*$/gm, "")).not.toContain("updated_at");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.record_search_cache_hit_v1\(text\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_search_cache_hit_v1\(text\) TO service_role/);
  });

  it("keeps the 7 day / 24 h limits and version checks", () => {
    expect(evaluateSearchCache(freshRow(), opts)).toMatchObject({ cacheHit: true, embedding: emb });
    expect(evaluateSearchCache(freshRow({ updated_at: ago(7 * 24 + 1) }), opts)).toMatchObject({ cacheHit: false, understanding: null, embedding: null });
    expect(evaluateSearchCache(freshRow({ understanding: { __uv: 3 } }), opts).cacheHit).toBe(false);
    expect(evaluateSearchCache(freshRow(), { ...opts, complexShape: true }).cacheHit).toBe(false);
    expect(evaluateSearchCache(freshRow({ understanding: { mode: "complex", __uv: 4 } }), { ...opts, complexShape: true }).cacheHit).toBe(true);
    expect(evaluateSearchCache(null, opts)).toMatchObject({ cacheHit: false, cachedRerank: null });
    const rr = { ids: ["a", "b"], why: { a: "x" }, __rv: 8 };
    expect(evaluateSearchCache(freshRow({ rerank: rr, rerank_updated_at: ago(2) }), opts).cachedRerank).toEqual({ ids: ["a", "b"], why: { a: "x" } });
    expect(evaluateSearchCache(freshRow({ rerank: rr, rerank_updated_at: ago(25) }), opts).cachedRerank).toBeNull();
    expect(evaluateSearchCache(freshRow({ rerank: { ...rr, __rv: 7 }, rerank_updated_at: ago(2) }), opts).cachedRerank).toBeNull();
    expect(evaluateSearchCache(freshRow({ rerank: { ids: ["a"] }, rerank_updated_at: ago(2) }), opts).cachedRerank).toBeNull();
    expect(evaluateSearchCache(freshRow({ rerank: { verify: { a: { g: 2 } }, __vv: 2 }, rerank_updated_at: ago(2) }), opts).cachedVerify).toEqual({ a: { g: 2 } });
    expect(evaluateSearchCache(freshRow({ rerank: { verify: { a: { g: 2 } }, __vv: 1 }, rerank_updated_at: ago(2) }), opts).cachedVerify).toBeNull();
  });

  it("does not start understand or embed when the fresh cache supplies both", async () => {
    const g = await gate(evaluateSearchCache(freshRow(), opts));
    expect(g.how).toBe("cache");
    expect(g.understand).toHaveBeenCalledTimes(0);
    expect(g.embed).toHaveBeenCalledTimes(0);
  });

  it("starts only the missing value, independently", async () => {
    const noEmb = await gate(evaluateSearchCache(freshRow({ embedding: null }), opts));
    expect([noEmb.understand.mock.calls.length, noEmb.embed.mock.calls.length]).toEqual([0, 1]);
    const ticker = await gate(evaluateSearchCache(freshRow({ understanding: { entities: ["otp"], __uv: 4 } }), opts), { isTicker: true });
    expect([ticker.understand.mock.calls.length, ticker.embed.mock.calls.length]).toEqual([1, 0]);
  });

  it("cold or slow cache: both start in parallel, and never twice per request", async () => {
    const cold = await gate(evaluateSearchCache(null, opts));
    expect([cold.understand.mock.calls.length, cold.embed.mock.calls.length]).toEqual([1, 1]);
    await cold.startUnderstand(); await cold.startEmbed(); await cold.startUnderstand();
    expect([cold.understand.mock.calls.length, cold.embed.mock.calls.length]).toEqual([1, 1]);

    const slow = await gate(new Promise<SearchCacheState>(() => {}), { waitMs: 10 });
    expect(slow.how).toBe("timeout");
    expect([slow.understand.mock.calls.length, slow.embed.mock.calls.length]).toEqual([1, 1]);

    const failed = await gate(Promise.reject(new Error("cache down")) as Promise<SearchCacheState>);
    expect([failed.understand.mock.calls.length, failed.embed.mock.calls.length]).toEqual([1, 1]);
  });

  it("the function starts the base understand/embed calls only through the once-only starters", () => {
    expect(index.match(/understandQuery\(q, complexShape/g)).toHaveLength(1);
    expect(index.match(/[^a-zA-Z_]embed\(q, 2200\)/g)).toHaveLength(1);
    expect(index).toContain("const startUnderstand = lazyOnce<Understanding | null>(() => isBot");
    expect(index).toContain("const startEmbed = lazyOnce<number[] | null>(() => isBot");
    expect(index).toContain("understanding ? Promise.resolve(understanding) : startUnderstand(),");
    expect(index).toContain("q_embedding ? Promise.resolve(q_embedding) : startEmbed(),");
  });
});
