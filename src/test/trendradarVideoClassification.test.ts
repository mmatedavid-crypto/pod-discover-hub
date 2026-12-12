import { describe, expect, it } from "vitest";
import {
  isExactVideoSource, seriesTitleMatches, validateVideoReview, videoReviewBlockReason,
  type ReviewVideo, type VerifiedSeriesRule, type VideoReviewEvidence,
} from "../../supabase/functions/_shared/trendradar-video-classification";

const now = new Date("2026-12-13T10:00:00Z");
const video: ReviewVideo = {
  youtube_video_id: "abc_DEF-1234", youtube_channel_id: "UCaaaaaaaaaaaaaaaaaaaaaa",
  title: "Miért fontos a jövő? | SZABADSAJTÓ KLUB", published_at: "2026-12-12T10:00:00Z",
  duration_seconds: 3000, verify_state: "verified", privacy_status: "public", short_hint: false,
  video_kind: "upload", live_broadcast_content: "none", metadata_fingerprint: "source-v1",
};
const rule: VerifiedSeriesRule = {
  youtube_channel_id: video.youtube_channel_id, match_kind: "title", title_marker: "Szabadsajtó Klub",
  playlist_id: null, active: true, revision: 1,
};
const proof: VideoReviewEvidence = {
  source_url: "https://www.youtube.com/watch?v=abc_DEF-1234",
  source_quote: "A kiadó a teljes magyar nyelvű adást a Szabadsajtó Klub részeként mutatja be.",
  hungarian_confirmed: true, full_episode_confirmed: true,
  expected_rule_revision: 1, expected_metadata_fingerprint: video.metadata_fingerprint,
};

describe("explicit native video review", () => {
  it("needs a specific series marker and per-video evidence even on the correct channel", () => {
    expect(validateVideoReview(video, rule, { expected_rule_revision: 1, expected_metadata_fingerprint: video.metadata_fingerprint }, now)).toBe("episode_evidence_required");
    expect(validateVideoReview(video, rule, proof, now)).toBeNull();
    expect(validateVideoReview({ ...video, title: "Másik műsor teljes adása" }, rule, proof, now)).toBe("series_title_mismatch");
    expect(validateVideoReview(video, { ...rule, youtube_channel_id: "another" }, proof, now)).toBe("series_channel_mismatch");
  });
  it("rejects proof captured before a rule or inventory metadata change", () => {
    expect(validateVideoReview(video, rule, { ...proof, expected_rule_revision: undefined }, now)).toBe("review_conflict");
    expect(validateVideoReview(video, { ...rule, revision: 2 }, proof, now)).toBe("review_conflict");
    expect(validateVideoReview({ ...video, metadata_fingerprint: "source-v2" }, rule, proof, now)).toBe("review_conflict");
  });
  it("uses literal whole-word markers, not substring or regular expression expansion", () => {
    expect(seriesTitleMatches("KONVENT – VITÁK: a szabadságról", "Konvent Viták")).toBe(true);
    expect(seriesTitleMatches("Podcasterek találkozója", "podcast")).toBe(false);
    expect(seriesTitleMatches("A világ minden témája", ".*")).toBe(false);
    expect(seriesTitleMatches("Alany Állítmány", "Alany-Állítmány")).toBe(true);
  });
  it("requires evidence for the exact playlist and video, not another show on the same channel", () => {
    const playlist = { ...rule, match_kind: "playlist" as const, title_marker: null, playlist_id: "PL_verified_series" };
    expect(validateVideoReview(video, playlist, proof, now)).toBe("playlist_membership_unproved");
    expect(validateVideoReview(video, playlist, { ...proof, playlist_id: "PL_another_series", playlist_membership_confirmed: true }, now)).toBe("playlist_membership_unproved");
    expect(validateVideoReview(video, playlist, { ...proof, playlist_id: playlist.playlist_id, playlist_membership_confirmed: true }, now)).toBeNull();
  });
  it.each([
    [{ verify_state: "queued" }, "metadata_not_verified"],
    [{ privacy_status: "private" }, "not_public"],
    [{ deleted_hint_at: "2026-12-12T12:00:00Z" }, "not_public"],
    [{ published_at: null }, "missing_or_future_clock"],
    [{ published_at: "2026-12-14T10:00:00Z" }, "missing_or_future_clock"],
    [{ video_kind: "live" }, "live_or_upcoming"],
    [{ live_broadcast_content: "upcoming" }, "live_or_upcoming"],
    [{ short_hint: true }, "short"],
    [{ duration_seconds: 599 }, "short_or_unknown_duration"],
    [{ duration_seconds: null }, "short_or_unknown_duration"],
    [{ title: "SZABADSAJTÓ KLUB | előzetes" }, "excerpt_or_trailer"],
    [{ title: "SZABADSAJTÓ KLUB | legjobb részlet" }, "excerpt_or_trailer"],
  ])("rejects unsafe/non-episode evidence %j", (patch, reason) => {
    expect(videoReviewBlockReason({ ...video, ...patch }, now)).toBe(reason);
    expect(validateVideoReview({ ...video, ...patch }, rule, proof, now)).toBe(reason);
  });
  it("allows a completed archive with real public metadata", () => {
    expect(videoReviewBlockReason({ ...video, video_kind: "live_archive_or_premiere" }, now)).toBeNull();
  });
  it("requires explicit Hungarian and full-episode confirmation and a meaningful source quote", () => {
    expect(validateVideoReview(video, rule, { ...proof, hungarian_confirmed: false }, now)).toBe("episode_evidence_required");
    expect(validateVideoReview(video, rule, { ...proof, full_episode_confirmed: false }, now)).toBe("episode_evidence_required");
    expect(validateVideoReview(video, rule, { ...proof, source_quote: "rendben" }, now)).toBe("source_quote_required");
  });
  it.each([
    "https://youtube.com.evil.example/watch?v=abc_DEF-1234",
    "https://www.youtube.com@evil.example/watch?v=abc_DEF-1234",
    "https://www.youtube.com/watch?v=another_vid",
    "https://www.youtube.com/shorts/abc_DEF-1234",
    "http://www.youtube.com/watch?v=abc_DEF-1234",
    "https://youtu.be/another_vid",
    "https://www.youtube.com/watch?x=y#&v=abc_DEF-1234",
  ])("does not accept an unrelated or lookalike video source %s", (url) => {
    expect(isExactVideoSource(url, video.youtube_video_id)).toBe(false);
  });
});
