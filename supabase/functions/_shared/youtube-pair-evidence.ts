// Strong, deterministic episode evidence. It supplements the weighted matcher;
// it never relaxes the existing ambiguity, manual-link or prior-review guards.

export type PairDuration = {
  durationMs: number | null;
  source: "spotify" | "episode" | "unknown";
  spotifyDurationMs: number | null;
  episodeDurationSeconds: number | null;
  sourcesConflict: boolean;
};

function positiveNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function resolvePairDuration(spotifyDurationMs: unknown, episodeDurationSeconds: unknown): PairDuration {
  const spotify = positiveNumber(spotifyDurationMs);
  const episode = positiveNumber(episodeDurationSeconds);
  return {
    durationMs: spotify ?? (episode === null ? null : episode * 1000),
    source: spotify !== null ? "spotify" : episode !== null ? "episode" : "unknown",
    spotifyDurationMs: spotify,
    episodeDurationSeconds: episode,
    sourcesConflict: spotify !== null && episode !== null
      && Math.abs(spotify / 1000 - episode) / Math.max(spotify / 1000, episode) > 0.15,
  };
}

function fold(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

function titleKey(text: string): string {
  return fold(text).replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

export function extractEpisodeNumbers(text: string): number[] {
  const out = new Set<number>();
  const patterns = [
    /(?:#\s*|\bep(?:izod)?\.?\s*|\be)(\d{1,4})\b/g,
    /\b(\d{1,4})\s*\.?\s*(?:resz|adas|epizod)\b/g,
    /\b(?:resz|adas|epizod)\s*(\d{1,4})\b/g,
  ];
  for (const rx of patterns) {
    for (const match of fold(text).matchAll(rx)) {
      const n = Number(match[1]);
      if (n > 0 && n < 3000 && (n < 1900 || n > 2099)) out.add(n);
    }
  }
  return [...out].slice(0, 5);
}

const GENERIC_SHOW_WORDS = new Set([
  "a", "az", "es", "dr", "podcast", "podcastja", "podcastok", "musor", "musora",
  "hivatalos", "csatorna", "csatornaja", "resz", "adas", "epizod", "the", "show",
]);

type TitleCore = { key: string; mode: "unchanged" | "anchored_show_suffix"; suffix: string | null };

function episodeTitleCore(title: string, showTitle: string): TitleCore {
  const unchanged: TitleCore = { key: titleKey(title), mode: "unchanged", suffix: null };
  // A hyphen can be part of the subject. Only explicit publisher separators
  // followed by a show label AND an episode number may be removed.
  const separators = [...title.matchAll(/\s+(?:\/\/|\|)\s+/g)];
  if (!separators.length) return unchanged;
  const last = separators[separators.length - 1];
  const suffix = title.slice(last.index! + last[0].length).trim();
  const suffixFolded = fold(suffix);
  const episodeMarker = /(?:\b(?:ep(?:izod)?|resz|adas)\.?\s*#?\s*\d{1,4}|\b\d{1,4}\s*\.?\s*(?:ep(?:izod)?|resz|adas)\b|#\s*\d{1,4})\s*\.?\s*$/;
  if (!episodeMarker.test(suffixFolded) || !extractEpisodeNumbers(suffix).length) return unchanged;
  const label = suffixFolded.replace(episodeMarker, "");
  const distinctive = (text: string) => [...new Set(titleKey(text).split(" ").filter((word) =>
    word.length >= 3 && !GENERIC_SHOW_WORDS.has(word) && !/^\d+$/.test(word)
  ))];
  const suffixWords = distinctive(label);
  const showWords = new Set(distinctive(showTitle));
  // At least two distinctive, publisher-anchored words are required. An
  // arbitrary subtitle or a different show's name must stay in the title.
  if (suffixWords.length < 2 || !suffixWords.every((word) => showWords.has(word))) return unchanged;
  const key = titleKey(title.slice(0, last.index));
  return key ? { key, mode: "anchored_show_suffix", suffix } : unchanged;
}

export function exactEpisodeTitleEvidence(episodeTitle: string, videoTitle: string, showTitle: string) {
  const episode = episodeTitleCore(episodeTitle, showTitle);
  const video = episodeTitleCore(videoTitle, showTitle);
  const words = new Set(episode.key.split(" ").filter(Boolean));
  const informative = episode.key.length >= 24 && words.size >= 4;
  return { matches: informative && episode.key === video.key, episode, video, informative };
}

export type ExactPairInput = {
  episodeTitle: string;
  videoTitle: string;
  showTitle: string;
  expectedChannelId: string | null;
  videoChannelId: string | null;
  episodePublishedAt: string | null;
  videoPublishedAt: string | null;
  duration: PairDuration;
  videoDurationSeconds: number | null;
  ambiguityGap: number;
  matchingTitleCandidates: number;
  sequenceMismatch: boolean;
  blockers: string[];
  priorRejected: boolean;
};

export function exactTitleMetadataEvidence(input: ExactPairInput) {
  const title = exactEpisodeTitleEvidence(input.episodeTitle, input.videoTitle, input.showTitle);
  const reasons: string[] = [];
  if (!title.matches) reasons.push("title_not_exact_or_informative");
  if (!input.expectedChannelId || input.videoChannelId !== input.expectedChannelId) reasons.push("channel_not_verified");
  const episodeTime = Date.parse(input.episodePublishedAt ?? "");
  const videoTime = Date.parse(input.videoPublishedAt ?? "");
  const hoursApart = Number.isFinite(episodeTime) && Number.isFinite(videoTime) ? Math.abs(episodeTime - videoTime) / 3_600_000 : null;
  if (hoursApart === null || hoursApart > 36) reasons.push("publication_gap");
  const episodeSeconds = input.duration.durationMs === null ? null : input.duration.durationMs / 1000;
  const videoSeconds = positiveNumber(input.videoDurationSeconds);
  const difference = episodeSeconds !== null && videoSeconds !== null ? Math.abs(episodeSeconds - videoSeconds) : null;
  const ratio = difference !== null ? difference / Math.max(episodeSeconds!, videoSeconds!) : null;
  if (episodeSeconds === null || videoSeconds === null || Math.min(episodeSeconds, videoSeconds) < 600) reasons.push("full_episode_duration_missing");
  if (difference === null || ratio === null || difference > 120 || ratio > 0.02) reasons.push("duration_not_close");
  if (input.duration.sourcesConflict) reasons.push("duration_sources_conflict");
  if (!Number.isFinite(input.ambiguityGap) || input.ambiguityGap < 0.08 || input.matchingTitleCandidates !== 1) reasons.push("ambiguous_candidate");
  const epNumbers = extractEpisodeNumbers(input.episodeTitle);
  const ytNumbers = extractEpisodeNumbers(input.videoTitle);
  if (input.sequenceMismatch || (epNumbers.length > 0 && ytNumbers.length > 0 && !epNumbers.some((n) => ytNumbers.includes(n)))) reasons.push("episode_number_mismatch");
  if (input.blockers.length) reasons.push("existing_match_blocker");
  if (input.priorRejected) reasons.push("prior_review_rejected");
  return {
    rule: "exact_title_metadata_v1",
    accepted: reasons.length === 0,
    reasons,
    title,
    publication_hours_apart: hoursApart,
    duration_difference_seconds: difference,
    duration_ratio: ratio,
    matching_title_candidates: input.matchingTitleCandidates,
  };
}
