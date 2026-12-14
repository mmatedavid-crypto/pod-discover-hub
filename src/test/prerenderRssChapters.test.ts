import { describe, expect, it } from "vitest";
import { parseRssChapters } from "../../supabase/functions/prerender/rss-chapters";

describe("prerender RSS chapters", () => {
  it("pairs every timestamp with its own label in a flattened Balázsék description", () => {
    const rss = '00:00 - 6 óra 30:35 - Van aki nagyon sok kupont használ 53:13 - Balázs ismét "alkotott" az egyik benzinkúton 1:11:32 - Eszter bemutatta a nagyon hosszan készülő promó filmét 1:29:10 - Szilvesztert, ahogy mi szeretjük...';
    expect(parseRssChapters(rss)).toEqual([
      { ts: "00:00", label: "6 óra", sec: 0 },
      { ts: "30:35", label: "Van aki nagyon sok kupont használ", sec: 1835 },
      { ts: "53:13", label: 'Balázs ismét "alkotott" az egyik benzinkúton', sec: 3193 },
      { ts: "1:11:32", label: "Eszter bemutatta a nagyon hosszan készülő promó filmét", sec: 4292 },
      { ts: "1:29:10", label: "Szilvesztert, ahogy mi szeretjük...", sec: 5350 },
    ]);
  });

  it("respects RSS line and HTML boundaries and clock times in delimited titles", () => {
    const rss = "<p>[00:00]&nbsp;Dr. Kiss</p>(02:30) – Kezdés 10:30 körül<br />"
      + "05:00 -\r\nBeszélgetés\nKövess minket!\n05:00 Másolat\n08:00 https://example.com";
    expect(parseRssChapters(rss).map(c => c.label)).toEqual(["Dr. Kiss", "Kezdés 10:30 körül", "Beszélgetés"]);
  });

  it("accepts bare lists and drops missing labels, malformed times and prose", () => {
    expect(parseRssChapters("00:00 -\n01:20 Nyitány 02:40 Vendég").map(c => c.label)).toEqual(["Nyitány", "Vendég"]);
    expect(parseRssChapters("Találkozunk 10:30 körül.\n02:99 - Hiba")).toEqual([]);
  });

  it("keeps the existing limits without swallowing the next marker", () => {
    const line = Array.from({ length: 22 }, (_, i) => `0:${String(i).padStart(2, "0")} - ${"a".repeat(155)}`).join(" ");
    const chapters = parseRssChapters(line);
    expect(chapters).toHaveLength(20);
    expect(chapters[19]).toEqual({ ts: "0:19", label: "a".repeat(120), sec: 19 });
  });
});
