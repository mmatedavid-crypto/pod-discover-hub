// Pure summary text helpers shared by edge functions and the website.
// The stored episode summary is never cut; excerpts are presentation-only.

/** Whitespace-normalise a generated summary. No length cap: the full text is stored. */
export function normalizeSummary(s: unknown): string {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Presentation excerpt that ends on a sentence boundary when one exists in the
 * second half of the window, otherwise on a word boundary with an ellipsis.
 * Mirrors public.text_sentence_excerpt_v1 (card summaries).
 */
export function sentenceExcerpt(text: unknown, max: number): string {
  const t = String(text ?? "").trim();
  if (!(max > 0) || t.length <= max) return t;
  const m = /^([\s\S]*[.!?…][”"»)]*)\s/.exec(t.slice(0, max + 1));
  if (m && m[1].length >= max * 0.4) return m[1];
  return t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
}
