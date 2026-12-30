// End-to-end offline run of the search-hybrid handler with mocked database, AI and rerankers.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as nameHelpers from "../../supabase/functions/_shared/search-name-match";
import * as personEvidence from "../../supabase/functions/_shared/search-person-evidence";
import * as exactPhrase from "../../supabase/functions/_shared/search-exact-phrase";
import * as temporal from "../../supabase/functions/_shared/search-temporal";
import * as podcastPin from "../../supabase/functions/_shared/search-podcast-pin";
import * as nameWindows from "../../supabase/functions/_shared/search-name-windows";
import * as termCoverage from "../../supabase/functions/_shared/search-term-coverage";
import * as complex from "../../supabase/functions/_shared/search-complex";
import * as publisherTranscript from "../../supabase/functions/_shared/search-publisher-transcript";
import * as guards from "../../supabase/functions/search-hybrid/visitor-guards";

const source = readFileSync("supabase/functions/search-hybrid/index.ts", "utf8");
const code = ts.transpileModule(source.replace(/^import[\s\S]*?from\s+"[^"]+";\r?$/gm, ""), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

const SENTINEL = "PRIVATE_TRANSCRIPT_SENTINEL_7f3a";
const TEST_AGENT = "a".repeat(32);
const podcast = { id: "p1", slug: "gasztro", title: "Gasztro műsor", language: "hu", language_decision: "accept_hungarian", rss_status: "active" };
const EMB = Array.from({ length: 768 }, () => 0.01);
const UNDERSTANDING = { intent: "topic", core_topic: "gulyásleves", entities: [], synonyms: [], must: [], __uv: 99 };

type Options = {
  bot?: boolean; chunkAug?: boolean; cacheRow?: Record<string, unknown> | null; cacheDelayMs?: number;
  spelling?: { from: string; to: string }; noHits?: boolean; recentRpc?: (signal: AbortSignal) => Promise<unknown>;
  exhausted?: boolean;
  recentPilot?: unknown; pilotRpc?: (signal: AbortSignal) => Promise<unknown>; trusted?: boolean;
  checkedRpc?: (signal: AbortSignal) => Promise<unknown>;
};

function endpoint(options: Options = {}) {
  const episodes = Array.from({ length: 14 }, (_, i) => ({
    id: `ep${i + 1}`, slug: `ep${i + 1}`, podcast_id: "p1", title: `Gulyásleves titka ${i + 1}. rész`,
    description: "A gulyásleves titka és a jó alaplé.", summary: "gulyásleves titka", ai_summary: "A gulyásleves titka.",
    published_at: `2026-11-${String(10 + i).padStart(2, "0")}T08:00:00Z`, people: [], podcasts: podcast,
  }));
  episodes.push({ ...episodes[0], id: "chunk-ep", slug: "chunk-ep", title: "Konyhai beszélgetés", published_at: "2026-10-01T08:00:00Z" });
  if (options.recentRpc || options.checkedRpc) episodes.push({ ...episodes[0], id: "recent-ep", slug: "recent-ep", published_at: new Date().toISOString() });
  const tables: Record<string, any[]> = {
    episodes,
    app_settings: [{ key: "search_engine", value: { default_engine: "v13", chunk_aug_enabled: !!options.chunkAug, understanding_version: 4, ranking_version: 8, recent_pilot: options.recentPilot } }],
    search_query_cache: options.cacheRow ? [options.cacheRow] : [],
  };
  const writes: Array<{ table: string; op: string; payload: any }> = [];
  const rpcs: Array<{ name: string; args: any }> = [];
  function builder(table: string) {
    const filters: ((row: any) => boolean)[] = [];
    let write = false;
    const b: any = {};
    for (const m of ["select", "order", "limit", "or", "like", "ilike", "gte", "lte", "gt", "lt", "not", "is", "textSearch", "range", "abortSignal", "filter", "contains", "overlaps"]) b[m] = () => b;
    b.eq = (key: string, value: any) => { if (!key.includes(".")) filters.push((row) => row[key] === value); return b; };
    b.neq = (key: string, value: any) => { filters.push((row) => row[key] !== value); return b; };
    b.in = (key: string, values: any[]) => { if (!key.includes(".")) filters.push((row) => values.includes(row[key])); return b; };
    for (const op of ["update", "upsert", "insert", "delete"]) b[op] = (payload: any) => { write = true; writes.push({ table, op, payload }); return b; };
    const rows = () => write ? [] : (tables[table] || []).filter((row) => filters.every((test) => test(row)));
    const delay = table === "search_query_cache" && options.cacheDelayMs ? options.cacheDelayMs : 0;
    const settle = <T,>(v: T) => new Promise<T>((r) => (delay ? setTimeout(() => r(v), delay) : r(v)));
    b.then = (resolve: any, reject?: any) => settle({ data: rows(), error: null }).then(resolve, reject);
    b.maybeSingle = () => settle({ data: rows()[0] || null, error: null });
    b.single = b.maybeSingle;
    return b;
  }
  const rpc = (name: string, args: any) => {
    rpcs.push({ name, args });
    if (name === "search_episodes_recent_v1" && options.recentRpc) return { abortSignal: options.recentRpc };
    if (name === "search_episodes_recent_pilot_v1" && options.pilotRpc) return { abortSignal: options.pilotRpc };
    if (name === "search_episodes_recent_checked_v1" && options.checkedRpc) return { abortSignal: options.checkedRpc };
    let data: any = [];
    if (name === "token_idf") data = (args?.p_tokens || []).map((token: string) => ({ token, df: options.spelling?.from === token ? 0 : 500 }));
    if (name === "suggest_token_corrections" && options.spelling) data = [{ token: options.spelling.from, suggestion: options.spelling.to, similarity: 0.9 }];
    if (name === "search_episodes_hybrid") data = options.noHits ? [] : episodes.slice(0, 14).map((e, i) => ({ episode_id: e.id, lex_score: 1 - i * 0.01, sem_score: 0.9 - i * 0.01, hybrid_score: 0.95 - i * 0.01 }));
    if (name === "search_episode_chunks") data = [{
      episode_id: "chunk-ep", similarity: 0.83, best_source: SENTINEL, chunk_idx: 4, content_snippet: SENTINEL, content: SENTINEL,
      timestamp_start_seconds: 1324, timestamp_end_seconds: 1390, segment_start_idx: 3, segment_end_idx: 9,
      source_transcript_model: SENTINEL, chunking_method: SENTINEL,
    }];
    const r: any = { then: (res: any, rej?: any) => Promise.resolve({ data, error: null }).then(res, rej) };
    for (const m of ["abortSignal", "limit", "select", "order"]) r[m] = () => r;
    return r;
  };
  const understand = vi.fn(async () => ({ ...UNDERSTANDING }));
  const cohere = vi.fn(async (_s: unknown, _q: string, c: Array<{ id: string }>) => ({ ids: c.map((x) => x.id).reverse(), latency_ms: 5 }));
  const lovableAI = vi.fn(async () => { throw new Error("no model in tests"); });
  const hyde = vi.fn(async () => null);
  const fetchMock = vi.fn(async (url: string) => {
    if (String(url).includes("/embeddings")) return new Response(JSON.stringify({ data: [{ embedding: EMB }] }), { status: 200 });
    return new Response("{}", { status: 500 });
  });
  const warn = vi.fn();
  const log = vi.fn();
  let handler: (req: Request) => Promise<Response>;
  runInNewContext(code, {
    ...nameHelpers, ...personEvidence, ...exactPhrase, ...temporal, ...podcastPin, ...nameWindows, ...termCoverage, ...complex, ...publisherTranscript, ...guards,
    createClient: () => ({ from: builder, rpc }),
    detectBot: () => ({ isBot: !!options.bot, ua: "test", reason: options.bot ? "ua" : "" }),
    takePublicAiCall: async () => !options.exhausted,
    loadCuratedSynonyms: () => Promise.resolve({ matched_terms: [], expansions: [] }),
    understandQuery: understand, callLovableAI: lovableAI, cohereRerank: cohere, getHydeExpansion: hyde,
    detectAdjNounTopic: () => null, buildExpandedQuery: (q: string) => q, blendEmbeddings: (a: unknown) => a,
    fetch: fetchMock,
    Deno: { env: { get: (name: string) => name === "AGENT_SEARCH_KEY" ? TEST_AGENT : "test" }, serve: (callback: typeof handler) => { handler = callback; } },
    Request, Response, URL, Headers, AbortController, AbortSignal, setTimeout, clearTimeout, TextEncoder, TextDecoder, crypto,
    console: { log, warn, error: () => {} },
  });
  return {
    run: async (body: Record<string, unknown>) => {
      const response = await handler(new Request("https://example.test/search-hybrid", {
        method: "POST", body: JSON.stringify({ limit: 20, ...body }),
        headers: options.trusted ? { "x-podiverzum-agent-key": TEST_AGENT } : {},
      }));
      const text = await response.text();
      await new Promise((r) => setTimeout(r, 20)); // let fire-and-forget cache writes land
      return { response, text, result: JSON.parse(text) };
    },
    understand, cohere, lovableAI, hyde, fetchMock, writes, rpcs, warn,
    pilotLogs: () => log.mock.calls.filter(([key]) => key === "recent-pilot"),
    embedCalls: () => fetchMock.mock.calls.filter((c) => String(c[0]).includes("/embeddings")).length,
    cacheWrites: () => writes.filter((w) => w.table === "search_query_cache"),
    hitCalls: () => rpcs.filter((r) => r.name === "record_search_cache_hit_v1"),
  };
}

const Q = "gulyásleves titka";
const freshCache = (over: Record<string, unknown> = {}) => ({
  q_norm: Q, understanding: { ...UNDERSTANDING }, embedding: JSON.stringify(EMB),
  updated_at: new Date(Date.now() - 3600 * 1000).toISOString(), rerank: null, rerank_updated_at: null, hits: 5, ...over,
});

const modelCalls = (e: ReturnType<typeof endpoint>) => e.fetchMock.mock.calls.length - e.embedCalls() + e.lovableAI.mock.calls.length;
const idsOf = (result: any) => result.episodes.map((x: any) => x.id);

describe("search-hybrid handler (offline mocks)", () => {
  describe("recent window", () => {
    const request = { q: "gulyásleves mostanában", rerank: false };
    const row = { episode_id: "recent-ep", score: 0.02, lex_rank: 1, sem_rank: 0 };

    describe("server-checked 90-day search", () => {
      const recentPilot = { mode: "checked_v1", percent: 100 };
      const ok = async () => ({ data: [row], error: null });
      const verified = { ...row, result_count: 1 };
      const checkedOk = async () => ({ data: [verified], error: null });
      const calls = (e: ReturnType<typeof endpoint>) => e.rpcs.filter(r => r.name.startsWith("search_episodes_recent_"));
      beforeEach(() => { vi.spyOn(Math, "random").mockReturnValue(0); });
      afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

      it("leaves time for a single fallback even when both transports ignore cancellation", async () => {
        vi.useFakeTimers();
        const stuck = () => vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
        const original = stuck(), legacy = stuck(), checked = stuck();
        const pending = guards.fetchRecentWithPilot(original, legacy,
          { config: recentPilot, visitor: true, windowDays: 90, lang: "hu", embedding: EMB, timeoutMs: 1500 },
          () => { throw Error("logging failure"); }, checked);
        await vi.advanceTimersByTimeAsync(699);
        expect(original).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(checked.mock.calls[0][0].aborted).toBe(true);
        expect(original).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(799);
        expect(original.mock.calls[0][0].aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(await pending).toBeNull();
        expect(original.mock.calls[0][0].aborted).toBe(true);
        expect(legacy).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
      });

      it("honours the first stage boundary and never requires a second draw for full coverage", async () => {
        const original = vi.fn(ok), checked = vi.fn(checkedOk), legacy = vi.fn(ok);
        const options = { visitor: true, windowDays: 90, lang: "hu", embedding: EMB, timeoutMs: 2500 };
        vi.mocked(Math.random).mockReturnValue(0.25);
        await guards.fetchRecentWithPilot(original, legacy,
          { ...options, config: { ...recentPilot, percent: 25 } }, vi.fn(), checked);
        expect(original).toHaveBeenCalledTimes(1);
        expect(checked).not.toHaveBeenCalled();
        vi.mocked(Math.random).mockReturnValue(0.99999);
        const safe = await guards.fetchRecentWithPilot(original, legacy, { ...options, config: recentPilot }, vi.fn(), checked);
        expect(safe).toEqual([row]);
        expect(checked).toHaveBeenCalledTimes(1);
        expect(original).toHaveBeenCalledTimes(1);
        expect(legacy).not.toHaveBeenCalled();
      });

      it.each([25, 100])("uses only the checked RPC for a sampled visitor at %i%%", async (percent) => {
        const checkedRpc = async () => ({ data: [{ ...verified, private: SENTINEL }], error: null });
        const e = endpoint({ recentPilot: { ...recentPilot, percent }, checkedRpc });
        const { response, text, result } = await e.run(request);
        expect(response.status).toBe(200);
        expect(calls(e).map(r => r.name)).toEqual(["search_episodes_recent_checked_v1"]);
        expect(calls(e)[0].args).toEqual({
          q: expect.stringContaining("gulyasleves"), q_embedding: JSON.stringify(EMB), p_since: result.temporal_intent.since,
        });
        expect(result.temporal_intent.window_days).toBe(90);
        expect(idsOf(result)[0]).toBe("recent-ep");
        expect(text).not.toContain(SENTINEL);
        expect(text).not.toContain('"result_count"');
        expect(e.embedCalls()).toBe(1);
        expect(e.cohere).not.toHaveBeenCalled();
        expect(result.reranked).toBe(false);
      });

      it("preserves the original episode order and reranking when enabled", async () => {
        const original = endpoint({ recentRpc: ok });
        const checked = endpoint({ recentPilot, checkedRpc: checkedOk });
        const body = { ...request, rerank: true };
        const baseline = await original.run(body);
        const { result } = await checked.run(body);
        expect(calls(checked).map(r => r.name)).toEqual(["search_episodes_recent_checked_v1"]);
        expect(calls(checked)[0].args.q).toBe(calls(original)[0].args.q);
        expect(idsOf(result)).toEqual(idsOf(baseline.result));
        expect(result.reranked).toBe(baseline.result.reranked);
        expect(checked.cohere).toHaveBeenCalledTimes(original.cohere.mock.calls.length);
      });

      it.each([
        ["empty list", async () => ({ data: [], error: null })],
        ["rejected read", async () => { throw Error(SENTINEL); }],
        ["RPC error", async () => ({ data: [verified], error: { message: SENTINEL } })],
        ["malformed payload", async () => ({ data: {}, error: null })],
        ["truncated list", async () => ({ data: [{ ...row, result_count: 2 }], error: null })],
        ["corrupt row", async () => ({ data: [{ ...verified, episode_id: "" }], error: null })],
      ] as const)("retries only the original with the same parameters after %s", async (_, checkedRpc) => {
        const e = endpoint({ recentPilot, checkedRpc, recentRpc: ok });
        const { response, result, text } = await e.run(request);
        const attempts = calls(e);
        expect(attempts.map(r => r.name)).toEqual(["search_episodes_recent_checked_v1", "search_episodes_recent_v1"]);
        expect(attempts[1].args).toEqual({ ...attempts[0].args, lang: "hu", limit_n: 60 });
        expect(response.status).toBe(200);
        expect(idsOf(result)[0]).toBe("recent-ep");
        expect(e.embedCalls()).toBe(1);
        expect(result.reranked).toBe(false);
        expect(text).not.toContain(SENTINEL);
      });

      it("ignores client overrides, incompatible server flags and ineligible requests", async () => {
        for (const opts of [
          { recentPilot: undefined }, { recentPilot: { ...recentPilot, percent: 40 } },
          { recentPilot: { ...recentPilot, until_ms: Date.now() + 60_000 } },
          { bot: true }, { trusted: true }, { exhausted: true }, { lang: null }, { lang: "en" }, { q: "gulyásleves a héten" },
        ]) {
          const e = endpoint({ recentPilot, recentRpc: ok, checkedRpc: checkedOk, ...opts });
          const { response } = await e.run({ ...request, ...opts, recent_pilot: recentPilot });
          expect(response.status).toBe(200);
          expect(calls(e).map(r => r.name)).toEqual(["search_episodes_recent_v1"]);
        }
      });
    });

    describe("guarded 90-day pilot", () => {
      const config = () => ({ percent: 5, until_ms: Date.now() + 60_000 });
      const eligible = () => ({ config: config(), visitor: true, windowDays: 90, lang: "hu", embedding: EMB, timeoutMs: 1500 });
      const ok = async () => ({ data: [row], error: null });
      beforeEach(() => { vi.spyOn(Math, "random").mockReturnValue(0); });
      afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

      it("uses the same request and logs only an outcome, without another embedding", async () => {
        const e = endpoint({ recentPilot: config(), recentRpc: ok, pilotRpc: async () => ({ data: [{ ...row, private: SENTINEL }], error: null }) });
        const { text, result } = await e.run(request);
        const calls = e.rpcs.filter(r => r.name.startsWith("search_episodes_recent_"));
        expect(calls.map(r => r.name)).toEqual(["search_episodes_recent_v1", "search_episodes_recent_pilot_v1"]);
        const { lang, limit_n, ...payload } = calls[0].args;
        expect([lang, limit_n]).toEqual(["hu", 60]);
        expect(calls[1].args).toEqual(payload);
        expect(JSON.parse(payload.q_embedding)).toEqual(EMB);
        expect(e.embedCalls()).toBe(1);
        expect(e.pilotLogs()).toEqual([["recent-pilot", "matched"]]);
        expect(idsOf(result)[0]).toBe("recent-ep");
        expect(text).not.toContain(SENTINEL);
        expect(text).not.toContain("recent_pilot");
      });

      it("ignores request overrides and skips bots, agents, other languages and windows", async () => {
        for (const opts of [{ recentPilot: undefined }, { bot: true }, { trusted: true }, { q: "gulyásleves a héten" }, { lang: null }]) {
          const e = endpoint({ recentPilot: config(), recentRpc: ok, ...opts });
          await e.run({ ...request, ...opts, recent_pilot: config() });
          expect(e.rpcs.some(r => r.name === "search_episodes_recent_pilot_v1")).toBe(false);
          expect(e.pilotLogs()).toEqual([]);
        }
      });

      it("requires a bounded unexpired sample, enough time and a valid vector", async () => {
        const trial = vi.fn(ok);
        const report = vi.fn();
        for (const override of [
          { config: { ...config(), percent: 6 } }, { config: { ...config(), percent: "5" } },
          { config: { ...config(), until_ms: Date.now() } }, { config: { percent: 5 } }, { timeoutMs: 1499 },
          { embedding: null }, { embedding: EMB.slice(1) }, { embedding: EMB.map(() => 0) },
          { embedding: [NaN, ...EMB.slice(1)] }, { embedding: [Infinity, ...EMB.slice(1)] },
        ]) {
          expect(await guards.fetchRecentWithPilot(ok, trial, { ...eligible(), ...override }, report)).toEqual([row]);
        }
        vi.mocked(Math.random).mockReturnValue(0.05);
        await guards.fetchRecentWithPilot(ok, trial, eligible(), report);
        expect(trial).not.toHaveBeenCalled();
        expect(report).not.toHaveBeenCalled();
      });

      it("keeps all original candidates on drift, missing data or failed reads", async () => {
        const other = { ...row, episode_id: "ep1", sem_rank: 2 };
        const original = [row, other];
        const baseline = async () => ({ data: original, error: null });
        for (const data of [
          [], [row], [other, row], [row, { ...other, episode_id: "unknown" }],
          [row, { ...other, score: 0.021 }], [row, { ...other, sem_rank: 3 }],
          [row, { ...other, lex_rank: 2 }], [row, { ...other, lex_rank: "1" }],
        ]) {
          const report = vi.fn();
          expect(await guards.fetchRecentWithPilot(baseline, async () => ({ data, error: null }), eligible(), report)).toBe(original);
          expect(report).not.toHaveBeenCalledWith("matched");
        }
        for (const pilotRpc of [async () => { throw Error(SENTINEL); }, async () => ({ data: [row], error: { message: SENTINEL } })]) {
          const e = endpoint({ recentPilot: config(), recentRpc: ok, pilotRpc });
          const { result, text } = await e.run(request);
          expect(idsOf(result)[0]).toBe("recent-ep");
          expect(result.degraded_for_latency).toBe(false);
          expect(text).not.toContain(SENTINEL);
          expect(e.pilotLogs()).toEqual([["recent-pilot", "unavailable"]]);
        }
      });

      it("uses only the four verified fields and never replaces an unavailable original", async () => {
        const trial = async () => ({ data: [{ ...row, extra: SENTINEL }], error: null });
        const report = vi.fn();
        expect(await guards.fetchRecentWithPilot(ok, trial, eligible(), report)).toEqual([row]);
        expect(await guards.fetchRecentWithPilot(async () => ({ data: [], error: null }), trial, eligible(), report)).toEqual([]);
        expect(await guards.fetchRecentWithPilot(async () => { throw Error(); }, trial, eligible(), report)).toBeNull();
        expect(report.mock.calls.flat()).toEqual(["matched", "original-unavailable", "original-unavailable"]);
      });

      it.each([[10, 110], [550, 600], [900, 600]])("aborts a stalled pilot with a %i ms original after %i ms", async (liveMs, cutoff) => {
        vi.useFakeTimers();
        const report = vi.fn();
        const trial = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
        const pending = guards.fetchRecentWithPilot(async () => {
          await new Promise(resolve => setTimeout(resolve, liveMs));
          return ok();
        }, trial, eligible(), report);
        expect(trial).toHaveBeenCalledTimes(1);
        const signal = trial.mock.calls[0][0];
        await vi.advanceTimersByTimeAsync(cutoff - 1);
        expect(signal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(signal.aborted).toBe(true);
        if (liveMs > cutoff) {
          expect(report).not.toHaveBeenCalled();
          await vi.advanceTimersByTimeAsync(liveMs - cutoff);
        }
        expect(await pending).toEqual([row]);
        expect(report).toHaveBeenCalledWith("unavailable");
        expect(vi.getTimerCount()).toBe(0);
      });
    });

    it("keeps successful candidates in order, deduplicates and accepts empty windows", async () => {
      const recentRpc = vi.fn(async (_signal: AbortSignal) => ({ data: [row, { ...row, episode_id: "ep1" }], error: null }));
      const e = endpoint({ recentRpc });
      const { result } = await e.run(request);
      expect(recentRpc).toHaveBeenCalledTimes(1);
      expect(recentRpc.mock.calls[0][0].aborted).toBe(false);
      expect(result.degraded_for_latency).toBe(false);
      expect(result.temporal_intent.candidates).toBe(1);
      const empty = await endpoint({ recentRpc: async () => ({ data: [], error: null }) }).run(request);
      expect(empty.result.degraded_for_latency).toBe(false);
      expect(empty.result.temporal_intent.candidates).toBe(0);
      expect(idsOf(result)).toEqual(["recent-ep", ...idsOf(empty.result)]);
    });

    it("aborts the only recent request at the deadline even if it never settles", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const recentRpc = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
        const e = endpoint({ recentRpc });
        const pending = e.run(request);
        await vi.advanceTimersByTimeAsync(2499);
        expect(recentRpc).toHaveBeenCalledTimes(1);
        const signal = recentRpc.mock.calls[0][0];
        expect(signal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(signal.aborted).toBe(true);
        await vi.runAllTimersAsync();
        const { response, result } = await pending;
        expect(response.status).toBe(200);
        expect(result.degraded_for_latency).toBe(true);
        expect(result.temporal_intent.candidates).toBe(0);
        expect(idsOf(result)).toHaveLength(14);
        expect(e.rpcs.filter((r) => r.name === "search_episodes_recent_v1")).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([
      ["rejection", async () => { throw new Error(SENTINEL); }],
      ["RPC error", async () => ({ data: [row], error: { message: SENTINEL } })],
      ["malformed payload", async () => ({ data: {}, error: null })],
      ["malformed row", async () => ({ data: [row, { ...row, episode_id: "" }], error: null })],
    ] as const)("keeps all-time results and marks degradation on %s", async (_, recentRpc) => {
      const e = endpoint({ recentRpc });
      const { response, result, text } = await e.run(request);
      expect(response.status).toBe(200);
      expect(result.degraded_for_latency).toBe(true);
      expect(result.temporal_intent.candidates).toBe(0);
      expect(idsOf(result)).toHaveLength(14);
      expect(e.rpcs.filter((r) => r.name === "search_episodes_recent_v1")).toHaveLength(1);
      expect(text).not.toContain(SENTINEL);
      expect(e.warn.mock.calls.flat().map(String).join()).not.toContain(SENTINEL);
    });
  });

  it("privacy: chunk augmentation on never sends chunk text or private metadata, and keeps the timestamp jump", async () => {
    const e = endpoint({ chunkAug: true });
    const { response, text, result } = await e.run({ q: Q });
    expect(response.status).toBe(200);
    expect(e.rpcs.some((r) => r.name === "search_episode_chunks")).toBe(true);
    expect(result.chunk_augmented).toBe(1);
    const hit = result.episodes.find((x: any) => x.id === "chunk-ep");
    expect(hit.chunk_match).toEqual({ source: "chunk", similarity: 0.83, chunk_idx: 4, timestamp_start_seconds: 1324, timestamp_end_seconds: 1390 });
    expect(text).not.toContain(SENTINEL);
    for (const banned of ["content_snippet", "source_transcript_model", "segment_start_idx", "segment_end_idx", "chunking_method", "chunk_source"]) {
      expect(text).not.toContain(banned);
    }
  });

  it("flag off (current setting): no chunk lookup and no chunk_match", async () => {
    const e = endpoint();
    const { text } = await e.run({ q: Q });
    expect(e.rpcs.some((r) => r.name === "search_episode_chunks")).toBe(false);
    expect(text).not.toContain("chunk_match");
  });

  it("normal visitor: Cohere runs once, reorders, and is reported as reranked", async () => {
    const e = endpoint();
    const { result } = await e.run({ q: Q });
    expect(e.cohere).toHaveBeenCalledTimes(1);
    expect(result.cohere_used).toBe(true);
    expect(result.reranked).toBe(true);
    expect(idsOf(result)[0]).toBe("ep14");
    expect(modelCalls(e)).toBe(0); // no Gemini rerank on top of Cohere
  });

  it("rerank:false: no Cohere and no Gemini rerank, original order kept", async () => {
    const e = endpoint();
    const { result } = await e.run({ q: Q, rerank: false });
    expect(e.cohere).toHaveBeenCalledTimes(0);
    expect(modelCalls(e)).toBe(0);
    expect(result.cohere_used).toBe(false);
    expect(result.reranked).toBe(false);
    expect(result.degraded_for_latency).toBe(false);
    expect(idsOf(result)[0]).toBe("ep1");
  });

  it("only the trusted internal request can lift the crawler gate, even at the visitor cap", async () => {
    const internal = endpoint({ bot: true, trusted: true, exhausted: true });
    await internal.run({ q: Q });
    expect(internal.understand).toHaveBeenCalledTimes(1);
    expect(internal.embedCalls()).toBe(1);

    const capped = endpoint({ exhausted: true });
    const { response, result } = await capped.run({ q: Q });
    expect(response.status).toBe(200);
    const searches = capped.rpcs.filter(r => r.name === "search_episodes_hybrid");
    expect(searches.length).toBeGreaterThan(0);
    expect(searches[0].args.q).toContain(Q);
    expect(searches.every(r => r.args.q_embedding === null)).toBe(true);
    expect(idsOf(result)).toContain("ep1");
    expect(result.semantic).toBe(false);
    expect(capped.understand).not.toHaveBeenCalled();
    expect(capped.embedCalls()).toBe(0);
    expect(modelCalls(capped)).toBe(0);
    expect(capped.hyde).not.toHaveBeenCalled();
    expect(capped.cohere).not.toHaveBeenCalled();
    expect(capped.cacheWrites()).toEqual([]);
    expect(capped.hitCalls()).toEqual([]);
    expect(result.reranked).toBe(false);
  });

  it("bot: no reranker, no model call, no cache write and no hit counter", async () => {
    const e = endpoint({ bot: true, cacheRow: freshCache({ q_norm: "gulyasleves titka" }) });
    const { result } = await e.run({ q: Q });
    expect(e.cohere).toHaveBeenCalledTimes(0);
    expect(e.understand).toHaveBeenCalledTimes(0);
    expect(e.fetchMock).toHaveBeenCalledTimes(0);
    expect(result.reranked).toBe(false);
    expect(e.cacheWrites()).toEqual([]);
    expect(e.hitCalls()).toEqual([]);
  });

  it("cold query: understand and embed start once each and the row is written once", async () => {
    const e = endpoint();
    const { result } = await e.run({ q: Q });
    expect(result.cache_hit).toBe(false);
    expect(e.understand).toHaveBeenCalledTimes(1);
    expect(e.embedCalls()).toBe(1);
    expect(e.cacheWrites().map((w) => w.op)).toEqual(["upsert"]);
    expect(e.hitCalls()).toEqual([]);
  });

  it("fresh cache hit: no understand/embed call, one atomic hit, updated_at and hits not rewritten", async () => {
    const e = endpoint({ cacheRow: freshCache({ q_norm: "gulyasleves titka" }) });
    const { result, text } = await e.run({ q: Q });
    expect(result.cache_hit).toBe(true);
    expect(result.semantic).toBe(true);
    expect(e.understand).toHaveBeenCalledTimes(0);
    expect(e.embedCalls()).toBe(0);
    expect(e.hitCalls()).toEqual([{ name: "record_search_cache_hit_v1", args: { p_q_norm: "gulyasleves titka" } }]);
    expect(e.cacheWrites()).toEqual([]);
    expect(text).not.toContain("q_norm");
  });

  it("fresh cache without an embedding: only the embedding is requested", async () => {
    const e = endpoint({ cacheRow: freshCache({ q_norm: "gulyasleves titka", embedding: null }) });
    const { result } = await e.run({ q: Q });
    expect(result.cache_hit).toBe(true);
    expect(e.understand).toHaveBeenCalledTimes(0);
    expect(e.embedCalls()).toBe(1);
  });

  it("expired or old-version cache row counts as cold", async () => {
    const old = endpoint({ cacheRow: freshCache({ q_norm: "gulyasleves titka", updated_at: new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString() }) });
    expect((await old.run({ q: Q })).result.cache_hit).toBe(false);
    expect([old.understand.mock.calls.length, old.embedCalls(), old.hitCalls().length]).toEqual([1, 1, 0]);
    const stale = endpoint({ cacheRow: freshCache({ q_norm: "gulyasleves titka", understanding: { ...UNDERSTANDING, __uv: 1 } }) });
    expect((await stale.run({ q: Q })).result.cache_hit).toBe(false);
    expect(stale.understand).toHaveBeenCalledTimes(1);
  });

  it("slow cache read: the calls start in parallel after the bounded wait, never twice, cached values still win", async () => {
    const e = endpoint({ cacheRow: freshCache({ q_norm: "gulyasleves titka" }), cacheDelayMs: 600 });
    const { result } = await e.run({ q: Q });
    expect(result.cache_hit).toBe(true);
    expect(e.understand).toHaveBeenCalledTimes(1);
    expect(e.embedCalls()).toBe(1);
    expect(e.hitCalls()).toHaveLength(1);
    expect(e.cacheWrites()).toEqual([]);
  });

  it("bot: spelling stays lexical without a rewritten-query or sector embedding, and is not latency-degraded", async () => {
    const spelling = { from: "gulyasleves", to: "gulyaslevest" };
    const bot = endpoint({ bot: true, spelling });
    const { result } = await bot.run({ q: spelling.from });
    expect(result.spell_corrections).toEqual([spelling]);
    expect(bot.rpcs.find((r) => r.name === "search_episodes_hybrid")?.args.q).toBe(spelling.to);
    expect(bot.embedCalls()).toBe(0);
    expect(result.degraded_for_latency).toBe(false);

    const sector = endpoint({ bot: true, noHits: true });
    await sector.run({ q: "BTC" });
    expect(sector.embedCalls()).toBe(0);

    const visitor = endpoint({ spelling });
    await visitor.run({ q: spelling.from });
    expect(visitor.embedCalls()).toBe(2);
  });
});
