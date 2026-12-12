import { describe, expect, it, vi } from "vitest";
import { withTrendradarRun } from "../../supabase/functions/_shared/trendradar-run-slots";

const slot = { acquired: true, scheduled_for: "2026-12-12T22:07:00Z", attempt_token: "00000000-0000-4000-8000-000000000001" };
function client(overrides: Record<string, (args: any) => any> = {}) {
  const events: any[] = [];
  const admin = {
    from: (table: string) => ({
      insert: (row: any) => { events.push(["start", table, row]); return { select: () => ({ single: async () => ({ data: { id: "00000000-0000-4000-8000-000000000002" } }) }) }; },
      update: (row: any) => ({ eq: async () => { events.push(["log", row]); return { error: null }; } }),
    }),
    rpc: vi.fn(async (name: string, args: any) => {
      events.push([name, args]);
      if (overrides[name]) return overrides[name](args);
      if (name === "trendradar_run_slot_begin_v1") return { data: slot, error: null };
      if (name === "trendradar_run_slot_finish_v1") return { data: { accepted: true }, error: null };
      return { data: {}, error: null };
    }),
  };
  return { admin, events };
}
const runner = "trendradar-youtube-collector" as const;
const options = { scheduled: true, meta: { mode: "milestones" } };

describe("TrendRadar durable scheduled completion", () => {
  it("logs a claim timeout before claiming and closes the slot as retryable failure", async () => {
    const { admin, events } = client();
    const result = await withTrendradarRun(admin, runner, options, async () => {
      events.push(["claim"]);
      throw new Error("canceling statement due to statement timeout");
    });
    expect(events[0][0]).toBe("start");
    expect(events.map(e => e[0]).indexOf("start")).toBeLessThan(events.map(e => e[0]).indexOf("claim"));
    expect(result.status).toBe(500);
    expect(admin.rpc).toHaveBeenCalledWith("trendradar_run_slot_finish_v1", expect.objectContaining({ p_outcome: "error", p_error: expect.stringContaining("statement timeout") }));
    expect(events.at(-1)[1]).toMatchObject({ outcome: "error", meta: { completed_work: false } });
  });

  it("busy collector leases are retried, never counted as completed slots", async () => {
    const { admin } = client();
    const result = await withTrendradarRun(admin, runner, options, async () => ({ body: { ok: true, skipped: "lease_held" } }));
    expect(result).toMatchObject({ status: 503, body: { ok: false, skipped: "lease_held" } });
    expect(admin.rpc).toHaveBeenCalledWith("trendradar_run_slot_finish_v1", expect.objectContaining({ p_outcome: "error" }));
  });

  it("an explicit pause remains paused and is not reported as completed work", async () => {
    const { admin, events } = client();
    await withTrendradarRun(admin, runner, options, async () => ({ body: { ok: false, skipped: "incident_maintenance", paused: true } }));
    expect(admin.rpc).toHaveBeenCalledWith("trendradar_run_slot_finish_v1", expect.objectContaining({ p_outcome: "paused" }));
    expect(events.at(-1)[1].meta.completed_work).toBe(false);
  });

  it("a completed no-due invocation is a real completion without inventing a measurement", async () => {
    const { admin, events } = client();
    const result = await withTrendradarRun(admin, runner, options, async () => ({ body: { ok: true, valid: 0, videos: 0 } }));
    expect(result.body).toEqual({ ok: true, valid: 0, videos: 0 });
    expect(admin.rpc).toHaveBeenCalledWith("trendradar_run_slot_finish_v1", expect.objectContaining({ p_outcome: "ok" }));
    expect(events.at(-1)[1].meta).toMatchObject({ completed_work: true, valid: 0, scheduled_for: slot.scheduled_for });
  });

  it.each(["completed", "running", "stale_attempt"])("does not execute or complete a duplicate %s attempt", async reason => {
    const { admin } = client({ trendradar_run_slot_begin_v1: () => ({ data: { acquired: false, reason } }) });
    const work = vi.fn();
    const result = await withTrendradarRun(admin, runner, options, work);
    expect(work).not.toHaveBeenCalled();
    expect(result.body.completed_work).toBe(false);
    expect(admin.rpc.mock.calls.some(c => c[0] === "trendradar_run_slot_finish_v1")).toBe(false);
  });

  it("does not run untracked scheduled work when slot registration fails", async () => {
    const { admin, events } = client({ trendradar_run_slot_begin_v1: () => ({ error: { message: "database unreachable" } }) });
    const work = vi.fn();
    const result = await withTrendradarRun(admin, runner, options, work);
    expect(work).not.toHaveBeenCalled();
    expect(result.status).toBe(500);
    expect(events.at(-1)[1].outcome).toBe("error");
  });

  it.each([
    { error: { message: "completion timeout" } },
    { data: { accepted: false, reason: "stale_attempt" } },
  ])("fails visibly if completion was not durably accepted", async finish => {
    const { admin, events } = client({ trendradar_run_slot_finish_v1: () => finish });
    const result = await withTrendradarRun(admin, runner, options, async () => ({ body: { ok: true, valid: 2 } }));
    expect(result.status).toBe(503);
    expect(result.body.ok).toBe(false);
    expect(result.body.valid).toBe(2); // real observations remain facts even when scheduling telemetry failed
    expect(events.at(-1)[1].meta.completed_work).toBe(false);
  });

  it("manual work logs its real outcome but cannot fulfil an inferred cron slot", async () => {
    const { admin, events } = client();
    await withTrendradarRun(admin, runner, { scheduled: false }, async () => ({ body: { ok: true, valid: 1 } }));
    expect(admin.rpc).not.toHaveBeenCalled();
    expect(events.at(-1)[1].meta).toMatchObject({ scheduled: false, scheduled_for: null });
  });

  it("a failure to persist a pause is still an operational error", async () => {
    const { admin, events } = client({ trendradar_run_slot_finish_v1: () => ({ error: { message: "database unreachable" } }) });
    const result = await withTrendradarRun(admin, runner, options, async () => ({ body: { ok: false, skipped: "disabled" } }));
    expect(result.status).toBe(503);
    expect(events.at(-1)[1]).toMatchObject({ outcome: "error", meta: { counts_for_health: true } });
  });

  it("passes the explicit retry nonce and slot unchanged for database CAS", async () => {
    const { admin } = client();
    await withTrendradarRun(admin, runner, { scheduled: true, schedule: slot }, async () => ({ body: { ok: true } }));
    expect(admin.rpc).toHaveBeenCalledWith("trendradar_run_slot_begin_v1", expect.objectContaining({
      p_scheduled_for: slot.scheduled_for, p_attempt_token: slot.attempt_token,
    }));
  });
});
