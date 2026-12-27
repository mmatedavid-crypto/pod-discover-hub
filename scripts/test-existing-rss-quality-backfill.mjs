import assert from "node:assert/strict";
// Shared Deno modules read optional runtime configuration on import. No real key or network is used by this offline test.
globalThis.Deno ??= {env:{get:()=>undefined}};
const {runExistingRssQualityBackfill}=await import("../supabase/functions/_shared/existing-rss-quality-backfill.ts");
const uuid=i=>`00000000-0000-4000-8000-${String(i).padStart(12,"0")}`;
const run=uuid(1),batch=uuid(2),lease=uuid(3),ids=[uuid(4),uuid(5)];
const claim=(mode="apply")=>({status:"claimed",batch_id:batch,ids,mode});
const good=async row=>({episode_id:row.episode_id,gate:"reproduced_valid_source",item:{episode_id:row.episode_id}});
function fake(opts={}){
 const calls=[];let claims=0;
 const rpc=async(name,args)=>{
  calls.push([name,args]);
  if(name==="claim_existing_rss_backfill_batch_v1")return claims++<(opts.count??1)?(opts.claim??claim(opts.mode)):{status:"complete"};
  if(name==="existing_rss_quality_inputs_v1")return opts.inputs??ids.map(episode_id=>({episode_id}));
  if(name==="apply_existing_rss_backfill_batch_v1"){if(opts.failApply)throw Error("uncertain");return {applied:2};}
  if(name==="finish_existing_rss_backfill_batch_v1")return opts.finish??{status:"done",processed:2,applied:opts.mode==="dry_run"?0:2,approved_dry_run:opts.mode==="dry_run"?2:0,skipped:0};
  throw Error("unexpected rpc");
 };
 return {rpc,calls};
}
const opts={token:()=>lease,plan:good,maxBatches:8,now:()=>0};
let f=fake({count:20});let result=await runExistingRssQualityBackfill(run,f.rpc,opts);assert.equal(result.batches,8);assert.equal(result.processed,16);assert.equal(result.applied,16);
assert.deepEqual(f.calls.slice(0,4).map(x=>x[0]),["claim_existing_rss_backfill_batch_v1","existing_rss_quality_inputs_v1","apply_existing_rss_backfill_batch_v1","finish_existing_rss_backfill_batch_v1"]);
assert.deepEqual(f.calls[2][1]._items.map(x=>x.episode_id),ids);
f=fake({mode:"dry_run"});result=await runExistingRssQualityBackfill(run,f.rpc,opts);assert.equal(result.approved_dry_run,2);assert.ok(!f.calls.some(x=>x[0].startsWith("apply_")));
f=fake({count:8,finish:{status:"paused",processed:2,applied:1,approved_dry_run:0,skipped:1,apply_conflict:1}});result=await runExistingRssQualityBackfill(run,f.rpc,opts);assert.equal(result.batches,1);assert.equal(result.status,"paused");assert.equal(result.applied,1);
f=fake({failApply:true});await assert.rejects(runExistingRssQualityBackfill(run,f.rpc,opts),/uncertain/);assert.ok(!f.calls.some(x=>x[0].startsWith("finish_")));
f=fake({claim:{...claim(),ids:[ids[0],ids[0]]}});await assert.rejects(runExistingRssQualityBackfill(run,f.rpc,opts),/invalid_claim/);assert.equal(f.calls.length,1);
f=fake({inputs:[{episode_id:ids[0]}],finish:{status:"done",processed:2,applied:1,approved_dry_run:0,skipped:1}});result=await runExistingRssQualityBackfill(run,f.rpc,opts);assert.equal(result.applied,1);assert.equal(f.calls[3][1]._outcomes[1].gate,"input_missing");
f=fake({inputs:[],finish:{status:"done",processed:2,applied:2,approved_dry_run:0,skipped:0}});result=await runExistingRssQualityBackfill(run,f.rpc,opts);assert.equal(result.applied,2);assert.ok(!f.calls.some(x=>x[0].startsWith("apply_"))); // recovered completed CAS, DB audit authority
f=fake({count:8});let tick=0;result=await runExistingRssQualityBackfill(run,f.rpc,{...opts,budgetMs:1000,now:()=>tick++*1000});assert.equal(result.batches,0);assert.equal(f.calls.length,0);
let advancedCalls=0;result=await runExistingRssQualityBackfill(run,async(name)=>{assert.equal(name,"claim_existing_rss_backfill_batch_v1");advancedCalls++;return {status:"advanced"};},opts);assert.equal(result.advanced_windows,8);assert.equal(advancedCalls,8);assert.equal(result.processed,0);
console.log("PASS bounded eight batches, exact RPC order/IDs, dry run, conflict stop, timeout recovery, duplicate and missing inputs, durable audit count, CPU budget");
