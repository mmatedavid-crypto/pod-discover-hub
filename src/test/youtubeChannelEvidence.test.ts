import { describe, expect, it } from "vitest";
import {
  channelEvidenceDecision, extractYoutubeChannelRefs, extractYoutubeVideoIds, feedPublisherName, isAggregatorHost, pacificDay,
  preciseEpisodeMatches, splitYoutubeUsage,
} from "../../supabase/functions/_shared/youtube-channel-evidence";
import { titleFeatures, titleSim, titleSimFeatures } from "../../supabase/functions/_shared/title-similarity";

const eps = [
  { title: "Hogyan lett a Balatonból tenger? Beszélgetés Kovács Annával", published_at: "2026-11-20T08:00:00Z" },
  { title: "A magyar foci jövője Nagy Péterrel", published_at: "2026-11-13T08:00:00Z" },
  { title: "Miért drága a lakás Budapesten?", published_at: "2026-11-06T08:00:00Z" },
  { title: "1. rész", published_at: "2026-10-30T08:00:00Z" },
];

describe("YouTube channel confirmation rules", () => {
  it("a channel title match alone never confirms a channel", () => {
    expect(channelEvidenceDecision({ showEvidence: "channel_title", titleScore: 1, episodeMatches: 0 }).confirm).toBe(false);
    expect(channelEvidenceDecision({ showEvidence: "channel_title", titleScore: 1, episodeMatches: 1 }).confirm).toBe(false);
  });

  it("episode matches without show evidence, or with a weak title, do not confirm", () => {
    expect(channelEvidenceDecision({ showEvidence: null, episodeMatches: 10 }).confirm).toBe(false);
    expect(channelEvidenceDecision({ showEvidence: "channel_title", titleScore: 0.84, episodeMatches: 10 }).confirm).toBe(false);
  });

  it("show evidence plus two precise episode matches confirms; a website link needs three", () => {
    expect(channelEvidenceDecision({ showEvidence: "channel_title", titleScore: 0.9, episodeMatches: 2 }).confirm).toBe(true);
    expect(channelEvidenceDecision({ showEvidence: "rss_feed_link", episodeMatches: 2 }).confirm).toBe(true);
    expect(channelEvidenceDecision({ showEvidence: "publisher_site_link", episodeMatches: 2 }).confirm).toBe(false);
    expect(channelEvidenceDecision({ showEvidence: "publisher_site_link", episodeMatches: 3 }).confirm).toBe(true);
  });

  it("counts only precise, distinct, dated episode matches", () => {
    const videos = [
      { title: "Hogyan lett a Balatonból tenger? Beszélgetés Kovács Annával | Példa Podcast", publishedAt: "2026-11-21T10:00:00Z" },
      { title: "A magyar foci jövője Nagy Péterrel", publishedAt: "2026-11-13T12:00:00Z" },
      { title: "Miért drága a lakás Budapesten ma?", publishedAt: "2025-01-01T12:00:00Z" }, // near match but a year apart
      { title: "1. rész", publishedAt: "2026-10-30T08:00:00Z" }, // generic title
      { title: "Teljesen más videó a kertészkedésről", publishedAt: "2026-11-20T08:00:00Z" },
    ];
    expect(preciseEpisodeMatches(eps, videos).matches).toBe(2);
    expect(preciseEpisodeMatches(eps, [{ title: "A magyar foci múltja Kiss Pállal", publishedAt: "2026-11-13T12:00:00Z" }]).matches).toBe(0);
  });

  it("one video cannot satisfy two episodes and repeated titles are ignored", () => {
    const dup = [
      { title: "Heti hírösszefoglaló a világból", published_at: "2026-11-20T08:00:00Z" },
      { title: "Heti hírösszefoglaló a világból", published_at: "2026-11-13T08:00:00Z" },
    ];
    expect(preciseEpisodeMatches(dup, [{ title: "Heti hírösszefoglaló a világból", publishedAt: "2026-11-20T09:00:00Z" }]).matches).toBe(0);
  });

  it("finds explicit channel, handle and playlist links and ignores video links", () => {
    const text = `<link>https://example.hu</link> Iratkozz fel: https://www.youtube.com/@PeldaPodcast és https://youtube.com/@PeldaPodcast.
      https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv https://www.youtube.com/watch?v=dQw4w9WgXcQ
      https://www.youtube.com/playlist?list=PLabcdefghij1234567890 https://youtube.com/@youtube`;
    const refs = extractYoutubeChannelRefs(text, 5);
    expect(refs[0]).toMatchObject({ kind: "handle", value: "PeldaPodcast", count: 2 });
    expect(refs.map((r) => r.kind).sort()).toEqual(["handle", "id", "playlist"]);
  });

  it("treats hosting platforms as not the publisher's own site", () => {
    expect(isAggregatorHost("https://podcasts.apple.com/hu/podcast/x")).toBe(true);
    expect(isAggregatorHost("https://podcasters.spotify.com/pod/show/x")).toBe(true);
    expect(isAggregatorHost("https://www.tilos.hu/show/x")).toBe(false);
    expect(isAggregatorHost(null)).toBe(true);
  });

  it("counts quota by the Pacific day", () => {
    expect(pacificDay(new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-07");
    expect(pacificDay(new Date("2026-12-08T09:00:00Z"))).toBe("2026-12-08");
  });

  it("the cached title comparison gives exactly the same score", () => {
    const pairs = [["Mérce", "Mérce podcast"], ["Friderikusz Podcast", "FRIDERIKUSZ PODCAST 101."], ["", "x"], ["Árvíztűrő tükörfúrógép", "arvizturo tukorfurogep"]];
    for (const [a, b] of pairs) expect(titleSimFeatures(titleFeatures(a), titleFeatures(b))).toBe(titleSim(a, b));
    expect(titleSim("Mérce", "Mérce")).toBeCloseTo(1);
  });
});

describe("YouTube candidate re-check rules", () => {
  it("a publisher-name match needs a strong name score and three episode matches", () => {
    expect(channelEvidenceDecision({ showEvidence: "publisher_name", publisherScore: 0.89, episodeMatches: 10 }).confirm).toBe(false);
    expect(channelEvidenceDecision({ showEvidence: "publisher_name", publisherScore: 0.95, episodeMatches: 2 }).confirm).toBe(false);
    expect(channelEvidenceDecision({ showEvidence: "publisher_name", publisherScore: 0.95, episodeMatches: 3 }).confirm).toBe(true);
  });

  it("video links in the feed count only when two linked videos match episodes", () => {
    expect(channelEvidenceDecision({ showEvidence: "rss_video_link", linkedVideoMatches: 1, episodeMatches: 5 }).confirm).toBe(false);
    expect(channelEvidenceDecision({ showEvidence: "rss_video_link", linkedVideoMatches: 2, episodeMatches: 2 }).confirm).toBe(true);
  });

  it("extracts distinct video ids from watch, short and embed links", () => {
    const t = 'a https://www.youtube.com/watch?v=abcdefghijk b https://youtu.be/ABCDEFGHIJK?t=3 <iframe src="https://www.youtube.com/embed/zzzzzzzzzzz"> https://www.youtube.com/watch?feature=x&amp;v=abcdefghijk https://www.youtube.com/@valami';
    expect(extractYoutubeVideoIds(t)).toEqual(["abcdefghijk", "ABCDEFGHIJK", "zzzzzzzzzzz"]);
  });

  it("reads the show-level publisher name, not an episode's", () => {
    const xml = "<rss><channel><title>X</title><itunes:author><![CDATA[Példa Média &amp; Tsa]]></itunes:author><item><itunes:author>Vendég</itunes:author></item></channel></rss>";
    expect(feedPublisherName(xml)).toBe("Példa Média & Tsa");
    expect(feedPublisherName("<rss><channel><item><itunes:author>Vendég</itunes:author></item></channel></rss>")).toBe("");
  });

  it("search calls and other units are counted separately, keeping an old combined counter", () => {
    expect(splitYoutubeUsage({ units: 1733, searches: 17 })).toMatchObject({ searches: 17, other: 33, searchBlocked: "", generalBlocked: "" });
    expect(splitYoutubeUsage({ units: 9999, searches: 20, other_units: 120 })).toMatchObject({ searches: 20, other: 120 });
    expect(splitYoutubeUsage({ units: 50, searches: 3 }).other).toBe(0);
    expect(splitYoutubeUsage({ searches: 5, search_blocked_reason: "q" })).toMatchObject({ searchBlocked: "q", generalBlocked: "" });
    expect(splitYoutubeUsage({ searches: 5, blocked_reason: "old" })).toMatchObject({ searchBlocked: "old", generalBlocked: "old" });
  });
});
