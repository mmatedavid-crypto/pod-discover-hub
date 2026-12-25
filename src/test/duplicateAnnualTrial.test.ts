import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeFeedUrlConservative,
  normalizeFeedUrlForLookup,
} from "../../supabase/functions/_shared/rss-url-normalize";
import {
  ANNUAL_ARCHIVE_PAGE_SIZE,
  buildArchivePaginationMeta,
  formatAnnualArchiveCopy,
  parseStrictArchivePage,
  parseStrictArchiveYear,
  podcastYearArchivePath,
} from "../../supabase/functions/_shared/podcast-annual-archive";
import {
  ACTIVE_SHOW_TRIAL_CONTROL_SLUGS,
  ACTIVE_SHOW_TRIAL_EXCLUDED_SLUGS,
  ACTIVE_SHOW_TRIAL_SLUGS,
  ACTIVE_SHOW_TRIAL_V2_PAIRS,
  ACTIVE_SHOW_TRIAL_V2_SLUGS,
  ACTIVE_SHOW_TRIAL_V2_CONTROL_SLUGS,
  cleanLatestEpisodeTopic,
  formatActiveShowTrial,
  getShowTrialCohort,
  isActiveShowTrialSlug,
  resolveShowTrialPlaybackScope,
  selectLatestReleasedPublicEpisode,
} from "../../supabase/functions/_shared/podcast-active-trial";

describe("Task 1: Conservative RSS URL normalization & Worker sync", () => {
  it("strips trailing %20 and whitespace without altering distinct paths or queries", () => {
    expect(normalizeFeedUrlConservative("https://feeds.megaphone.fm/markoesbarna%20")).toBe(
      "https://feeds.megaphone.fm/markoesbarna",
    );
    expect(normalizeFeedUrlConservative("  https://example.hu/feed.xml%20%09  ")).toBe(
      "https://example.hu/feed.xml",
    );
    expect(normalizeFeedUrlForLookup("http://www.feeds.megaphone.fm/markoesbarna%20?utm_source=x")).toBe(
      "https://feeds.megaphone.fm/markoesbarna",
    );
    expect(normalizeFeedUrlForLookup("https://example.hu/feed?id=1")).not.toBe(
      normalizeFeedUrlForLookup("https://example.hu/feed?id=2"),
    );
  });

  it("keeps infra and .lovable Cloudflare Workers byte-identical with the verified active alias manifest", () => {
    const infra = fs.readFileSync(path.resolve("infra/cloudflare-worker/worker.js"), "utf8");
    const lov = fs.readFileSync(path.resolve(".lovable/cloudflare-worker.js"), "utf8");
    expect(infra).toBe(lov);
    expect(infra).toContain('"gombapresszo": "gombapresszo-1"');
    expect(infra).toContain('"marko-es-barna": "marko-es-barna-1"');
    expect(infra).toContain('"juhi-podcast": "juhi-podcast-9ee9"');
    expect(infra).toContain('"deloitte-magyarorszag-0f0e": "deloitte-magyarorszag"');
    expect(infra).toContain('"booklove-podcast-d89a": "booklove-podcast"');
    expect(infra).toContain('"szaval-a-jo-oreg-csallokozi-7b0a": "szaval-a-jo-oreg-csallokozi"');
    expect(infra).toContain('"adatepitesz-a-magyar-data-podcast-1": "adatepitesz-a-magyar-data-podcast"');
    expect(infra).toContain('"adatepitesz-a-magyar-data-podcast-2": "adatepitesz-a-magyar-data-podcast"');
    expect(infra).toContain('"adatepitesz-a-magyar-data-podcast-cf9b": "adatepitesz-a-magyar-data-podcast"');
    expect(infra).not.toContain('"deloitte-magyarorszag-1":');
    expect(infra).not.toContain('"booklove-podcast-272a":');
    expect(infra).not.toContain('"szaval-a-jo-oreg-csallokozi-1":');
    expect(infra).not.toContain('"adatepitesz-1":');
    expect(infra).toContain('"sajat-toke": "sajat-toke-podcast"');
    expect(infra).toContain('"/podcast/szelsokozep/valtozas-es-batorsag-coming-out-szelsokozep-produkcio"');
    expect(infra).toContain("status: 410");
    expect(infra).toContain("epizodok\\/\\d{4}(?:\\/oldal\\/[^/]+)?");
    expect(infra).toContain("20261127-archive-paginated");
    expect(infra).toContain("20261127-active-show-trial");
  });
});

describe("Task 2: Paginated annual archive rules (no 200 cap)", () => {
  it("strictly validates years and page numbers", () => {
    expect(parseStrictArchiveYear("2026")).toBe(2026);
    expect(parseStrictArchiveYear("1999")).toBeNull();
    expect(parseStrictArchiveYear("2026a")).toBeNull();
    expect(parseStrictArchivePage("1")).toBe(1);
    expect(parseStrictArchivePage("9")).toBe(9);
    expect(parseStrictArchivePage("0")).toBeNull();
    expect(parseStrictArchivePage("01")).toBeNull();
    expect(parseStrictArchivePage("-2")).toBeNull();
    expect(parseStrictArchivePage("abc")).toBeNull();
  });

  it("computes exact Balázsék 2026 (869 -> 9 pages) and Szélsőközép 2025 (464 -> 5 pages) pagination", () => {
    expect(ANNUAL_ARCHIVE_PAGE_SIZE).toBe(100);
    const b1 = buildArchivePaginationMeta("balazsek", 2026, 1, 869);
    expect(b1.totalPages).toBe(9);
    expect(b1.prevPath).toBeNull();
    expect(b1.nextPath).toBe("/podcast/balazsek/epizodok/2026/oldal/2");
    expect(b1.startIndex).toBe(1);
    expect(b1.endIndex).toBe(100);

    const b9 = buildArchivePaginationMeta("balazsek", 2026, 9, 869);
    expect(b9.prevPath).toBe("/podcast/balazsek/epizodok/2026/oldal/8");
    expect(b9.nextPath).toBeNull();
    expect(b9.startIndex).toBe(801);
    expect(b9.endIndex).toBe(869);

    const s5 = buildArchivePaginationMeta("szelsokozep", 2025, 5, 464);
    expect(s5.totalPages).toBe(5);
    expect(s5.startIndex).toBe(401);
    expect(s5.endIndex).toBe(464);
    expect(podcastYearArchivePath("szelsokozep", 2025, 1)).toBe("/podcast/szelsokozep/epizodok/2025");
    expect(podcastYearArchivePath("szelsokozep", 2025, 2)).toBe("/podcast/szelsokozep/epizodok/2025/oldal/2");

    const copy = formatAnnualArchiveCopy({
      podcastTitle: "Balázsék",
      year: 2026,
      page: 9,
      totalCount: 869,
      totalPages: 9,
      startIndex: 801,
      endIndex: 869,
    });
    expect(copy.title).toContain("869 epizód");
    expect(copy.title).toContain("9/9. oldal");
  });
});

describe("Task 3: active title + latest episode trial, separate waves", () => {
  it("fixes 140 new matched pairs, without overlap or control title changes", () => {
    expect(ACTIVE_SHOW_TRIAL_V2_PAIRS).toHaveLength(140);
    const all = [...ACTIVE_SHOW_TRIAL_SLUGS, ...ACTIVE_SHOW_TRIAL_CONTROL_SLUGS,
      ...ACTIVE_SHOW_TRIAL_V2_SLUGS, ...ACTIVE_SHOW_TRIAL_V2_CONTROL_SLUGS];
    expect(new Set(all).size).toBe(297);
    const worker = fs.readFileSync(path.resolve("infra/cloudflare-worker/worker.js"), "utf8");
    expect(worker).toContain("20261226-active-show-trial-v2");
    const list = worker.match(/const ACTIVE_SHOW_TRIAL_V2_SLUGS = new Set\(\[([\s\S]*?)\]\);/)?.[1];
    expect(JSON.parse("[" + (list ?? "").replace(/,\s*$/, "") + "]")).toEqual(ACTIVE_SHOW_TRIAL_V2_SLUGS);
    for (const [pilot, control] of ACTIVE_SHOW_TRIAL_V2_PAIRS) {
      expect(ACTIVE_SHOW_TRIAL_EXCLUDED_SLUGS[pilot]).toBeUndefined();
      expect(ACTIVE_SHOW_TRIAL_EXCLUDED_SLUGS[control]).toBeUndefined();
      expect(isActiveShowTrialSlug(pilot)).toBe(true);
      expect(isActiveShowTrialSlug(control)).toBe(false);
      expect(getShowTrialCohort(pilot)).toBe("pilot");
      expect(getShowTrialCohort(control)).toBe("control");
      expect(resolveShowTrialPlaybackScope({ landingPath: `/podcast/${control}`, currentPath: `/podcast/${control}`, episodePodcastSlug: control })?.cohort).toBe("control");
    }
  });

  it("enforces exact 10 canonical trial shows, zero control overlap, and excludes Öt & aliases", () => {
    expect(ACTIVE_SHOW_TRIAL_SLUGS).toHaveLength(10);
    expect(ACTIVE_SHOW_TRIAL_CONTROL_SLUGS).toEqual([
      "4th-long",
      "balazsek",
      "delelott-kossuth-radio",
      "felkelo",
      "kettes-szamrendszer",
      "nyilt-titok",
      "alapos-elemzo",
    ]);
    expect(isActiveShowTrialSlug("friderikusz-podcast")).toBe(true);
    expect(isActiveShowTrialSlug("sajat-toke-podcast")).toBe(true);
    expect(isActiveShowTrialSlug("sajat-toke")).toBe(false);
    expect(isActiveShowTrialSlug("ot")).toBe(false);
    expect(isActiveShowTrialSlug("marko-es-barna")).toBe(false);
    expect(isActiveShowTrialSlug("juhi-podcast")).toBe(false);
    expect(ACTIVE_SHOW_TRIAL_EXCLUDED_SLUGS.ot).toBeDefined();
    for (const ctrl of ACTIVE_SHOW_TRIAL_CONTROL_SLUGS) {
      expect(isActiveShowTrialSlug(ctrl)).toBe(false);
      expect(getShowTrialCohort(ctrl)).toBe("control");
    }
    for (const pilot of ACTIVE_SHOW_TRIAL_SLUGS) {
      expect(getShowTrialCohort(pilot)).toBe("pilot");
    }
    expect(getShowTrialCohort("gombapresszo-1")).toBeNull();
  });

  it("scopes native playing telemetry strictly to the 10 pilot and 7 fixed control show landings", () => {
    expect(
      resolveShowTrialPlaybackScope({
        landingPath: "/podcast/friderikusz-podcast",
        currentPath: "/podcast/friderikusz-podcast",
        episodePodcastSlug: "friderikusz-podcast",
      }),
    ).toEqual({
      cohort: "pilot",
      showSlug: "friderikusz-podcast",
      landingPath: "/podcast/friderikusz-podcast",
      currentPath: "/podcast/friderikusz-podcast",
      directShowLanding: true,
    });
    expect(
      resolveShowTrialPlaybackScope({
        landingPath: "/podcast/kettes-szamrendszer",
        currentPath: "/podcast/kettes-szamrendszer/ep-1",
        episodePodcastSlug: "kettes-szamrendszer",
      }),
    ).toEqual({
      cohort: "control",
      showSlug: "kettes-szamrendszer",
      landingPath: "/podcast/kettes-szamrendszer",
      currentPath: "/podcast/kettes-szamrendszer/ep-1",
      directShowLanding: true,
    });
    // Unrelated show or unrelated landing must return null
    expect(
      resolveShowTrialPlaybackScope({
        landingPath: "/podcast/gombapresszo-1",
        currentPath: "/podcast/gombapresszo-1",
        episodePodcastSlug: "gombapresszo-1",
      }),
    ).toBeNull();
    expect(
      resolveShowTrialPlaybackScope({
        landingPath: "/podcast/balazsek",
        currentPath: "/podcast/gombapresszo-1/ep-1",
        episodePodcastSlug: "gombapresszo-1",
      }),
    ).toBeNull();
  });

  it("picks the real most recent released episode, ignores future timestamps & prefetch placeholders, and produces grounded Hungarian copy", () => {
    const nowMs = Date.parse("2026-11-27T20:00:00Z");
    const latest = selectLatestReleasedPublicEpisode([
      { id: "future", slug: "jovo", title: "Jövőbeli adás", published_at: "2026-12-05T10:00:00Z" },
      { id: "near-future", slug: "kozel-jovo", title: "30mp múlva", published_at: "2026-11-27T20:00:30Z" },
      { id: "placeholder", slug: "333-nap", title: "333. nap", published_at: "2026-11-27T18:00:00Z", is_prefetch_placeholder: true },
      { id: "older", slug: "regi", title: "Régi adás", published_at: "2026-11-10T10:00:00Z" },
      {
        id: "real-latest",
        slug: "szabo-norton",
        title: "EGY HUSZONÉVES CSILLAGÁSZ: Szabó Norton új egzobolygót fedezett fel /// Friderikusz Podcast 154.",
        published_at: "2026-11-24T17:00:00Z",
        summary: "A fiatal magyar csillagász az egzobolygó-kutatásról és az új felfedezésről mesél.",
      },
    ], nowMs);
    expect(latest?.id).toBe("real-latest");

    expect(cleanLatestEpisodeTopic(
      "EGY HUSZONÉVES CSILLAGÁSZ: Szabó Norton új egzobolygót fedezett fel /// Friderikusz Podcast 154.",
      "Friderikusz Podcast",
    )).toBe("Egy huszonéves csillagász: Szabó Norton új egzobolygót fedezett fel");

    const out = formatActiveShowTrial({
      podcastSlug: "friderikusz-podcast",
      podcastTitle: "Friderikusz Podcast",
      totalEpisodes: 294,
      episodes: [latest!],
      nowMs,
    });
    expect(out).not.toBeNull();
    expect(out!.title).toContain("Friderikusz Podcast");
    expect(out!.title).toContain("Szabó Norton");
    expect(out!.title).toContain("| Podiverzum");
    expect(out!.title).not.toContain("///");
    expect(out!.title.length).toBeLessThanOrEqual(105);
    expect(out!.description).toContain("2026. nov. 24.");
    expect(out!.description).toContain("294 epizód");
    expect(out!.description.length).toBeLessThanOrEqual(160);
    expect(out!.latestEpisodeJsonLd["@type"]).toBe("PodcastEpisode");
    expect(out!.latestEpisodeJsonLd.url).toBe("https://podiverzum.hu/podcast/friderikusz-podcast/szabo-norton");

    // Control shows get null (zero global switch).
    expect(formatActiveShowTrial({
      podcastSlug: "balazsek",
      podcastTitle: "Balázsék",
      totalEpisodes: 1000,
      episodes: [latest!],
      nowMs,
    })).toBeNull();

    // Preserve complete natural episode titles (Ziccer keeps its full object, no dangling "a" or "?.").
    const ziccer = formatActiveShowTrial({
      podcastSlug: "ziccer-24-hu",
      podcastTitle: "Ziccer - 24.hu",
      totalEpisodes: 375,
      episodes: [{
        id: "z1",
        slug: "miert-nem-lesz",
        title: "Miért nem lesz topligás focista a magyar utánpótlás-válogatottakból?",
        published_at: "2026-11-24T05:00:00Z",
      }],
      nowMs,
    });
    expect(ziccer!.title).toBe(
      "Ziccer - 24.hu: Miért nem lesz topligás focista a magyar utánpótlás-válogatottakból? | Podiverzum",
    );
    expect(ziccer!.title).not.toMatch(/\sa \| Podiverzum$/);
    expect(ziccer!.description).not.toContain("?.");

    // Long titles cut at clean speaker/clause boundaries, preserving accurate speaker title (never "? Beszélgetés").
    const sinoa = formatActiveShowTrial({
      podcastSlug: "sinoa-podcast",
      podcastTitle: "Sinoa Podcast",
      totalEpisodes: 29,
      episodes: [{
        id: "s1",
        slug: "mennyire-kozel-az-agi",
        title: "Mennyire közel az AGI? Beszélgetés Szegedy Balázs matematikus AI-szakértővel az USA–Kína harcáról és az AI jövőjéről",
        published_at: "2026-11-24T17:00:00Z",
      }],
      nowMs,
    });
    expect(sinoa!.title).toBe(
      "Sinoa Podcast: Mennyire közel az AGI? Beszélgetés Szegedy Balázs matematikus AI-szakértővel | Podiverzum",
    );
    expect(sinoa!.title).not.toMatch(/\?\s+Beszélgetés\s*\|/);
    expect(sinoa!.description).not.toContain("?.");

    const marko = formatActiveShowTrial({
      podcastSlug: "marko-es-barna-1",
      podcastTitle: "MÁRKÓ ÉS BARNA",
      totalEpisodes: 47,
      episodes: [{
        id: "m1",
        slug: "sikideg-s14e13",
        title: "SÍKIDEG S14E13: Járai Máté: - Feleség a volánnál",
        published_at: "2026-11-26T17:00:00Z",
      }],
      nowMs,
    });
    expect(marko!.title).toBe("MÁRKÓ ÉS BARNA – Síkideg S14E13: Járai Máté – Feleség a volánnál | Podiverzum");

    const filmklub = formatActiveShowTrial({
      podcastSlug: "filmklub-podcast",
      podcastTitle: "Filmklub podcast",
      totalEpisodes: 336,
      episodes: [{
        id: "f1",
        slug: "kemeny-lili",
        title: '"Imádom a brutális dolgokat" - Kemény Lili a Nem-hangoskönyről és Az orosz barátról',
        published_at: "2026-11-27T14:48:44Z",
      }],
      nowMs,
    });
    expect(filmklub!.title).toBe(
      'Filmklub podcast: "Imádom a brutális dolgokat" – Kemény Lili a Nem-hangoskönyről | Podiverzum',
    );
  });
});