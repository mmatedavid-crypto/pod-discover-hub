import { describe, expect, it, vi } from "vitest";
import { readCheckedCatalog } from "../../supabase/functions/prerender/checked-catalog";

const cutoff = "2026-12-30T12:00:00.123456Z";
const parent = {
  id: "2181c6b7-b682-465b-8dd1-779406300ec9", title: "Műsor", display_title: null,
  slug: "musor", image_url: null, language: "hu", language_decision: "accept_hungarian",
  rss_status: "failed", rss_url: "https://example.test/musor.xml",
};
const show = {
  ...parent, description: "Leírás", summary: null, website_url: null, seo_title: null,
  seo_description: null, category: null, hosts: ["Műsorvezető"],
};
const latest = {
  id: "8bfad078-e92e-4e8d-b10b-55827e077249", title: "Első", display_title: null, slug: "elso",
  published_at: "2026-12-30T13:00:00.123456+01:00", ai_summary: null,
  summary: null, description: null, companies: null, people: ["Riporter"], topics: [],
};
const earlier = {
  ...latest, id: "73bfe121-8042-4537-87e0-3daa69c7bf10", slug: "masodik",
  published_at: "2026-12-30T12:00:00.123455+00:00",
};
const episode = {
  ...latest, podcast_id: parent.id, audio_url: null, audio_health_status: "ok", audio_manual_override: null,
  episode_url: null, spotify_url: null, apple_url: null, youtube_url: null, youtube_video_id: null,
  image_url: null, duration_seconds: 900, seo_title: null, seo_description: null, ai_summary_source: null,
  is_prefetch_placeholder: false, tickers: [], ingredients: null,
};
const detail = { pod: parent, episode };
const listing = { pod: show, episodes: [latest, earlier], total: 2 };
const read = (reply: unknown, slug: string | null = null) =>
  readCheckedCatalog(async () => reply, parent.slug, slug, cutoff);

describe("checked prerender catalog", () => {
  it("keeps the original fields and exact microsecond order on a temporarily failed feed", async () => {
    const reply = {
      pod: { ...show, secret: "hidden" }, total: 2, extra: true,
      episodes: [{ ...latest, podcast_id: parent.id, alias_map: [], internal: "hidden" }, earlier],
    };
    const result = await read(reply);
    expect(result).toEqual(listing);
    expect(result.pod.hosts).not.toBe(show.hosts);
    expect(result.episodes[0].people).not.toBe(latest.people);
    expect(await read({ pod: show, total: 0, episodes: [] })).toEqual({ pod: show, total: 0, episodes: [] });
  });

  it("keeps the smaller parent projection on detail pages and strips private fields", async () => {
    expect(await read({ pod: show, episode: { ...episode, transcript: "hidden" }, debug: 1 }, episode.slug))
      .toEqual(detail);
  });

  it("rejects absent, incomplete, unaccepted and mismatched parent rows", async () => {
    const { category: _category, ...incomplete } = show;
    for (const pod of [
      null, [], incomplete, { ...show, language_decision: "reject_foreign" },
      { ...show, rss_status: "inactive" }, { ...show, slug: "other" },
      { ...show, id: "invalid" }, { ...show, hosts: [{ private: true }] },
    ]) expect(await read({ ...listing, pod })).toBeNull();
    for (const response of [null, [], {}, detail, { data: listing, error: null }]) {
      expect(await read(response)).toBeNull();
    }
    expect(await read(listing, episode.slug)).toBeNull();
  });

  it("checks detail ownership, identifiers, eligibility, date and every selected field", async () => {
    const { apple_url: _apple, ...incomplete } = episode;
    for (const item of [
      incomplete, { ...episode, podcast_id: earlier.id }, { ...episode, slug: "other" },
      { ...episode, id: "" }, { ...episode, is_prefetch_placeholder: true },
      { ...episode, duration_seconds: "900" }, { ...episode, people: [{ private: true }] },
      { ...episode, published_at: null }, { ...episode, published_at: "2026-12-30T12:00:00.123457Z" },
    ]) expect(await read({ pod: parent, episode: item }, episode.slug)).toBeNull();
  });

  it("rejects the whole list on bad dates, ties, reversed order, duplicates or malformed rows", async () => {
    const { summary: _summary, ...incomplete } = earlier;
    for (const item of [
      null, incomplete, { ...earlier, id: latest.id }, { ...earlier, slug: latest.slug },
      { ...earlier, podcast_id: latest.id }, { ...earlier, description: { hidden: true } },
      { ...earlier, published_at: cutoff }, { ...earlier, published_at: "2026-02-29T00:00:00Z" },
      { ...earlier, published_at: "2026-12-30T12:00:00.1234559Z" }, { ...earlier, published_at: null },
    ]) expect(await read({ ...listing, episodes: [latest, item] })).toBeNull();
    expect(await read({ ...listing, episodes: [earlier, latest] })).toBeNull();
    const future = { ...latest, published_at: "2026-12-30T12:00:00.123457Z" };
    expect(await read({ ...listing, episodes: [future, earlier] })).toBeNull();
  });

  it("requires exactly the first 50 episodes or the entire shorter list", async () => {
    for (const total of [-1, 0, 1, 2.5, 3, 50, "2", null, Infinity]) {
      expect(await read({ ...listing, total })).toBeNull();
    }
    const episodes = Array.from({ length: 51 }, (_, n) => ({
      ...latest, slug: "ep-" + n, id: "78576fb2-d55a-4225-9ac7-" + String(n).padStart(12, "0"),
      published_at: new Date(Date.parse(cutoff) - n * 1000).toISOString(),
    }));
    const first = { pod: show, total: 51, episodes: episodes.slice(0, 50) };
    expect(await read(first)).toEqual(first);
    expect(await read({ ...first, episodes })).toBeNull();
    expect(await read({ ...first, episodes: episodes.slice(0, 49) })).toBeNull();
  });

  it("skips malformed requests and falls back on throws and rejections", async () => {
    const start = vi.fn(async () => listing);
    expect(await readCheckedCatalog(start, "../other", null, cutoff)).toBeNull();
    expect(await readCheckedCatalog(start, parent.slug, "", cutoff)).toBeNull();
    expect(await readCheckedCatalog(start, parent.slug, null, "not a date")).toBeNull();
    expect(start).not.toHaveBeenCalled();
    for (const fail of [() => { throw Error("offline"); }, async () => { throw Error("offline"); }]) {
      expect(await readCheckedCatalog(fail, parent.slug, null, cutoff)).toBeNull();
    }
  });

  it("aborts at 500 ms even if the request never settles and clears completed timers", async () => {
    vi.useFakeTimers();
    try {
      expect(await read(listing)).toEqual(listing);
      expect(vi.getTimerCount()).toBe(0);
      const start = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
      const pending = readCheckedCatalog(start, parent.slug, null, cutoff);
      await vi.advanceTimersByTimeAsync(499);
      expect(start.mock.calls[0][0].aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(start.mock.calls[0][0].aborted).toBe(true);
      expect(await pending).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
