import { describe, expect, it } from "vitest";
import { resolveEpisodeMetaDescription, EPISODE_META_DESCRIPTION_MAX } from "../../supabase/functions/_shared/episode-meta-description";
import { sanitizeHungarianPublicText } from "../lib/publicTextLanguage";
import { setSeo } from "../lib/seo";

const board511 = "A Játssz velünk! 511. adásában: Kérdezz-felelek #7, valamint Colab, Coming of Age, Crokinole és Cyclades: Legendary Edition a betűrendes társasjáték-ajánlóban.";
const film341 = "A Filmbarátok Podcast 341. adásában spoileresen: Bosszúállók: Doctor Doom ébredése (00:22:04) és Dűne - Harmadik rész (02:09:40).";
const neutral = "Az adásban a társasjátékok új kiadásairól beszélgetnek.";

describe("episode metadata keeps explicit source-reviewed descriptions", () => {
  for (const [name, storedDescription] of [["#511", board511], ["#341", film341]]) {
    it(`keeps the complete ${name} description without adding inferred names`, () => {
      expect(resolveEpisodeMetaDescription({ storedDescription, fallbackDescriptions: [neutral] })).toBe(storedDescription);
      expect(resolveEpisodeMetaDescription({ storedDescription: sanitizeHungarianPublicText(storedDescription), fallbackDescriptions: [neutral] })).toBe(storedDescription);
    });
  }
  it("preserves editorial intent before daily-series or stored descriptions", () => {
    const intentDescription = "Egyedi, forrásellenőrzött keresési szándékhoz illő leírás.";
    const dailyDescription = "Fábry Kornél 350. nap – Hit és cselekedetek.";
    expect(resolveEpisodeMetaDescription({ intentDescription, dailyDescription, storedDescription: film341 })).toBe(intentDescription);
    expect(resolveEpisodeMetaDescription({ dailyDescription, storedDescription: film341 })).toBe(dailyDescription);
  });
  it("falls through invalid or empty stored text to a safe fallback, without role claims", () => {
    expect(resolveEpisodeMetaDescription({ storedDescription: "<p>&nbsp;</p>", fallbackDescriptions: [neutral] })).toBe(neutral);
    expect(resolveEpisodeMetaDescription({ storedDescription: "This episode discusses the latest market trends and what investors should watch next.", fallbackDescriptions: [neutral] })).toBe(neutral);
    expect(resolveEpisodeMetaDescription({ storedDescription: "<script>anything</script>", fallbackDescriptions: [null, "The conversation explores what listeners will learn in this episode."] })).toBe("Podcast epizód a Podiverzumon.");
    expect(resolveEpisodeMetaDescription({ storedDescription: neutral })).not.toContain("Szereplők:");
  });
  it("preserves a complete description up to 165 and truncates longer text at a sensible word boundary", () => {
    const full = board511 + " Újra.";
    expect(full.length).toBe(165);
    expect(resolveEpisodeMetaDescription({ storedDescription: full })).toBe(full);
    const long = resolveEpisodeMetaDescription({ storedDescription: full + " Egy újabb hosszú mondat." });
    expect(long.length).toBeLessThanOrEqual(165);
    expect(long.endsWith("…")).toBe(true);
    expect((full + " Egy újabb hosszú mondat.").startsWith(long.slice(0, -1))).toBe(true);
  });
  it("writes the complete 165-character episode description into HTML metadata while keeping other routes at 160", () => {
    const full = board511 + " Újra.";
    setSeo({ title: "Teszt epizód", description: full, descriptionMaxLength: EPISODE_META_DESCRIPTION_MAX });
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(full);
    expect(document.head.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe(full);
    expect(document.head.querySelector('meta[name="twitter:description"]')?.getAttribute("content")).toBe(full);
    setSeo({ title: "Másik oldal", description: full });
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(full.slice(0, 160));
  });
});
