/** Only these database claim timings may enter the response and pipeline log.
 * PostgreSQL error DETAIL can contain arbitrary SQL context: never forward it raw.
 */
const stages = ["lease_check", "enroll", "pre_promote", "state_lock", "due_claim"] as const;
type Stage = typeof stages[number];
type ClaimDiagnostics = { claim_stage?: Stage; claim_stage_ms?: Partial<Record<Stage, number>>; claim_total_ms?: number };
const isMilliseconds = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 3_600_000;

export function readClaimDiagnostics(input: unknown): ClaimDiagnostics {
  try {
    if (typeof input === "string") {
      if (input.length > 4096) return {};
      input = JSON.parse(input);
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) return {};
    const raw = input as Record<string, unknown>;
    const result: ClaimDiagnostics = {};
    if (stages.includes(raw.claim_stage as Stage)) result.claim_stage = raw.claim_stage as Stage;
    if (isMilliseconds(raw.claim_total_ms)) result.claim_total_ms = raw.claim_total_ms;
    const source = raw.claim_stage_ms;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      const clean: Partial<Record<Stage, number>> = {};
      for (const stage of stages) {
        const value = (source as Record<string, unknown>)[stage];
        if (isMilliseconds(value)) clean[stage] = value;
      }
      if (Object.keys(clean).length) result.claim_stage_ms = clean;
    }
    return result;
  } catch { return {}; }
}
