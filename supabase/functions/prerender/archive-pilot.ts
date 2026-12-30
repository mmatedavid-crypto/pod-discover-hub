// Only compare year summaries. Keep the normal anonymous request independent.
type Reply = { data: unknown; error: unknown };
type Sample = { untilMs: number; rate: number; threshold: number };
type Year = { year: number; episode_count: number; latest_published_at: string };

function usable(value: unknown): value is Year[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 101 &&
    value.every((row, i) => row && Number.isInteger(row.year) &&
      row.year >= 2000 && row.year <= 2100 && (i === 0 || value[i - 1].year > row.year) &&
      Number.isSafeInteger(row.episode_count) && row.episode_count >= 3 &&
      typeof row.latest_published_at === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.latest_published_at) &&
      new Date(row.latest_published_at).getUTCFullYear() === row.year);
}

export async function selectArchiveYears(
  original: PromiseLike<Reply>,
  candidate: (signal: AbortSignal) => PromiseLike<Reply>,
  report: (outcome: string) => void,
  options: Sample,
): Promise<Reply> {
  const { threshold, rate, untilMs } = options;
  if (threshold !== 3 || !Number.isSafeInteger(untilMs) || Date.now() >= untilMs ||
      !Number.isFinite(rate) || rate <= 0 || rate > 0.05 || Math.random() >= rate) return original;

  const live = Promise.resolve(original);
  const controller = new AbortController();
  const started = Date.now();
  const record = (outcome: string) => {
    try { report(outcome); } catch { /* Reporting cannot prevent a render. */ }
  };
  let grace: ReturnType<typeof setTimeout> | undefined;
  const abort = () => controller.abort();
  const deadline = setTimeout(abort, 400);
  const stopped = new Promise<null>((resolve) =>
    controller.signal.addEventListener("abort", () => resolve(null), { once: true }));
  const pending = Promise.resolve().then(() => candidate(controller.signal)).catch(() => null);
  const bounded = Promise.race([pending, stopped]);
  try {
    const baseline = await live;
    if (baseline?.error || !usable(baseline?.data)) {
      record("original-unavailable");
      return baseline;
    }
    const originalDone = Date.now();
    grace = setTimeout(abort, 35);
    const reply = await bounded;
    const now = Date.now();
    if (controller.signal.aborted || now >= untilMs || now - started >= 400 || now - originalDone >= 35 ||
        !reply || reply.error || !usable(reply.data)) {
      record("unavailable");
      return baseline;
    }
    const rows = reply.data;
    const originalRows = baseline.data;
    if (rows.length !== originalRows.length || rows.some((row, i) =>
      row.year !== originalRows[i].year || row.episode_count !== originalRows[i].episode_count ||
      row.latest_published_at !== originalRows[i].latest_published_at)) {
      record("mismatch");
      return baseline;
    }
    record("matched");
    return { data: rows.map(({ year, episode_count, latest_published_at }) =>
      ({ year, episode_count, latest_published_at })), error: null };
  } finally {
    clearTimeout(deadline);
    if (grace !== undefined) clearTimeout(grace);
    abort();
  }
}
