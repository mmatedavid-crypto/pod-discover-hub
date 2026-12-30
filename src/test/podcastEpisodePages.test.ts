import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { fetchAllEpisodes } from "@/lib/podcastEpisodePages";

const stamp = "2026-01-03T03:04:05.123456+00:00";
const id = (n: number) => "00000000-0000-4000-8000-" + n.toString(16).padStart(12, "0");
const show = id(99999);
const page = (last: number, when: string | null = stamp, n = 300) =>
  Array.from({ length: n }, (_, i) => ({ id: id(last - i), published_at: when }));
type Reply = unknown[] | "timeout" | null;

// Exercise actual PostgREST serialization against an in-memory transport.
function run(reply: (q: URLSearchParams) => Reply) {
  const calls: URLSearchParams[] = [];
  const client = createClient<Database>("https://example.invalid", "test", {
    accessToken: async () => null,
    global: {
      fetch: async (url) => {
        const q = new URL(String(url)).searchParams;
        calls.push(q);
        const data = reply(q);
        return data === "timeout"
          ? Response.json({ code: "57014", message: "statement timeout" }, { status: 400 })
          : Response.json(data);
      },
    },
  });
  return { calls, result: fetchAllEpisodes(client, show) };
}
const dated = (q: URLSearchParams) => q.getAll("published_at").includes("not.is.null");

describe("podcast detail episode pagination", () => {
  it("uses a strict unrounded date and ID boundary across ties and a concurrent newer insert", async () => {
    const source = page(302, stamp, 302);
    const original = [...source];
    const { calls, result } = run(q => {
      if (!dated(q)) return [];
      if (q.has("or")) return source.filter(row => row.id < id(3));
      const first = source.slice(0, 300);
      source.unshift({ id: id(303), published_at: "2026-01-04T00:00:00Z" });
      return first;
    });
    expect(await result).toEqual({ failed: false, rows: original });
    const dates = calls.filter(dated);
    expect(dates).toHaveLength(2);
    expect(dates[1].get("or")).toBe(`(published_at.lt.${stamp},and(published_at.eq.${stamp},id.lt.${id(3)}))`);
    for (const q of dates) {
      expect(q.get("order")).toBe("published_at.desc,id.desc");
      expect(q.getAll("published_at")[1]).toMatch(/^lte\..+Z$/);
      expect(q.getAll("published_at")).toEqual(dates[0].getAll("published_at"));
    }
    for (const q of calls) {
      expect(q.get("podcast_id")).toBe("eq." + show);
      expect(q.get("limit")).toBe("300");
      expect(q.has("offset")).toBe(false);
      expect(q.get("select")).toContain("episode_canonical_mappings_alias_episode_id_fkey(status)");
    }
  });

  it("advances past a completely filtered page and keeps inactive aliases", async () => {
    const hidden = page(400).map((row, i) => i % 2
      ? { ...row, alias_map: { status: "active" } } : { ...row, is_prefetch_placeholder: true });
    const tail = { ...page(100)[0], alias_map: { status: "inactive" } };
    const { result, calls } = run(q => !dated(q) ? [] : q.has("or") ? [tail] : hidden);
    expect(await result).toEqual({ failed: false, rows: [tail] });
    expect(calls.find(q => q.has("or"))?.get("or")).toContain("id.lt." + id(101));
  });

  it("appends undated episodes last and pages that range by ID", async () => {
    const known = page(500, stamp, 2);
    const first = page(301, null);
    const last = page(1, null, 1);
    const { result, calls } = run(q => dated(q) ? known : q.has("id") ? last : first);
    expect(await result).toEqual({ failed: false, rows: [...known, ...first, ...last] });
    const nulls = calls.filter(q => !dated(q));
    expect(nulls.map(q => q.get("order"))).toEqual(["id.desc", "id.desc"]);
    expect(nulls[0].get("published_at")).toBe("is.null");
    expect(nulls[1].get("id")).toBe("lt." + id(2));
  });

  it("retries a transient failure at the identical boundary and accepts an exact multiple", async () => {
    let count = 0;
    const rows = page(300);
    const { result, calls } = run(q => !dated(q) ? [] : !q.has("or") ? rows : ++count === 1 ? "timeout" : []);
    expect(await result).toEqual({ failed: false, rows });
    expect(count).toBe(2);
    const later = calls.filter(q => q.has("or"));
    expect(later[0].toString()).toBe(later[1].toString());
  });

  it.each(["later", "undated", "missing", "repeated", "malformed", "crossed"])(
    "never publishes a truncated list when a page is %s", async kind => {
      const first = page(500);
      const { result, calls } = run(q => {
        if (!dated(q)) return kind === "undated" ? "timeout" : kind === "crossed" ? page(500, null, 1) : [];
        if (kind === "malformed") return [...first.slice(0, 299), { id: id(201), published_at: stamp + ",id.lt.1" }];
        if (!q.has("or")) return first;
        if (kind === "later") return "timeout";
        if (kind === "missing") return null;
        return kind === "repeated" ? first : [];
      });
      expect(await result).toEqual({ failed: true, rows: [] });
      if (kind === "later") expect(calls.filter(q => q.has("or"))).toHaveLength(2);
      if (kind === "malformed") expect(calls.some(q => q.has("or"))).toBe(false);
    },
  );

  it("distinguishes an empty show from a failure", async () => {
    expect(await run(() => []).result).toEqual({ failed: false, rows: [] });
  });

  it("reports an incomplete read on reaching the page budget", async () => {
    let remaining = 12001;
    const { result, calls } = run(q => {
      if (!dated(q)) return [];
      const batch = page(remaining);
      remaining -= batch.length;
      return batch;
    });
    expect(await result).toEqual({ failed: true, rows: [] });
    expect(calls.filter(dated)).toHaveLength(40);
  });
});
