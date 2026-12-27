// Service-only, explicitly started zero-cost bulk metadata revalidation.
 // Default deployment does not schedule or start a run.
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {runExistingRssQualityBackfill} from "../_shared/existing-rss-quality-backfill.ts";
import {checkBackgroundJobsAllowed} from "../_shared/incident-guard.ts";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const validId=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const CONFIRM="revalidate_existing_rss_quality_only";
Deno.serve(async req=>{
 if(req.method!=="POST")return json({ok:false,error:"POST required"},405);
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),url=Deno.env.get("SUPABASE_URL");
 if(!key||!url||req.headers.get("Authorization")!==`Bearer ${key}`)return json({ok:false,error:"forbidden"},403);
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error("rpc_failed:"+name);return data;};
 const body=await req.json().catch(()=>null);
 if(!body||!validId(body.run_id))return json({ok:false,error:"valid run_id required"},400);
 try {
   if(body.action==="status")return json({ok:true,result:await rpc("status_existing_rss_backfill_v1",{_run_id:body.run_id})});
   if(["start","pause","resume","close"].includes(body.action)){
     if(body.confirm!==CONFIRM)return json({ok:false,error:"confirmation required"},400);
     if(body.action==="start")return json({ok:true,result:await rpc("start_existing_rss_backfill_v1",{_run_id:body.run_id,_mode:body.mode??"dry_run",_max_rows:body.max_rows??40,_confirm:CONFIRM})});
     return json({ok:true,result:await rpc("control_existing_rss_backfill_v1",{_run_id:body.run_id,_action:body.action,_confirm:CONFIRM})});
   }
   if(body.action!=="tick")return json({ok:false,error:"unsupported action"},400);
   const gate=await checkBackgroundJobsAllowed(admin,"existing-rss-quality-backfill");
   if(gate.blocked)return json({ok:false,status:"background_blocked"},409);
   const result=await runExistingRssQualityBackfill(body.run_id,rpc,{maxBatches:Math.min(8,Number(body.max_batches??8))});
   return json({ok:true,...result});
 } catch(e) {
   // No raw source, prompt, credentials, or payload logged or returned.
   // An interrupted claim stays durable; reconcile same batch after lease expiry.
   const msg=e instanceof Error?e.message:"runner_error";
   return json({ok:false,error:/^[a-z0-9_:-]{1,120}$/i.test(msg)?msg:"runner_error",recovery:"inspect run status; no blind retry before lease expiry"},500);
 }
});
