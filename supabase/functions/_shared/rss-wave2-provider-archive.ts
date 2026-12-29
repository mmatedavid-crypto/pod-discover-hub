import { MODEL, VERSION, MAX_JOB_ITEMS, validProposal, parseOutput, diagnoseValidationOutput, type Snapshot } from "./rss-wave2-review.ts";
type Transport=(path:string,init?:RequestInit)=>Promise<any>;
const BUCKET="wave2-provider-archive-v1", MAX_BYTES=12*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fileId=/^file-[A-Za-z0-9_-]+$/, batchId=/^batch_[A-Za-z0-9_-]+$/;
const TERMINAL=new Set(["completed","expired","cancelled","failed"]);
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const bytes=(x:string)=>enc.encode(x);
const canonical=(v:any):string=>v===null||typeof v!=="object"?(JSON.stringify(v)??"undefined"):Array.isArray(v)?"["+v.map(canonical).join(",")+"]":"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
async function hash(x:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",x.slice().buffer))).map(n=>n.toString(16).padStart(2,"0")).join("");}
const json=(v:any)=>bytes(canonical(v));
const orgMismatch=(value:unknown,expected:string)=>typeof value==="string"&&/^org-[A-Za-z0-9]+$/.test(value)&&value!==expected;
const knownModel=(x:any)=>typeof x==="string"&&(x===MODEL||x.startsWith(MODEL+"-"));
const read=(x:any)=>{if(x.error)throw new Error("archive_database_read");return x.data;};
const rpc=async(db:any,n:string,a:any)=>read(await db.rpc(n,a));
type ArchiveRef={kind:string;path:string;sha256:string;bytes:number;provider_file_id?:string;expires_at?:number|null};
type Failure={blocked:string};
const fail=(blocked:string):Failure=>({blocked});
async function boundedResponse(res:Response):Promise<Uint8Array>{
 const len=res.headers.get("content-length");if(len&&Number(len)>MAX_BYTES)throw Error("archive_file_bound");
 const reader=res.body?.getReader();if(!reader)throw Error("archive_file_unavailable");
 let size=0;const parts:Uint8Array[]=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw Error("archive_file_bound");parts.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const out=new Uint8Array(size);let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length;}return out;
}
// Storage is private and immutable by path. A retry never overwrites an object;
// verify actual downloaded bytes after initial upload or conflict.
async function retain(bucket:any,path:string,kind:string,data:Uint8Array):Promise<ArchiveRef>{
 if(data.length>MAX_BYTES)throw Error("archive_file_bound");
 const sha256=await hash(data);
 const up=await bucket.upload(path,data,{upsert:false,contentType:kind.endsWith("jsonl")?"application/jsonl":"application/json"});
 // A failed upload may be a duplicate; exact readback is the only success proof.
 const got=await bucket.download(path);
 if(got.error||!got.data)throw Error(up.error?"archive_upload_unverified":"archive_readback_unavailable");
 const check=new Uint8Array(await got.data.arrayBuffer());
 if(check.length!==data.length||await hash(check)!==sha256)throw Error("archive_readback_hash_mismatch");
 return {kind,path,sha256,bytes:data.length};
}
export function exactHistoricalManifest(job:any,rows:any[]):boolean{
 if(!Array.isArray(rows)||!rows.length||rows.length>MAX_JOB_ITEMS||new Set(rows.map(r=>r?.custom_id)).size!==rows.length)return false;
 return rows.every(r=>{
  const s=r?.snapshot,b=r?.request_line?.body,cap=b?.max_output_tokens,effort=b?.reasoning?.effort;
  if(!s||!b||r.job_id!==job.id||r.lane!==job.lane||r.lane!==s.lane||!["episode","show"].includes(r.lane)||r.target_id!==s.id||!uuid.test(s.id)||s.fingerprint!==r.fingerprint||!/^[a-f0-9]{64}$/.test(r.fingerprint)||r.custom_id!==[VERSION,r.lane,s.id,r.fingerprint].join("|")||
   r.request_line.custom_id!==r.custom_id||r.request_line.method!=="POST"||r.request_line.url!=="/v1/responses"||b.model!==MODEL||b.store!==false||!((cap===800&&["none","low"].includes(effort))||(cap===2400&&effort==="low"))||
   typeof b.input!=="string"||bytes(b.input).length>16000||typeof s.source?.title!=="string"||typeof s.source?.description!=="string"||!s.current||typeof s.current!=="object"||Array.isArray(s.current))return false;
  try{return canonical(JSON.parse(b.input))===canonical(s);}catch{return false;}
 });
}
type ReviewCandidate={custom_id:string;target_id:string;fingerprint:string;correction:any;state:"requires_independent_validation";historical_index:number;current_source:"unchecked"|"exact"|"stale"};
type Analysis={available:boolean;reason?:string;observed_lines:number;invalid_rows:number;completed_invalid:number;parser_accepted_invalid:number;structural_candidate_count:number;nonrecoverable_response_rows:number;stale_candidate_count:number;reasons:Record<string,number>;individual_reasons:Record<string,number>;candidates:ReviewCandidate[]};
// Raw is retained even if analysis fails. This pure validator never modifies a
// proposal, weakens a quote check or replays a request. One correction passing
// structural checks is not independently factual or eligible to publish.
export function analyzeArchivedWave2(job:any,rows:any[],outputs:Uint8Array[],current?:Map<string,Snapshot|null>):Analysis{
 const out:Analysis={available:false,observed_lines:0,invalid_rows:rows.filter(r=>r.status==="invalid"&&r.result==null).length,completed_invalid:0,parser_accepted_invalid:0,structural_candidate_count:0,nonrecoverable_response_rows:0,stale_candidate_count:0,reasons:{},individual_reasons:{},candidates:[]};
 const blocked=(reason:string)=>({...out,reason,candidates:[],structural_candidate_count:0});
 if(!exactHistoricalManifest(job,rows))return blocked("historical_manifest_mismatch");
 const lookup=new Map(rows.map(r=>[r.custom_id,r]));const seen=new Map<string,any>();
 try{for(const raw of outputs){if(raw.length>MAX_BYTES)return blocked("output_bound");for(const l of dec.decode(raw).split("\n").filter(x=>x.trim())){
  const x=JSON.parse(l);if(!lookup.has(x?.custom_id)||seen.has(x.custom_id))return blocked("unknown_or_duplicate_custom_id");seen.set(x.custom_id,x);
 }}}catch{return blocked("malformed_jsonl_or_utf8");}
 out.observed_lines=seen.size;if(seen.size!==rows.length)return blocked("manifest_missing_outputs");
 out.available=true;
 const bump=(reason:string)=>out.reasons[reason]=(out.reasons[reason]??0)+1;
 for(const r of rows){
  if(r.status!=="invalid"||r.result!==null)continue;
  const line=seen.get(r.custom_id),body=line?.response?.body,s=r.snapshot;
  if(line?.response?.status_code!==200||!knownModel(body?.model)||body?.status!=="completed"||line.error||body.error){out.nonrecoverable_response_rows++;bump(body?.status==="incomplete"?"incomplete_response":"provider_or_model_mismatch");continue;}
  out.completed_invalid++;
  let d;try{d=diagnoseValidationOutput(s,body);}catch{out.nonrecoverable_response_rows++;bump("validator_exception");continue;}
  if(d.accepted)out.parser_accepted_invalid++;else bump(d.reason??"unclassified");
  for(const reason of d.individual_reasons)out.individual_reasons[reason]=(out.individual_reasons[reason]??0)+1;
  let proposal:any=null;try{
   if(!Array.isArray(body.output)||body.output.some((o:any)=>!o||typeof o!=="object"||(o.type==="message"&&!Array.isArray(o.content))))throw Error();
   const parts=body.output.filter((o:any)=>o.type==="message").flatMap((o:any)=>o.content);
   if(parts.some((p:any)=>!p||p.type==="refusal"||(p.type==="output_text"&&typeof p.text!=="string")))throw Error();
   const data=parts.filter((p:any)=>p.type==="output_text").map((p:any)=>p.text).join("");
   if(!data||bytes(data).length>16000)throw Error();proposal=JSON.parse(data);
  }catch{out.nonrecoverable_response_rows++;continue;}
  if(proposal?.decision!=="review_needed"||!Array.isArray(proposal.corrections)||proposal.corrections.length>4)continue;
  const corrections=proposal.corrections,keys=new Set<string>();
  // Conflicting scalar field changes or entity changes sharing the same old
  // value are not independently selectable. Do not turn a rejected duplicate
  // into two candidates; hold all competing corrections for that field/key.
  const key=(c:any)=>["ai_summary","seo_title","seo_description","category"].includes(c?.field)?c.field:c?.field+"|"+(c?.old_value||c?.replacement);
  for(let n=0;n<corrections.length;n++){
   const c=corrections[n],k=key(c);
   if(keys.has(k)||corrections.filter((x:any)=>key(x)===k).length!==1)continue;
   keys.add(k);try{if(!validProposal(s,{decision:"review_needed",corrections:[c]}))continue;}catch{continue;}
   const now=current?.get(r.target_id);
   const source=current?(now&&canonical(now)===canonical(s)?"exact":"stale"):"unchecked";
   if(source==="stale"){out.stale_candidate_count++;continue;}
   out.candidates.push({custom_id:r.custom_id,target_id:r.target_id,fingerprint:r.fingerprint,correction:c,state:"requires_independent_validation",historical_index:n,current_source:source});
  }
 }
 out.structural_candidate_count=out.candidates.length;return out;
}
const summary=(a:Analysis)=>{const {candidates,...safe}=a;return {...safe,independently_fact_validated:0};};
// Exactly one existing ingested job, one explicit organization-scoped GET
// transport. Never call model generation, upload to provider, cancel, replay,
// or change rss_wave2_items/jobs/ledger. Private Storage only.
export async function archiveExistingWave2Job(db:any,api:Transport,org:string,id:unknown){
 if(typeof id!=="string"||!uuid.test(id))return fail("bad_job");
 if(await rpc(db,"rss_wave2_archive_scope_v1",{p_org:org})!==true)return fail("archive_scope_disabled_or_drift");
 const j=read(await db.from("rss_wave2_jobs").select("id,lane,status,model,organization_id,input_file,batch_id,created_at").eq("id",id).maybeSingle());
 if(!j||j.status!=="ingested"||j.organization_id!==org||j.model!==MODEL||!fileId.test(j.input_file||"")||!batchId.test(j.batch_id||"")||typeof j.created_at!=="string"||Date.parse(j.created_at)>Date.parse("2026-12-29T19:33:24.813Z"))return fail("archive_job_identity");
 const get=(path:string)=>api(path,{method:"GET"});
 const refs:ArchiveRef[]=[],raws:Uint8Array[]=[];
 let rows:any[]=[];
 try{
  const b=await db.storage.getBucket(BUCKET);if(b.error||b.data?.public!==false||b.data?.id!==BUCKET)throw Error("archive_bucket_not_private");
  const bucket=db.storage.from(BUCKET);
  const br=await get("/batches/"+encodeURIComponent(j.batch_id)),batch=br.data;
  if(!br.ok||orgMismatch(br.organization,org)||batch?.id!==j.batch_id||batch?.input_file_id!==j.input_file||batch?.metadata?.rss_wave2_job_id!==j.id||batch?.metadata?.policy!==VERSION||batch?.endpoint!=="/v1/responses"||!TERMINAL.has(batch.status))throw Error("archive_batch_identity");
  const providerFiles=[["output",batch.output_file_id],["error",batch.error_file_id]].filter((x:any)=>x[1]!=null);
  if(providerFiles.some((x:any)=>typeof x[1]!=="string"||!fileId.test(x[1]))||new Set(providerFiles.map(x=>x[1])).size!==providerFiles.length)throw Error("archive_file_identity");
  const prefix="scope-631/"+id+"/";
  refs.push(await retain(bucket,prefix+"batch.json","batch_json",json(batch)));
  // Preserve actual raw bytes first, even if a later manifest or validator fails.
  let unknownRetention=0,failed=0;
  for(const [kind,fid] of providerFiles){
   try{
    const fm=await get("/files/"+encodeURIComponent(fid));
    if(fm.ok&&(orgMismatch(fm.organization,org)||fm.data?.id!==fid))throw Error("archive_file_identity");
    const fileMeta=fm.ok?fm.data:null;const expiry=Number.isSafeInteger(fileMeta?.expires_at)?fileMeta.expires_at:null;
    if(expiry===null)unknownRetention++;
    const content=await get("/files/"+encodeURIComponent(fid)+"/content");
    if(!content.ok||!content.res||orgMismatch(content.res.headers?.get("openai-organization"),org))throw Error("archive_content_unavailable");
    const raw=await boundedResponse(content.res);
    const ref=await retain(bucket,prefix+kind+"-"+fid+".jsonl",kind+"_jsonl",raw);
    refs.push({...ref,provider_file_id:fid,expires_at:expiry});raws.push(raw);
    if(fileMeta&&Number.isSafeInteger(fileMeta.bytes)&&fileMeta.bytes!==raw.length)throw Error("archive_size_mismatch");
    // Canonical provider metadata, or explicit absence of metadata.
    refs.push(await retain(bucket,prefix+kind+"-"+fid+".metadata.json",kind+"_metadata_json",json({provider_file_id:fid,metadata:fileMeta})));
   }catch{failed++;}
  }
  if(failed)throw Error("archive_one_or_more_files_unavailable");
  rows=read(await db.from("rss_wave2_items").select("job_id,custom_id,target_id,lane,fingerprint,snapshot,request_line,status,result,actual_usd").eq("job_id",id).order("custom_id").limit(MAX_JOB_ITEMS+1));
  if(!Array.isArray(rows)||!rows.length||rows.length>MAX_JOB_ITEMS)throw Error("archive_manifest_bound");
  const manifest=json({job:j,rows});const manifestRef=await retain(bucket,prefix+"manifest.json","manifest_json",manifest);refs.push(manifestRef);
  const analysis=analyzeArchivedWave2(j,rows,raws);
  // Restricted structural candidate set, exact historical evidence, never a
  // public proposal. Current source / factual checks remain separately required.
  refs.push(await retain(bucket,prefix+"validation.json","validation_json",json(analysis)));
  const receipt={manifest_sha:manifestRef.sha256,objects:refs,invalid_rows:analysis.invalid_rows,analysis:summary(analysis),metadata_retention_unknown:unknownRetention,bytes:refs.reduce((n,r)=>n+r.bytes,0),batch_status:batch.status};
  // Analysis could fail or no output file could exist. Archival complete means
  // all provider-listed files actually retained, not all rows recoverable.
  if(await rpc(db,"rss_wave2_archive_note_v1",{p_job:id,p_org:org,p_state:"complete",p_receipt:receipt})!==true)return fail("archive_receipt_not_confirmed");
  return {archived:true,job:id,invalid_rows:analysis.invalid_rows,bytes:receipt.bytes,analysis:receipt.analysis,metadata_retention_unknown:unknownRetention};
 }catch(e){
  const allowed=new Set(["archive_bucket_not_private","archive_batch_identity","archive_file_identity","archive_file_bound","archive_upload_unverified","archive_readback_unavailable","archive_readback_hash_mismatch","archive_one_or_more_files_unavailable","archive_manifest_bound","archive_database_read"]);
  const reason=allowed.has(String((e as Error).message))?String((e as Error).message):"archive_failure";
  try{await rpc(db,"rss_wave2_archive_note_v1",{p_job:id,p_org:org,p_state:"blocked",p_receipt:{reason,objects:refs}});}catch{/* no secrets or provider errors returned */}
  return fail(reason);
 }
}
export async function wave2ArchiveTick(db:any,api:Transport,org:string){
 if(await rpc(db,"rss_wave2_archive_scope_v1",{p_org:org})!==true)return fail("archive_scope_disabled_or_drift");
 const ids=await rpc(db,"rss_wave2_archive_pending_v1",{p_org:org,p_limit:4});
 if(!Array.isArray(ids)||ids.length>4||ids.some(x=>typeof x?.job_id!=="string"||!uuid.test(x.job_id)))return fail("archive_pending_invalid");
 const results=[];
 for(const x of ids)results.push(await archiveExistingWave2Job(db,api,org,x.job_id));
 return {results,status:await rpc(db,"rss_wave2_archive_status_v1",{p_org:org})};
}
