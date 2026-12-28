import { buildLine,parseOutput,billedUsage,MODEL,VERSION,MAX_JOB_ITEMS,type Snapshot } from "./rss-wave2-review.ts";
type Transport=(path:string,init?:RequestInit)=>Promise<any>;
const check=(x:any)=>{if(x.error)throw Error(x.error.message);return x.data;};
const rpc=async(db:any,n:string,a:any)=>check(await db.rpc(n,a));
const jobs="rss_wave2_jobs",items="rss_wave2_items";
const terminal=new Set(["completed","expired","cancelled","failed"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=(x:any)=>typeof x==="string"&&uuid.test(x);
function validBatch(x:any,j:any){return x?.metadata?.rss_wave2_job_id===j.id&&x.metadata.policy===VERSION&&x.input_file_id===j.input_file&&x.endpoint==="/v1/responses";}
// A non-ID organization response is not a match claim. The transport is
// explicitly scoped by the server's previously verified organization ID and
// SQL independently requires that same ID and fresh dashboard proof.
export async function wave2Preflight(api:Transport,org:string){
 const available=await api("/models");
 const reported=typeof available.organization==="string"&&/^org-[A-Za-z0-9]+$/.test(available.organization);
 const mismatch=reported&&available.organization!==org;
 return {ok:available.ok&&!mismatch&&Array.isArray(available.data?.data)&&available.data.data.some((m:any)=>m.id===MODEL),status:available.status,organization_id_reported:reported,organization_id_match:reported?!mismatch:null};
}
export async function wave2Submit(db:any,api:Transport,org:string,lane:unknown,ids:unknown){
 if(!["episode","show"].includes(lane as string)||!Array.isArray(ids)||ids.length===0||ids.length>MAX_JOB_ITEMS||!ids.every(validId)||new Set(ids).size!==ids.length)return {blocked:"invalid_ids_or_lane"};
 if(!await rpc(db,"rss_wave2_allowed_v1",{p_org:org}))return {blocked:"authorization_balance_or_deadline"};
 // GET model listing only; no generation. A different returned org ID is rejected.
 const preflight=await wave2Preflight(api,org);
 if(!preflight.ok)return {blocked:"organization_or_model_not_verified",preflight};
 const snapshots:Snapshot[]=await rpc(db,"rss_wave2_inputs_v1",{p_lane:lane,p_ids:ids});
 const lines=[];
 for(const s of snapshots??[]){try{lines.push(buildLine(s));}catch{/* bounded source abstention */}}
 if(!lines.length)return {blocked:"no_current_bounded_source",requested:ids.length};
 const job=crypto.randomUUID();
 const amount=await rpc(db,"rss_wave2_reserve_v1",{p_job:job,p_lane:lane,p_org:org,p_lines:lines});
 const transition=async(from:string,to:string,file:string|null=null,batch:string|null=null)=>rpc(db,"rss_wave2_transition_v1",{p_job:job,p_org:org,p_from:from,p_to:to,p_file:file,p_batch:batch});
 if(!await transition("reserved","uploading"))return {job,blocked:"preupload_source_or_cap_changed"};
 const jsonl=lines.map(l=>JSON.stringify(l)).join("\n")+"\n";
 if(new TextEncoder().encode(jsonl).length>5*1024*1024)throw Error("file_too_large");
 const form=new FormData();
 form.append("purpose","batch");form.append("expires_after[anchor]","created_at");form.append("expires_after[seconds]","259200");
 form.append("file",new Blob([jsonl],{type:"application/jsonl"}),`rss-wave2-${job}.jsonl`);
 const upload=await api("/files",{method:"POST",body:form});
 if(!upload.ok||typeof upload.data?.id!=="string")return {job,blocked:"upload_not_confirmed_reserve_held"};
 const file=upload.data.id;
 // CAS checks deadline, org, reservation, and every source again immediately before POST.
 if(!await transition("uploading","submitting",file))return {job,blocked:"source_or_deadline_changed_after_upload"};
 const response=await api("/batches",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
  input_file_id:file,endpoint:"/v1/responses",completion_window:"24h",output_expires_after:{anchor:"created_at",seconds:259200},metadata:{rss_wave2_job_id:job,policy:VERSION}
 })});
 if(!response.ok||typeof response.data?.id!=="string")return {job,blocked:"post_uncertain_never_retry"};
 if(!await transition("submitting","submitted",null,response.data.id))return {job,blocked:"post_needs_reconciliation"};
 return {job,submitted:lines.length,requested:ids.length,reserved_usd:amount,batch_id:response.data.id};
}
export async function wave2Poll(db:any,api:Transport,org:string,id:unknown){
 if(!validId(id))return {blocked:"invalid_job"};
 const j=check(await db.from(jobs).select("*").eq("id",id).maybeSingle());
 if(!j||j.organization_id!==org)return {blocked:"job_or_org_mismatch"};
 if(j.status==="ingested")return {job:id,ingested:true,actual_usd:j.actual_usd};
 if(j.status==="submitting"){
  let path="/batches?limit=100";
  for(let n=0;n<4;n++){
   const r=await api(path);
   if(!r.ok||!Array.isArray(r.data?.data))return {blocked:"reconciliation_unavailable"};
   const found=r.data.data.filter((b:any)=>validBatch(b,j));
   if(found.length>1)return {blocked:"duplicate_provider_jobs"};
   if(found.length===1){
    if(!await rpc(db,"rss_wave2_transition_v1",{p_job:id,p_org:org,p_from:"submitting",p_to:"submitted",p_file:null,p_batch:found[0].id}))return {blocked:"reconcile_cas_failed"};
    return {reconciled:true,job:id};
   }
   if(!r.data.has_more||!r.data.last_id)break;
   path="/batches?limit=100&after="+encodeURIComponent(r.data.last_id);
  }
  return {blocked:"post_outcome_unknown_no_retry"};
 }
 if(j.status!=="submitted")return {job:id,blocked:j.status+"_reserve_held"};
 const r=await api("/batches/"+encodeURIComponent(j.batch_id));
 if(!r.ok||!validBatch(r.data,j)||r.data.id!==j.batch_id)return {blocked:"batch_identity_unverified"};
 if(!terminal.has(r.data.status))return {job:id,status:r.data.status};
 const providerLines=new Map<string,any>();
 for(const file of [r.data.output_file_id,r.data.error_file_id]){
  if(!file)continue;
  const content=await api("/files/"+encodeURIComponent(file)+"/content");
  if(!content.ok||!content.res)return {blocked:"terminal_file_unavailable"};
  const raw=await content.res.text();
  if(new TextEncoder().encode(raw).length>12*1024*1024)return {blocked:"output_size"};
  for(const s of raw.split("\n").filter((line:string)=>line.trim())){
   let x;try{x=JSON.parse(s);}catch{return {blocked:"malformed_output"};}
   if(typeof x.custom_id!=="string"||providerLines.has(x.custom_id))return {blocked:"duplicate_or_unknown_output"};
   providerLines.set(x.custom_id,x);
  }
 }
 const rows=check(await db.from(items).select("custom_id,snapshot,status").eq("job_id",id).limit(MAX_JOB_ITEMS+1));
 if(!rows?.length||rows.length>MAX_JOB_ITEMS||[...providerLines.keys()].some(k=>!rows.some((i:any)=>i.custom_id===k)))return {blocked:"manifest_mismatch"};
 let pending=rows.filter((i:any)=>i.status==="pending");
 const n=Math.min(100,pending.length);
 for(const i of pending.slice(0,n)){
  const line=providerLines.get(i.custom_id);const body=line?.response?.body;
  const exactModel=typeof body?.model==="string"&&(body.model===MODEL||body.model.startsWith(MODEL+"-"));
  const cost=exactModel?billedUsage(body):null; const proposal=line?.response?.status_code===200&&exactModel?parseOutput(i.snapshot,body):null;
  const status=proposal?(proposal as any).decision==="review_needed"?"proposed":(proposal as any).decision:line?.response?.status_code===200?"invalid":line?"provider_error":"missing_output";
  if(!await rpc(db,"rss_wave2_import_v1",{p_job:id,p_custom:i.custom_id,p_result:proposal,p_status:status,p_cost:cost}))return {blocked:"import_cas_failed"};
 }
 if(pending.length>n)return {job:id,status:"importing",remaining:pending.length-n};
 const amount=await rpc(db,"rss_wave2_settle_v1",{p_job:id});
 return {job:id,ingested:true,actual_usd:amount};
}
export async function wave2Status(db:any){
 return rpc(db,"rss_wave2_status_v1",{});
}
