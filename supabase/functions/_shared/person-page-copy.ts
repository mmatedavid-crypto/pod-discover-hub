import type { ReviewedPersonProfile } from "./reviewed-person-profiles.ts";

// One public-evidence formatter for React and crawler HTML; never consumes transcripts or biographies.
export interface PersonPageEvidence {
  title?: string | null;
  display_title?: string | null;
  ai_summary?: string | null; // legacy card projection; never evidence for person-page copy
  topics?: string[] | null;
  podcast_title?: string | null;
  podcast_display_title?: string | null;
  mention_type?: string | null;
  role_type?: string | null;
  verified?: boolean | null;
}

export interface PersonPageCopyInput {
  personId?: string;
  name: string;
  count: number;
  identityLabel?: string | null;
  historical?: boolean;
  episodes: PersonPageEvidence[];
  reviewedProfile?: ReviewedPersonProfile | null;
}

/**
 * A reviewed link whose only claim is that the person WROTE the work heard in the episode
 * (literary reading shows). Not a guest, host or speaker, and the episode is not about the person.
 */
export const isVerifiedAuthorLink = (e: Pick<PersonPageEvidence, "mention_type" | "role_type" | "verified"> | null | undefined): boolean =>
  !!e && e.verified === true && e.mention_type === "author" && e.role_type !== "participant" && e.role_type !== "subject";

/** Crawler lists contain mixed relationships; never describe every row as an appearance. */
export function personEpisodeRoleLabel(e: PersonPageEvidence, historical = false): string {
  if (e.verified !== true) return "Nem igazolt kapcsolat";
  if (isVerifiedAuthorLink(e)) return "Szerző";
  if (e.role_type === "participant") {
    if (e.mention_type === "archival_source") return "Archív megszólalás";
    if (historical) return "Kapcsolódó adás";
    if (e.mention_type === "host") return "Házigazda";
    if (["guest", "interviewee"].includes(e.mention_type || "")) return "Vendég";
    return "Szereplő";
  }
  if (e.role_type === "subject") return "Róla szól";
  return "Említés";
}

export function personRelatedListHeading(name: string, items: readonly PersonPageEvidence[], kind: "episodes" | "shows", historical = false): string {
  const noun = kind === "episodes" ? "Epizódok" : "Műsorok";
  if (items.length > 0 && items.every(isVerifiedAuthorLink)) return `${noun}, amelyekben ${name} művei hallhatók`;
  if (!historical && items.length > 0 && items.every(e => e.verified === true && e.role_type === "participant")) return `${noun}, amelyekben ${name} szerepel`;
  return `Kapcsolódó ${kind === "episodes" ? "epizódok" : "műsorok"} – ${name}`;
}

const plain = (value: unknown) => String(value ?? "").replace(/<[^>]*>/g, " ")
  .replace(/https?:\/\/\S+/g, "").replace(/&(?:nbsp|amp|quot|#\d+);/g, " ")
  .replace(/\s+/g, " ").trim();
const fold = (value: string) => plain(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const short = (value: string, max: number) => {
  if (value.length <= max) return value;
  const head = value.slice(0, max - 1);
  const space = head.lastIndexOf(" ");
  return `${space > max / 2 ? head.slice(0, space) : head}…`;
};
const generic = /^(podcast|beszélgetés|interjú|élet|társadalom|kultúra|gazdaság|politika|közélet|történelem|magyarország|személy|említés|utazás|szabályozások|új technológiák)$/i;

export function formatPersonPage(input: PersonPageCopyInput) {
  const name = plain(input.name);
  const reviewedProfile = input.reviewedProfile && input.reviewedProfile.personId === input.personId && input.reviewedProfile.name === input.name ? input.reviewedProfile : null;
  const rawIdentity = plain(input.identityLabel);
  const identity = !rawIdentity.includes(" ") || /^(személy|közszereplő|köz[eé]leti szereplő|nemzetközi( téma)? személy|podcast(ok)?ban (előforduló|említett) személy)$/i.test(rawIdentity) ? "" : rawIdentity;
  // Both callers pass the first 40 rows of the SAME RPC in its original order.
  const sample = input.episodes.slice(0, 40);
  const verified = sample.filter(e => e.verified === true);
  const roles = new Set(verified.map(e => {
    if (e.role_type === "subject" || (input.historical && e.role_type === "participant" && e.mention_type !== "archival_source")) return "subject";
    if (isVerifiedAuthorLink(e)) return "author";
    if (e.role_type !== "participant") return "mention";
    if (e.mention_type === "host") return "host";
    if (["guest", "interviewee"].includes(e.mention_type || "")) return "guest";
    return "speaker";
  }));
  const relation = roles.size > 1 ? "mixed" : [...roles][0] || (input.count > 0 ? "unverified" : "empty");
  const shows = [...new Set(verified.map(e => plain(e.podcast_title || e.podcast_display_title)).filter(Boolean))].slice(0, 2);
  const topics: string[] = [];
  for (const e of verified) {
    // The publisher title is source evidence. A generated summary cannot corroborate generated tags.
    const supported = fold(e.title || "");
    const sourceWords = supported.split(/[^a-z0-9]+/);
    for (const raw of e.topics || []) {
      let topic = plain(raw);
      const words = fold(topic).split(/[^a-z0-9]+/).filter(w => w.length >= 5);
      if (!topic || topic.length > 60 || generic.test(topic) || !words.length) continue;
      if (!words.every(w => sourceWords.some(source => source.startsWith(w.slice(0, Math.max(5, w.length - 2)))))) continue;
      // Keep a source's meaningful qualifier rather than reducing it to a broad topic.
      if (supported.includes(`tudatos ${fold(topic)}`)) topic = `tudatos ${topic}`;
      if (!topics.some(t => fold(t) === fold(topic))) topics.push(topic);
      if (topics.length === 2) break;
    }
    if (topics.length === 2) break;
  }
  const context = topics.join(" és ");
  const show = shows[0] || "";
  // Both SEO writers cap titles at 60 characters. Fit whole phrases within
  // their 47-character head budget rather than leaving a dangling “és”.
  const candidates = relation === "subject" || relation === "author" ? shows : [context, topics[0], ...shows];
  const fallback = relation === "guest" ? "podcastvendég"
    : relation === "host" ? "podcastműsorok"
    : relation === "speaker" ? "podcastmegszólalások"
    : relation === "author" ? "művei podcastokban"
    : relation === "subject" || relation === "mention" || relation === "mixed" ? "kapcsolódó podcastok" : "";
  // Preserve professionally reviewed identity wording even when a full comma-separated
  // label is too long. Keep a complete leading phrase; never cut a profession in two.
  const reviewedParts = reviewedProfile?.label.split(",").map(value => value.trim()).filter(Boolean) || [];
  const reviewedLabels = reviewedParts.map((_, i) => reviewedParts.slice(0, i + 1).join(", ")).reverse();
  const specific = [reviewedProfile?.label, ...reviewedLabels, ...candidates, fallback].find(value => value && `${name} – ${value}`.length <= 47) || "";
  // Context describes the linked programmes, never the person's expertise.
  // Keep personal names unchanged; Hungarian name suffixes cannot be guessed safely.
  // Owner-approved, identity-scoped title test; no name-based homonym override.
  const preserveTitle = input.personId === "a64d3e60-4020-4cd0-be9f-652c0a39452b";
  const title = preserveTitle
    ? "Fabók György az OTP kártyaelfogadásáról – podcastbeszélgetések | Podiverzum"
    : `${name}${specific ? ` – ${specific}` : ""} | Podiverzum`;
  let lead: string;
  if (relation === "empty") lead = `${name} nevéhez még nincs ellenőrzött magyar podcast-epizód a Podiverzumon.`;
  else if (relation === "unverified") lead = `${name} neve szerepel a katalógus találataiban; ezek még nem igazolt személykapcsolatok.`;
  else if (relation === "subject") lead = `A kapcsolódó adásokban róla beszélnek: ${name}.`;
  else if (relation === "mention") lead = `A kapcsolódó adásokban megemlítik: ${name}.`;
  // A verified author credit only identifies the writer of the work.
  else if (relation === "author") {
    const article = /^[aáeéiíoóöőuúüű]/iu.test(show) ? "az" : "a";
    lead = shows.length === 1
      ? `${name} művei ${article} „${show}” című podcastban hallhatók.`
      : `Ezekben az epizódokban ${name} művei hallhatók.`;
    const intro = lead;
    const description = short([identity ? `${identity.replace(/[.!?]$/, "")}.` : "", lead, input.count > 0 ? `${input.count} kapcsolódó epizód.` : ""].filter(Boolean).join(" "), 160);
    return { title, preserveTitle, description, intro, relation, topics, shows, reviewedProfile };
  }
  else {
    const clauses: string[] = [];
    if (roles.has("guest")) clauses.push(`vendégként${relation === "mixed" ? " is" : ""} megszólal`);
    if (roles.has("host")) clauses.push("műsorvezetőként beszélget");
    if (roles.has("speaker")) clauses.push("megszólal a kapcsolódó adásokban");
    lead = clauses.length ? `${name} ${clauses.join(", illetve ")}` : `${name}:`;
    if (roles.has("subject")) lead += `${clauses.length ? "; más adásokban" : " a kapcsolódó adásokban"} róla beszélnek`;
    if (roles.has("mention")) lead += `${clauses.length || roles.has("subject") ? "; más adásokban" : " a kapcsolódó adásokban"} megemlítik`;
    if (roles.has("author")) lead += " és más adásokban a művei hallhatók";
    lead += ".";
  }
  const detail = context ? `Témák: ${context}.` : "";
  // A subtitle is already rendered by both callers. Only omit a role clause
  // when the subtitle explicitly states the SAME verified role, never for mixed evidence.
  const subtitleStatesRole = Boolean(identity) && (
    (relation === "guest" && /vend[eé]g/i.test(identity)) ||
    (relation === "host" && /műsorvezető|házigazda/i.test(identity))
  );
  const visibleShows = shows.filter(value => {
    const words = fold(value).split(/[^a-z0-9]+/).filter(word => word.length >= 4 && !["podcast", "podcastok", "musor", "radio"].includes(word));
    return !identity || !words.length || !words.every(word => fold(identity).includes(word));
  });
  const showText = shows.length ? `Kapcsolódó műsor${shows.length > 1 ? "ok" : ""}: ${shows.join(" és ")}.` : "";
  const visibleShowText = visibleShows.length ? `Kapcsolódó műsor${visibleShows.length > 1 ? "ok" : ""}: ${visibleShows.join(" és ")}.` : "";
  // Exact publisher title gives searchers a concrete reason to visit, even
  // when the catalogue has no verified biography or usable topic label.
  const sourceTitle = plain(verified[0]?.title);
  const titleAlreadyInContext = [identity, ...shows].some(value => value && fold(value) === fold(sourceTitle));
  const example = sourceTitle && !titleAlreadyInContext ? `Kapcsolódó adás: „${short(sourceTitle, 110)}”.` : "";
  const count = input.count > 0 ? ` ${input.count} kapcsolódó magyar epizód.` : "";
  const intro = [subtitleStatesRole ? "" : lead, detail, visibleShowText, example.trim()].filter(Boolean).join(" ");
  // Search snippets are standalone: material identity and totals may remain
  // here, but never in the visible paragraph next to its subtitle and counters.
  // Prefer an actual episode or publisher name over a generic count in a
  // standalone snippet; keep whole evidence clauses when they fit.
  const descriptionLead = [identity ? `${identity.replace(/[.!?]$/, "")}.` : "", subtitleStatesRole ? "" : lead].filter(Boolean).join(" ");
  const concrete = sourceTitle && !titleAlreadyInContext ? `Adás: „${sourceTitle}”.` : "";
  let description = descriptionLead;
  for (const clause of [concrete, showText, detail, count.trim()]) {
    if (clause && `${description} ${clause}`.trim().length <= 160) description = `${description} ${clause}`.trim();
  }
  if (!description.includes(concrete) && concrete && description.length < 110) {
    const room = 160 - description.length - 10;
    if (room >= 20) description += ` Adás: „${short(sourceTitle, room)}”.`;
  }
  const clippedDescription = short(description, 160);
  return { title, preserveTitle, description: reviewedProfile?.description || clippedDescription, intro, relation, topics, shows, reviewedProfile };
}
