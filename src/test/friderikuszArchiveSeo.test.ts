import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatAnnualArchiveCopy } from "../../supabase/functions/_shared/podcast-annual-archive";

const frid = {podcastTitle:"Friderikusz Podcast",podcastId:"2f564d96-279a-49b5-a4c1-21796fec2b73",podcastSlug:"friderikusz-podcast",year:2026,page:1,totalCount:21,totalPages:1,startIndex:1,endIndex:21};
describe("Friderikusz 2026 source-grounded annual archive", () => {
  it("uses query-aligned wording and live counts, not today's unverified release or total publisher output", () => {
    const copy = formatAnnualArchiveCopy(frid);
    expect(copy.title).toBe("Friderikusz Podcast 2026 – legújabb adások | Podiverzum");
    expect(copy.title.length).toBeLessThanOrEqual(60);
    expect(copy.description).toContain("21 epizód");
    expect(copy.description.length).toBeLessThanOrEqual(160);
    expect(copy.intro).toContain("tart nyilván");
    expect(copy.latestEpisodeLabel).toBe("Legújabb indexelt 2026-os adás");
    expect(formatAnnualArchiveCopy({...frid,totalCount:22}).description).toContain("22 epizód");
  });
  it("keeps aliases, other years, pages and unrelated podcasts untouched", () => {
    for (const patch of [{podcastId:"wrong"}, {podcastSlug:"alias"}, {podcastTitle:"Másik műsor"}, {year:2025}, {page:2}, {totalCount:2}]) {
      const copy = formatAnnualArchiveCopy({...frid,...patch});
      expect(copy.latestEpisodeLabel).toBeUndefined();
      expect(copy.title).not.toContain("legújabb adások");
    }
  });
  it("React and crawler feed exact identity to the shared helper and mark only first real dated row", () => {
    const visitor = readFileSync("src/pages/PodcastYearArchivePage.tsx","utf8");
    const crawler = readFileSync("supabase/functions/prerender/index.ts","utf8");
    for(const file of [visitor,crawler]){
      expect(file).toContain("podcastId: pod.id");
      expect(file).toContain("podcastSlug: pod.slug");
      expect(file).toContain("index === 0 && copy.latestEpisodeLabel");
    }
    expect(visitor).toContain("ep.published_at?.startsWith");
    expect(crawler).toContain('String(e.published_at || "").startsWith');
  });
});
