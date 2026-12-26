// The model proposes text and supporting excerpts. Only source spans checked here
// may be passed to a reviewer. Keep them private (they can contain transcripts).
export interface SummaryFacts { title: string; description: string; transcript: string; show: string }
type Verdict = { decision: "pass" | "reject" | "review"; reason: string; evidence: string[] };
const clean = (s: string) => typeof s === "string" ? s.normalize("NFC").replace(/\s+/gu, " ").trim() : "";
const words = (s: string) => s.match(/[\p{L}\d]+/gu) || [];
const lower = (s: string) => clean(s).toLowerCase();
const tokens = (s: string) => words(lower(s));
const functional = new Set(tokens(
  "a az egy és vagy is de míg hogy e ez ezt ezzel ebben ezek ezekről erről arról ami amely azt aki amiért " +
  "milyen mi mit kik kinek kiknek hol mikor hogyan miért mely melyik való volt van lesz lehet csak több között például " +
  "adása adásában adásban adás műsor műsorban műsorában rész részében epizód epizódban epizódjában podcast során " +
  "témája téma témái kérdés kérdéseit szó esik kerül kitérnek járják körül beszélgetés beszélgetnek kapcsolatos",
));
const content = (s: string) => tokens(s).filter(w => !functional.has(w));

// Compare whole words and common Hungarian declensions, never raw substrings.
// E.g. Gáza/Gázában, Tamás/Tamással. Do not fold away distinctions such as Kor/Kór.
function keys(s: string): string[] {
  const base = s.replace(/(nak|nek|ban|ben|ból|ből|nál|nél|ról|ről|ra|re|ba|be|hoz|hez|höz|val|vel|tól|től|ként|ért|ig|kor|on|en|ön|ot|at|et|öt|át|ét|t|n|i)$/u, "");
  const forms = [s, base, s.replace(/(.)\1[ae]l$/u, "$1"), s.replace(/(val|vel|t|n)$/u, "")];
  return forms.map((f, i) => i && f.length < 3 ? s : f.replace(/á$/u, "a").replace(/é$/u, "e"));
}
function lexicon(s: string) {
  const set = new Set(tokens(s).flatMap(keys));
  return (w: string) => keys(w.toLowerCase()).some(k => set.has(k));
}
const roles = [
  /^(vendég|interjúalany)/u, /^műsorvezet/u, /^(szerző|írta|költő|meseíró|író$)/u,
  /^(felolvas|olvas|narrátor)/u, /^(előad[ój])/u, /^(interjú|beszélget|megvitat|társalog)/u,
  /^(nyilatkoz|kifejt|elmesél|mondta|mesél|beszél$|beszélt|állítja|elmondja|elmondta)/u,
  /^(szerint|vélemény)/u,
];
const filler = /(nincs (?:elegendő |elérhető |további )?(?:információ|leírás)|nem áll rendelkezésre|a cím alapján|(?:mélyreható|átfogó) (?:betekintést|képet)|különböző aspektus|számos érdekes|tarts velünk|hallgasd meg|iratkozz fel|kövess minket|https?:\/\/|www\.|kuponkód|kedvezménykód|szponzorált tartalom)/iu;
const speculation = /(?:^|\s)(?:feltehetően|feltehetőleg|vélhetően|valószínűleg|bizonyára|talán|alighanem|feltételezhetően|minden bizonnyal)(?:\s|[,.!?]|$)/iu;
const isQuestion = (s: string) => /\?|(?:^|\s)(?:vajon|kérdés, hogy)|-e(?:\s|[,.;!]|$)/iu.test(s);
const negated = (s: string) => tokens(s).some(w => /^(?:nem|ne|sem|se|soha|nincs|nincsen|nincsenek|tilos|cáfolta|tagadta)$/u.test(w));
const numeric = (s: string) => s.match(/(?:[−-]?\d+(?:[.,:]\d+)*)(?:\s?[%‰])?/gu)?.map(x => x.replace(/\s/g, "")) ?? [];
const claims = (s: string) => s.split(/(?<!\b\p{Lu})(?<!\d)[.!?;]+\s+/u).filter(Boolean);
// A number or a speaker role can exist in the source without belonging to
// the proposed statement. Compare whole claims, not the union of words.
const claimKey = (s: string) => lower(s).replace(/[.!?;]+$/u, "").trim();
const literalClaim = (claim: string, sources: string[]) => {
  const key = claimKey(claim);
  return !!key && sources.some(source =>
    claims(clean(source)).some(part => claimKey(part) === key));
};
const hasRole = (s: string) => roles.some(role => tokens(s).some(w => role.test(w)));

const direction = /^(?:emelked|csökken|növek|drágul|zuhan|esett|esik$|megszűn|nyer|veszít|bizonyított|megtérül|garantált|biztosan|mindenképp)/u;

// This check also applies to the SEO fields, which are visible without a summary.
function inspect(text: string, source: string): string | null {
  if (!text || filler.test(text)) return "empty_or_boilerplate";
  if (speculation.test(text) && !speculation.test(source)) return "speculation";
  const values = new Set(numeric(source));
  if (numeric(text).some(n => !values.has(n))) return "unsupported_number";
  for (const q of text.matchAll(/[„“"«]([^„”“"»]+)[”"»]/gu)) {
    if (!source.includes(q[1])) return "unsupported_quote";
  }
  const src = tokens(source);
  const known = lexicon(source);
  const out = tokens(text);
  for (const role of roles) {
    if (out.some(w => role.test(w)) && !src.some(w => role.test(w))) return "unsupported_role";
  }
  // Credentials and currency/scale changes are factual even in lower case.
  const fact = /^(?:doktor|professzor|docens|politológus|történész|szakértő|elemző|jogász|szociológus|művész|alapító|tanácsadó|edző|igazgató|vezérigazgató|szerkesztő|pszichológus|zenész|énekes|újságíró|közgazdász|rendező|elnök|miniszter|kutató|orvos|díjas|világbajnok|százalék|milliárd|millió|ezer|forint|euró|dollár)/u;
  if (out.some(w => fact.test(w) && !known(w))) return "unsupported_detail";
  // A sentence-initial capital alone is not evidence that a word is a name.
  for (const sentence of claims(text)) {
    const ws = words(sentence);
    const cap = (w: string) => /\p{Lu}/u.test(w);
    for (const [i, w] of ws.entries()) {
      if (!cap(w) || known(w) || functional.has(w.toLowerCase())) continue;
      if (i || cap(ws[1] || "") || /\p{Lu}.*\p{Lu}/u.test(w)) return "unsupported_name";
    }
  }
  return null;
}

export function checkEpisodeMetadata(facts: SummaryFacts, text: string): boolean {
  const source = [facts.title, facts.show, facts.description, facts.transcript].map(clean).join("\n");
  const t = clean(text);
  if (!t || !source.trim()) return false;
  const title = clean(facts.title);
  const show = clean(facts.show);
  if (t === title || (title && show && [" | ", " - ", " – ", " — "].some(sep =>
    t === title + sep + show || t === show + sep + title))) return true;
  if (inspect(t, source)) return false;
  // SEO fields are not reviewed separately. A rewritten fact containing a
  // number or an attribution must not slip through just because all its
  // individual tokens occur somewhere in the episode. Use the safe title
  // fallback on uncertainty instead of paying for a separate SEO review.
  const episodeSources = [facts.title, facts.description, facts.transcript];
  if (claims(t).some(claim => (numeric(claim).length || hasRole(claim))
      && !literalClaim(claim, episodeSources))) return false;
  const known = lexicon(source);
  const terms = content(t);
  if (!terms.some(known) || terms.some(w => direction.test(w) && !known(w))) return false;
  const novel = terms.filter(w => !known(w)).length;
  // Metadata has no separate reviewer. Use the publisher title on uncertainty.
  return novel <= terms.length * 0.25 && (!novel || !!clean(facts.description) || !!clean(facts.transcript))
    && (negated(t) === negated(source) || source.includes(t))
    && (!isQuestion(source) || isQuestion(t) || source.includes(t));
}

export function checkEpisodeSummary(facts: SummaryFacts, summary: string, evidence: unknown): Verdict {
  const reject = (reason: string): Verdict => ({ decision: "reject", reason, evidence: [] });
  const text = clean(summary);
  if (!text) return reject("no_summary");
  if (!Array.isArray(evidence) || !evidence.length) return reject("missing_evidence");
  const sources = [clean(facts.description), clean(facts.transcript)];
  const spans: string[] = [];
  let clipped = false;
  for (const raw of evidence) {
    const span = clean(raw);
    const source = sources.find(s => s.includes(span));
    if (!span || !source) return reject("invalid_evidence");
    const i = source.indexOf(span);
    if (/[\p{L}\d]$/u.test(source.slice(0, i)) && /^[\p{L}\d]/u.test(span)
      || /[\p{L}\d]$/u.test(span) && /^[\p{L}\d]/u.test(source.slice(i + span.length))) {
      return reject("partial_word");
    }
    const before = source.slice(0, i).split(/[.!?]/u).pop() || "";
    const after = /[.!?]$/u.test(span) ? "" : source.slice(i + span.length).split(/(?<=[.!?])/u)[0] || "";
    // Stop selectively quoting "megtérül" out of "nem térül meg" or a question.
    if (negated(before) || speculation.test(before) || isQuestion(after)) clipped = true;
    if (!spans.includes(span)) spans.push(span);
  }
  const support = spans.join("\n");
  const header = [clean(facts.title), clean(facts.show)].join("\n");
  const inHeader = lexicon(header);
  const inSupport = lexicon(support);
  if (!content(text).some(w => !inHeader(w) && inSupport(w))) return reject("no_episode_detail");
  const all = [clean(facts.title), support].join("\n");
  const issue = inspect(text, [all, clean(facts.show)].join("\n"));
  if (issue) return reject(issue);
  if (negated(text) && !negated(all)) return reject("unsupported_negation");

  let review = clipped ? "excerpt_context" : "";
  if (negated(support) && !negated(text)) review = "possible_polarity_change";
  if (isQuestion(support) && !isQuestion(text)) review = "possible_answer_inference";
  if (speculation.test(support) && !speculation.test(text)) review = "possible_certainty_change";
  const inAll = lexicon(all + "\n" + clean(facts.show));
  const evidenceWords = tokens(all);
  const qualifiers = /^(szerint|vélemény|állítólag|feltételez|elképzelhető|lehetséges|lehet$|talán$)/u;
  if (tokens(support).some(w => qualifiers.test(w)) && !tokens(text).some(w => qualifiers.test(w))) review = "attribution_or_modality";
  for (const sentence of claims(text)) {
    // Even an otherwise well-grounded paraphrase may attach an existing
    // year, quantity or percentage to the wrong event. Exact source claims
    // remain cheap; other numeric claims need the independent semantic check.
    if (numeric(sentence).length && !literalClaim(sentence, [facts.title, ...spans])) {
      review = "numeric_attribution";
    }
    const terms = content(sentence);
    const hits = terms.filter(inAll).length;
    if (!hits || hits < terms.length * 0.4) return reject("unsupported_sentence");
    if (hits < terms.length * 0.7) review = "loose_paraphrase";
    if (terms.some(w => direction.test(w) && !inAll(w))) review = "possible_direction_change";
    // A reference to a person is not a licence to attribute a quotation or
    // role. Distinguish extractive claims from ambiguous new assignments.
    const out = tokens(sentence);
    const relational = roles.some(r => out.some(w => r.test(w)));
    if (roles.some(r => out.some(w => r.test(w)) && !evidenceWords.some(w => r.test(w)))) return reject("role_from_show");
    if (relational && !lower(all).includes(lower(sentence)) && words(sentence).filter(w => /^\p{Lu}/u.test(w) && !functional.has(w.toLowerCase())).length >= 2) {
      review = "attribution";
    }
  }
  return { decision: review ? "review" : "pass", reason: review || "grounded", evidence: spans };
}
