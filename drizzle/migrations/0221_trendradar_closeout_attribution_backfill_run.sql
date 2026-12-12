-- One-off run of the strict, idempotent repair (see 0220): fills only the empty inventory attribution of provably identical,
-- currently confirmed "already_same" values and writes one audit row per value. A second run changes nothing.
SELECT public.trendradar_backfill_same_attribution_v1();