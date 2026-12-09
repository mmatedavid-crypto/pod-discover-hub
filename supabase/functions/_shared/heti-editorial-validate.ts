// Evidence checks for a generated Podiverzum Heti article. Pure and deterministic:
// every name, number and quoted span in the generated copy must be backed by the
// selected episodes' own evidence (title, show name, source text, verified people).
// A failed check blocks publication; it is never "fixed" by guessing.

export type HetiDraft = { headline: string; intro: string; items: { title?: string; teaser: string; quote?: string }[] };
export type HetiEvidence = { title: string; podcast: string; source: string; verifiedPeople?: string[] };
export type Banned = { pattern: RegExp; reason: string };

const ALLOW = new Set(["podiverzum", "heti"]);
// Sentence-initial grammar words are not names; all other capitalised words
// still require evidence, including names at the start of a sentence.
const SENTENCE_OPENERS = new Set(["a", "az", "egy", "ez", "emellett", "ebben", "ennek", "itt", "igy", "mi", "mit", "melyik", "milyen", "hogyan", "miert", "azt", "ezert", "ezzel", "kozben", "ugyanakkor", "szó", "szo", "szerinte"]);

export function normEvidence(s: unknown): string {
  return " " + String(s ?? "")
    .toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() + " ";
}

/** Hungarian suffix tolerance: compare a word-start stem instead of the inflected form. */
function stem(token: string): string {
  const t = normEvidence(token).trim();
  const n = t.length;
  if (n <= 4) return t;
  if (n <= 7) return t.slice(0, Math.max(4, n - 2));
  return t.slice(0, Math.max(5, n - 4));
}

function supported(token: string, evidenceNorm: string): boolean {
  const s = stem(token);
  if (!s || ALLOW.has(normEvidence(token).trim())) return true;
  return evidenceNorm.includes(" " + s);
}

/** Capitalised words without evidence, including sentence-initial names. */
export function unsupportedProperNouns(text: string, evidenceNorm: string): string[] {
  const out: string[] = [];
  const re = /[A-ZÁÉÍÓÖŐÚÜŰ][\p{L}]+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || ""))) {
    const before = text.slice(0, m.index);
    const sentenceStart = /(^|[.!?…:]\s+|\n\s*)[„"»(]*$/.test(before);
    if (sentenceStart && SENTENCE_OPENERS.has(normEvidence(m[0]).trim())) continue;
    if (!supported(m[0], evidenceNorm) && !out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

/** Numbers of any length that do not occur in the evidence. */
export function unsupportedNumbers(text: string, evidenceRaw: string): string[] {
  const digits = (s: string) => s.replace(/[^\d]/g, "");
  const ev = String(evidenceRaw || "");
  const have = new Set([...(ev.match(/\d+/g) || []), ...(ev.match(/\d[\d.,]*\d/g) || []).map(digits), ...(ev.match(/\d[\d\s]*\d/g) || []).map(digits)]);
  const out: string[] = [];
  for (const tok of String(text || "").match(/\d+(?:[.,]\d+)*/g) || []) {
    const d = digits(tok);
    if (!have.has(d) && !out.includes(tok)) out.push(tok);
  }
  return out;
}

/** Quote check: the whole normalised quote must be a substring of the source. */
export function verifyQuoteStrict(rawQuote: string, sourceText: string): string {
  const q = String(rawQuote || "").trim().replace(/^[„"'»«”]+|[„"'»«”]+$/g, "").trim();
  if (!q) return "";
  const nq = normEvidence(q).trim();
  if (nq.length < 25) return "";
  return normEvidence(sourceText).includes(" " + nq + " ") ? q : "";
}

/** Quoted spans inside running text must also be verbatim from the evidence. */
export function unsupportedQuotedSpans(text: string, evidenceRaw: string): string[] {
  const ev = normEvidence(evidenceRaw);
  const out: string[] = [];
  for (const m of String(text || "").matchAll(/[„"«»]([^„"”«»]+)["”«»]/g)) {
    const n = normEvidence(m[1]).trim();
    if (n && !ev.includes(" " + n + " ")) out.push(m[1]);
  }
  return out;
}

export function validateHetiDraft(draft: HetiDraft, evidence: HetiEvidence[], banned: Banned[] = []): { ok: true } | { ok: false; reason: string } {
  // All problems are collected so one retry can fix them together.
  const problems: string[] = [];
  const fail = (reason: string) => { problems.push(reason); };
  const headline = String(draft?.headline || "").replace(/\s+/g, " ").trim();
  const intro = String(draft?.intro || "").trim();
  const items = Array.isArray(draft?.items) ? draft.items : [];
  if (items.length !== evidence.length) return { ok: false, reason: (`az items száma (${items.length}) nem egyezik az epizódokéval (${evidence.length})`) };

  const perItemRaw = evidence.map((e) => [e.title, e.podcast, e.source, ...(e.verifiedPeople || [])].join("\n"));
  const allRaw = perItemRaw.join("\n");
  const allNorm = normEvidence(allRaw);

  for (const b of banned) {
    if (b.pattern.test(headline)) fail(`a cím tiltott fordulatot tartalmaz (${b.reason})`);
    if (b.pattern.test(intro)) fail(`a bevezető tiltott fordulatot tartalmaz (${b.reason})`);
  }
  if (headline.length < 20 || headline.length > 110) fail("a cím 20–110 karakter legyen");
  if (/a hét a podiverzumon/i.test(headline) || /…$|\.\.\.$/.test(headline)) fail("a cím nem lehet sablon vagy csonka");
  if (/\b\d{1,2}\.\s*[–-]\s*\d{1,2}\./.test(headline)) fail("a cím nem lehet dátumtartomány; a hét külön jelenik meg");
  const contentWords = [...new Set(normEvidence(headline).trim().split(" ").filter((w) => w.length >= 5))];
  if (contentWords.filter((w) => supported(w, allNorm)).length < 2) {
    fail("a cím nem nevez meg legalább két, az epizódok forrásában szereplő konkrét témát vagy nevet");
  }
  // Evaluative words are a claim: allowed in the headline only when the sources use them.
  const loaded = normEvidence(headline).trim().split(" ").filter((w) => /^(valsag|botrany|kaosz|fordulat|drama|sokk|osszeoml|haboru|bukas)/.test(w) && !supported(w, allNorm));
  if (loaded.length) fail(`a cím minősítő szava nincs a forrásokban: ${loaded.join(", ")}`);
  const hp = unsupportedProperNouns(headline, allNorm);
  if (hp.length) fail(`a cím olyan nevet tartalmaz, amely nincs a forrásokban: ${hp.join(", ")}`);
  if (unsupportedQuotedSpans(headline, allRaw).length) fail("a cím idézőjeles része nem szó szerint a forrásból való");
  const hn = unsupportedNumbers(headline, allRaw);
  if (hn.length) fail(`a cím olyan számot tartalmaz, amely nincs a forrásokban: ${hn.join(", ")}`);

  if (intro.length < 60) fail("a bevezető túl rövid");
  const ip = unsupportedProperNouns(intro, allNorm);
  if (ip.length) fail(`a bevezető olyan nevet tartalmaz, amely nincs a forrásokban: ${ip.join(", ")}`);
  const inums = unsupportedNumbers(intro, allRaw);
  if (inums.length) fail(`a bevezető olyan számot tartalmaz, amely nincs a forrásokban: ${inums.join(", ")}`);
  const iq = unsupportedQuotedSpans(intro, allRaw);
  if (iq.length) fail("a bevezető idézőjeles része nem szó szerint a forrásból való");

  for (let i = 0; i < items.length; i++) {
    const t = String(items[i]?.teaser || "").trim();
    const n = i + 1;
    if (t.length < 60) { fail(`${n}. ajánló túl rövid vagy üres`); continue; }
    for (const b of banned) if (b.pattern.test(t)) fail(`${n}. ajánló tiltott fordulatot tartalmaz (${b.reason})`);
    const ev = normEvidence(perItemRaw[i]);
    const tp = unsupportedProperNouns(t, ev);
    if (tp.length) fail(`${n}. ajánló olyan nevet tartalmaz, amely nincs az epizód forrásában: ${tp.join(", ")}`);
    const tn = unsupportedNumbers(t, perItemRaw[i]);
    if (tn.length) fail(`${n}. ajánló olyan számot tartalmaz, amely nincs az epizód forrásában: ${tn.join(", ")}`);
    const tq = unsupportedQuotedSpans(t, perItemRaw[i]);
    if (tq.length) fail(`${n}. ajánló idézőjeles része nem szó szerint a forrásból való`);
  }
  return problems.length ? { ok: false, reason: problems.slice(0, 8).join("; ") } : { ok: true };
}

/**
 * Removal-only repair: drops whole sentences from the lead and the item texts that
 * carry a name, number or quoted span without support in the evidence. It never
 * rewrites or adds text; the result must still pass validateHetiDraft.
 */
export function repairHetiDraft(draft: HetiDraft, evidence: HetiEvidence[]): { draft: HetiDraft; removed: number } {
  const perItemRaw = evidence.map((e) => [e.title, e.podcast, e.source, ...(e.verifiedPeople || [])].join("\n"));
  const allRaw = perItemRaw.join("\n");
  let removed = 0;
  const clean = (text: string, raw: string) => {
    const ev = normEvidence(raw);
    const sentences = String(text || "").trim().split(/(?<=[.!?…])\s+(?=[A-ZÁÉÍÓÖŐÚÜŰ„"])/);
    const kept = sentences.filter((sn) => {
      const okSentence = !unsupportedProperNouns(sn, ev).length && !unsupportedNumbers(sn, raw).length && !unsupportedQuotedSpans(sn, raw).length;
      if (!okSentence) removed++;
      return okSentence;
    });
    return kept.join(" ");
  };
  const out: HetiDraft = {
    headline: draft.headline,
    intro: clean(draft.intro, allRaw),
    items: (draft.items || []).map((it, i) => ({ ...it, teaser: clean(it.teaser, perItemRaw[i] || "") })),
  };
  return { draft: out, removed };
}

/** Shown with every excerpt: it is text from the publisher's episode description, not a verified spoken quote. */
export const HETI_QUOTE_LABEL = "Részlet a kiadó epizódleírásából";

/**
 * A released episode with real publisher text only: pre-created placeholders and generated
 * pre-publication text (ai_summary_source "prefetch_*") are never editorial candidates or evidence,
 * even after the placeholder flag was cleared.
 */
export function hetiEpisodeEligible(e: { is_prefetch_placeholder?: boolean | null; ai_summary_source?: string | null } | null | undefined): boolean {
  if (!e || e.is_prefetch_placeholder === true) return false;
  return !/^prefetch_/i.test(String(e.ai_summary_source || "").trim());
}
