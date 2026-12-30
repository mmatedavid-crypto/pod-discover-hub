import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectArchiveYears } from "../../supabase/functions/prerender/archive-pilot";

const start = Date.parse("2026-12-30T12:00:00Z");
const options = { untilMs: start + 60_000, rate: 0.05, threshold: 3 };
const recent = { year: 2026, episode_count: 7, latest_published_at: "2026-12-22T10:20:30.123456+00:00" };
const older = { year: 2025, episode_count: 3, latest_published_at: "2025-01-02T03:04:05+00:00" };
const rows = [recent, older];
const baseline = { data: rows, error: null };
const live = () => Promise.resolve(baseline);
const candidate = () => Promise.resolve({ data: rows.map(r => ({ ...r, extra: "private" })), error: null });
const report = () => {};
const delayed = (ms: number) => new Promise<typeof baseline>(resolve => setTimeout(() => resolve(baseline), ms));

describe("Archive year pilot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
    vi.spyOn(Math, "random").mockReturnValue(0);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("only emits public fields on a complete match, even if reporting fails", async () => {
    const observe = vi.fn(() => { throw new Error("offline"); });
    const output = await selectArchiveYears(live(), candidate, observe, options);
    expect(observe).toHaveBeenCalledWith("matched");
    expect(output.data).toEqual(rows);
    expect(output.data).not.toBe(rows);
    expect(output.error).toBeNull();
  });

  it("skips invalid settings and the exclusive sampling boundary", async () => {
    const run = vi.fn(candidate);
    for (const patch of [
      { threshold: 1 }, { threshold: 4 }, { rate: 0 }, { rate: -0.01 }, { rate: 0.051 },
      { rate: NaN }, { untilMs: start }, { untilMs: start - 1 }, { untilMs: start + 1.5 },
      { untilMs: Infinity }, { untilMs: Number.MAX_SAFE_INTEGER + 1 },
    ]) {
      expect(await selectArchiveYears(live(), run, report, { ...options, ...patch })).toBe(baseline);
    }
    vi.mocked(Math.random).mockReturnValue(0.05);
    expect(await selectArchiveYears(live(), run, report, options)).toBe(baseline);
    expect(run).not.toHaveBeenCalled();
  });

  it("falls back on partial, reordered or changed answers, including a one-microsecond difference", async () => {
    for (const data of [
      null, [], [recent], [older, recent], [...rows, older],
      [{ ...recent, episode_count: 8 }, older],
      [{ ...recent, latest_published_at: "2026-12-22T10:20:30.123457+00:00" }, older],
    ]) expect(await selectArchiveYears(live(), async () => ({ data, error: null }), report, options)).toBe(baseline);
  });

  it("does not certify two identical malformed lists", async () => {
    for (const data of [
      null, [], [null], [older, recent], [recent, recent],
      ...[{ year: 1999 }, { year: 2101 }, { year: 2026.1 }, { year: "2026" },
        { episode_count: 2 }, { episode_count: 3.5 }, { episode_count: "7" },
        { latest_published_at: null }, { latest_published_at: "invalid" }].map(patch => [{ ...recent, ...patch }]),
    ]) {
      const invalid = { data, error: null };
      const run = async () => invalid;
      expect(await selectArchiveYears(run(), run, report, options)).toBe(invalid);
    }
  });

  it("preserves upstream errors and ignores candidate exceptions or errors", async () => {
    const error = new Error("rpc");
    const failed = { data: rows, error };
    expect(await selectArchiveYears(Promise.resolve(failed), candidate, report, options)).toBe(failed);
    await expect(selectArchiveYears(Promise.reject(error), candidate, report, options)).rejects.toBe(error);
    for (const run of [() => { throw error; }, async () => { throw error; }, async () => failed]) {
      expect(await selectArchiveYears(live(), run, report, options)).toBe(baseline);
    }
  });

  it("ignores a match after expiry", async () => {
    const result = selectArchiveYears(delayed(12), candidate, report, { ...options, untilMs: start + 10 });
    await vi.advanceTimersByTimeAsync(12);
    expect(await result).toBe(baseline);
  });

  it("caps added wait at 35ms even if the second request ignores cancellation", async () => {
    const run = vi.fn((_signal: AbortSignal) => delayed(1000));
    const done = vi.fn();
    void selectArchiveYears(delayed(20), run, report, options).then(done);
    await vi.advanceTimersByTimeAsync(55);
    expect(run.mock.calls[0][0].aborted).toBe(true);
    expect(done.mock.calls[0][0]).toBe(baseline);
  });

  it("cancels the candidate by 400ms and still awaits the slow original", async () => {
    const run = vi.fn((_signal: AbortSignal) => delayed(1000));
    const done = vi.fn();
    void selectArchiveYears(delayed(500), run, report, options).then(done);
    await vi.advanceTimersByTimeAsync(400);
    expect(run.mock.calls[0][0].aborted).toBe(true);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(done.mock.calls[0][0]).toBe(baseline);
  });
});
