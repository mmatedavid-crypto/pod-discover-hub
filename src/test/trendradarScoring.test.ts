import { describe, it, expect } from "vitest";
import { scoreSpike } from "@/lib/trendradarScoring";

const rep = (n: number, v: number) => Array.from({ length: n }, () => v);

describe("TrendRadar spike scoring", () => {
  it("ranks a small show's 5x jump above a big show's modest gain despite fewer views", () => {
    const small = scoreSpike({ views: 5000, comparatorViews: rep(10, 1000) });
    const big = scoreSpike({ views: 120000, comparatorViews: rep(10, 100000) });
    expect(small.status).toBe("ok");
    expect(big.status).toBe("ok");
    if (small.status === "ok" && big.status === "ok") expect(small.spike).toBeGreaterThan(big.spike);
  });
  it("damps low-volume noise: 40 vs 10 views is not a significant spike", () => {
    expect(scoreSpike({ views: 40, comparatorViews: rep(10, 10) }).status).toBe("below_volume");
    const r = scoreSpike({ views: 40, comparatorViews: rep(10, 10), minViews: 0, minExtra: 0 });
    if (r.status === "ok") expect(r.spike).toBeLessThan(1.1);
  });
  it("refuses to score with fewer than 8 comparators", () => {
    expect(scoreSpike({ views: 9000, comparatorViews: rep(7, 100) })).toEqual({ status: "insufficient_comparators", comparators: 7 });
  });
  it("uses the median of comparators, so one viral past episode does not set the baseline", () => {
    const r = scoreSpike({ views: 3000, comparatorViews: [...rep(9, 500), 90000] });
    expect(r.status === "ok" && r.baseline).toBe(500);
  });
});
