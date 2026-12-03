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
  it("imports JUHI #25–28 once from the registered long-form feed, with no invented audio or Shorts", async () => {
    const feed = "https://www.youtube.com/feeds/videos.xml?playlist_id=UULFQntW_eIxUkKB9QVvA6YPcQ";
    const fullEpisodes = [
      ["CsN3rzOfltc", "HIPERVENTI", 25, "2026-11-08T17:00:30Z"],
      ["DuF-K42c5Jo", "4FAL", 26, "2026-11-15T17:00:01Z"],
      ["Nkya3PEnza0", "FAM", 27, "2026-11-22T17:00:35Z"],
      ["gWF7BkRF6Pg", "PARA", 28, "2026-11-29T17:00:01Z"],
    ];
    const atomEntry = (id: string, title: string, date: string, link: string) => `<entry><id>yt:video:${id}</id><title>${title}</title><published>${date}</published><link rel="alternate" href="${link}"/></entry>`;
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom">${fullEpisodes.map(([id, guest, number, date]) => atomEntry(String(id), `JUHI x ${guest} FLEX #${number}`, String(date), `https://www.youtube.com/watch?v=${id}`)).join("")}${atomEntry("abcdefghijk", "JUHI Shorts teaser", "2026-11-30T17:00:01Z", "https://www.youtube.com/shorts/abcdefghijk")}</feed>`;
    const requested: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      requested.push(url);
      return new Response(url === feed ? atom : rss(""));
    });
    const db = database();
    const registered = { ...podcast, publisher_feed_url: feed };
    const first = await fetchOne(db, registered, { upsertDuplicates: false });
    expect(first).toMatchObject({ ok: true, new: 4 });
    expect(db.episodes.map(ep => ep.guid).sort()).toEqual(fullEpisodes.map(([id]) => `yt:video:${id}`).sort());
    expect(db.episodes.every(ep => ep.audio_url === null && ep.youtube_url === ep.episode_url)).toBe(true);
    const second = await fetchOne(db, registered, { upsertDuplicates: false });
    expect(second).toMatchObject({ ok: true, new: 0 });
    expect(db.episodes).toHaveLength(4);
    expect(requested.filter(url => url === feed)).toHaveLength(2);
  });
  it("reconciles later exact publisher RSS audio into the same video episode ID and URL", async () => {
    const video = { ...known, id: "original-bookmarked-id", guid: "yt:video:Nkya3PEnza0", slug: "original-video-slug", title: "JUHI x FAM FLEX #27", published_at: "2026-11-22T17:00:35.000Z", audio_url: null, youtube_url: "https://www.youtube.com/watch?v=Nkya3PEnza0" };
    const db = database([video]);
    vi.stubGlobal("fetch", async () => new Response(rss(entry("publisher-rss-guid", video.title, "Sun, 22 Nov 2026 17:00:35 GMT").replace("</item>", '<enclosure url="https://publisher.example/flex27.mp3" type="audio/mpeg"/></item>'))));
    const result = await fetchOne(db, { ...podcast }, { upsertDuplicates: true });
    expect(result).toMatchObject({ ok: true, new: 0 });
    expect(db.episodes).toHaveLength(1);
    expect(db.episodes[0]).toMatchObject({ id: video.id, slug: video.slug, youtube_url: video.youtube_url, audio_url: "https://publisher.example/flex27.mp3" });
  });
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