// Confirm a legacy quality-null row without altering its clean text or
// generating a new description. No API calls; the live SQL transaction
// must recheck the original RSS, cleaned hash, metadata and protection state.
import { heuristicClean, validateExtractOnlyTrim } from "./episode-text-cleaner.ts";
import { CLEAN_TEXT_QUALITY_VERSION, decideCleanText, htmlToPlain, validateCleanOutput } from "./clean-text-validation.ts";

export type ExistingRssQualityInput = {
  episode_id: string;
  raw: string | null;
  cleaned_text: string | null;
  cleaner_method: string | null;
  source_hash: string | null;
  source_type: string | null;
  quality_status: string | null;
  quality_version: string | null;
  quality_reasons: string[] | null;
  ai_summary_source: string | null;
  same_description_count: number;
  protected: boolean;
};

const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2,"0")).join("");
const size = (s: string) => new TextEncoder().encode(s).length;
export async function planExistingRssQuality(input: ExistingRssQualityInput) {
  const fail = (gate: string) => ({episode_id:input.episode_id, gate, item:null});
  const raw = String(input.raw ?? "").trim(), clean = String(input.cleaned_text ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.episode_id)) return fail("invalid_id");
  if (input.protected || input.quality_status !== null || input.cleaner_method !== "deterministic_v4" ||
      input.ai_summary_source !== "description" || (input.source_type !== null && input.source_type !== "rss")) return fail("protected_or_changed");
  if (!raw || size(raw)>12000 || size(clean)>12000) return fail("missing_or_oversized");
  if (input.same_description_count >= 3) return fail("possibly_show_boilerplate");
  const sourceHash = input.source_hash;
  if (sourceHash !== await sha("deterministic_v4::"+raw) && sourceHash !== await sha("deterministic_v4::rss::"+raw)) return fail("hash_mismatch");
  const decision = decideCleanText({raw, v4: heuristicClean(raw), priorCleanedText:null});
  const q = validateCleanOutput(raw, clean);
  if (decision.action !== "write" || !["valid","valid_short"].includes(q.status)) return fail("quality_gate_reject");
  if (decision.text.trim() !== clean.trim()) return fail("historical_clean_not_reproduced");
  if (!validateExtractOnlyTrim(htmlToPlain(raw),clean,{minOverlap:.98,maxAddedTokenRatio:.03,minCompressionRatio:0}).ok) return fail("extract_gate_reject");
  if (clean.trim().length<40) return fail("short_review_only");
  return {episode_id:input.episode_id,gate:"reproduced_valid_source",item:{
    episode_id:input.episode_id,expected_source_hash:sourceHash,expected_cleaned_sha256:await sha(clean),
    expected_raw_sha256:await sha(raw),expected_source_type:input.source_type,
    expected_quality_version:input.quality_version,expected_quality_reasons:input.quality_reasons,
    verdict:q.status,quality_version:CLEAN_TEXT_QUALITY_VERSION,
    quality_reasons:q.reasons
  }};
}
