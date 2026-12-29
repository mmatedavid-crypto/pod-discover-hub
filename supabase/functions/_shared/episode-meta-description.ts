import { isHungarianishPlainPublicText } from "./public-text-language.ts";

export const EPISODE_META_DESCRIPTION_MAX = 165;

function safePlainText(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/\s+/g, " ").trim();
  return text && isHungarianishPlainPublicText(text) ? text : "";
}

function fitDescription(text: string): string {
  if (text.length <= EPISODE_META_DESCRIPTION_MAX) return text;
  const cut = text.slice(0, EPISODE_META_DESCRIPTION_MAX - 1).replace(/[\uD800-\uDBFF]$/, "");
  const space = cut.lastIndexOf(" ");
  const wholeWords = space > cut.length * 0.6 ? cut.slice(0, space) : cut;
  return wholeWords.replace(/[,;:\-–—\s]+$/, "") + "…";
}

type EpisodeMetaDescriptionInput = {
  intentDescription?: string | null;
  dailyDescription?: string | null;
  storedDescription?: string | null;
  fallbackDescriptions?: readonly unknown[];
};

// The exact editorial override wins; otherwise use the explicit stored
// snippet before general description. No inferred participant/name suffix:
// RSS people arrays can contain mentioned names or other non-guests.
export function resolveEpisodeMetaDescription(input: EpisodeMetaDescriptionInput): string {
  if (input.intentDescription?.trim()) return input.intentDescription;
  if (input.dailyDescription?.trim()) return fitDescription(input.dailyDescription);
  for (const candidate of [input.storedDescription, ...(input.fallbackDescriptions ?? [])]) {
    const clean = safePlainText(candidate);
    if (clean) return fitDescription(clean);
  }
  return "Podcast epizód a Podiverzumon.";
}
