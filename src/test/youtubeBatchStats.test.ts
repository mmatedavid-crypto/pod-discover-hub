import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { YT_BATCH_STATS_URL, buildBatchStatsUrl, fetchVideoViewCounts, parseViewCount } from "../../supabase/functions/_shared/youtube-batch-stats";

const KEY = "SECRET-KEY-123";
const respond = (status: number, body: unknown) => {
  const calls: string[] = [];
  const f = (async (u: string) => { calls.push(String(u)); return new Response(typeof body === "string" ? body : JSON.stringify(body), { status }); }) as unknown as typeof fetch;
  return { f, calls };
};

describe("videos.batchGetStats helper", () => {
  it("calls the official endpoint with part=statistics, comma-separated ids and the key", async () => {
    const { f, calls } = respond(200, { items: [] });
    await fetchVideoViewCounts(["aaaaaaaaaaa", "bbbbbbbbbbb", "aaaaaaaaaaa"], KEY, f);
    const u = new URL(calls[0]);
    expect(calls).toHaveLength(1);
    expect(u.origin + u.pathname).toBe("https://youtube.googleapis.com/youtube/v3/videos:batchGetStats");
    expect(YT_BATCH_STATS_URL).toBe(u.origin + u.pathname);
    expect(u.searchParams.get("part")).toBe("statistics");
    expect(u.searchParams.get("id")).toBe("aaaaaaaaaaa,bbbbbbbbbbb");
    expect(u.searchParams.get("key")).toBe(KEY);
    expect(buildBatchStatsUrl(["x"], KEY)).not.toContain("/videos?");
  });

  it("keeps a real zero, reports omitted ids as missing and never invents a count", async () => {
    const { f } = respond(200, { items: [
      { id: "zero0000000", statistics: { viewCount: "0" } },
      { id: "big00000000", statistics: { viewCount: "5398", likeCount: "1" } },
      { id: "foreign0000", statistics: { viewCount: "77" } },
    ] });
    const r = await fetchVideoViewCounts(["zero0000000", "big00000000", "gone0000000"], KEY, f);
    if (!r.ok) throw new Error("expected ok");
    expect([...r.views]).toEqual([["zero0000000", 0], ["big00000000", 5398]]);
    expect(r.missing).toEqual(["gone0000000"]);
    expect(r.views.has("foreign0000")).toBe(false);
  });

  it("rejects malformed counts instead of turning them into zero", async () => {
    for (const bad of [undefined, null, "", "-5", "1.5", "12abc", "1e3", -1, 1.5, NaN, Infinity, "99999999999999999999", true, {}]) {
      expect(parseViewCount(bad)).toBeNull();
    }
    expect(parseViewCount("0")).toBe(0);
    expect(parseViewCount(42)).toBe(42);
    const { f } = respond(200, { items: [{ id: "a", statistics: {} }, { id: "b", statistics: { viewCount: "-1" } }, { id: "c" }] });
    const r = await fetchVideoViewCounts(["a", "b", "c"], KEY, f);
    if (!r.ok) throw new Error("expected ok");
    expect(r.views.size).toBe(0);
    expect(r.invalid.sort()).toEqual(["a", "b", "c"]);
    expect(r.missing).toEqual([]);
  });

  it("stops on 403/429 with a sanitized error and does not stop on other failures", async () => {
    const q = await fetchVideoViewCounts(["a"], KEY, respond(403, { error: { message: `key=${KEY} bad`, errors: [{ reason: "quotaExceeded" }] } }).f);
    expect(q).toEqual({ ok: false, status: 403, stop: true, error: "youtube_http_403_quotaExceeded" });
    const rl = await fetchVideoViewCounts(["a"], KEY, respond(429, "slow down").f);
    expect(rl).toMatchObject({ ok: false, status: 429, stop: true, error: "youtube_http_429" });
    const s = await fetchVideoViewCounts(["a"], KEY, respond(500, "x").f);
    expect(s).toMatchObject({ ok: false, stop: false });
    const net = await fetchVideoViewCounts(["a"], KEY, (async () => { throw new Error(`fetch failed https://x?key=${KEY}`); }) as unknown as typeof fetch);
    expect(net).toMatchObject({ ok: false, stop: false, error: "youtube_network_error" });
    for (const r of [q, rl, s, net]) expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it("makes no call without a key or with more than 50 ids", async () => {
    const { f, calls } = respond(200, { items: [] });
    expect(await fetchVideoViewCounts(["a"], "", f)).toMatchObject({ ok: false, stop: true, error: "youtube_api_key_missing" });
    const many = Array.from({ length: 51 }, (_, i) => `id${i}`);
    expect(await fetchVideoViewCounts(many, KEY, f)).toMatchObject({ ok: false, stop: true });
    expect(calls).toHaveLength(0);
  });
});

describe("both statistics collectors use only the batch endpoint", () => {
  const read = (n: string) => readFileSync(`supabase/functions/${n}/index.ts`, "utf8");
  it.each(["trendradar-youtube-collector", "youtube-views-backfill"])("%s", (n) => {
    const src = read(n);
    expect(src).toContain('from "../_shared/youtube-batch-stats.ts"');
    expect(src).toContain("fetchVideoViewCounts(chunk,");
    expect(src).not.toMatch(/youtube\/v3\/videos\?/);
    expect(src).not.toMatch(/key=\$\{/);
    expect(src).toContain("denyUntrustedCaller(req,");
  });
  it("the backfill writes only returned counts, only on the same confirmed link, never a made-up zero", () => {
    const src = read("youtube-views-backfill");
    expect(src).not.toMatch(/youtube_view_count:\s*0/);
    expect(src).not.toMatch(/viewCount\s*\|\|\s*0/);
    expect(src.match(/\.update\(/g)).toHaveLength(1);
    expect(src).toMatch(/\.eq\("status", "confirmed"\)\s*\.eq\("youtube_video_id", vid\)/);
    expect(src).not.toContain("updated_at:");
  });
  it("the snapshot collector records only validated counts and stops on quota/auth refusal", () => {
    const src = read("trendradar-youtube-collector");
    expect(src).toContain("for (const [v, n] of res.views)");
    expect(src).toContain("if (res.stop) break;");
    expect(src).not.toContain("Number(it.statistics");
  });
});
