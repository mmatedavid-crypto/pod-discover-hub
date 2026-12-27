// Bounded, resumable review-only stage. All paid calls use the shared
// existing transport, never an additional key or a synchronous fallback.
import {buildLegacyReviewRequest,buildIndependentReviewRequest,validateLegacyReview,validateIndependentReview,estimatedMaximumBatchCost,secondRequestReservationBound,LEGACY_REVIEW_VERSION,PRIMARY_MODEL,SECOND_MODEL,type LegacyInput,type Proposal} from './promo-editorial-review-batch.ts';
import {runLog} from './runner-run-log.ts';
import {noEditorialSource} from './episode-editorial.ts';
type Transport=(path:string,init?:RequestInit)=>Promise<any>;
type Line=ReturnType<typeof buildLegacyReviewRequest>;
type Stage='primary'|'second';
const terminal=new Set(['completed','expired','cancelled','failed']);
// Existing cron is */10; 15-min pending backoff gives other work a tick.
const pollAfter=(ms:number)=>new Date(Date.now()+ms).toISOString();
const TTL=72*3600;
const JOBS='promo_editorial_review_jobs', ITEMS='promo_editorial_review_items';
const bytes=(v:string)=>new TextEncoder().encode(v).length;
const roundUp=(n:number)=>Math.ceil(n*1e8)/1e8;
const check=(r:any)=>{if(r.error) throw Error(r.error.message);return r.data;};
const rpc=async(db:any,name:string,args:any={})=>check(await db.rpc(name,args));
const itemsFor=async(db:any,id:string,status?:string):Promise<any[]>=>{
 let q=db.from(ITEMS).select('episode_id,ordinal,priority,admitted_fingerprint,expected_clean_hash,expected_summary_source,signals,job_id,status,fingerprint,proposals,final_fields,primary_usd,second_usd,error').eq('job_id',id).order('priority').order('ordinal').limit(500);
 if(status) q=q.eq('status',status);
 return check(await q)||[];
};
async function patchJob(db:any,job:any,patch:any) {
 const rows=check(await db.from(JOBS).update({...patch,updated_at:new Date().toISOString()}).eq('id',job.id).eq('lease_token',job.lease_token).gt('lease_until',new Date().toISOString()).select('id'));
 if(!rows?.length) throw Error('job_lease_lost');
 Object.assign(job,patch);
}
async function patchItem(db:any,job:any,i:any,patch:any) {
 if(!await rpc(db,'patch_promo_editorial_review_item_v1',{p_job:job.id,p_token:job.lease_token,p_episode:i.episode_id,p_expected:i.status,p_patch:patch})) throw Error('item_stale');
 Object.assign(i,patch);
}
async function patchItems(db:any,job:any,entries:{i:any,patch:any}[]){
 for(let at=0;at<entries.length;at+=100){
  const chunk=entries.slice(at,at+100);
  const p_changes=chunk.map(({i,patch})=>({episode_id:i.episode_id,expected:i.status,patch}));
  const n=await rpc(db,'patch_promo_editorial_review_items_v1',{...capArgs(job),p_changes});
  if(Number(n)!==chunk.length)throw Error('batch_patch_mismatch');
  for(const {i,patch} of chunk)Object.assign(i,patch);
 }
}
class SourceUnavailable extends Error {}
async function currentInput(db:any,i:any,snapshots?:Map<string,any>):Promise<LegacyInput>{
 const x=snapshots ? snapshots.get(i.episode_id) : await rpc(db,'promo_editorial_review_input_v1',{p_episode:i.episode_id,p_after_edit:false});
 if(!x?.source_complete||x.protected_reason) throw new SourceUnavailable(String(x?.protected_reason||'source_needed'));
 if(x.summary_source!=='description'||x.facts?.transcript) throw new SourceUnavailable('external_transcript_review_not_authorized');
 if(x.clean_hash!==i.expected_clean_hash||x.summary_source!==i.expected_summary_source||i.admitted_fingerprint!==x.fingerprint||i.fingerprint!==x.fingerprint) throw new SourceUnavailable('source_changed');
 if(noEditorialSource(x.facts)) throw new SourceUnavailable('no_episode_source');
 return {...x,signals:i.signals||[]};
}
// Reserve the worst admissible independent request before sending the
// primary batch. The independent request's serialized body is independently
// checked against this per-item allowance before the second upload.
export async function batchedInputSnapshots(db:any,items:any[]) {
 const result=new Map<string,any>();
 for(let offset=0;offset<items.length;offset+=200){
  const chunks=[];for(let i=offset;i<Math.min(offset+200,items.length);i+=50) chunks.push(items.slice(i,i+50).map(x=>x.episode_id));
  const arrays=await Promise.all(chunks.map(p_ids=>rpc(db,'promo_editorial_read_inputs_v1',{p_ids})));
  for(const a of arrays) for(const x of a||[]) if(x?.episode_id) result.set(x.episode_id,x);
 }
 return result;
}
export const SECOND_BODY_BYTES_LIMIT=70000;
export const SECOND_RESERVE_USD=roundUp(((SECOND_BODY_BYTES_LIMIT+128)*0.50+1000*2.50)/1e6);
export function reviewPairReserve(line:Line) {return roundUp(estimatedMaximumBatchCost(line)+SECOND_RESERVE_USD);}
export function billedUsage(stage:Stage,body:any):number|null{
 const u=body?.usage;
 if(!u||!Number.isInteger(u.input_tokens)||!Number.isInteger(u.output_tokens)||u.input_tokens<0||u.output_tokens<0) return null;
 const [a,b]=stage==='primary'?[0.05,0.25]:[0.50,2.50];
 return roundUp((u.input_tokens*a+u.output_tokens*b)/1e6);
}
function payload(body:any) {
 if(body?.status!=='completed') throw Error('api_incomplete');
 const parts=(body.output||[]).filter((o:any)=>o.type==='message').flatMap((o:any)=>o.content||[]);
 if(parts.some((p:any)=>p.type==='refusal')) throw Error('refusal');
 const text=parts.filter((p:any)=>p.type==='output_text').map((p:any)=>p.text).join('');
 if(!text||bytes(text)>24000) throw Error('invalid_output_size');
 return JSON.parse(text);
}
const inputId=(stage:Stage)=>stage+'_input_file_id';
const batchId=(stage:Stage)=>stage+'_batch_id';
const manifestId=(stage:Stage)=>stage+'_custom_ids';
const submitting=(stage:Stage)=>stage+'_submitting';
const submitted=(stage:Stage)=>stage+'_submitted';
const preStage=(stage:Stage)=>stage==='primary'?'preparing':'prepare_second';
const customId=(stage:Stage,i:any)=>[LEGACY_REVIEW_VERSION,stage,i.episode_id,i.fingerprint].join('|');
const capArgs=(job:any)=>({p_job:job.id,p_token:job.lease_token});
const distinct=(s:any[])=>[...new Set(s.filter(x=>typeof x==='string'&&x.length>0))];
async function allowed(db:any,job:any){return !!await rpc(db,'promo_editorial_review_may_submit_v1',capArgs(job));}

// Read-only provider preflight, separate admin action; no generation, no
// balance claim. Absence of header is unknown, not an organization mismatch.
export async function promoEditorialStatus(db:any){return rpc(db,'promo_editorial_status_v1');}

// Files are expired by provider even if the worker dies between upload and
// recording the id. No output/source text is logged. After confirmed ingestion
// delete input/output/error files; a failed deletion is tracked for retry.
export async function submitReviewBatch(db:any,api:Transport,job:any,stage:Stage,lines:Line[]){
 if(!lines.length) throw Error('empty_batch');
 if(!await allowed(db,job)) return {blocked:'controls_or_budget'};
 const jsonl=lines.map(l=>JSON.stringify(l)).join('\n')+'\n';
 if(bytes(jsonl)>8*1024*1024) throw Error('batch_file_too_large');
 const form=new FormData();form.append('purpose','batch');
 form.append('expires_after[anchor]','created_at');form.append('expires_after[seconds]',String(TTL));
 form.append('file',new Blob([jsonl],{type:'application/jsonl'}),`promo-editorial-${job.id}-${stage}.jsonl`);
 const upload=await api('/files',{method:'POST',body:form});
 if(!upload.ok||typeof upload.data?.id!=='string'){
  await patchJob(db,job,{last_error:[401,402,403,429].includes(upload.status)?'provider_rejected:'+upload.status:'upload_failed',next_poll_at:pollAfter(300000)});
  return {blocked:'upload_failed',status:upload.status};
 }
 const file=upload.data.id;
 await patchJob(db,job,{[inputId(stage)]:file,files:distinct([...(job.files||[]),file])});
 if(!await allowed(db,job)) return {blocked:'submission_paused_after_upload'};
 // From here a process death or unknown transport outcome is ambiguous.
 // Never attempt another POST for this stage; reconcile via metadata.
 await patchJob(db,job,{status:submitting(stage),[manifestId(stage)]:lines.map(l=>l.custom_id)});
 if(!await allowed(db,job)){
  // This invocation knows POST was not attempted.
  await patchJob(db,job,{status:preStage(stage),last_error:'paused_before_post'});
  return {blocked:'paused_before_post'};
 }
 const res=await api('/batches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
  input_file_id:file,endpoint:'/v1/responses',completion_window:'24h',output_expires_after:{anchor:'created_at',seconds:TTL},
  metadata:{promo_editorial_job_id:job.id,stage,policy:LEGACY_REVIEW_VERSION}
 })});
 if(!res.ok||typeof res.data?.id!=='string'){
  if(res.status>=400&&res.status<500&&![408,409].includes(res.status)){
   await patchJob(db,job,{status:preStage(stage),last_error:'provider_rejected:'+res.status,next_poll_at:pollAfter(300000)});
   return {blocked:'provider_rejected',status:res.status};
  }
  // Even a rejection is left for reconciliation unless the provider can
  // prove no job exists. Avoid implicit retry on 401/402/429/5xx/timeouts.
  await patchJob(db,job,{last_error:`batch_post_uncertain:${res.status}`});
  return {blocked:'submission_needs_reconciliation',status:res.status};
 }
 await patchJob(db,job,{status:submitted(stage),[batchId(stage)]:res.data.id,last_error:null,next_poll_at:pollAfter(300000)});
 return {submitted:stage,count:lines.length,batch_id:res.data.id};
}
export async function reconcileReviewBatch(db:any,api:Transport,job:any,stage:Stage){
 let path='/batches?limit=100';
 for(let n=0;n<3;n++){
  const r=await api(path);
  if(!r.ok||!Array.isArray(r.data?.data)) return {blocked:'reconciliation_unavailable'};
  const matches=r.data.data.filter((b:any)=>b.metadata?.promo_editorial_job_id===job.id&&b.metadata?.stage===stage&&b.input_file_id===job[inputId(stage)]);
  if(matches.length>1) return {blocked:'duplicate_batches_operator_review'};
  if(matches.length===1){await patchJob(db,job,{status:submitted(stage),[batchId(stage)]:matches[0].id,last_error:null});return {reconciled:stage};}
  if(!r.data.has_more||!r.data.last_id) break;
  path='/batches?limit=100&after='+encodeURIComponent(r.data.last_id);
 }
 await patchJob(db,job,{next_poll_at:pollAfter(300000)});
 return {blocked:'submission_outcome_unknown'};
}
// A single request serializes at most 50 source rows. Persisted admission hash
// avoids per-item prepare writes for good sources. Before POST hold exact
// maximum for this stage; independent review takes money only on proposals.
const lineSize=(l:Line)=>bytes(JSON.stringify(l))+1;
export const MAX_INPUT_BYTES=8*1024*1024;
const fileSize=(lines:Line[])=>lines.reduce((n,l)=>n+lineSize(l),0);
const stageCost=(lines:Line[])=>roundUp(lines.reduce((n,l)=>n+estimatedMaximumBatchCost(l),0));
function releaseUnsent(i:any){return {i,patch:{status:'selected',fingerprint:i.admitted_fingerprint,primary_usd:null,second_usd:null,error:null}};}
async function preparePrimary(db:any,api:Transport,job:any,stopAt:number){
 if(!await rpc(db,'promo_editorial_review_allowed_v1')){await patchJob(db,job,{next_poll_at:pollAfter(300000)});return {blocked:'disabled'};}
 const deadline=await rpc(db,'promo_editorial_expiry_v1');
 if(!deadline||Date.now()+50*3600e3>=Date.parse(deadline)){
  await patchItems(db,job,(await itemsFor(db,job.id,'prepared')).map(i=>({i,patch:{status:'invalid',primary_usd:0,second_usd:0,error:'primary_expiry'}})));
  await patchJob(db,job,{status:'cleanup'});return {skipped:'primary_expiry'};
 }
 const lines:Line[]=[];const accepted:any[]=[];const verifierBounds:number[]=[];const unsent:any[]=[];
 const items=await itemsFor(db,job.id,'prepared');
 const snapshots=await batchedInputSnapshots(db,items);
 let nbytes=0,worstSecondBytes=0;
 for(const i of items){
  let x:LegacyInput;try{x=await currentInput(db,i,snapshots);}
  catch(e){if(!(e instanceof SourceUnavailable)) throw e;await patchItem(db,job,i,{status:String(e).includes('source_changed')?'stale':'source_needed',primary_usd:0,second_usd:0,error:String(e).slice(0,200)});continue;}
  let line:Line; try{line=buildLegacyReviewRequest(x);}
  catch(e){await patchItem(db,job,i,{status:'source_needed',primary_usd:0,second_usd:0,error:String(e).slice(0,200)});continue;}
  const verifierBound=secondRequestReservationBound(x);
  const worstBytes=Math.ceil((verifierBound-0.0025)*1e6/0.50)+512;
  if(nbytes+lineSize(line)>MAX_INPUT_BYTES||worstSecondBytes+worstBytes>MAX_INPUT_BYTES){unsent.push(releaseUnsent(i));continue;}
  lines.push(line);accepted.push(i);verifierBounds.push(verifierBound);nbytes+=lineSize(line);worstSecondBytes+=worstBytes;
 }
 await patchItems(db,job,unsent);
 if(!lines.length){await patchJob(db,job,{status:'cleanup'});return {skipped:'no_eligible_sources'};}
 // If the budget cannot hold this entire stage, choose prefix by priority.
 // Binary shrink avoids a roundtrip for every removed row.
 let kept=lines.length;let reserve=stageCost(lines),secondHold=roundUp(verifierBounds.reduce((a,b)=>a+b,0));
 while(!await rpc(db,'reserve_promo_editorial_review_v1',{...capArgs(job),p_amount:reserve,p_second:secondHold,p_stage:'primary'})){
  if(kept<=1){await patchJob(db,job,{next_poll_at:pollAfter(300000)});return {blocked:'grant_or_cap'};}
  kept=Math.floor(kept/2);reserve=stageCost(lines.slice(0,kept));secondHold=roundUp(verifierBounds.slice(0,kept).reduce((a,b)=>a+b,0));
 }
 // Once reserved, only pre-POST tail rows can be released, preserving their
 // original admission fingerprints for a subsequent independent claim.
 await patchItems(db,job,accepted.slice(kept).map(releaseUnsent));
 job.reserved_cost_usd=Number(job.reserved_cost_usd)||reserve+secondHold;
 job.second_reserved_usd=Number(job.second_reserved_usd)||secondHold;
 return submitReviewBatch(db,api,job,'primary',lines.slice(0,kept));
}
async function deferSecond(db:any,job:any,i:any,why:string){
 return patchItem(db,job,i,{status:'deferred_budget',second_usd:0,error:why});
}
async function prepareSecond(db:any,api:Transport,job:any,stopAt:number){
 const items=await itemsFor(db,job.id,'primary_done');
 for(const i of items.filter(x=>x.primary_usd==null)) await deferSecond(db,job,i,'primary_usage_unknown');
 const eligible=items.filter(x=>x.status==='primary_done');
 if(!eligible.length){await patchJob(db,job,{status:'cleanup'});return {skipped:'no_second_candidates'};}
 const deadline=await rpc(db,'promo_editorial_expiry_v1');
 if(!deadline||Date.now()+25*3600e3>=Date.parse(deadline)){
  await patchItems(db,job,eligible.map(i=>({i,patch:{status:'deferred_budget',second_usd:0,error:'second_expiry'}})));
  await patchJob(db,job,{status:'cleanup'});return {skipped:'second_expiry'};
 }
 if(!await rpc(db,'promo_editorial_review_allowed_v1')){await patchJob(db,job,{next_poll_at:pollAfter(300000)});return {blocked:'disabled'};}
 const snapshots=await batchedInputSnapshots(db,eligible), lines:Line[]=[], accepted:any[]=[];
 let nbytes=0;
 for(const i of eligible){
  let x:LegacyInput;
  try{x=await currentInput(db,i,snapshots);}catch(e){if(!(e instanceof SourceUnavailable)) throw e;await patchItem(db,job,i,{status:'stale',second_usd:0,proposals:null,error:String(e)});continue;}
  try{
   const l=buildIndependentReviewRequest(x,i.proposals as Proposal[]) as Line;
   if(bytes(JSON.stringify(l.body))>SECOND_BODY_BYTES_LIMIT||estimatedMaximumBatchCost(l)>SECOND_RESERVE_USD||estimatedMaximumBatchCost(l)>secondRequestReservationBound(x)) throw Error('second_reservation_bound');
   if(nbytes+lineSize(l)>MAX_INPUT_BYTES) throw Error('second_batch_file_bound_invariant');
   lines.push(l);accepted.push(i);nbytes+=lineSize(l);
  }catch(e){if(String(e).includes('_invariant'))throw e;await patchItem(db,job,i,{status:'invalid',second_usd:0,proposals:null,error:String(e)});}
 }
 if(!lines.length){await patchJob(db,job,{status:'cleanup'});return {skipped:'no_second_candidates'};}
 const reserve=stageCost(lines);
 // No ordinary conditional-budget refusal should occur: all submitted
 // primary rows already hold their maximum verifier envelope. A mismatch
 // or outside grant pause must fail closed, not discard paid proposals.
 if(reserve>Number(job.second_reserved_usd)+1e-8) throw Error('verifier_hold_invariant');
 if(!await rpc(db,'reserve_promo_editorial_review_v1',{...capArgs(job),p_amount:reserve,p_second:0,p_stage:'second'})){
  await patchJob(db,job,{next_poll_at:pollAfter(300000)});return {blocked:'grant_or_cap_second'};
 }
 return submitReviewBatch(db,api,job,'second',lines);
}
async function readFile(api:Transport,file:string) {
 const r=await api('/files/'+encodeURIComponent(file)+'/content');
 if(!r.ok||!r.res) throw Error('output_unavailable');
 const text=await r.res.text();if(bytes(text)>30*1024*1024) throw Error('oversize_output_file');
 return text.split('\n').filter(Boolean).map((s:string)=>JSON.parse(s));
}
async function pollAndIngest(db:any,api:Transport,job:any,stage:Stage,stopAt:number){
 const r=await api('/batches/'+encodeURIComponent(job[batchId(stage)]));
 if(!r.ok||!r.data) return {blocked:'batch_poll_failed',status:r.status};
 if(!terminal.has(r.data.status)){await patchJob(db,job,{next_poll_at:pollAfter(300000)}); return {waiting:stage,status:r.data.status};}
 const files=distinct([r.data.output_file_id,r.data.error_file_id]);
 await patchJob(db,job,{files:distinct([...(job.files||[]),...files])});
 const all=await itemsFor(db,job.id);
 const expected=stage==='primary'?'prepared':'primary_done';
 const byId=new Map<string,any>(all.filter((i:any)=>i.fingerprint).map((i:any)=>[customId(stage,i),i]));
 const rows:any[]=[];for(const f of files) rows.push(...await readFile(api,f));
 // If output is malformed, unknown or duplicated, hold the reservation for
 // investigation. Don't silently mark all paid inputs as free/complete.
 const manifest=new Set<string>(job[manifestId(stage)]||[]);
 if(!manifest.size) throw Error('missing_submitted_manifest');
 const seen=new Set<string>(), outputs=new Map<string,any>();
 for(const o of rows){if(typeof o.custom_id!=='string'||!manifest.has(o.custom_id)||!byId.has(o.custom_id)||seen.has(o.custom_id)) throw Error('unknown_or_duplicate_output');seen.add(o.custom_id);outputs.set(o.custom_id,o);}
 const pending=all.filter((i:any)=>i.status===expected);
 if(pending.some((i:any)=>!manifest.has(customId(stage,i)))) throw Error('unsubmitted_pending_item');
 let processed=0;
 // Chunked source read and one atomic patch per 100 rows; complete as many
 // windows as fit the shared edge time budget, with state as durable cursor.
 for(let start=0;start<pending.length;start+=100){
  if(Date.now()>stopAt-2500) return {partial:'output_ingestion_window',remaining:pending.length-processed,processed};
  const window=pending.slice(start,start+100);
  const snapshots=await batchedInputSnapshots(db,window);
  const changes:any[]=[];
  for(const i of window){
   const o=outputs.get(customId(stage,i));let patch:any;
   if(!o){patch={status:'invalid',...(stage==='primary'?{primary_usd:null,second_usd:0}:{second_usd:null}),proposals:null,error:'missing_provider_output'};}
   else{
    const body=o.response?.body;const cost=billedUsage(stage,body);
    const spend=stage==='primary'?{primary_usd:cost}:{second_usd:cost};
    const invalid=(error:string)=>({status:'invalid',...spend,...stage==='primary'?{second_usd:0}:{},proposals:null,error});
    if(o.response?.status_code!==200||o.error) patch=invalid('provider_error');
    else{
     let input:LegacyInput|undefined;
     try{input=await currentInput(db,i,snapshots);}catch(e){if(!(e instanceof SourceUnavailable)) throw e;patch={status:'stale',...spend,...stage==='primary'?{second_usd:0}:{},proposals:null,error:String(e)};}
     if(input)try{
      if(stage==='primary'){
       const v=validateLegacyReview(input,payload(body));
       const candidates=v.proposals.filter(p=>p.action==='replace');
       const why=[...v.errors,...v.proposals.some(p=>p.action==='omit')?['omit_requires_display_check']:[]].join(',').slice(0,200)||null;
       patch=candidates.length?{status:'primary_done',...spend,proposals:candidates,error:why}:
        {status:'no_change',...spend,second_usd:0,proposals:null,error:why};
      }else{
       const verdict=validateIndependentReview(input,i.proposals as Proposal[],payload(body));
       const accepted=(i.proposals as Proposal[]).filter(p=>verdict.some(v=>v.field===p.field&&v.status==='reviewed_suggestion'));
       const replacements=Object.fromEntries(accepted.filter(p=>p.action==='replace').map(p=>[p.field,p.replacement]));
       patch={status:'reviewed',...spend,proposals:null,final_fields:replacements,error:accepted.some(p=>p.action==='omit')?'omit_requires_display_check':null};
      }
     }catch(e){patch=invalid('output_validation:'+String(e).slice(0,160));}
    }
   }
   changes.push({episode_id:i.episode_id,expected:i.status,patch});
  }
  const patched=await rpc(db,'patch_promo_editorial_review_items_v1',{...capArgs(job),p_changes:changes});
  if(Number(patched)!==changes.length)throw Error('batch_patch_mismatch');
  processed+=changes.length;
 }
 await patchJob(db,job,{status:stage==='primary'?'prepare_second':'cleanup',last_error:null});
 return {ingested:stage,rows:rows.length};
}
async function cleanupAndSettle(db:any,api:Transport,job:any){
 for(const f of [...(job.files||[])]){
  const r=await api('/files/'+encodeURIComponent(f),{method:'DELETE'});
  if(!r.ok&&r.status!==404){await patchJob(db,job,{last_error:'file_cleanup_pending'});return {blocked:'file_cleanup_pending'};}
  await patchJob(db,job,{files:job.files.filter((v:string)=>v!==f)});
 }
 const all=await itemsFor(db,job.id);
 const complete=all.every((i:any)=>i.primary_usd!=null&&i.second_usd!=null&&!['prepared','primary_done'].includes(i.status));
 const cost=all.reduce((n:number,i:any)=>n+Number(i.primary_usd||0)+Number(i.second_usd||0),0);
 const actual=await rpc(db,'settle_promo_editorial_review_v1',{...capArgs(job),p_cost:roundUp(cost),p_complete:complete});
 return {settled:true,accounted_usd:actual,actual_usage_usd:complete?cost:null,uncertain:!complete,over_reservation:Number(actual)>Number(job.reserved_cost_usd)};
}
export async function promoEditorialTick(db:any,api:Transport,deadline=Date.now()+42000){
 const row=check(await db.from('app_settings').select('value').eq('key','promo_editorial_review_controls').maybeSingle());
 // Migration not yet present: old entry point remains unchanged.
 if(!row?.value) return {skipped:'migration_pending'};
 if(row.value.enabled!==true){
  const open=check(await db.from(JOBS).select('id').not('status','in','(ingested,aborted)').limit(1));
  if(!open?.length) return {skipped:'disabled'};
 }
 const log=runLog(db,'promo-editorial-review');await log.start({policy:LEGACY_REVIEW_VERSION});
 let job:any=null;let result:any;let error:string|null=null;
 try{
  job=await rpc(db,'claim_promo_editorial_review_job_v1');
  if(!job?.id) return result={skipped:job?.blocked||'no_job'};
  if(String(job.last_error||'').startsWith('provider_rejected:')){await patchJob(db,job,{next_poll_at:pollAfter(300000)});return result={blocked:'provider_rejected_operator_review'};}
  const stopAt=deadline;
  switch(job.status){
   case 'preparing':return result=await preparePrimary(db,api,job,stopAt);
   case 'primary_submitting':return result=await reconcileReviewBatch(db,api,job,'primary');
   case 'primary_submitted':return result=await pollAndIngest(db,api,job,'primary',stopAt);
   case 'prepare_second':return result=await prepareSecond(db,api,job,stopAt);
   case 'second_submitting':return result=await reconcileReviewBatch(db,api,job,'second');
   case 'second_submitted':return result=await pollAndIngest(db,api,job,'second',stopAt);
   case 'cleanup':return result=await cleanupAndSettle(db,api,job);
   default:throw Error('unknown_job_status');
  }
 }catch(e){error=String(e);throw e;}
 finally{
  if(job?.id) await db.from(JOBS).update({lease_token:null,lease_until:null}).eq('id',job.id).eq('lease_token',job.lease_token);
  await log.finish(error?'error':'ok',result||{},error);
 }
}

// The cron/admin drain runs several independent leased stages in one call,
// never starting a new stage when its shared execution window is nearly over.
// The explicit tick entrypoint remains available for an operator canary.
export async function promoEditorialDrain(db:any,api:Transport,maxStages=4,windowMs=42000){
 const deadline=Date.now()+Math.min(42000,Math.max(1000,windowMs));
 const results:any[]=[];
 for(let n=0;n<Math.min(4,Math.max(1,maxStages));n++){
  if(Date.now()>deadline-5000)break;
  const r=await promoEditorialTick(db,api,deadline);results.push(r);
  if((r as any).skipped||(r as any).blocked)break;
 }
 return results.length===1&&results[0]?.skipped?results[0]:{drained:results.length,results};
}
