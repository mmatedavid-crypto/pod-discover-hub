import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parsePageSnapshotWindow,assertFinalPageSnapshotWindow,collectPageSnapshot,
  pageSnapshotFailure,PageSnapshotError,GSC_SNAPSHOT_ROW_LIMIT,GSC_SNAPSHOT_MAX_PAGES,
} from "../supabase/functions/_shared/gsc-page-snapshot.ts";
const window=parsePageSnapshotWindow("2026-11-28","2026-12-25");
const days=Array.from({length:28},(_,i)=>({date:new Date(Date.parse(window.start+"T00:00:00Z")+i*86400000).toISOString().slice(0,10),data_state:"final"}));
const row=(url,clicks=1,impressions=3,position=10)=>({keys:[url],clicks,impressions,ctr:impressions?clicks/impressions:0,position});
const full=(n)=>Array.from({length:GSC_SNAPSHOT_ROW_LIMIT},(_,i)=>row("https://podiverzum.hu/page/"+(n*GSC_SNAPSHOT_ROW_LIMIT+i)));
const failure=async(fn,code)=>{
 let caught;
 try{await fn();}catch(e){caught=e;}
 assert(caught instanceof PageSnapshotError);
 assert.equal(caught.code,code);
 const result=pageSnapshotFailure(caught,window);
 assert.equal(result.ok,false);assert.equal(result.top100,null);
 return result;
};
test("explicit valid PT calendar dates only, inclusive <=31, all dates must be final",()=>{
 assert.equal(window.days,28);assert.equal(window.calendar,"America/Los_Angeles");
 assert.equal(parsePageSnapshotWindow("2024-02-01","2024-02-29").days,29);
 assert.equal(parsePageSnapshotWindow("2026-12-01","2026-12-31").days,31);
 for(const args of [[undefined,"2026-12-25"],["2026-11-28",undefined],["2026-02-30","2026-03-01"],["2026-12-01T00:00Z","2026-12-25"],["2026-12-26","2026-12-25"],["2026-12-01","2027-01-01"],["2026-1-01","2026-01-02"]])
  assert.throws(()=>parsePageSnapshotWindow(...args),/invalid_date_window/);
 assert.doesNotThrow(()=>assertFinalPageSnapshotWindow(window,days));
 assert.doesNotThrow(()=>assertFinalPageSnapshotWindow(window,[...days].reverse()));
 for(const wrong of [days.slice(1),[...days.slice(0,27),days[0]],days.map((r,i)=>i===1?{...r,data_state:"partial"}:r),days.map((r,i)=>i===1?{...r,date:"2026-12-26"}:r),null])
  assert.throws(()=>assertFinalPageSnapshotWindow(window,wrong),/window_not_fully_final/);
});
test("fetch all returned pages BEFORE sorting impressions, deterministic URL tie, weighted metrics and coverage",async()=>{
 const requests=[];
 const out=await collectPageSnapshot(window,async req=>{
  requests.push(req);
  return req.startRow===0?{rows:full(0),responseAggregationType:"byPage"}:{
    rows:[row("https://podiverzum.hu/z",0,10000,2),row("https://podiverzum.hu/a",0,10000,3)],
    responseAggregationType:"byPage",
  };
 });
 assert.equal(requests.length,2);
 for(const [i,req] of requests.entries())assert.deepEqual(req,{startDate:window.start,endDate:window.end,dimensions:["page"],type:"web",dataState:"final",aggregationType:"auto",rowLimit:25000,startRow:i*25000});
 assert.equal(out.top100.length,100);
 assert.equal(out.top100[0].url,"https://podiverzum.hu/a");
 assert.equal(out.top100[1].url,"https://podiverzum.hu/z");
 assert.equal(out.top100[0].clicks,0);
 assert.equal(out.top100[0].rank_by_impressions,1);
 assert.equal(out.top100[1].rank_by_impressions,2);
 assert.equal(out.pagination.returned_rows,25002);
 assert.equal(out.returned_page_totals.clicks,25000);
 assert.equal(out.returned_page_totals.impressions,95000);
 assert.equal(out.returned_page_totals.ctr,25000/95000);
 assert.equal(out.returned_page_totals.position,(75000*10+10000*2+10000*3)/95000);
 assert.equal(out.top100_page_totals.impressions,20000+98*3);
 assert.equal(out.top100_coverage_of_returned_pages.impressions,(20000+98*3)/95000);
 assert.equal(out.google_api_guarantees_all_underlying_rows,false);
 assert.equal(out.property_totals_included,false);
 assert.equal(out.pagination.exhausted,true);
 assert.equal(out.pagination.capped,false);
});
test("empty/short page exhaustion; raw canonical keys, 0 CTR, no property completeness claim",async()=>{
 const q=[];
 const out=await collectPageSnapshot(window,async req=>{q.push(req);return{rows:req.startRow===0?full(0):[]};});
 assert.equal(q.length,2);assert.equal(out.pagination.exhausted,true);
 const urls=["https://podiverzum.hu/article","http://www.podiverzum.hu/article","https://podiverzum.hu/article?x=1"];
 const mixed=await collectPageSnapshot(window,async()=>({rows:urls.map(u=>row(u,0,1,7))}));
 assert.equal(mixed.pagination.returned_rows,3);assert.equal(mixed.returned_page_totals.ctr,0);
 assert.equal(mixed.top100_coverage_of_returned_pages.clicks,null);
 assert.deepEqual(new Set(mixed.top100.map(x=>x.url)),new Set(urls));
 await failure(()=>collectPageSnapshot(window,async()=>({rows:[]})),"no_page_rows");
});
test("duplicate keys across pages, malformed row/response and unexpected aggregation fail closed",async()=>{
 await failure(()=>collectPageSnapshot(window,async req=>({rows:req.startRow===0?full(0):[row("https://podiverzum.hu/page/1")]})),"duplicate_page_key");
 const valid=row("https://podiverzum.hu/p");
 for(const bad of [{...valid,keys:["one","two"]},{...valid,keys:["https://other.invalid/a"]},
  {...valid,keys:["https://user:pw@podiverzum.hu/a"]},{...valid,keys:["not-url"]},{...valid,clicks:-1},
  {...valid,impressions:0},{...valid,ctr:0.99},{...valid,position:0},{...valid,position:NaN},{...valid,clicks:1.5}])
  await failure(()=>collectPageSnapshot(window,async()=>({rows:[bad]})),"malformed_page_row");
 await failure(()=>collectPageSnapshot(window,async()=>({rows:null})),"malformed_page_response");
 await failure(()=>collectPageSnapshot(window,async()=>({rows:[valid],responseAggregationType:"byProperty"})),"unexpected_page_aggregation");
 await failure(()=>collectPageSnapshot(window,async()=>({rows:[valid],firstIncompleteDate:"2026-12-24"})),"unexpected_incomplete_data");
 const err=await failure(()=>collectPageSnapshot(window,async()=>{throw Error("private-upstream-credential");}),"gsc_page_query_failed");
 assert(!JSON.stringify(err).includes("private-upstream-credential"));
});
test("full fourth page reaches hard cap; no partial top100 claim",async()=>{
 const offsets=[];
 const r=await failure(()=>collectPageSnapshot(window,async req=>{offsets.push(req.startRow);return{rows:full(req.startRow/GSC_SNAPSHOT_ROW_LIMIT)};}),"page_pagination_cap");
 assert.deepEqual(offsets,[0,25000,50000,75000]);
 assert.equal(r.pagination.pages_fetched,GSC_SNAPSHOT_MAX_PAGES);
 assert.equal(r.pagination.returned_rows_seen,100000);
 assert.equal(r.pagination.capped,true);assert.equal(r.pagination.exhausted,false);
 assert.equal(r.google_api_guarantees_all_underlying_rows,false);
});
test("edge action authenticated, early read-only and no-store; existing cron lanes remain",()=>{
 const edge=readFileSync(new URL("../supabase/functions/gsc-weekly-insights/index.ts",import.meta.url),"utf8");
 const action=edge.indexOf('if (action === "page_snapshot")');
 const cron=edge.indexOf('const site = await syncSiteTotals(admin);');
 assert(action>0&&cron>action);
 assert(edge.indexOf('denyUntrustedCaller(req, "gsc-weekly-insights")')<action);
 const branch=edge.slice(action,cron);
 assert.match(branch,/Cache-Control": "no-store"/);
 assert.match(branch,/parsePageSnapshotWindow\(body.start_date, body.end_date\)/);
 assert.match(branch,/reader.from\("gsc_site_daily"\)[\s\S]*?\.select\("date,data_state"\)/);
 assert.match(branch,/assertFinalPageSnapshotWindow\(window, finalDays\)/);
 assert.match(branch,/return noStore\(await collectPageSnapshot\(window, request => gscQuery\(request, true\)\)\)/);
 assert.doesNotMatch(branch,/\.(upsert|update|insert|delete)\(|callLovableAI\(|syncSiteTotals\(|restateWeeklyTotals\(|backfillDetail\(|email/);
 assert.match(edge,/const restated = await restateWeeklyTotals\(admin\)/);
 assert.match(edge,/const detail = await backfillDetail\(admin, maxDays, detailSince, detailUntil\)/);
 assert.match(edge,/if \(action === "sync"\)/);
});
