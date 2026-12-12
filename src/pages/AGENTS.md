# Page-specific rules

- TrendRadar's owner-authorized experimental ranking uses `trendradar_can_rank_v1` in both the page and ranking SQL: signed-in admins may test without Google approval, other callers remain approval-gated. This overrides the older root approval-only rule for private admin testing; an unlisted URL alone is not private.