# Read-only Google page snapshot — top 100 by impressions

Why: query+page rows omit anonymized/undisclosed query data; summing
gsc_query_daily is not a page-level ranking. The prior 28-day comparison
(Nov 28–Dec 25) measured 4,090 site clicks but only 882 disclosed detail
clicks. Request page aggregation directly to identify the landing pages
and their actual reported CTR and average position. Join disclosed query
terms separately for intent; do not infer missing query-level coverage.

The existing authenticated gsc-weekly-insights edge function has a narrow
new action. Example request body for the verified window:

    {"action":"page_snapshot","start_date":"2026-11-28","end_date":"2026-12-25"}

Use existing admin/service/scheduler authorization only; never export
the connector credentials. Dates are explicit YYYY-MM-DD Google Pacific
calendar days, inclusive, at most 31. Every date must be marked final
in the existing gsc_site_daily table, read-only. Missing/partial/duplicate
dates fail before GSC requests. No sync, restatement, data writes,
AI generation, email or cache. All action responses are no-store.

The existing Google Search Console gateway is called for the fixed
sc-domain:podiverzum.hu property, dimension page only, web and final,
aggregation auto (page grouping). The official [Search Analytics query
documentation](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
explains that response order is descending click count with arbitrary ties
and that provider limits prevent a guarantee of all underlying rows.
Therefore request 25,000 rows per page, offsets 0/25000/50000/75000,
stop on a short or empty page, and only then sort **all exposed page rows**
by impressions descending, exact URL ascending for ties. Never normalize
Google's raw page key into a different URL. Duplicate, malformed rows,
unexpected aggregation/incomplete metadata or a full fourth page fail
closed with top100=null. The cap response is HTTP 422 with capped=true,
not a partial rank list. No raw upstream error or credentials in failures.

Output: fixed property/date window, page pagination (pages fetched, rows
exposed/exhausted/cap), top100 by impressions with rank_by_impressions,
URL, clicks, impressions, CTR fraction and average position. Includes
top100 and all-returned **page** aggregates, CTR weighted by counts,
position weighted by impressions, and top100 shares by page rows,
clicks and impressions of those returned. Those shares are NOT overall
property coverage; property-level impressions and average position may
differ due to aggregation. Even exhausted pagination does not prove that
Google exposed all underlying page rows. This distinction is explicit.

## Testing and rollout

- node --experimental-strip-types --test scripts/test-gsc-page-snapshot.mjs
  runs six tests, including 25,000 click-ranked rows followed by the
  highest-impression zero-click pages, 100,000 cap, duplicate across pages,
  malformed count/URL/aggregation, exact final dates, empty/short paging,
  impression-weighted positions and no-store/early authenticated route.
  Pure helper typecheck passed. No live API queries were made by this PR.
- Release only after the current managed Lovable release finishes.
  Existing sync and weekly cron behavior remains unchanged. No migration.
- Invoke the exact sample through the existing authenticated function.
  Verify 28 final dates, page-only request, response count/metrics and no
  side effects in gsc_site_daily, gsc_query_daily, gsc_weekly_insights,
  AI usage or email queue. Save returned top100 privately with the date
  window, and join canonical URLs to disclosed existing query details
  for intent work; never imply all query coverage.
- On subsequent tracking, use another verified final 28-day window,
  compare same URLs' impressions/CTR/position/clicks, and note major
  query-mix or search-demand changes. No new snapshots are scheduled by
  this change. If cap or duplicate occurs, do not claim a definitive
  top100 from partial responses; inspect provider limitations before
  designing another bounded query strategy.
