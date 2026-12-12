import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  MILESTONE_DEFAULT_ACTIVE_HOURS, MILESTONE_DEFAULT_DISPLAY_HOURS, buildMilestoneResults, milestoneDueAt, milestoneWindowState, normalizeMilestoneHours,
} from "../../supabase/functions/_shared/trendradar-milestones";

const PUB = "2026-12-01T10:15:30.000Z";
const at = (iso: string) => new Date(iso);

describe("milestone window (mirror of the database rule)", () => {
  it("is measured from the exact publication time, not a calendar day", () => {
    expect(milestoneDueAt(PUB, 24).toISOString()).toBe("2026-12-02T10:15:30.000Z");
    expect(milestoneDueAt(PUB, 720).toISOString()).toBe("2026-12-31T10:15:30.000Z");
  });
  it("accepts due..due+60min inclusive and nothing else", () => {
    expect(milestoneWindowState(PUB, 24, at("2026-12-02T10:15:29.999Z"))).toBe("before");
    expect(milestoneWindowState(PUB, 24, at("2026-12-02T10:15:30.000Z"))).toBe("in");
    expect(milestoneWindowState(PUB, 24, at("2026-12-02T11:15:30.000Z"))).toBe("in");
    expect(milestoneWindowState(PUB, 24, at("2026-12-02T11:15:30.001Z"))).toBe("after");
    expect(milestoneWindowState(PUB, 24, at("2026-12-02T12:00:00.000Z"), 600)).toBe("after"); // grace is capped at 60
  });
  it("keeps D60/D90/D120 display-only by default and takes extra horizons from settings", () => {
    expect(MILESTONE_DEFAULT_ACTIVE_HOURS).toEqual([24, 72, 168, 720]);
    expect(MILESTONE_DEFAULT_DISPLAY_HOURS).toEqual([24, 72, 168, 720, 1440, 2160, 2880]);
    expect(normalizeMilestoneHours([720, "24", 24, 4320, -1, 1.5, "x", 99999], [24])).toEqual([24, 720, 4320]);
    expect(normalizeMilestoneHours("bad", [24, 72])).toEqual([24, 72]);
  });
});

describe("turning one API answer into ledger outcomes", () => {
  const claimed = [
    { id: 1, youtube_video_id: "zero", milestone_hours: 24, due_at: PUB, attempts: 0 },
    { id: 2, youtube_video_id: "gone", milestone_hours: 72, due_at: PUB, attempts: 1 },
    { id: 3, youtube_video_id: "bad", milestone_hours: 168, due_at: PUB, attempts: 0 },
    { id: 1, youtube_video_id: "zero", milestone_hours: 24, due_at: PUB, attempts: 0 },
  ];
  const rows = buildMilestoneResults(claimed, { views: new Map([["zero", 0], ["other", 5]]), missing: ["gone"], invalid: ["bad"] }, at("2026-12-02T10:20:00.000Z"));
  it("keeps a genuine zero, never gives a number to a missing or invalid video, and emits each checkpoint once", () => {
    expect(rows).toEqual([
      { id: 1, v: "zero", r: "ok", n: 0, o: "2026-12-02T10:20:00.000Z" },
      { id: 2, v: "gone", r: "missing", o: "2026-12-02T10:20:00.000Z" },
      { id: 3, v: "bad", r: "invalid", o: "2026-12-02T10:20:00.000Z" },
    ]);
    expect(rows.filter((r) => r.r !== "ok").every((r) => !("n" in r))).toBe(true);
  });
});

describe("collector wiring", () => {
  const src = readFileSync("supabase/functions/trendradar-youtube-collector/index.ts", "utf8");
  const mig = readFileSync("drizzle/migrations/0200_trendradar_milestone_ledger.sql", "utf8");
  it("scheduled mode measures only claimed due checkpoints through the batch helper, with auth, guard and stop on refusal", () => {
    expect(src).toContain('.default("milestones")');
    expect(src).toContain('rpc("trendradar_milestone_claim_v2"');
    // a blocked run returns before any API call or finish, and a finish always carries its own run token
    expect(src.indexOf('skipped: "lease_held"')).toBeLessThan(src.indexOf("fetchVideoViewCounts(chunk, key);\n      const observedAt"));
    expect(src).toContain("p_patch: { run_token: runToken,");
    expect(src).toContain('rpc("trendradar_milestone_record_v2", { p_token: runToken');
    expect(src).toContain('rpc("trendradar_video_obs_record_v2", { p_token: runToken');
    expect(src).not.toContain("trendradar_video_obs_record_v1");
    expect(src).toContain('rpc("trendradar_milestone_finish_run_v1"');
    expect(src).toContain("denyUntrustedCaller(req, JOB)");
    expect(src).toContain("checkBackgroundJobsAllowed(sb, JOB)");
    expect(src).toContain("if (res.stop) break;");
    expect(src).toContain("i += 50");
    expect(src).not.toMatch(/youtube\/v3\/videos\?/);
    const ms = src.slice(src.indexOf('mode === "milestones"'), src.indexOf("const maxBatch"));
    expect(ms).not.toContain("trendradar_claim_batch_v1"); // no whole-catalogue claim in milestone mode
  });
  it("keeps every new database object away from visitors and signed-in users", () => {
    expect(mig).not.toMatch(/GRANT[^;]*trendradar_milestone[^;]*TO[^;]*(anon|authenticated)/i);
    expect(mig).toMatch(/REVOKE ALL ON public\.trendradar_milestones FROM PUBLIC, anon, authenticated/);
    expect(mig).toMatch(/ALTER TABLE public\.trendradar_milestones ENABLE ROW LEVEL SECURITY/);
    expect(mig).not.toContain("CREATE POLICY");
    expect(mig).not.toMatch(/trendradar_analytics_approval'[^;]*(UPDATE|INSERT)/i);
  });
});
