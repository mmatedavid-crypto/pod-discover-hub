import { buildLine,parseOutput,billedUsage,diagnoseValidationOutput,MODEL,VERSION,MAX_JOB_ITEMS,type Snapshot } from "./rss-wave2-review.ts";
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

// Read-only diagnosis of one already-recorded Wave2 job. Never return raw
// source, response output, provider error messages, file IDs, custom IDs or
// keys. Do not retry, update, re-upload, cancel or settle anything.
const allowedCodes=new Set(["invalid_request_error","invalid_request","unsupported_value","unsupported_parameter","invalid_value","invalid_parameter","invalid_json_schema","invalid_schema","model_not_found","rate_limit_exceeded","insufficient_quota","batch_expired","batch_cancelled","server_error","context_length_exceeded","invalid_prompt","content_policy_violation","authentication_error","invalid_api_key","permission_denied","bad_request","invalid_request_body","max_output_tokens","content_filter"]);
const allowedParams=new Set(["reasoning","reasoning.effort","reasoning_effort","model","max_output_tokens","text.format","text.format.schema","text.format.type","response_format","input","instructions","store"]);
const allowedTypes=new Set(["invalid_request_error","authentication_error","permission_error","rate_limit_error","server_error","invalid_api_key","insufficient_quota","invalid_request"]);
const exactLabel=(value:unknown,allow:Set<string>)=>value===undefined||value===null||value===""?null:typeof value==="string"&&allow.has(value)?value:"other";
const safeCount=(x:unknown)=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0&&x<=MAX_JOB_ITEMS?x:null;
const statusCode=(x:unknown)=>typeof x==="number"&&Number.isInteger(x)&&x>=100&&x<=599?x:null;
type ErrorBucket={kind:string;http_status:number|null;code:string|null;type:string|null;param:string|null;count:number};
function bump(map:Map<string,ErrorBucket>,kind:string,error:any,http:unknown=null) {
 const base={kind,http_status:statusCode(http),code:exactLabel(error?.code,allowedCodes),type:exactLabel(error?.type,allowedTypes),param:exactLabel(error?.param,allowedParams)};
 const k=JSON.stringify(base);
 const prev=map.get(k);
 if(prev)prev.count++;else map.set(k,{...base,count:1});
}
// Only an explicitly requested, ingested tiny corrected-cap canary is examined. The
// fetched historical snapshot/request is used server-side and never returned.
const canonicalJSON=(v:any):string=>v===null||typeof v!=="object"?(JSON.stringify(v)??"undefined"):Array.isArray(v)?"["+v.map(canonicalJSON).join(",")+"]":"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonicalJSON(v[k])).join(",")+"}";
function exactDiagnosticManifestRow(row:any,expected:Set<string>){
 const s=row?.snapshot,b=row?.request_line?.body;
 if(!s||!b||!expected.has(row.custom_id)||row.request_line.custom_id!==row.custom_id||!validId(s.id)||s.id!==row.target_id||s.lane!==row.lane||!['episode','show'].includes(s.lane)||s.fingerprint!==row.fingerprint||!/^[a-f0-9]{64}$/.test(s.fingerprint)||row.custom_id!==[VERSION,s.lane,s.id,s.fingerprint].join("|")||
  b.model!==MODEL||b.reasoning?.effort!=="low"||b.max_output_tokens!==2400||b.store!==false||row.request_line.method!=="POST"||row.request_line.url!=="/v1/responses"||typeof b.input!=="string"||new TextEncoder().encode(b.input).length>16000||typeof s.source?.title!=="string"||typeof s.source?.description!=="string"||!s.current||typeof s.current!=="object"||Array.isArray(s.current))return false;
 try{return canonicalJSON(JSON.parse(b.input))===canonicalJSON(s);}catch{return false;}
}
export async function wave2ErrorDiagnostics(db:any,api:Transport,org:string,id:unknown,inspectValidation=false){
 if(!validId(id))return {blocked:"invalid_job"};
 const j=check(await db.from(jobs).select("id,status,organization_id,input_file,batch_id").eq("id",id).maybeSingle());
 if(!j||j.organization_id!==org||!["submitted","ingested"].includes(j.status)||typeof j.batch_id!=="string"||!/^batch_[A-Za-z0-9_-]+$/.test(j.batch_id)||typeof j.input_file!=="string"||!/^file-[A-Za-z0-9_-]+$/.test(j.input_file))return {blocked:"job_or_org_mismatch"};
 // Explicit GET only; IDs come from exact persisted job and verified provider batch.
 const r=await api("/batches/"+encodeURIComponent(j.batch_id),{method:"GET"});
 if(!r.ok||!validBatch(r.data,j)||r.data.id!==j.batch_id)return {blocked:"batch_identity_unverified"};
 const status=terminal.has(r.data.status)?r.data.status:["validating","in_progress","finalizing","cancelling"].includes(r.data.status)?r.data.status:"other";
 const request_counts={total:safeCount(r.data.request_counts?.total),completed:safeCount(r.data.request_counts?.completed),failed:safeCount(r.data.request_counts?.failed)};
 const batchErrors=new Map<string,ErrorBucket>();
 if(Array.isArray(r.data.errors?.data)){
  if(r.data.errors.data.length>MAX_JOB_ITEMS)return {blocked:"batch_error_bound"};
  for(const error of r.data.errors.data)bump(batchErrors,"batch_error",error);
 }
 const counts=()=>[...batchErrors.values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 if(!terminal.has(status))return {job:id,status,request_counts,batch_errors:counts(),terminal:false};
 const manifest=check(await db.from(items).select("custom_id").eq("job_id",id).limit(MAX_JOB_ITEMS+1));
 if(!Array.isArray(manifest)||!manifest.length||manifest.length>MAX_JOB_ITEMS||manifest.some((i:any)=>typeof i.custom_id!=="string"))return {blocked:"manifest_unavailable"};
 const expected=new Set(manifest.map((i:any)=>i.custom_id));if(expected.size!==manifest.length)return {blocked:"manifest_mismatch"};
 // Historical manifest is read only after explicit request and strict tiny-job scope.
 let analysisRows:Map<string,any>|null=null;
 if(inspectValidation){
  if(j.status!=="ingested"||status!=="completed"||manifest.length<3||manifest.length>5)return {blocked:"validation_analysis_not_tiny_ingested_canary"};
  let rows:any;try{rows=check(await db.from(items).select("custom_id,target_id,lane,fingerprint,snapshot,request_line,status").eq("job_id",id).limit(6));}catch{return {blocked:"validation_manifest_unavailable"};}
  if(!Array.isArray(rows)||rows.length!==manifest.length||rows.some(row=>!exactDiagnosticManifestRow(row,expected))||new Set(rows.map(row=>row.custom_id)).size!==rows.length)return {blocked:"validation_manifest_contract_mismatch"};
  analysisRows=new Map(rows.map(row=>[row.custom_id,row]));
 }
 const rejectionCounts=new Map<string,number>(),individualCounts=new Map<string,number>();
 const countReason=(m:Map<string,number>,reason:string)=>m.set(reason,(m.get(reason)??0)+1);
 let acceptedRows=0,rejectedRows=0,modelMismatchRows=0,storedDisagreement=0,examined=0,individualPass=0,individualReject=0,truncatedRows=0;
 const seen=new Set<string>(),buckets=new Map<string,ErrorBucket>();let completed=0,bytes=0;
 const files=[r.data.error_file_id,r.data.output_file_id].filter(x=>x!=null);
 if(files.some(x=>typeof x!=="string"||!/^file-[A-Za-z0-9_-]+$/.test(x))||new Set(files).size!==files.length)return {blocked:"file_identity_invalid"};
 for(const file of files){
  const res=await api("/files/"+encodeURIComponent(file)+"/content",{method:"GET"});
  if(!res.ok||!res.res)return {job:id,status,request_counts,batch_errors:counts(),blocked:"terminal_file_unavailable"};
  const raw=await res.res.text();bytes+=new TextEncoder().encode(raw).length;
  if(bytes>12*1024*1024)return {blocked:"output_size"};
  for(const line of raw.split("\n").filter((x:string)=>x.trim())){
   let x;try{x=JSON.parse(line)}catch{return {blocked:"malformed_output"}}
   if(typeof x?.custom_id!=="string"||!expected.has(x.custom_id)||seen.has(x.custom_id))return {blocked:"duplicate_or_unknown_output"};
   seen.add(x.custom_id);
   const body=x.response?.body;const http=x.response?.status_code;
   if(http===200&&body?.status==="completed"&&!x.error&&!body.error){
    completed++;
    if(analysisRows){
     const row=analysisRows.get(x.custom_id);
     if(typeof body.model!=="string"||(body.model!==MODEL&&!body.model.startsWith(MODEL+"-"))){modelMismatchRows++;}
     else{
      const d=diagnoseValidationOutput(row.snapshot,body);
      if(d.accepted){acceptedRows++;if(!["proposed","no_change","insufficient_source"].includes(row.status))storedDisagreement++;}
      else{rejectedRows++;countReason(rejectionCounts,d.reason??"unclassified_validator_rejection");if(row.status!=="invalid")storedDisagreement++;}
      examined+=d.corrections_examined;individualPass+=d.individual_structural_pass;individualReject+=d.individual_structural_reject;truncatedRows+=d.corrections_truncated?1:0;
      for(const reason of d.individual_reasons)countReason(individualCounts,reason);
     }
    }
    continue;
   }
   if(http===200&&body?.status==="incomplete"){bump(buckets,"incomplete",{code:body.incomplete_details?.reason},http);continue}
   const error=x.error||body?.error;
   bump(buckets,"request_error",error,http);
  }
 }
 const aggregate=(m:Map<string,number>)=>[...m].sort(([a],[b])=>a.localeCompare(b)).map(([reason,count])=>({reason,count}));
 // Incomplete manifests never yield partial validation claims. Original provider
 // diagnostics remain available, with only a fixed unsupported reason.
 const validation_analysis=analysisRows?(seen.size!==expected.size?{available:false,reason:"validation_manifest_missing_output"}:{available:true,
  parser_accepted_rows:acceptedRows,parser_rejected_rows:rejectedRows,provider_model_mismatch_rows:modelMismatchRows,not_analyzed_provider_rows:expected.size-acceptedRows-rejectedRows-modelMismatchRows,
  stored_status_disagreements:storedDisagreement,rejection_buckets:aggregate(rejectionCounts),invalid_row_corrections_examined:examined,individual_structural_pass:individualPass,individual_structural_reject:individualReject,
  individual_rejection_buckets:aggregate(individualCounts),corrections_truncated_rows:truncatedRows,independently_fact_validated:0}):undefined;
 return {job:id,status,request_counts,batch_errors:counts(),terminal:true,manifest_count:expected.size,observed_lines:seen.size,completed_lines:completed,missing_lines:expected.size-seen.size,
  error_buckets:[...buckets.values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),...(analysisRows?{validation_analysis}:{})};
}
