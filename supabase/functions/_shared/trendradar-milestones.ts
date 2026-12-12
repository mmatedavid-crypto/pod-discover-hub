// TrendRadar milestone ledger — mirror of the database rules (the database enforces them;
// see drizzle/migrations/0200_trendradar_milestone_ledger.sql). A raw view count belongs to a
// checkpoint only when it was really observed between the checkpoint and 60 minutes after it.
export const MILESTONE_GRACE_MAX_MINUTES = 60;
export const MILESTONE_DEFAULT_ACTIVE_HOURS = [24, 72, 168, 720];
export const MILESTONE_DEFAULT_DISPLAY_HOURS = [24, 72, 168, 720, 1440, 2160, 2880];

export type ClaimedMilestone = { id: number; youtube_video_id: string; milestone_hours: number; due_at: string; attempts: number; pub?: string };
export type MilestoneResultRow = { id: number; v: string; r: "ok" | "missing" | "invalid"; n?: number; o: string; pub?: string };

/** Exact checkpoint time: hours after the real YouTube publication time (no calendar-day rounding). */
export function milestoneDueAt(publishedAt: string | Date, hours: number): Date {
  return new Date(new Date(publishedAt).getTime() + hours * 3_600_000);
}

/** Where an observation time falls relative to [due, due + grace] (both ends inclusive). */
export function milestoneWindowState(publishedAt: string | Date, hours: number, observedAt: Date, graceMinutes = MILESTONE_GRACE_MAX_MINUTES): "before" | "in" | "after" {
  const due = milestoneDueAt(publishedAt, hours).getTime();
  const grace = Math.min(Math.max(graceMinutes, 1), MILESTONE_GRACE_MAX_MINUTES) * 60_000;
  const t = observedAt.getTime();
  return t < due ? "before" : t > due + grace ? "after" : "in";
}

/** Checkpoint list from settings: positive whole hours, de-duplicated, sorted; bad input → defaults. */
export function normalizeMilestoneHours(v: unknown, fallback: number[]): number[] {
  if (!Array.isArray(v)) return [...fallback];
  const out = new Set<number>();
  for (const x of v) {
    const n = typeof x === "number" ? x : typeof x === "string" && /^\d{1,4}$/.test(x) ? Number(x) : NaN;
    if (Number.isInteger(n) && n >= 1 && n <= 8760) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** One outcome row per claimed checkpoint of one API call; a count only when the API returned a valid one. */
export function buildMilestoneResults(
  claimed: ClaimedMilestone[],
  res: { views: Map<string, number>; missing: string[]; invalid: string[] },
  observedAt: Date,
): MilestoneResultRow[] {
  const o = observedAt.toISOString();
  const invalid = new Set(res.invalid);
  const seen = new Set<number>();
  const out: MilestoneResultRow[] = [];
  for (const c of claimed) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const n = res.views.get(c.youtube_video_id);
    const pub = c.pub ? { pub: c.pub } : {}; // the clock the row was claimed on: the database refuses the result if it moved
    if (n !== undefined) out.push({ id: c.id, v: c.youtube_video_id, r: "ok", n, o, ...pub });
    else out.push({ id: c.id, v: c.youtube_video_id, r: invalid.has(c.youtube_video_id) ? "invalid" : "missing", o, ...pub });
  }
  return out;
}

/** Distinct video IDs of both ledgers' due checkpoints, the earliest deadline first (stable for equal deadlines). */
export function orderVideosByDeadline(...lists: ClaimedMilestone[][]): string[] {
  const first = new Map<string, number>();
  for (const list of lists) for (const c of list) {
    const t = Date.parse(c.due_at);
    const cur = first.get(c.youtube_video_id);
    if (cur === undefined || t < cur) first.set(c.youtube_video_id, t);
  }
  return [...first.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((e) => e[0]);
}

/** One combined per-run video cap for both ledgers (not one allowance per ledger). */
export function boundedVideosByDeadline(limit: number, ...lists: ClaimedMilestone[][]): string[] {
  return orderVideosByDeadline(...lists).slice(0, Math.max(0, Math.floor(limit)));
}
