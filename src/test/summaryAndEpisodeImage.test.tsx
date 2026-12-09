import { describe, expect, it, beforeEach } from "vitest";
import { legacyTrim280, normalizeSummary, sentenceExcerpt } from "../../supabase/functions/_shared/summary-text";
import { selectEpisodeEditorialImage } from "../../supabase/functions/_shared/episode-editorial-image";
import { readImageDimensions } from "../../supabase/functions/_shared/image-dimensions";
import { pickEpisodeDescription, pickEpisodeFullSummary } from "@/lib/episodeText";
import { optimizedImageUrl } from "@/lib/image";
import { setSeo } from "@/lib/seo";

const LONG = "Az első mondat a műsorról szól, és elég hosszú ahhoz, hogy számítson. A második mondat a vendégről és a fő témáról beszél részletesen. " +
  "A harmadik mondat további összefüggéseket ad a hallgatónak a beszélgetésről. A negyedik mondat lezárja a gondolatmenetet és a tanulságokat. " +
  "Az ötödik mondat pedig azt mutatja, hogy a teljes szöveg bőven hosszabb négyszáz karakternél is.";

describe("episode summary is stored and shown in full", () => {
  it("keeps the whole generated summary (no 280 cut, no ellipsis)", () => {
    const stored = normalizeSummary(`  ${LONG.replace(/ /g, "  ")} `);
    expect(stored).toBe(LONG);
    expect(stored.length).toBeGreaterThan(280);
    expect(stored.endsWith("…")).toBe(false);
  });
  it("episode page gets the full summary; card excerpts end on a sentence", () => {
    expect(pickEpisodeFullSummary({ ai_summary: LONG })).toBe(LONG);
    const card = pickEpisodeDescription({ ai_summary: LONG }, 260);
    expect(card.length).toBeLessThanOrEqual(260);
    expect(card.endsWith(".")).toBe(true);
    expect(LONG.startsWith(card)).toBe(true);
  });
  it("falls back to a word boundary with an ellipsis when no sentence ends in the window", () => {
    const out = sentenceExcerpt("egy nagyon hosszú mondat amelyben nincsen semmilyen írásjel és csak megy tovább a végtelenségig", 40);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out).not.toMatch(/\s…$/);
  });
});

describe("one editorial image per episode", () => {
  const ep = "https://i.ytimg.com/vi/abc/maxresdefault.jpg";
  const pod = "https://cdn.example.hu/show.jpg";
  it("uses the episode's own original image, not a thumbnail", () => {
    const img = selectEpisodeEditorialImage({ episodeImage: ep, podcastImage: pod });
    expect(img).toEqual({ url: ep, source: "episode" });
    // The list-image optimiser would downscale it; the SEO helper must not.
    expect(optimizedImageUrl(ep)).toContain("mqdefault");
    expect(img.url).toContain("maxresdefault");
  });
  it("falls back honestly to the show image and reports no invented size", () => {
    const img = selectEpisodeEditorialImage({ episodeImage: null, podcastImage: pod });
    expect(img).toEqual({ url: pod, source: "podcast" });
    expect(img.width).toBeUndefined();
  });
  it("reports a size only when it was measured, and classifies ≥1200 wide as large", () => {
    const img = selectEpisodeEditorialImage({ episodeImage: ep, podcastImage: pod, checks: [{ url: ep, source: "episode", status: "ok", width: 1280, height: 720 }] });
    expect(img).toEqual({ url: ep, source: "episode", width: 1280, height: 720 });
  });
  it("a failed episode image falls back to the show image; a measured video image only replaces a small or missing one", () => {
    expect(selectEpisodeEditorialImage({ episodeImage: ep, podcastImage: pod, checks: [{ url: ep, source: "episode", status: "failed" }] }).url).toBe(pod);
    const yt = { url: "https://i.ytimg.com/vi/xyz/maxresdefault.jpg", source: "youtube_confirmed", status: "ok", width: 1280, height: 720 };
    expect(selectEpisodeEditorialImage({ episodeImage: ep, podcastImage: pod, checks: [{ url: ep, source: "episode", status: "small", width: 600, height: 600 }, yt] }).source).toBe("youtube_confirmed");
    expect(selectEpisodeEditorialImage({ episodeImage: ep, podcastImage: pod, checks: [yt] }).url).toBe(ep);
    // An unmeasured / small video image is never used.
    expect(selectEpisodeEditorialImage({ episodeImage: null, podcastImage: pod, checks: [{ ...yt, status: "small", width: 120, height: 90 }] }).url).toBe(pod);
  });
  it("no image at all stays empty (no generic logo posing as the episode)", () => {
    expect(selectEpisodeEditorialImage({ episodeImage: "data:image/svg+xml,x", podcastImage: "" })).toEqual({ url: null, source: "none" });
  });
  it("reads real PNG and JPEG dimensions", () => {
    const png = new Uint8Array(24); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); png.set([0, 0, 0x05, 0x78], 16); png.set([0, 0, 0x05, 0x78], 20);
    expect(readImageDimensions(png)).toEqual({ width: 1400, height: 1400, type: "png" });
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0x01, 0x11, 0x00]);
    expect(readImageDimensions(jpg)).toEqual({ width: 1280, height: 720, type: "jpeg" });
    expect(readImageDimensions(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toBeNull();
  });
});

describe("share image tags on in-app navigation", () => {
  const get = (sel: string) => document.head.querySelector(sel)?.getAttribute("content") ?? null;
  beforeEach(() => { document.head.innerHTML = ""; });
  it("sets og and twitter to the same image with the measured size", () => {
    setSeo({ title: "Epizód", image: "https://cdn.example.hu/ep.jpg", imageWidth: 1400, imageHeight: 1400 });
    expect(get('meta[property="og:image"]')).toBe("https://cdn.example.hu/ep.jpg");
    expect(get('meta[name="twitter:image"]')).toBe("https://cdn.example.hu/ep.jpg");
    expect(get('meta[property="og:image:width"]')).toBe("1400");
  });
  it("removes stale size tags when the next image has no measured size, and resets when the next page has no image", () => {
    setSeo({ title: "A", image: "https://cdn.example.hu/a.jpg", imageWidth: 1400, imageHeight: 1400 });
    setSeo({ title: "B", image: "https://cdn.example.hu/b.jpg" });
    expect(get('meta[property="og:image"]')).toBe("https://cdn.example.hu/b.jpg");
    expect(get('meta[property="og:image:width"]')).toBeNull();
    expect(get('meta[property="og:image:height"]')).toBeNull();
    expect(get('meta[property="og:image:type"]')).toBeNull();
    setSeo({ title: "C" });
    expect(get('meta[property="og:image"]')).toBe("https://podiverzum.hu/og-image.jpg");
    expect(get('meta[name="twitter:image"]')).toBe("https://podiverzum.hu/og-image.jpg");
    expect(get('meta[property="og:image:width"]')).toBe("1200");
  });
});

import { render, cleanup } from "@testing-library/react";
import { PodcastCover } from "@/components/PodcastCover";

describe("episode cover original image mode", () => {
  it("keeps the original URL and omits thumbnail srcSet", () => {
    const url = "https://i.ytimg.com/vi/abc/maxresdefault.jpg";
    const { container } = render(<PodcastCover title="Epizód" src={url} originalImage />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(url);
    expect(img.getAttribute("srcset")).toBeNull();
    cleanup();
  });
});

// Mirrors public.seo_legacy_trim_280_v2 (same vectors asserted in supabase/tests/ai_summary_repair.sql).
describe("retired 280 cut is reproduced in UTF-16 units", () => {
  const W = "Ez egy hosszabb magyar mondat, amely az epizód tartalmát foglalja össze részletesen. ";
  it("counts emoji as two units, so the cut lands earlier than a character count would", () => {
    const out = legacyTrim280(("🎧 műsor ").repeat(20) + W.repeat(3));
    expect(out.length).toBe(272);
    expect([...out].length).toBe(252);
    expect(out.endsWith("…")).toBe(true);
  });
  it("matches the plain and leading-emoji reference lengths", () => {
    expect(legacyTrim280(W.repeat(5)).length).toBe(278);
    expect([...legacyTrim280("🎧🎙️ " + W.repeat(5))].length).toBe(275);
    expect(legacyTrim280("Első\u00a0rész\u2003második " + W.repeat(5)).startsWith("Első rész második ")).toBe(true);
  });
  it("a cut through an emoji leaves an unpaired half that can never be a stored summary", () => {
    const out = legacyTrim280("x".repeat(279) + "😀 folytatás következik még");
    expect(/[\ud800-\udbff](?![\udc00-\udfff])/.test(out)).toBe(true);
  });
  it("leaves short text untouched", () => {
    expect(legacyTrim280("  Rövid   szöveg. ")).toBe("Rövid szöveg.");
  });
});
