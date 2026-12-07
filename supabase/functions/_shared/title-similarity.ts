// Hungarian-friendly title similarity.
// Combines character-trigram Dice + token Dice with stopword filtering.
// Works much better than plain Jaccard on short HU titles ("Mérce", "Friderikusz").

const STOPWORDS = new Set([
  "podcast", "podcasts", "show", "the", "a", "az", "egy",
  "hu", "magyar", "hungary", "hungarian",
  "official", "hivatalos", "csatorna", "channel",
  "radio", "rádió", "tv",
]);

export function normHu(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return normHu(s).split(" ").filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function trigrams(s: string): Set<string> {
  const n = normHu(s).replace(/\s+/g, " ");
  const padded = `  ${n}  `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  return set;
}

function dice<T>(A: Set<T>, B: Set<T>): number {
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((t) => { if (B.has(t)) inter++; });
  return (2 * inter) / (A.size + B.size);
}

export type TitleFeatures = { empty: boolean; tg: Set<string>; tk: Set<string> };

/** Precomputed parts of a title, so one title can be compared many times cheaply. */
export function titleFeatures(s: string): TitleFeatures {
  return { empty: !s, tg: trigrams(s), tk: new Set(tokens(s)) };
}

/** Same result as titleSim, from precomputed features. */
export function titleSimFeatures(a: TitleFeatures, b: TitleFeatures): number {
  if (a.empty || b.empty) return 0;
  const tg = dice(a.tg, b.tg);
  const tk = a.tk.size && b.tk.size ? dice(a.tk, b.tk) : tg;
  return 0.6 * tg + 0.4 * tk;
}

/** Combined trigram + token Dice. Range 0..1. */
export function titleSim(a: string, b: string): number {
  return titleSimFeatures(titleFeatures(a), titleFeatures(b));
}
