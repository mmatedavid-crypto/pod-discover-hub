/** Conservative review policy for YouTube-native episodes. Database 0224 is authoritative.
 * A trusted channel alone never proves that one of its uploads is a podcast episode.
 * This helper is a UI/validation mirror; it does not fetch, classify with AI or write data.
 */
export type VideoReviewStatus = "pending" | "rejected" | "verified";
export type SeriesRuleKind = "title" | "playlist";
export interface ReviewVideo {
  youtube_video_id: string;
  youtube_channel_id: string;
  title: string | null;
  published_at: string | null;
  duration_seconds: number | null;
  verify_state: string;
  privacy_status: string | null;
  short_hint: boolean | null;
  video_kind: string | null;
  metadata_fingerprint: string;
  live_broadcast_content?: string | null;
  deleted_hint_at?: string | null;
}
export interface VerifiedSeriesRule {
  revision: number;
  youtube_channel_id: string;
  match_kind: SeriesRuleKind;
  title_marker: string | null;
  playlist_id: string | null;
  active: boolean;
}
export interface VideoReviewEvidence {
  expected_rule_revision?: number;
  expected_metadata_fingerprint?: string;
  source_url?: string;
  source_quote?: string;
  hungarian_confirmed?: boolean;
  full_episode_confirmed?: boolean;
  playlist_id?: string;
  playlist_membership_confirmed?: boolean;
}

export function normalizeSeriesWords(value: string): string {
  return value.toLocaleLowerCase("hu-HU").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function seriesTitleMatches(title: string, marker: string): boolean {
  const normalized = normalizeSeriesWords(marker);
  return normalized.length >= 4 && (` ${normalizeSeriesWords(title)} `).includes(` ${normalized} `);
}

const EXCERPT = /(?:^|[^\p{L}\p{N}])(?:shorts?|teaser|trailer|előzetes|részlet|kivágat|highlights?|clip)(?:$|[^\p{L}\p{N}])/iu;

export function videoReviewBlockReason(video: ReviewVideo, now = new Date()): string | null {
  if (video.verify_state !== "verified") return "metadata_not_verified";
  if (video.privacy_status !== "public" || video.deleted_hint_at) return "not_public";
  const clock = video.published_at ? Date.parse(video.published_at) : NaN;
  if (!Number.isFinite(clock) || clock > now.getTime()) return "missing_or_future_clock";
  if (video.video_kind === "upcoming" || video.video_kind === "live" ||
      ["upcoming", "live"].includes(video.live_broadcast_content ?? "")) return "live_or_upcoming";
  if (video.short_hint === true) return "short";
  if (video.duration_seconds == null || video.duration_seconds < 600) return "short_or_unknown_duration";
  if (!video.title?.trim()) return "missing_title";
  if (EXCERPT.test(video.title)) return "excerpt_or_trailer";
  return null;
}

export function isExactVideoSource(url: string, videoId: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;
    if (["www.youtube.com", "youtube.com"].includes(parsed.hostname)) {
      return parsed.pathname === "/watch" && parsed.searchParams.get("v") === videoId;
    }
    return parsed.hostname === "youtu.be" && parsed.pathname === `/${videoId}`;
  } catch { return false; }
}

/** Null means the explicit evidence is sufficient for review, never automatic approval. */
export function validateVideoReview(
  video: ReviewVideo, rule: VerifiedSeriesRule, evidence: VideoReviewEvidence, now = new Date(),
): string | null {
  const blocked = videoReviewBlockReason(video, now);
  if (blocked) return blocked;
  if (evidence.expected_rule_revision !== rule.revision || evidence.expected_metadata_fingerprint !== video.metadata_fingerprint) return "review_conflict";
  if (!rule.active || rule.youtube_channel_id !== video.youtube_channel_id) return "series_channel_mismatch";
  if (rule.match_kind === "title" && !seriesTitleMatches(video.title ?? "", rule.title_marker ?? "")) return "series_title_mismatch";
  if (rule.match_kind === "playlist" && (!rule.playlist_id || evidence.playlist_id !== rule.playlist_id || evidence.playlist_membership_confirmed !== true)) return "playlist_membership_unproved";
  if (evidence.hungarian_confirmed !== true || evidence.full_episode_confirmed !== true) return "episode_evidence_required";
  if (!isExactVideoSource(evidence.source_url ?? "", video.youtube_video_id)) return "video_source_required";
  if ((evidence.source_quote?.trim().length ?? 0) < 20) return "source_quote_required";
  return null;
}
