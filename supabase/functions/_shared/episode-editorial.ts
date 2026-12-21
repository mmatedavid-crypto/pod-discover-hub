// Shared by the live runner and regression fixtures. Queue payloads are scheduling
// hints, never evidence. Always read the current publisher / approved episode text.
import { literaryPlain, literaryFallbackFields, EDITORIAL_LITERARY_AUTHOR_SOURCE } from "./literary-author-title.ts";
import { episodeSources, episodeUserPrompt, inputHash } from "./seo-prompt.ts";
import { seoInputProvenance, type SeoInputProvenance } from "./derivation-state.ts";
import { checkEpisodeSummary, type SummaryFacts } from "./episode-summary-guard.ts";
import { normalizeSummary } from "./summary-text.ts";

export const EDITORIAL_VERSION = "episode_editorial_v1";
const canonical = (s: string) => literaryPlain(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function noEditorialSource(f: SummaryFacts): boolean {
  const title = canonical(f.title), show = canonical(f.show);
  const empty = new Set(["", title, show, title + " " + show, show + " " + title,
    "none", "nincs leírás", "adás archívum", "archívum", "n a"]);
  return [f.transcript, f.description].every(part => {
    const body = part.replace(/https?:\/\/\S+|www\.\S+/giu, "").split(/(?<=[.!?])\s+|\n/u)
      .filter(s => !/^(?:iratkozz fel|kövess (?:minket|bennünket)|támogasd|hallgasd meg|szponzorunk|kuponkód|kapcsolat:|instagram:|facebook:)/iu.test(s.trim()))
      .join(" ");
    const key = canonical(body);
    return empty.has(key) || !/\p{L}/u.test(key);
  });
}

export function protectedEpisode(e: any, repair: boolean): string | null {
  if (e.is_prefetch_placeholder) return "placeholder";
  if (e.entity_extraction_evidence?.source === EDITORIAL_LITERARY_AUTHOR_SOURCE ||
    (e.ai_summary_source && !["description","transcript"].includes(e.ai_summary_source))) return "editorial_or_special_source";
  if (!repair && normalizeSummary(e.ai_summary)) return "existing_summary";
  return null;
}

export async function readEditorialInput(admin: any, episodeId: string) {
  const [ep, tr, clean] = await Promise.all([
    admin.from("episodes").select("podcast_id,title,display_title,description,published_at,episode_url,seo_title,seo_description,ai_summary,ai_summary_source,entity_extraction_evidence,is_prefetch_placeholder,podcasts!inner(title,display_title,language,language_decision,hosts)").eq("id",episodeId).maybeSingle(),
    admin.from("episode_transcripts").select("id,transcript,content_hash").eq("episode_id",episodeId).eq("status","ok").order("created_at",{ascending:false}).limit(1).maybeSingle(),
    admin.rpc("get_episode_derivation_inputs_v1",{p_ids:[episodeId]}),
  ]);
  if (ep.error || tr.error || clean.error) throw new Error("editorial_source_read_failed");
  const e = ep.data;
  if (!e?.podcasts) throw new Error("target_missing");
  const pod = e.podcasts;
  const show = pod.display_title || pod.title || "";
  const lit = literaryFallbackFields(e, show);
  const c = clean.data?.[0];
  const approved = !!c?.clean_hash && String(c.cleaner_method).startsWith("deterministic_v4") &&
    ["valid", "valid_short"].includes(c.quality_status);
  const cleanText = approved ? String(c.cleaned_text || "").trim() : "";
  // An explicit cleaning rejection cannot be bypassed via a queued RSS prompt.
  const description = cleanText || (c ? "" : literaryPlain(e.description));
  const input = { ...e, clean_text: cleanText, description };
  const transcript = tr.data?.transcript || "";
  const facts = episodeSources(input,show,transcript);
  const provenance: SeoInputProvenance = seoInputProvenance({ transcript, cleanText,
    cleanHash: c?.clean_hash, cleanMethod: c?.cleaner_method, description });
  // An approved short text is supplied in the description slot; it still has
  // a DB version and must be applied against that very version.
  if (cleanText && !provenance.clean_used) {
    provenance.clean_used = true;
    provenance.clean_hash = c.clean_hash;
    provenance.clean_method = c.cleaner_method;
    if (!facts.transcript) provenance.primary = "clean_text";
  }
  const prompt = episodeUserPrompt(input, show, pod.language, pod.hosts, transcript);
  const fingerprint = await inputHash(JSON.stringify([facts, provenance, e.podcast_id, e.title, e.ai_summary, e.ai_summary_source, e.seo_description, e.seo_title, e.is_prefetch_placeholder, tr.data?.id]));
  const source = { fingerprint, episode_id: episodeId, episode_url: e.episode_url || null,
    clean_method: provenance.clean_method, clean_hash: provenance.clean_hash,
    transcript_id: facts.transcript ? tr.data?.id : null, read_at: new Date().toISOString() };
  return { e, facts, prompt, source, provenance, lit, cleanText };
}

export function editorialCheck(facts: SummaryFacts, parsed: any) {
  const summary = typeof parsed?.ai_summary === "string" ? normalizeSummary(parsed.ai_summary) : "";
  const reject = (reason: string) => ({ decision: "reject" as const, reason, evidence: [] as string[] });
  if (noEditorialSource(facts)) return reject("no_episode_source");
  if (!summary) return reject("no_summary");
  if (typeof parsed.summary_needs_review !== "boolean") return reject("missing_self_check");
  if (canonical(summary) === canonical(facts.description)) return reject("publisher_text_sufficient");
  if (facts.transcript && facts.transcript.normalize("NFC").includes(summary.normalize("NFC"))) return reject("transcript_verbatim");
  if (/<[^>]*>/.test(summary) || /(?:…|\.\.\.)$/u.test(summary)) return reject("incomplete_or_markup");
  const result = checkEpisodeSummary(facts, summary, parsed.summary_evidence);
  if (result.decision !== "pass") return result;
  if (parsed.summary_needs_review) return { ...result, decision: "review" as const, reason: "writer_uncertain" };
  return result;
}

// Save coordinates, not private transcript excerpts, in the internal job record.
export function evidenceSpans(facts: SummaryFacts, evidence: string[]) {
  return evidence.map(span => {
    const field = facts.description.normalize("NFC").includes(span) ? "description" : "transcript";
    return { field, offset: facts[field].normalize("NFC").indexOf(span), length: span.length };
  });
}
