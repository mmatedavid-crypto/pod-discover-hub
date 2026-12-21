// Literary reading shows whose episode title is "<author>: <work>" / "<author> - <work>".
// Owner rule: on these shows the name in the title is the AUTHOR OF THE WORK. A title never
// proves a guest, host, narrator, interview or a statement by the author, so such episodes get
// no model call: their public text falls back to the publisher's own title/description (NFC)
// and the name is recorded only as an author mention. Explicit show allowlist, no person names.
export const LITERARY_AUTHOR_TITLE_PODCAST_IDS: ReadonlySet<string> = new Set([
  "6f43ae8a-ff84-4617-b9d2-c8ec73c9d8e3", // Aludj el szépen!
]);
export const LITERARY_AUTHOR_TITLE_SOURCE = "literary_author_title_v1";
/** Evidence source of rows the owner corrected by hand; machine writers never rewrite them (DB trigger). */
export const EDITORIAL_LITERARY_AUTHOR_SOURCE = "editorial_literary_author_v1";

export const literaryPlain = (value: unknown): string =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\s+/g, " ").trim().normalize("NFC");

// One name token: capitalised word or initial ("T."), optional hyphenated second part.
const NAME_TOKEN = /^\p{Lu}(?:\.|[\p{L}'’]*(?:-\p{Lu}[\p{L}'’]*)?\.?)$/u;

// Lead words of episodes that are NOT a plain reading of a work (interview, talk, special…).
const NOT_A_NAME = /^(interj[uú]k?|besz[eé]lget[eé]s(ek)?|vend[eé]g(ek|[uü]nk)?|podcast|ad[aá]s|r[eé]sz|k[uü]l[oö]nkiad[aá]s|[eé]l[oő]|bemutat[oó]|bemutatkozik|el[oő]zetes|trailer|ism[eé]tl[eé]s|[uú]j|mese|vers|dal|k[oö]sz[oö]nt[oő]|[uü]nnepi|kar[aá]csonyi|aj[aá]nl[oó])$/iu;

export interface AuthorTitle { author: string; work: string; fullName: boolean }

/** "<author>: <work>" or "<author> - <work>" (also – / —). Null when the title has another shape. */
export function parseAuthorTitle(rawTitle: unknown): AuthorTitle | null {
  const title = literaryPlain(rawTitle);
  const m = /^(.{2,60}?)(?::\s+|\s+[-–—]\s+)(\S.*)$/u.exec(title);
  if (!m) return null;
  const author = m[1].trim();
  const work = m[2].trim();
  const tokens = author.split(" ");
  if (tokens.length < 1 || tokens.length > 4 || /\d/.test(author)) return null;
  if (!tokens.every((t) => NAME_TOKEN.test(t))) return null;
  if (tokens.some((t) => NOT_A_NAME.test(t.replace(/\.$/, "")))) return null;
  if (!tokens.some((t) => t.replace(/\./g, "").length >= 3)) return null;
  if (work.length < 2) return null;
  return { author, work, fullName: tokens.length >= 2 };
}

export interface LiteraryEpisodeInput { podcast_id?: string | null; title?: string | null; description?: string | null }

export function literaryAuthorTitleEpisode(ep: LiteraryEpisodeInput | null | undefined): AuthorTitle | null {
  if (!ep || !LITERARY_AUTHOR_TITLE_PODCAST_IDS.has(String(ep.podcast_id || ""))) return null;
  return parseAuthorTitle(ep.title);
}

/**
 * Deterministic, source-faithful public text: the publisher's description when it says anything,
 * otherwise the title. Nothing is generated, so nothing can claim a role the source does not state.
 */
export function literaryFallbackFields(ep: LiteraryEpisodeInput, podcastName: string) {
  const parsed = literaryAuthorTitleEpisode(ep);
  if (!parsed) return null;
  const title = literaryPlain(ep.title);
  const description = literaryPlain(ep.description);
  const source = description.length >= 3 && description.length <= 1500 ? description : title;
  const show = literaryPlain(podcastName);
  return {
    author: parsed.author,
    work: parsed.work,
    seo_title: title,
    seo_description: show && !source.includes(show) ? `${source} – ${show}` : source,
    ai_summary: source,
    // Only a full name can become a person row; a mononym stays text.
    mentioned: parsed.fullName ? [parsed.author] : [],
    person_mentions: parsed.fullName
      ? [{ name: parsed.author, role: "author", confidence: 1, evidence: title, source: "publisher_title" }]
      : [],
  };
}
