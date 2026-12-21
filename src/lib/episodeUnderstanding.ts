import { entityDisplayLabel } from "@/lib/entity";
import { publicEpisodeRecommendation } from "@/lib/episodeText";

type EpisodeUnderstandingSource = {
  ai_summary?: string | null;
  summary?: string | null;
  description?: string | null;
  topics?: string[] | null;
  people?: string[] | null;
  mentioned?: string[] | null;
  companies?: string[] | null;
  organizations?: string[] | null;
  tickers?: string[] | null;
  ingredients?: string[] | null;
};

export type UnderstandingChip = {
  kind: "topic" | "person" | "company" | "ticker" | "ingredient";
  label: string;
};

export type EpisodeUnderstanding = {
  confidence: "strong" | "medium" | "light";
  headline: string;
  chips: UnderstandingChip[];
  signalCount: number;
};

function takeClean(values: Array<unknown>, max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const v = entityDisplayLabel(value);
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function getEpisodeUnderstanding(e: EpisodeUnderstandingSource): EpisodeUnderstanding | null {
  // A publisher description or a list of names is not a Podiverzum recommendation.
  const recommendation = publicEpisodeRecommendation(e);
  if (!recommendation) return null;
  // 2026-06-13: A nyers `episodes.topics` mező megbízhatatlan (kevert nyelv, RSS+AI szemét).
  // Az új téma-rendszer (`topic_clusters`) külön JOIN-on érhető el; itt nem hivatkozzuk.
  const topics: string[] = [];
  const people = takeClean([...arr(e.people), ...arr(e.mentioned)], 3);
  const companies = takeClean([...arr(e.companies), ...arr(e.organizations)], 3);
  const tickers = takeClean(arr(e.tickers), 2);
  const ingredients = takeClean(arr(e.ingredients), 2);
  const summaryLen = recommendation.length;
  const descriptionLen = String(e.description || "").trim().length;

  const chips: UnderstandingChip[] = [
    ...people.map((label) => ({ kind: "person" as const, label })),
    ...companies.map((label) => ({ kind: "company" as const, label })),
    ...tickers.map((label) => ({ kind: "ticker" as const, label })),
    ...ingredients.map((label) => ({ kind: "ingredient" as const, label })),
  ].slice(0, 8);

  const signalCount = chips.length + (summaryLen >= 80 ? 2 : summaryLen >= 30 ? 1 : 0) + (descriptionLen >= 300 ? 1 : 0);
  if (signalCount < 2) return null;

  const leadParts = [
    people[0],
    companies[0],
  ].filter(Boolean);

  const headline = (leadParts.length
    ? leadParts.slice(0, 3).join(" · ")
    : chips.slice(0, 3).map((chip) => chip.label).join(" · ")).trim();

  // An empty headline rendered as a bare "A lényeg:" label with nothing after it.
  if (!headline) return null;

  return {
    confidence: signalCount >= 7 ? "strong" : signalCount >= 4 ? "medium" : "light",
    headline,
    chips,
    signalCount,
  };
}
