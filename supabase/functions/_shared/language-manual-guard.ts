// Explicit, audited human language decisions (language_evidence.manual_correction).
//
// One place for the marker's meaning, shared by every automatic language writer
// and by the destructive foreign-show cleanup:
//  - preserve_manual_decision:true  → no automatic writer may change the decision,
//    the evidence or the catalogue `language`;
//  - …and unless allow_cleanup is explicitly true, the show is also excluded from
//    deletion (kept for review, reversible), even when a cleanup run names its ID.
// The *_OR strings are the same predicates as PostgREST `.or()` filters, so a
// write/delete re-checks the marker on the row's current state, not on an earlier read.
// A missing allow_cleanup counts as "do not delete" (fail safe).
const isTrue = (v: unknown) => v === true || v === "true";

export function hasManualLanguageDecision(evidence: unknown): boolean {
  const mc = (evidence as any)?.manual_correction;
  return !!mc && typeof mc === "object" && isTrue(mc.preserve_manual_decision);
}

/** Protected from destructive cleanup: preserved manual decision without an explicit allow_cleanup:true. */
export function isCleanupProtected(evidence: unknown): boolean {
  return hasManualLanguageDecision(evidence) && !isTrue((evidence as any).manual_correction.allow_cleanup);
}

const PRESERVE = "language_evidence->manual_correction->>preserve_manual_decision";
const ALLOW_CLEANUP = "language_evidence->manual_correction->>allow_cleanup";

/** Row carries no preserved manual decision (automatic writers may update it). */
export const NOT_MANUALLY_PRESERVED_OR = `${PRESERVE}.is.null,${PRESERVE}.neq.true`;
/** Row may be deleted by the foreign-show cleanup as far as the manual marker is concerned. */
export const CLEANUP_ELIGIBLE_OR = `${NOT_MANUALLY_PRESERVED_OR},${ALLOW_CLEANUP}.eq.true`;
