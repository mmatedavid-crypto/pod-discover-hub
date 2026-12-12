import { describe, expect, it } from "vitest";
import { readClaimDiagnostics } from "../../supabase/functions/_shared/trendradar-claim-diagnostics";

describe("Radar claim diagnostic allowlist", () => {
  it("keeps numeric stage timings from successful claims without the lease token or rows", () => {
    expect(readClaimDiagnostics({ acquired: true, token: "private-token", rows: [{ id: "private-id" }],
      claim_stage_ms: { lease_check: 1, enroll: 2.25, pre_promote: 3, state_lock: 4, due_claim: 5 }, claim_total_ms: 15.25,
    })).toEqual({ claim_stage_ms: { lease_check: 1, enroll: 2.25, pre_promote: 3, state_lock: 4, due_claim: 5 }, claim_total_ms: 15.25 });
  });
  it("reads structured error DETAIL while dropping SQL, tokens and unknown stages", () => {
    expect(readClaimDiagnostics(JSON.stringify({ claim_stage: "enroll", claim_stage_ms: { enroll: 8000, query_text: "SELECT secret", token: "private" },
      claim_total_ms: 8001, query: "SELECT secret", token: "private", message: "untrusted" })))
      .toEqual({ claim_stage: "enroll", claim_stage_ms: { enroll: 8000 }, claim_total_ms: 8001 });
  });
  it.each([undefined, null, [], "not JSON", "x".repeat(4097), { claim_stage: "SELECT secret", claim_total_ms: "8" }])("ignores malformed diagnostic input", (input) => {
    expect(readClaimDiagnostics(input)).toEqual({});
  });
  it("does not log invalid or unbounded values", () => {
    expect(readClaimDiagnostics({ claim_stage_ms: { enroll: -1, pre_promote: Infinity, state_lock: "8", due_claim: 3_600_001 }, claim_total_ms: NaN })).toEqual({});
  });
});
