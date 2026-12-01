import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fetchOne } from "../../supabase/functions/_shared/fetch-one";

declare global {
  var Deno: { env: { get(name: string): string | undefined } };
}

function database(initial: any[] = [], failIdentity = false) {
  const episodes = [...initial];
  const writes: any[] = [];
  const from = (table: string) => {
    let operation = "select", payload: any, selection = "";
    const filters: Array<(row: any) => boolean> = [];
    const execute = () => {
      if (operation === "update") { writes.push({ table, payload }); return { data: [], error: null }; }
      if (operation === "upsert") {
        if (table === "episodes") for (const row of payload) {
          const existing = episodes.find(ep => ep.slug === row.slug);
          if (existing) Object.assign(existing, row); else episodes.push(row);
        }
        return { data: [], error: null };
      }
      if (table !== "episodes") return { data: [], error: null };
      return { data: episodes.filter(row => filters.every(filter => filter(row))), error: failIdentity && selection === "guid, slug" ? { message: "lookup failed" } : null };
    };
    const query: any = {
      select: (value: string) => { selection = value; return query; },
      eq: (key: string, value: any) => { filters.push(row => row[key] === value); return query; },
      in: (key: string, values: any[]) => { filters.push(row => values.includes(row[key])); return query; },
      is: (key: string, value: any) => { filters.push(row => row[key] === value); return query; },
      like: () => { filters.push(() => false); return query; },
      maybeSingle: async () => ({ data: null, error: null }),
      update: (value: any) => { operation = "update"; payload = value; return query; },
      upsert: (value: any) => { operation = "upsert"; payload = value; return query; },
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
    };
    return query;
  };
  return { from, episodes, writes };
}
const podcast = { id: "show", rss_url: "https://publisher.example/rss", language: "hu", rss_status: "active" };
const known = { podcast_id: "show", slug: "existing", guid: "known", title: "Known episode", published_at: "2026-11-29T17:00:01.000Z", audio_url: "https://publisher.example/original.mp3" };
const rss = (items: string) => `<rss><channel><language>hu</language>${items}</channel></rss>`;
const entry = (guid: string, title: string, date: string) => `<item><guid>${guid}</guid><title>${title}</title><pubDate>${date}</pubDate></item>`;
// jsdom lacks the Deno/native timeout constructor; network itself is mocked.
beforeEach(() => vi.stubGlobal("AbortSignal", { timeout: () => new AbortController().signal }));
afterEach(() => vi.unstubAllGlobals());

describe("normal ingestion publisher reconciliation", () => {
  it("backfills a missing item behind known newest items without raising the new-item cap", async () => {
    const db = database([known]);
    vi.stubGlobal("fetch", async () => new Response(rss(entry("known", "Known episode", "Sun, 29 Nov 2026 17:00:01 GMT") + entry("missing", "Older missing episode", "Sun, 22 Nov 2026 17:00:35 GMT"))));
    const result = await fetchOne(db, { ...podcast }, { episodeCap: 1, upsertDuplicates: false });
    expect(result.error).toBeUndefined();
    expect(result).toMatchObject({ ok: true, new: 1 });
    expect(db.episodes).toHaveLength(2);
    expect(db.episodes[0].audio_url).toBe(known.audio_url);
    expect(result.feed_reconciliation?.missing_items).toBe(0);
  });
  it("never lets a video-only supplement erase the existing audio or create a twin", async () => {
    const db = database([known]);
    vi.stubGlobal("fetch", async (url: string) => new Response(url.includes("youtube.com")
      ? '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>yt:video:gWF7BkRF6Pg</id><title>Known episode</title><published>2026-11-29T17:00:01Z</published><link rel="alternate" href="https://www.youtube.com/watch?v=gWF7BkRF6Pg"/></entry></feed>'
      : rss(entry("known", "Known episode", "Sun, 29 Nov 2026 17:00:01 GMT"))));
    const result = await fetchOne(db, { ...podcast, publisher_feed_url: "https://www.youtube.com/feeds/videos.xml?playlist_id=PL3vWFUHgGQ9NNC5xVyzeyYJTCpVX1TPYc" }, { upsertDuplicates: false });
    expect(result.ok).toBe(true);
    expect(result.feed_reconciliation?.supplemental_status).toBe("available");
    expect(db.episodes).toHaveLength(1);
    expect(db.episodes[0].audio_url).toBe(known.audio_url);
  });
  it("does not insert guessed duplicates when the identity lookup fails", async () => {
    const db = database([known], true);
    vi.stubGlobal("fetch", async () => new Response(rss(entry("known", "Known episode", "Sun, 29 Nov 2026 17:00:01 GMT"))));
    const result = await fetchOne(db, { ...podcast });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("feed identity lookup failed");
    expect(db.episodes).toHaveLength(1);
  });
});