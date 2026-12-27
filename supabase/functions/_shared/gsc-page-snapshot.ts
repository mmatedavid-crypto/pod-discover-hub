// Fixed-property, read-only Search Console page snapshot. Pure validation,
// pagination and ranking; no credentials, database mutation, AI or email.
export const GSC_SNAPSHOT_PROPERTY = "sc-domain:podiverzum.hu";
export const GSC_SNAPSHOT_ROW_LIMIT = 25000;
export const GSC_SNAPSHOT_MAX_PAGES = 4;
const DAY_MS = 86400000;

export type PageSnapshotWindow = { start: string; end: string; days: number; calendar: "America/Los_Angeles" };
type GscPageRequest = {
  startDate: string; endDate: string; dimensions: ["page"];
  type: "web"; dataState: "final"; aggregationType: "auto"; rowLimit: number; startRow: number;
};
type GscPageResponse = { rows?: unknown; responseAggregationType?: unknown; firstIncompleteDate?: unknown };
type GscPageQuery = (request: GscPageRequest) => Promise<GscPageResponse>;
type PageMetric = { url: string; clicks: number; impressions: number; ctr: number; position: number };
type Aggregate = { clicks: number; impressions: number; ctr: number | null; position: number | null };

export class PageSnapshotError extends Error {
  code: string;
  pagesFetched: number;
  rowsSeen: number;
  constructor(code: string, pagesFetched = 0, rowsSeen = 0) {
    // No upstream response text, URLs, credentials or user query strings.
    super(code); this.name = "PageSnapshotError"; this.code = code;
    this.pagesFetched = pagesFetched; this.rowsSeen = rowsSeen;
  }
}
function dayStamp(s: unknown): number | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const n = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s ? n : null;
}
export function parsePageSnapshotWindow(start: unknown, end: unknown): PageSnapshotWindow {
  const a = dayStamp(start), b = dayStamp(end);
  if (a === null || b === null || b < a || (b-a)/DAY_MS+1 > 31) throw new PageSnapshotError("invalid_date_window");
  return { start: start as string, end: end as string, days: (b-a)/DAY_MS+1, calendar: "America/Los_Angeles" };
}

/** Verify every explicit calendar day from the existing site daily table.
 * Date rows are read only; missing/partial/duplicate/unexpected rows fail.
 * Google can omit zero-activity days, so never infer finality from absence.
 */
export function assertFinalPageSnapshotWindow(window: PageSnapshotWindow, data: unknown): void {
  if (!Array.isArray(data) || data.length !== window.days) throw new PageSnapshotError("window_not_fully_final");
  const expected = new Set(Array.from({ length: window.days }, (_, i) =>
    new Date(dayStamp(window.start)! + i * DAY_MS).toISOString().slice(0, 10)));
  for (const row of data) {
    if (!row || row.data_state !== "final" || typeof row.date !== "string" || !expected.delete(row.date))
      throw new PageSnapshotError("window_not_fully_final");
  }
  if (expected.size) throw new PageSnapshotError("window_not_fully_final");
}

function pageMetric(r: any): PageMetric | null {
  if (!r || !Array.isArray(r.keys) || r.keys.length !== 1 || typeof r.keys[0] !== "string") return null;
  const url = r.keys[0];
  if (!url || url.length > 8192 || /[\s\u0000-\u001f\u007f]/u.test(url)) return null;
  try {
    const u = new URL(url);
    if (!["http:","https:"].includes(u.protocol) || u.username || u.password ||
        !(u.hostname === "podiverzum.hu" || u.hostname.endsWith(".podiverzum.hu"))) return null;
  } catch { return null; }
  const { clicks, impressions, ctr, position } = r;
  if (!Number.isSafeInteger(clicks) || !Number.isSafeInteger(impressions) || clicks < 0 ||
      impressions < 0 || clicks > impressions ||
      typeof ctr !== "number" || !Number.isFinite(ctr) || ctr < 0 || ctr > 1 ||
      typeof position !== "number" || !Number.isFinite(position) || position < 0 ||
      (impressions > 0 && position < 1)) return null;
  const actualCtr = impressions ? clicks / impressions : 0;
  if (Math.abs(ctr - actualCtr) > 0.0001) return null;
  // Preserve exactly the Google page dimension key. Do not normalize/merge URLs.
  return { url, clicks, impressions, ctr: actualCtr, position };
}

function aggregate(rows: readonly PageMetric[]): Aggregate {
  let clicks=0, impressions=0, weightedPosition=0;
  for (const r of rows) {
    clicks += r.clicks; impressions += r.impressions; weightedPosition += r.position*r.impressions;
  }
  if (!Number.isSafeInteger(clicks) || !Number.isSafeInteger(impressions) || !Number.isFinite(weightedPosition))
    throw new PageSnapshotError("invalid_aggregate");
  return { clicks, impressions, ctr: impressions ? clicks/impressions : null,
    position: impressions ? weightedPosition/impressions : null };
}
const ratio = (a:number,b:number) => b ? a/b : null;

/** Google sorts by clicks, not impressions. Fetch all exposed pages first.
 * Short/empty response exhausts exposed rows, NOT all underlying property data.
 * A full fourth page is unresolved: fail closed with no misleading ranking.
 */
export async function collectPageSnapshot(window: PageSnapshotWindow, query: GscPageQuery) {
  // Validate again at the actual transport boundary; no hidden/default dates.
  const verified = parsePageSnapshotWindow(window.start, window.end);
  const pages = new Map<string, PageMetric>();
  const aggregationTypes = new Set<string>();
  let fetched = 0, exhausted = false;
  for (let n=0; n<GSC_SNAPSHOT_MAX_PAGES; n++) {
    let resp: GscPageResponse;
    try {
      resp = await query({
        startDate: verified.start, endDate: verified.end, dimensions: ["page"],
        type: "web", dataState: "final", aggregationType: "auto",
        rowLimit: GSC_SNAPSHOT_ROW_LIMIT, startRow: n*GSC_SNAPSHOT_ROW_LIMIT,
      });
    } catch { throw new PageSnapshotError("gsc_page_query_failed",fetched,pages.size); }
    fetched++;
    if (!resp || typeof resp !== "object" || !Array.isArray(resp.rows) ||
        resp.rows.length > GSC_SNAPSHOT_ROW_LIMIT)
      throw new PageSnapshotError("malformed_page_response",fetched,pages.size);
    if (resp.responseAggregationType !== undefined) {
      if (resp.responseAggregationType !== "byPage" && resp.responseAggregationType !== "auto")
        throw new PageSnapshotError("unexpected_page_aggregation",fetched,pages.size);
      aggregationTypes.add(resp.responseAggregationType);
    }
    if (resp.firstIncompleteDate !== undefined && resp.firstIncompleteDate !== null) {
      if (dayStamp(resp.firstIncompleteDate) === null || (resp.firstIncompleteDate as string) <= verified.end)
        throw new PageSnapshotError("unexpected_incomplete_data",fetched,pages.size);
    }
    for (const row of resp.rows) {
      const r=pageMetric(row);
      if (!r) throw new PageSnapshotError("malformed_page_row",fetched,pages.size);
      if (pages.has(r.url)) throw new PageSnapshotError("duplicate_page_key",fetched,pages.size);
      pages.set(r.url,r);
    }
    if (resp.rows.length < GSC_SNAPSHOT_ROW_LIMIT) { exhausted=true; break; }
  }
  if (!exhausted) throw new PageSnapshotError("page_pagination_cap",fetched,pages.size);
  if (!pages.size) throw new PageSnapshotError("no_page_rows",fetched,0);

  const all=[...pages.values()].sort((a,b)=>b.impressions-a.impressions || (a.url<b.url?-1:a.url>b.url?1:0));
  const top=all.slice(0,100);
  const returnedTotals=aggregate(all), topTotals=aggregate(top);
  return {
    ok:true, action:"page_snapshot", site_url:GSC_SNAPSHOT_PROPERTY, window:verified,
    dimensions:["page"], type:"web", data_state:"final",
    aggregation:"page", response_aggregation_types:[...aggregationTypes],
    rank_basis:"impressions_among_api_returned_page_rows",
    pagination:{ pages_fetched:fetched, row_limit:GSC_SNAPSHOT_ROW_LIMIT, max_pages:GSC_SNAPSHOT_MAX_PAGES,
      returned_rows:all.length, exhausted:true, capped:false },
    // GSC exposes top rows subject to internal limitations. Even a short page
    // does not establish exhaustive coverage of the actual search property.
    google_api_guarantees_all_underlying_rows:false,
    property_totals_included:false,
    returned_page_totals:returnedTotals,
    top100_page_totals:topTotals,
    top100_coverage_of_returned_pages:{
      page_rows:ratio(top.length,all.length),
      clicks:ratio(topTotals.clicks,returnedTotals.clicks),
      impressions:ratio(topTotals.impressions,returnedTotals.impressions),
    },
    top100:top.map((r,i)=>({...r,rank_by_impressions:i+1})),
  };
}

export function pageSnapshotFailure(e: unknown, window?: PageSnapshotWindow) {
  const known=e instanceof PageSnapshotError ? e : new PageSnapshotError("gsc_page_snapshot_failed");
  return {
    ok:false, action:"page_snapshot", site_url:GSC_SNAPSHOT_PROPERTY,
    ...(window ? {window}:{}), error:known.code,
    pagination:{ pages_fetched:known.pagesFetched, returned_rows_seen:known.rowsSeen,
      row_limit:GSC_SNAPSHOT_ROW_LIMIT, max_pages:GSC_SNAPSHOT_MAX_PAGES,
      exhausted:false, capped:known.code==="page_pagination_cap" },
    google_api_guarantees_all_underlying_rows:false,
    property_totals_included:false,
    top100:null,
  };
}
