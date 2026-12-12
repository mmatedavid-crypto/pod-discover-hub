-- Deployment marker: applying this entry made the migrator run the already
-- committed, pending 0223, 0224 and 0225 in journal order. No schema change here.
COMMENT ON TABLE public.trendradar_run_slots IS 'TrendRadar expected schedule slots (0223). Private: service_role only.';