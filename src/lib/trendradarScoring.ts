// TrendRadar relative-spike scoring — mirror of public.trendradar_ranking_v1.
// Only meaningful (and only served) once the Google derived-metrics approval flag is on.
export const SPIKE_PRIOR = 500; // Bayesian pseudo-views added to both sides
export const MIN_COMPARATORS = 8;
export const MAX_COMPARATORS = 12;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type SpikeInput = { views: number; comparatorViews: number[]; minViews?: number; minExtra?: number };
export type SpikeResult =
  | { status: "insufficient_comparators"; comparators: number }
  | { status: "below_volume"; baseline: number; comparators: number }
  | { status: "ok"; baseline: number; comparators: number; ratio: number | null; extra: number; spike: number };

export function scoreSpike({ views, comparatorViews, minViews = 200, minExtra = 300 }: SpikeInput): SpikeResult {
  const comps = comparatorViews.slice(0, MAX_COMPARATORS);
  if (comps.length < MIN_COMPARATORS) return { status: "insufficient_comparators", comparators: comps.length };
  const baseline = median(comps)!;
  const extra = views - baseline;
  if (views < minViews || extra < minExtra) return { status: "below_volume", baseline, comparators: comps.length };
  return {
    status: "ok", baseline, comparators: comps.length, extra,
    ratio: baseline > 0 ? views / baseline : null,
    spike: (views + SPIKE_PRIOR) / (baseline + SPIKE_PRIOR),
  };
}
