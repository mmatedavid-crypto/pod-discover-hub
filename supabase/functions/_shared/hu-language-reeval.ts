// Post-hydration language re-evaluation (pure plan + one guarded write).
//
// The ingestion gate runs before the feed is ever fetched, so its first verdict
// rests on staging metadata. fetchOne calls this after a successful full feed
// parse with the feed's real <language>, channel text and a bounded episode
// sample, so the stored decision follows actual content. No AI, no extra fetch.
//
// Rules (tests: hu-language-reeval_test.ts):
//  - an explicit human decision (language_evidence.manual_correction with
//    preserve_manual_decision:true) is never touched, including `language`;
//  - new / review_uncertain / metadata-only accepts are re-judged whenever the
//    classifier input changed (fingerprint), never on an unchanged input;
//  - "thin" accepts (a few accents/words in a title, no episode text) are re-judged
//    the same way but only confirmed or, with ≥3 real episode titles, rejected;
//  - content-proven or AI-verified accepts are re-judged only when the feed's
//    real language label differs from the one the decision was made with, and
//    are downgraded only to reject_foreign on a non-HU label with ≥3 real
//    episode titles (an AI-verified accept is never downgraded here);
//  - a feed with no meaningful text never changes any decision.
import { hasManualLanguageDecision, NOT_MANUALLY_PRESERVED_OR } from "./language-manual-guard.ts";
export { hasManualLanguageDecision };
import { classifyHungarianPodcastCandidate, type LanguageCandidate, type LanguageResult } from "./hu-language-classifier.ts";

export const REEVAL_EPISODE_SAMPLE = 12;
const MIN_TITLES_FOR_DOWNGRADE = 3;

/** `<language>` tag content → "hu", "en-us"…; "" when absent or not a real language (mul/und). */
export function normalizeRssLanguage(raw: string | null | undefined): string {
  const cleaned = String(raw || "")
    .replace(/<!\[CDATA\[/gi, "").replace(/\]\]>/g, "").replace(/<!--[\s\S]*?-->/g, "")
    .trim().toLowerCase();
  const m = cleaned.match(/^([a-z]{2,3})(?:[-_]([a-z0-9]{2,4}))?/);
  if (!m || m[1] === "mul" || m[1] === "und") return "";
  return m[2] ? `${m[1]}-${m[2]}` : m[1];
}

const base = (l: string | null | undefined) => String(l || "").trim().toLowerCase().replace(/[_-].*$/, "");

export type PriorKind = "manual" | "new" | "review" | "metadata_only" | "thin" | "proven" | "ai_verified" | "rejected";

/** What the stored decision rests on. "metadata_only" = accepted with no Hungarian text or domain evidence. */
export function classifyPrior(decision: string | null | undefined, evidence: any): PriorKind {
  if (hasManualLanguageDecision(evidence)) return "manual";
  if (!decision) return "new";
  if (decision === "review_uncertain") return "review";
  if (decision === "reject_foreign") return "rejected";
  const ev = evidence || {};
  if (base(ev.ai?.lang) === "hu") return "ai_verified";
  if (!Array.isArray(ev.decision_path)) return "proven"; // unknown provenance: never auto-reclassified
  const textProof = Number(ev.hu_words_count || 0) >= 2 || Number(ev.hu_accent_ratio || 0) > 0 || !!ev.hu_domain;
  if (!textProof) return "metadata_only";
  // Text proof from a bare title (one accent is enough for the classifier) is not content proof.
  const substantial = Number(ev.episode_titles_count || 0) > 0 || Number(ev.corpus_length || 0) >= 200
    || !!ev.hu_domain || Number(ev.hu_words_count || 0) >= 3;
  return substantial ? "proven" : "thin";
}

/** Durable show-level acceptance needs a human decision, AI HU verification or substantial HU content.
 * A label alone, a domain alone, a short accented title or unknown provenance cannot lock a show.
 */
export function hasDurableHungarianDecision(decision: string | null | undefined, evidence: any): boolean {
  if (decision !== "accept_hungarian") return false;
  const ev = evidence || {};
  if (hasManualLanguageDecision(ev) || base(ev.ai?.lang) === "hu") return true;
  const words = Number(ev.hu_words_count || 0);
  const titleCount = Number(ev.episode_titles_count || 0);
  const corpus = Number(ev.corpus_length || 0);
  return (titleCount >= 3 && (words >= 3 || Number(ev.hu_accent_ratio || 0) > 0.02))
      || (words >= 3 && corpus >= 200);
}

export interface FeedLanguageInput {
  rss_language: string;                 // normalized real <language>, "" when absent
  channel_title?: string | null;
  channel_description?: string | null;
  episode_titles: string[];
  episode_descriptions: string[];
}

export interface StoredLanguageState {
  title?: string | null;
  description?: string | null;
  language?: string | null;
  rss_url?: string | null;
  website_url?: string | null;
  category?: string | null;
  spotify_languages?: string[] | null;
  spotify_description?: string | null;
  language_decision?: string | null;
  language_evidence?: any;
}

function fingerprint(parts: unknown): string {
  const s = JSON.stringify(parts);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `v1:${s.length}:${(h >>> 0).toString(16)}`;
}

export interface ReevalPlan {
  action: "skip" | "apply" | "keep";
  reason: string;
  prior: PriorKind;
  result?: LanguageResult;
  /** Columns to write on `podcasts` (absent on skip). */
  update?: Record<string, unknown>;
  /** New review state for the review queue. */
  queue?: "enqueue" | "close" | null;
}

/** Catalogue language to store, or undefined to leave the column alone. */
function languageColumn(stored: string | null | undefined, rssLang: string, finalDecision: string | null | undefined): string | undefined {
  const cur = String(stored || "").trim().toLowerCase();
  const acceptedHu = finalDecision === "accept_hungarian";
  if (!rssLang) return acceptedHu && !cur ? "hu" : undefined;
  if (base(rssLang) === "hu") return cur === rssLang ? undefined : rssLang;
  // Real non-Hungarian label (English included). A show whose Hungarian content is
  // proven keeps its catalogue language; the wrong label is kept in the evidence.
  if (acceptedHu) return cur ? undefined : "hu";
  return cur === rssLang ? undefined : rssLang;
}

export function planLanguageReevaluation(stored: StoredLanguageState, feed: FeedLanguageInput, now = new Date()): ReevalPlan {
  const prior = classifyPrior(stored.language_decision, stored.language_evidence);
  if (prior === "manual") return { action: "skip", reason: "manual_decision", prior };
  if (hasDurableHungarianDecision(stored.language_decision, stored.language_evidence)) return { action: "skip", reason: "durable_hungarian_decision", prior };
  if (prior === "rejected") return { action: "skip", reason: "foreign_decision", prior };

  const ev = stored.language_evidence || {};
  const epTitles = feed.episode_titles.map((t) => String(t || "").trim()).filter(Boolean).slice(0, REEVAL_EPISODE_SAMPLE);
  const epDescs = feed.episode_descriptions.map((t) => String(t || "").trim()).filter(Boolean).slice(0, REEVAL_EPISODE_SAMPLE);
  const rawDescription = String(feed.channel_description || "").trim() || String(stored.description || "").trim();
  const description = rawDescription || String(stored.spotify_description || "").trim();
  const meaningful = epTitles.length > 0 || rawDescription.length >= 40;
  const spotifyLangs = (stored.spotify_languages || []).map((l) => base(l)).filter(Boolean).sort();
  const rssLang = feed.rss_language;

  // "Changed" = the decision was made with a concrete label the feed does not carry.
  const labelChanged = !!rssLang && !!base(ev.rss_lang) && base(ev.rss_lang) !== base(rssLang);
  const langOnly = (decision: string | null | undefined): ReevalPlan => {
    const language = languageColumn(stored.language, rssLang, decision);
    return language === undefined
      ? { action: "skip", reason: "no_change", prior }
      : { action: "keep", reason: "language_label_only", prior, update: { language } };
  };

  if (!meaningful) return { action: "skip", reason: "no_meaningful_content", prior };

  const candidate: LanguageCandidate = {
    title: String(feed.channel_title || "").trim() || stored.title,
    description,
    rss_language: rssLang || null,
    rss_url: stored.rss_url,
    website_url: stored.website_url,
    episode_titles: epTitles,
    episode_descriptions: epDescs,
    categories: stored.category ? [stored.category] : [],
    spotify_languages: spotifyLangs,
  };
  // Everything the classifier reads, descriptions included: newly available episode text
  // under unchanged titles must re-open a review / metadata-only decision.
  const fpDescs = epDescs.map((d) => d.replace(/\s+/g, " ").slice(0, 600));
  const input = fingerprint([rssLang, spotifyLangs, candidate.title, description.slice(0, 600), epTitles, stored.website_url || "", stored.rss_url || "", fpDescs]);

  const provenLike = prior === "proven" || prior === "ai_verified";
  if (provenLike && !labelChanged) return langOnly(stored.language_decision);
  if (prior === "rejected" && !labelChanged) return langOnly(stored.language_decision);
  if (!provenLike && prior !== "rejected" && ev.reeval_input === input) return langOnly(stored.language_decision);

  const result = classifyHungarianPodcastCandidate(candidate);
  const stamp = now.toISOString();
  const keepKeys: Record<string, unknown> = {};
  if (ev.ai) keepKeys.ai = ev.ai;
  if (ev.manual_correction) keepKeys.manual_correction = ev.manual_correction;
  const reeval = {
    at: stamp, source: "rss_hydration", prior, prior_decision: stored.language_decision ?? null,
    description_source: rawDescription ? "rss" : (description ? "spotify_description" : "none"),
  };

  if (provenLike || prior === "thin") {
    const mayDowngrade = result.language_decision === "reject_foreign" && epTitles.length >= MIN_TITLES_FOR_DOWNGRADE
      && (prior === "thin" || (prior === "proven" && base(rssLang) !== "hu"));
    if (result.language_decision !== "accept_hungarian" && !mayDowngrade) {
      // The accept stands; remember what was seen so this does not re-run every poll.
      const update: Record<string, unknown> = {
        language_evidence: {
          ...ev, ...(rssLang ? { rss_lang: base(rssLang) } : {}), reeval_input: input,
          reeval: { ...reeval, kept: true, observed: result.language_decision },
        },
      };
      const language = languageColumn(stored.language, rssLang, stored.language_decision);
      if (language !== undefined) update.language = language;
      return { action: "keep", reason: "accepted_hu_kept", prior, result, update };
    }
  }

  const accepted = result.language_decision === "accept_hungarian";
  const update: Record<string, unknown> = {
    is_hungarian: accepted,
    language_decision: result.language_decision,
    hungarian_score: result.hungarian_score,
    foreign_score: result.foreign_score,
    detected_language: result.detected_language,
    language_checked_at: stamp,
    language_evidence: { ...result.evidence, ...keepKeys, spotify_langs: spotifyLangs, reeval_input: input, reeval },
    language_rejection_reason: result.rejection_reason,
  };
  const language = languageColumn(stored.language, rssLang, result.language_decision);
  if (language !== undefined) update.language = language;
  const changed = result.language_decision !== stored.language_decision;
  return {
    action: "apply",
    reason: changed ? `${stored.language_decision ?? "new"}->${result.language_decision}` : "refreshed",
    prior, result, update,
    queue: result.language_decision === "review_uncertain" ? "enqueue" : (stored.language_decision === "review_uncertain" ? "close" : null),
  };
}

const STATE_COLUMNS = "id,title,description,language,rss_url,website_url,category,spotify_languages,spotify_description,language_decision,language_evidence,language_checked_at";

/** Reads the current state, plans and writes. Never throws: language upkeep must not block ingestion. */
export async function applyLanguageReevaluation(supabase: any, podcastId: string, feed: FeedLanguageInput): Promise<{ action: string; reason: string; decision?: string; language?: string }> {
  try {
    const { data: stored, error } = await supabase.from("podcasts").select(STATE_COLUMNS).eq("id", podcastId).maybeSingle();
    if (error || !stored) return { action: "skip", reason: "state_unavailable" };
    const plan = planLanguageReevaluation(stored, feed);
    if (plan.action === "skip" || !plan.update) return { action: plan.action, reason: plan.reason, decision: stored.language_decision ?? undefined };

    // Compare-and-set on the decision just read: a concurrent (manual) correction wins.
    let q = supabase.from("podcasts").update(plan.update).eq("id", podcastId);
    q = stored.language_decision ? q.eq("language_decision", stored.language_decision) : q.is("language_decision", null);
    // …and so does any language write since the read, including a manual correction that keeps
    // the same decision: the check stamp must be unchanged and the row not preserved right now.
    q = stored.language_checked_at ? q.eq("language_checked_at", stored.language_checked_at) : q.is("language_checked_at", null);
    q = q.or(NOT_MANUALLY_PRESERVED_OR);
    const { data: written, error: wErr } = await q.select("id");
    if (wErr || !written?.length) return { action: "skip", reason: wErr ? "write_failed" : "decision_changed_concurrently" };

    if (plan.queue === "enqueue" && plan.result) {
      await supabase.from("podcast_language_review_queue").upsert({
        podcast_id: podcastId, title: stored.title, rss_url: stored.rss_url, website_url: stored.website_url,
        detected_language: plan.result.detected_language, hungarian_score: plan.result.hungarian_score,
        foreign_score: plan.result.foreign_score, reason: "review_uncertain", evidence: plan.result.evidence, status: "pending",
      }, { onConflict: "podcast_id" });
    } else if (plan.queue === "close") {
      await supabase.from("podcast_language_review_queue").update({ status: "obsolete", reviewed_at: new Date().toISOString() })
        .eq("podcast_id", podcastId).eq("status", "pending");
    }
    return {
      action: plan.action, reason: plan.reason,
      decision: (plan.update.language_decision as string | undefined) ?? stored.language_decision ?? undefined,
      language: plan.update.language as string | undefined,
    };
  } catch (e) {
    console.error("language reevaluation failed:", e instanceof Error ? e.message : e);
    return { action: "skip", reason: "error" };
  }
}
