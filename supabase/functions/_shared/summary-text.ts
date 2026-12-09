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

/**
 * The retired runner cut (trim(s, 280)), kept byte-for-byte so repair code and tests can prove
 * which stored summaries it produced. Lengths are UTF-16 code units, as in the original.
 * Mirrors public.seo_legacy_trim_280_v2. Never use it to shorten new summaries.
 */
export function legacyTrim280(input: unknown): string {
  const max = 280;
  const s = String(input || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  const base = (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\-–—\s]+$/, "");
  return base + "…";
}
