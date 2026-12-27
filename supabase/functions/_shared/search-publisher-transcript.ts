// The publisher transcript index is index-only. Only a verified ID may add
// a fixed exact-phrase label; no source text, snippet, offsets or hit counts.
// Default-off flags are server config, never request-body controls.
import { foldExact, type ExactPhraseQuery, type ExactMatchResult } from "./search-exact-phrase.ts";

const QUOTE = '["„“”‟″«»]';
const SINGLE = new RegExp('^\\s*'+QUOTE+'([^"„“”‟″«»]*)'+QUOTE+'\\s*$','u');
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const PUBLISHER_TRANSCRIPT_FIELD = "publisher_transcript";
export const PUBLISHER_TRANSCRIPT_LABEL = "Pontos egyezés a kiadói átiratban";

/** Only complete single multi-word quoted phrase; no silently truncated,
 * mixed, negative, multiple, one-word or unclosed queries in this pilot. */
export function publisherTranscriptPhraseTokens(
  q: string,
  parsed: ExactPhraseQuery,
  serverConfig: any,
  opts: { bot: boolean; trustedAgent: boolean; lang: string | null },
): string[] | null {
  if (serverConfig?.publisher_transcript_exact_enabled !== true ||
      typeof serverConfig?.publisher_transcript_exact_staging_ref !== "string" ||
      !serverConfig.publisher_transcript_exact_staging_ref.trim() ||
      opts.bot || opts.trustedAgent || (opts.lang !== null && opts.lang !== "hu")) return null;
  if (typeof q !== "string" || q.length > 300 || !parsed.hasExact || parsed.phrases.length !== 1 ||
      parsed.freeTerms.length || parsed.excluded.length) return null;
  const raw = q.match(SINGLE);
  if (!raw) return null;
  const tokens = (raw[1].toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) || []).map(foldExact);
  if (tokens.length < 2 || tokens.length > 12 || tokens.some(t => !/^[a-z0-9]{1,48}$/.test(t)) ||
      tokens.join(" ").length < 5 || tokens.join(" ").length > 160 || !tokens.some(t => t.length >= 3) ||
      tokens.join(" ") !== parsed.phrases[0].join(" ")) return null;
  return tokens;
}

/** Data from the rights-safe RPC is an ID list only. Ignore any unexpected
 * keys; malformed response degrades to metadata search, never broadens. */
export function publisherTranscriptIds(data: unknown): Set<string> {
  if (!Array.isArray(data)) return new Set();
  return new Set(data.slice(0, 80).map(r => r?.episode_id).filter(id => typeof id === "string" && UUID.test(id)));
}

/** Preserve existing metadata match first. Only the server-verified ID set
 * may promote a metadata miss, and only for an eligible simple query. */
export function publisherTranscriptMatch(
  metadata: ExactMatchResult,
  episodeId: string,
  exactTokens: string[] | null,
  provenIds: Set<string>,
): ExactMatchResult {
  return metadata.ok ? metadata : exactTokens?.length && provenIds.has(episodeId)
    ? { ok: true, fields: [PUBLISHER_TRANSCRIPT_FIELD] } : metadata;
}
