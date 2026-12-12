import { describe, expect, it } from "vitest";
import {
  exactEpisodeTitleEvidence,
  exactTitleMetadataEvidence,
  extractEpisodeNumbers,
  resolvePairDuration,
  type ExactPairInput,
} from "../../supabase/functions/_shared/youtube-pair-evidence";

const SHOW = "Dr. Balsai Tamás és a Perfect Smile Fogászat csapatának hivatalos podcast csatornája";
const MAIN_TITLE = "Százszor elbuktál? Így próbáld meg újra!";
const RSS_TITLE = `${MAIN_TITLE} // Dr. Balsai (Perfect Smile Podcast) 89. epizód`;
const CHANNEL = "UCVopQ7hfmFVhyRaEIzL3HCQ";
const balsai = (): ExactPairInput => ({
  episodeTitle: RSS_TITLE,
  videoTitle: MAIN_TITLE,
  showTitle: SHOW,
  expectedChannelId: CHANNEL,
  videoChannelId: CHANNEL,
  episodePublishedAt: "2026-12-11T20:42:19Z",
  videoPublishedAt: "2026-12-11T13:58:27Z",
  duration: resolvePairDuration(null, 2473),
  videoDurationSeconds: 2474,
  ambiguityGap: 0.4058,
  matchingTitleCandidates: 1,
  sequenceMismatch: false,
  blockers: [],
  priorRejected: false,
});

describe("episode duration evidence", () => {
  it("uses the existing episode duration when Spotify has no usable measurement", () => {
    expect(resolvePairDuration(null, 2473)).toEqual({
      durationMs: 2_473_000,
      source: "episode",
      spotifyDurationMs: null,
      episodeDurationSeconds: 2473,
      sourcesConflict: false,
    });
    for (const invalid of [undefined, 0, -4, NaN, Infinity, "invalid", ""]) {
      expect(resolvePairDuration(invalid, 2473).durationMs).toBe(2_473_000);
    }
  });

  it("keeps valid Spotify milliseconds and records a contradictory catalogue duration", () => {
    expect(resolvePairDuration(2_474_000, 2473).source).toBe("spotify");
    expect(resolvePairDuration(2_474_000, 2473).sourcesConflict).toBe(false);
    expect(resolvePairDuration(2_474_000, 800).sourcesConflict).toBe(true);
  });

  it("does not turn absent, invalid or zero durations into identity evidence", () => {
    for (const invalid of [null, undefined, 0, -2, Infinity, NaN, "n/a", true]) {
      expect(resolvePairDuration(invalid, invalid)).toMatchObject({ durationMs: null, source: "unknown" });
    }
  });
});

describe("publisher-anchored title suffixes", () => {
  it("recognizes the Balsai title without changing the saved publisher title", () => {
    const result = exactEpisodeTitleEvidence(RSS_TITLE, MAIN_TITLE, SHOW);
    expect(result.matches).toBe(true);
    expect(result.episode.mode).toBe("anchored_show_suffix");
    expect(result.video.mode).toBe("unchanged");
    expect(result.episode.suffix).toBe("Dr. Balsai (Perfect Smile Podcast) 89. epizód");
    expect(RSS_TITLE).toContain("89. epizód");
  });

  it("also accepts a pipe separator with an anchored publisher and explicit episode marker", () => {
    expect(exactEpisodeTitleEvidence(`${MAIN_TITLE} | Perfect Smile Podcast #89`, MAIN_TITLE, SHOW).matches).toBe(true);
  });

  it.each([
    `${MAIN_TITLE} // Egy másik műsor 89. epizód`,
    `${MAIN_TITLE} // Perfect Smile Podcast`,
    `${MAIN_TITLE} - Perfect Smile Podcast 89. epizód`,
    `${MAIN_TITLE} // Balsai 89. epizód`,
    `${MAIN_TITLE} // A kudarc másik oldala`,
  ])("retains an arbitrary or insufficiently anchored suffix: %s", (title) => {
    expect(exactEpisodeTitleEvidence(title, MAIN_TITLE, SHOW).matches).toBe(false);
  });

  it("requires informative exact wording instead of a short generic or merely related title", () => {
    expect(exactEpisodeTitleEvidence("Évadzáró", "Évadzáró", SHOW).matches).toBe(false);
    expect(exactEpisodeTitleEvidence(RSS_TITLE, "Százszor elbuktál? Ne próbáld meg újra!", SHOW).matches).toBe(false);
  });

  it("recognizes numbered Hungarian suffixes with a period and rejects year-like numbers", () => {
    expect(extractEpisodeNumbers(RSS_TITLE)).toEqual([89]);
    expect(extractEpisodeNumbers("Ep. 12 / 13. rész / adás 14 / #15")).toEqual(expect.arrayContaining([12, 13, 14, 15]));
    expect(extractEpisodeNumbers("2026. adás / #2026")).toEqual([]);
  });
});

describe("exact title plus independent episode identity", () => {
  it("accepts the real Balsai candidate using its catalogue duration and all independent anchors", () => {
    const result = exactTitleMetadataEvidence(balsai());
    expect(result.accepted).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.duration_difference_seconds).toBe(1);
    expect(result.publication_hours_apart).toBeGreaterThan(6);
    expect(result.publication_hours_apart).toBeLessThan(7);
  });

  it.each([
    { expectedChannelId: null },
    { videoChannelId: null },
    { videoChannelId: "another-channel" },
  ])("requires the returned video's channel to match the trusted show channel: %j", (change) => {
    expect(exactTitleMetadataEvidence({ ...balsai(), ...change }).reasons).toContain("channel_not_verified");
  });

  it.each([
    { episodePublishedAt: null },
    { videoPublishedAt: "invalid" },
    { videoPublishedAt: "2026-12-09T13:58:27Z" },
    { videoPublishedAt: "2026-12-14T13:58:27Z" },
  ])("requires compatible actual publication dates: %j", (change) => {
    expect(exactTitleMetadataEvidence({ ...balsai(), ...change }).reasons).toContain("publication_gap");
  });

  it("does not equate clips, missing lengths, or different full episodes", () => {
    expect(exactTitleMetadataEvidence({ ...balsai(), duration: resolvePairDuration(null, 120), videoDurationSeconds: 120 }).accepted).toBe(false);
    expect(exactTitleMetadataEvidence({ ...balsai(), duration: resolvePairDuration(null, null) }).accepted).toBe(false);
    expect(exactTitleMetadataEvidence({ ...balsai(), videoDurationSeconds: 2200 }).reasons).toContain("duration_not_close");
    expect(exactTitleMetadataEvidence({ ...balsai(), duration: resolvePairDuration(null, 20_000), videoDurationSeconds: 20_200 }).reasons).toContain("duration_not_close");
  });

  it("does not use a close Spotify duration to hide conflicting catalogue evidence", () => {
    expect(exactTitleMetadataEvidence({ ...balsai(), duration: resolvePairDuration(2_474_000, 800) }).reasons).toContain("duration_sources_conflict");
  });

  it.each([
    { ambiguityGap: 0.0799 },
    { ambiguityGap: NaN },
    { matchingTitleCandidates: 2 },
    { matchingTitleCandidates: 0 },
  ])("requires a single unambiguous exact-title candidate: %j", (change) => {
    expect(exactTitleMetadataEvidence({ ...balsai(), ...change }).reasons).toContain("ambiguous_candidate");
  });

  it("rejects conflicting episode numbers even when the normalized subject matches", () => {
    const result = exactTitleMetadataEvidence({ ...balsai(), videoTitle: `${MAIN_TITLE} // Perfect Smile Podcast 90. epizód` });
    expect(result.title.matches).toBe(true);
    expect(result.reasons).toContain("episode_number_mismatch");
    expect(result.accepted).toBe(false);
  });

  it("never bypasses an existing blocker, sequence contradiction, or prior rejection", () => {
    expect(exactTitleMetadataEvidence({ ...balsai(), blockers: ["date_too_far"] }).reasons).toContain("existing_match_blocker");
    expect(exactTitleMetadataEvidence({ ...balsai(), sequenceMismatch: true }).reasons).toContain("episode_number_mismatch");
    expect(exactTitleMetadataEvidence({ ...balsai(), priorRejected: true }).reasons).toContain("prior_review_rejected");
  });
});
