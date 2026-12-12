-- Deployment marker: the managed migrator runs pending journal entries only together
-- with a new entry. This comment-only entry applied the reviewed migration 0227.
COMMENT ON INDEX public.eyl_trendradar_confirmed_published_v2 IS
 'Near-due Radar enrollment: status-only partial predicate remains usable with NOT NULL video IDs.';