import { describe, expect, it } from "vitest";
import { extractKeyMoments } from "../lib/keyMoments";
import { sanitizeHungarianPublicText } from "../lib/publicTextLanguage";
import { parseRssChapters } from "../../supabase/functions/prerender/rss-chapters";
import { parseFilmbaratokLabelFirst } from "../../supabase/functions/_shared/filmbaratok-rss-chapters";

const fixtures: { title: string; source: string; expected: [number, string][] }[] = [
  {
    "title": "Filmbarátok Podcast #341",
    "source": "Filmbarátok Podcast #341 (December 2026) 231 perc Beszélgetnek: Ódor Kristóf, Gábor, Márk, Gergő, Blacksheep Téma: -Felvezető (00:00:00) -Borítóképek (00:02:05) -Hallgatói levél (00:04:52) -Sztárszignál (00:16:40) -Bosszúállók: Doctor Doom ébredése [SPOILERES] (00:22:04) -Dűne - Harmadik rész [SPOILERES] (02:09:40)",
    "expected": [
      [
        0,
        "Felvezető"
      ],
      [
        125,
        "Borítóképek"
      ],
      [
        292,
        "Hallgatói levél"
      ],
      [
        1000,
        "Sztárszignál"
      ],
      [
        1324,
        "Bosszúállók: Doctor Doom ébredése [SPOILERES]"
      ],
      [
        7780,
        "Dűne - Harmadik rész [SPOILERES]"
      ]
    ]
  },
  {
    "title": "Filmbarátok Podcast #340",
    "source": "Filmbarátok Podcast #340 (December 2026) 230 perc Beszélgetnek: Sorter, Blacksheep, Gergő, freddyD Téma: -Felvezető (00:00:00) -Én játszom Rockyt (00:06:45) -Vérapó 2 (00:40:05) -A zsákos (00:58:30) -Fekete Pillangó (01:18:45) -Mindig eljön az éj (01:31:10) -A vak férfi aki nem akarta megnézni a Titanicot(01:43:15) -A pofátlan (01:52:35) -Hős (02:03:15) -The childe (02:18:09) -Őrjítő vágy (02:31:30) -Undertone (02:42:15) -Carolina Caroline (02:56:25) -Egyedülálló férfi (03:12:14) -Csendestárs (03:23:20) -The King tide (03:38:20)",
    "expected": [
      [
        0,
        "Felvezető"
      ],
      [
        405,
        "Én játszom Rockyt"
      ],
      [
        2405,
        "Vérapó 2"
      ],
      [
        3510,
        "A zsákos"
      ],
      [
        4725,
        "Fekete Pillangó"
      ],
      [
        5470,
        "Mindig eljön az éj"
      ],
      [
        6195,
        "A vak férfi aki nem akarta megnézni a Titanicot"
      ],
      [
        6755,
        "A pofátlan"
      ],
      [
        7395,
        "Hős"
      ],
      [
        8289,
        "The childe"
      ],
      [
        9090,
        "Őrjítő vágy"
      ],
      [
        9735,
        "Undertone"
      ],
      [
        10585,
        "Carolina Caroline"
      ],
      [
        11534,
        "Egyedülálló férfi"
      ],
      [
        12200,
        "Csendestárs"
      ],
      [
        13100,
        "The King tide"
      ]
    ]
  },
  {
    "title": "Filmbarátok Podcast #339",
    "source": "Filmbarátok Podcast #339 (December 2026) 201 perc Beszélgetnek: Márk, Sorter, freddyD Téma: -Felvezető (00:00:00) -Villámkérdés (00:09:26) -Az éhezők viadala: Az aratás hajnala (00:52:27) -Primetime (01:17:00) -Hogyan rabolj bankot (01:47:44) -Unabomber (02:02:15) -Tango és Cash (02:21:34) -Karácsonyi filmosztás 2026 (02:46:00) Csatolmányok: Az őrült filmbefejezés amiről Sorterbeszélt https://www.youtube.com/watch?v=JoJ32JchVno",
    "expected": [
      [
        0,
        "Felvezető"
      ],
      [
        566,
        "Villámkérdés"
      ],
      [
        3147,
        "Az éhezők viadala: Az aratás hajnala"
      ],
      [
        4620,
        "Primetime"
      ],
      [
        6464,
        "Hogyan rabolj bankot"
      ],
      [
        7335,
        "Unabomber"
      ],
      [
        8494,
        "Tango és Cash"
      ],
      [
        9960,
        "Karácsonyi filmosztás 2026"
      ]
    ]
  }
];

const crawler = (source: string) => parseRssChapters(source).map(c => [c.sec, c.label]);
const visitor = (source: string) => extractKeyMoments(sanitizeHungarianPublicText(source)).map(c => [c.timeSec, c.label]);

describe("Filmbarátok publisher chapter format", () => {
  for (const { title, source, expected } of fixtures) {
    it(`${title}: preserves all RSS labels, visitor seek seconds and existing limits`, () => {
      expect(crawler(source)).toEqual(expected);
      expect(visitor(source)).toEqual(expected.slice(0, 8));
    });
  }
  it("handles absent spaces and a parenthetical movie title, then discards singular attachment footer", () => {
    const source = "Filmbarátok Podcast #300 Téma: -Felvezető (00:00:00) -A film (2024)(00:15:00) Csatolmány: Egy videó (00:30:00)";
    expect(crawler(source)).toEqual([[0, "Felvezető"], [900, "A film (2024)"]]);
    expect(visitor(source)).toEqual(crawler(source));
  });
  it("stops at the Patreon footer", () => {
    expect(crawler("Filmbarátok Podcast #300 Téma: -Felvezető (00:00:00) -Következő (00:02:00) Patreonunk: https://example.com (00:09:00)")).toEqual([[0, "Felvezető"], [120, "Következő"]]);
  });
  for (const tail of [
    "-Később (00:03:00) -Korábban (00:02:00)",
    "-Ismét (00:00:00)",
    "-Rossz perc (00:63:00)",
    "-Egy (00:02:00) azonosítatlan utóirat",
  ]) {
    it(`fails closed without shifting recognized malformed format: ${tail}`, () => {
      const source = `Filmbarátok Podcast #300 Téma: -Felvezető (00:00:00) ${tail}`;
      expect(parseFilmbaratokLabelFirst(source)).toEqual([]);
      expect(crawler(source)).toEqual([]);
      expect(visitor(source)).toEqual([]);
    });
  }
  it("does not guess label-first order for another publisher", () => {
    expect(parseFilmbaratokLabelFirst("Másik podcast Téma: -Felvezető (00:00:00) -Következő (00:02:00)")).toBeNull();
  });
  it("preserves native timestamp-first chapter lists for both entry points", () => {
    const source = "00:00 Bevezető\n02:30 Következő téma";
    expect(parseFilmbaratokLabelFirst(source)).toBeNull();
    expect(crawler(source)).toEqual([[0, "Bevezető"], [150, "Következő téma"]]);
    // Native extraction from line-oriented description is unchanged.
    expect(extractKeyMoments(source).map(c => [c.timeSec, c.label])).toEqual([[0, "Bevezető"], [150, "Következő téma"]]);
  });
  it("preserves existing flattened timestamp-first crawler support", () => {
    expect(crawler("[00:00] Bevezető [02:30] Következő téma")).toEqual([[0, "Bevezető"], [150, "Következő téma"]]);
  });
});
