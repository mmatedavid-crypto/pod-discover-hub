// Bounded orchestration for the existing deterministic quality validator.
// No OpenAI calls, no raw source in observability, no direct data writes.
import { planExistingRssQuality, type ExistingRssQualityInput } from "./revalidate-existing-rss-quality.ts";
export const MAX_BACKFILL_BATCHES = 8;
export const MAX_BATCH_ROWS = 40;
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
type Rpc=(name:string,args:Record<string,unknown>)=>Promise<any>;
type Plan=(input:ExistingRssQualityInput)=>Promise<Awaited<ReturnType<typeof planExistingRssQuality>>>;
export async function runExistingRssQualityBackfill(
 runId:string, rpc:Rpc, options:{maxBatches?:number;budgetMs?:number;now?:()=>number;token?:()=>string;plan?:Plan}={}
) {
 if(!uuid(runId))throw Error("invalid_run_id");
 const max=Math.min(MAX_BACKFILL_BATCHES,Math.max(1,Math.floor(options.maxBatches??MAX_BACKFILL_BATCHES)));
 const budget=Math.min(45000,Math.max(1000,Math.floor(options.budgetMs??45000)));
 if(!Number.isFinite(max)||!Number.isFinite(budget))throw Error("invalid_limits");
 const now=options.now??Date.now, token=options.token??(()=>crypto.randomUUID()), planner=options.plan??planExistingRssQuality;
 const started=now();
 let batches=0,processed=0,applied=0,dryApproved=0,skipped=0,lastBatch:string|null=null,status="yielded",advancedWindows=0;
 for(let i=0;i<max;i++){
   // Yield only BETWEEN batches; one claimed batch is reconciled or left durable for lease recovery.
   if(now()-started>=budget)break;
   const lease=token();
   if(!uuid(lease))throw Error("invalid_lease_token");
   const claim=await rpc("claim_existing_rss_backfill_batch_v1",{_run_id:runId,_token:lease});
   if(claim?.status==="advanced"){advancedWindows++;continue;}
   if(claim?.status!=="claimed"){status=String(claim?.status??"invalid_claim");break;}
   const ids:unknown[]=claim.ids;
   if(!uuid(claim.batch_id)||!Array.isArray(ids)||ids.length===0||ids.length>MAX_BATCH_ROWS||
     ids.some(id=>!uuid(id))||new Set(ids).size!==ids.length||!["apply","dry_run"].includes(claim.mode))
     throw Error("invalid_claim_payload");
   lastBatch=claim.batch_id;
   const input=await rpc("existing_rss_quality_inputs_v1",{p_ids:ids});
   if(!Array.isArray(input)||input.some(row=>!ids.includes(row?.episode_id))||new Set(input.map(row=>row.episode_id)).size!==input.length)
     throw Error("invalid_current_input");
   const byId=new Map<string,ExistingRssQualityInput>(input.map(row=>[row.episode_id,row]));
   // Sequential per-row validation keeps CPU and memory bounded; each original field ≤12KB.
   const outcomes:{episode_id:string;gate:string}[]=[];
   const items:any[]=[];
   for(const id of ids as string[]){
     const row=byId.get(id);
     if(!row){outcomes.push({episode_id:id,gate:"input_missing"});continue;}
     const p=await planner(row);
     if(p.episode_id!==id)throw Error("invalid_validation_id");
     outcomes.push({episode_id:id,gate:p.gate});
     if(p.item){if(p.item.episode_id!==id)throw Error("invalid_validation_item_id");items.push(p.item);}
   }
   if(claim.mode==="apply"&&items.length){
     // The wrapper checks current persisted lease and exact IDs, then calls the v1 ≤40 CAS.
     // Uncertain RPC outcome is NOT retried here; same batch recovered after lease expiry.
     await rpc("apply_existing_rss_backfill_batch_v1",{_run_id:runId,_batch_id:claim.batch_id,_token:lease,_items:items});
   }
   const done=await rpc("finish_existing_rss_backfill_batch_v1",{_run_id:runId,_batch_id:claim.batch_id,_token:lease,_outcomes:outcomes});
   const n=Number(done?.processed??ids.length),a=Number(done?.applied??0),d=Number(done?.approved_dry_run??0),s=Number(done?.skipped??0);
   if(![n,a,d,s].every(x=>Number.isSafeInteger(x)&&x>=0)||n!==ids.length||a+d+s!==n)throw Error("invalid_finish_counts");
   batches++;processed+=n;applied+=a;dryApproved+=d;skipped+=s;
   if(done.status==="paused"||Number(done.apply_conflict??0)>0){status="paused";break;}
 }
 return {run_id:runId,status,batches,processed,applied,approved_dry_run:dryApproved,skipped,last_batch_id:lastBatch,advanced_windows:advancedWindows,elapsed_ms:now()-started};
}
