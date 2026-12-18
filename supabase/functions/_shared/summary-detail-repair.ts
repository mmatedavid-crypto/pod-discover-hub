// Detail repair of a generic episode summary: pure policy shared by the SEO runner and tests.
// A stored summary is replaced only when the regenerated one is fully backed by the same
// stored source (title, show, hosts, cleaned text) AND names more of what that source names.
// No AI judgement here: every check is a text comparison against the source.

/** Extra instruction appended to the normal episode prompt for a detail-repair job. */
export const DETAIL_REPAIR_PROMPT_SUFFIX =
  "\n\nÖSSZEFOGLALÓ-SZABÁLY (ai_summary): légy konkrét. Nevezd meg név szerint a bemenetben szereplő vendégeket, " +
  "műveket, szervezeteket, helyeket, számokat és a ténylegesen felsorolt témákat, állításokat. Kerüld az üres " +
  "fordulatokat (pl. „szó esik”, „a beszélgetés során”, „körüljárják”). Csak olyan nevet, címet vagy számot írj le, " +
  "amely szó szerint szerepel a bemenetben; semmit ne egészíts ki saját tudásból. A hallgatóknak szóló felhívásokat " +
  "(feliratkozás, megosztás, támogatás, nyereményjáték) hagyd ki. Senkit ne nevezz szakértőnek, elemzőnek vagy más " +
  "szerepben, ha a bemenet nem így nevezi. Hosszú listából (pl. zenei tracklista) legfeljebb nyolc nevet emelj ki. 3-6 mondat.";

/** Role and qualifier words a summary may use only when the source itself uses them. */
const ROLE_STEMS = ["szakert", "elemzo", "kutato", "professzor", "ujsagiro", "politologus", "kozgazdasz", "pszichologus",
  "tortenesz", "orvos", "jogasz", "szociologus", "tanacsado", "vezerigazgato", "alapito", "szerkeszto", "edzo", "muvesz"];
/** A summary with more than this many distinct name words (about a dozen multi-word names) is a list dump. */
const MAX_NAMES = 30;

const WORD = /[\p{L}\p{N}]+(?:['’.][\p{L}\p{N}]+)*/gu;

function fold(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function foldWord(w: string): string {
  return fold(w).replace(/[^a-z0-9]/g, "");
}

/** Same word allowing a Hungarian suffix: one is a prefix of the other, at most 5 letters longer. */
function sameWord(a: string, b: string): boolean {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 3 && l.length - s.length <= 5 && l.startsWith(s);
}

interface Tok { text: string; cap: boolean; first: boolean }

/** Words with a flag for "starts a sentence, line or list item" (hyphenated parts are separate words). */
function tokens(text: string): Tok[] {
  const src = String(text || "");
  const out: Tok[] = [];
  let prevEnd = 0;
  for (const m of src.matchAll(WORD)) {
    const gap = src.slice(prevEnd, m.index);
    const first = prevEnd === 0 || /[.!?…:;\n•|]/.test(gap) || /(^|\s)[–—-]\s/.test(gap) || /["„”»(]\s*$/.test(gap) && /[.!?:]/.test(gap);
    prevEnd = (m.index ?? 0) + m[0].length;
    out.push({ text: m[0], cap: /^\p{Lu}/u.test(m[0]), first });
  }
  return out;
}

/** Names (capitalised words that are not merely sentence-initial) and numbers a text states. */
export function namedItems(text: string): { names: string[]; numbers: string[] } {
  const toks = tokens(text);
  const names = new Set<string>();
  const numbers = new Set<string>();
  toks.forEach((t, i) => {
    if (/^\d/.test(t.text)) {
      const d = t.text.replace(/\D/g, "");
      if (d.length >= 2) numbers.add(d);
      return;
    }
    if (!t.cap || t.text.length < 3) return;
    // A sentence-initial word counts as a name only as the start of a capitalised sequence.
    if (t.first && !(toks[i + 1]?.cap && !toks[i + 1].first)) return;
    const w = foldWord(t.text);
    if (w.length >= 3) names.add(w);
  });
  return { names: [...names], numbers: [...numbers] };
}

function wordSet(text: string): string[] {
  return [...new Set(tokens(text).map((t) => foldWord(t.text)).filter((w) => w.length >= 3))];
}
const has = (words: string[], name: string) => words.some((w) => sameWord(w, name));

export interface DetailRepairSource { title: string; podcast: string; hosts?: string[] | null; cleanText: string }

export type DetailRepairVerdict =
  | { ok: true; gained: number; oldCovered: number; newCovered: number }
  | { ok: false; reason: string; detail?: string };

/**
 * Accept the regenerated summary only if (1) every name, number and role word in it is in the source,
 * (2) it names at least two more of the source's names than the stored one, (3) it loses none
 * of the names the stored summary already had, and (4) it is a complete, plausible-length text.
 */
export function judgeDetailRepair(oldSummary: string, newSummary: string, src: DetailRepairSource): DetailRepairVerdict {
  const neu = String(newSummary || "").replace(/\s+/g, " ").trim();
  const old = String(oldSummary || "").replace(/\s+/g, " ").trim();
  if (neu.length < 200 || neu.length > 1400) return { ok: false, reason: "length" };
  if (/…$|\.\.\.$/.test(neu) || !/[.!?]["”»)]*$/.test(neu)) return { ok: false, reason: "incomplete" };
  if (neu === old) return { ok: false, reason: "unchanged" };
  const head = [src.title, src.podcast, ...(src.hosts || [])].join(". ");
  const corpusText = head + " \n " + src.cleanText;
  const corpus = wordSet(corpusText);
  const corpusDigits = corpusText.replace(/[^\d]+/g, " ");
  const n = namedItems(neu);
  const missingName = n.names.find((s) => !has(corpus, s));
  if (missingName) return { ok: false, reason: "ungrounded_name", detail: missingName };
  if (n.names.length > MAX_NAMES) return { ok: false, reason: "name_dump", detail: String(n.names.length) };
  const neuWords = wordSet(neu);
  const role = ROLE_STEMS.find((r) => neuWords.some((w) => w.startsWith(r)) && !corpus.some((w) => w.startsWith(r)));
  if (role) return { ok: false, reason: "ungrounded_role", detail: role };
  const missingNum = n.numbers.find((d) => !corpusDigits.includes(d) && !corpusDigits.replace(/ /g, "").includes(d));
  if (missingNum) return { ok: false, reason: "ungrounded_number", detail: missingNum };
  // What the source itself names beyond the title/show (those are in every summary anyway).
  const headNames = namedItems(head).names;
  const srcNames = namedItems(src.cleanText).names.filter((s) => !has(headNames, s));
  const oldWords = wordSet(old);
  const newWords = wordSet(neu);
  const oldCov = srcNames.filter((s) => has(oldWords, s));
  const newCov = srcNames.filter((s) => has(newWords, s));
  // A host the stored summary named must stay named, even though host names are not counted as gains.
  const hostNames = namedItems((src.hosts || []).join(". ")).names;
  const lost = oldCov.find((s) => !has(newWords, s)) ?? hostNames.find((s) => has(oldWords, s) && !has(newWords, s));
  if (lost) return { ok: false, reason: "lost_name", detail: lost };
  if (newCov.length < oldCov.length + 2) return { ok: false, reason: "not_more_specific", detail: `${oldCov.length}->${newCov.length}` };
  return { ok: true, gained: newCov.length - oldCov.length, oldCovered: oldCov.length, newCovered: newCov.length };
}

// ---- Second opinion: a stricter model checks every statement of the new summary against the source.
// The text check above proves names and numbers exist in the source; it cannot see an invented
// relation ("X tevékenysége kapcsán"), a genre label or a repeated listener call. Fail closed.

export const DETAIL_VERIFY_MODEL = "gemini-2.5-flash";

export const DETAIL_VERIFY_TOOL = {
  type: "function",
  function: {
    name: "summary_support_check",
    description: "Check a podcast episode summary against its only allowed source.",
    parameters: {
      type: "object",
      properties: {
        unsupported_statements: { type: "array", items: { type: "string" }, description: "Every statement, relation, role, qualifier, genre label or number in SUMMARY that SOURCE does not state. Quote the summary fragment. Empty if all is supported." },
        promo_or_listener_call: { type: "boolean", description: "true if SUMMARY repeats a call to listeners, a promotion, support request, publisher credit or boilerplate rather than episode content." },
      },
      required: ["unsupported_statements", "promo_or_listener_call"],
      additionalProperties: false,
    },
  },
};

export const DETAIL_VERIFY_SYSTEM =
  "You are a strict fact checker. SOURCE is the only evidence. A statement in SUMMARY is supported only if SOURCE states it; " +
  "general knowledge, plausible inference and reworded framing that adds a new relation between things do not count. " +
  "Ignore parts of SOURCE that are not Hungarian. Be strict: when unsure, list it as unsupported.";

export function detailVerifyUserPrompt(src: DetailRepairSource, summary: string): string {
  return `SOURCE\nShow: ${src.podcast}\nEpisode: ${src.title}\nText:\n"""\n${String(src.cleanText || "").slice(0, 6000)}\n"""\n\nSUMMARY\n"""\n${summary}\n"""`;
}

/** Passes only on a well-formed answer with nothing unsupported and no promo; anything else is a refusal. */
export function detailVerifyPasses(args: unknown): { ok: true } | { ok: false; reason: string; detail?: string } {
  const a = args as { unsupported_statements?: unknown; promo_or_listener_call?: unknown } | null;
  if (!a || !Array.isArray(a.unsupported_statements) || typeof a.promo_or_listener_call !== "boolean") return { ok: false, reason: "verifier_malformed" };
  const bad = a.unsupported_statements.map((x) => String(x ?? "").trim()).filter(Boolean);
  if (bad.length) return { ok: false, reason: "unsupported_claim", detail: bad[0].slice(0, 160) };
  if (a.promo_or_listener_call) return { ok: false, reason: "promo_or_listener_call" };
  return { ok: true };
}
