import { describe, expect, it } from "vitest";
import { budapestDay, dailyEditionLabel, isPublicationDay, shiftPublicationDay } from "../lib/trendradarDaily";

describe("Budapest publication-day editions", () => {
  it("uses Budapest's date across the UTC midnight boundary", () => {
    expect(budapestDay(new Date("2026-12-12T23:15:00Z"))).toBe("2026-12-13");
    expect(budapestDay(new Date("2026-06-12T22:15:00Z"))).toBe("2026-06-13");
  });
  it("shifts calendar dates without DST drift", () => {
    expect(shiftPublicationDay("2026-03-30", -1)).toBe("2026-03-29");
    expect(shiftPublicationDay("2026-10-26", -1)).toBe("2026-10-25");
    expect(shiftPublicationDay("2027-01-01", -1)).toBe("2026-12-31");
  });
  it("rejects malformed or nonexistent publication days", () => {
    expect(isPublicationDay("2026-02-29")).toBe(false);
    expect(isPublicationDay("2026-13-01")).toBe(false);
    expect(isPublicationDay("2026-1-2")).toBe(false);
    expect(isPublicationDay("2028-02-29")).toBe(true);
  });
  it("never labels a closed measurement window as complete when measurements are missing", () => {
    expect(dailyEditionLabel({ measurement_window_closed: false, missed_count: 0 })).toBe("Előzetes lista");
    expect(dailyEditionLabel({ measurement_window_closed: true, missed_count: 3 })).toContain("hiányzó");
    expect(dailyEditionLabel({ measurement_window_closed: true, missed_count: 0 })).toBe("Mérési ablak lezárult");
  });
});
