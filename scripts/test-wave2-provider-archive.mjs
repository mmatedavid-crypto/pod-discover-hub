import test from "node:test";
import assert from "node:assert/strict";
import { buildLine } from "../supabase/functions/_shared/rss-wave2-review.ts";
import { archiveExistingWave2Job, analyzeArchivedWave2, exactHistoricalManifest, wave2ArchiveTick } from "../supabase/functions/_shared/rss-wave2-provider-archive.ts";
const org="org-XiCu9aHgxyjN0Ei1gW1Tdpt2",jid="11111111-1111-1111-1111-111111111111",target="22222222-2222-2222-2222-222222222222";
const snapshot={lane:"episode",id:target,fingerprint:"a".repeat(64),source:{title:"Kiss Anna és a városi könyvtár",description:"Kiss Anna a városi könyvtár történetéről és az új programokról beszél."},current:{seo_title:"Régi cím",seo_description:"Régi leírás",ai_summary:"Régi összefoglaló",people:[],companies:[],topics:[]}};
const req=buildLine(snapshot);
const job={id:jid,lane:"episode",status:"ingested",model:"gpt-6.2-sol",organization_id:org,batch_id:"batch_abc",input_file:"file-input",created_at:"2026-12-29T10:00:00Z"};
const row={job_id:jid,lane:"episode",target_id:target,fingerprint:snapshot.fingerprint,snapshot,request_line:req,custom_id:req.custom_id,status:"invalid",result:null,actual_usd:0.01};
const correction={field:"seo_title",action:"replace",old_value:"Régi cím",replacement:snapshot.source.title,evidence_field:"title",evidence:snapshot.source.title,evidence_2:"",evidence_3:"",reason:"Pontos forráscím."};
const wrong={...correction,field:"person",action:"add",old_value:"",replacement:"Idegen Név"};
const body={model:"gpt-6.2-sol",status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({decision:"review_needed",corrections:[correction,wrong]})}]}]};
const line={custom_id:req.custom_id,response:{status_code:200,body}};
const enc=new TextEncoder(),raw=enc.encode(JSON.stringify(line)+"\n");
function fake({enabled=true,wrongBatch=false,content=raw,publicBucket=false}={}){
 const saved=new Map(),calls=[],notes=[];
 const batch={id:wrongBatch?"batch_other":job.batch_id,input_file_id:job.input_file,metadata:{rss_wave2_job_id:jid,policy:"dec28_rss_review_only_v1"},endpoint:"/v1/responses",status:"completed",output_file_id:"file-output",error_file_id:null};
 const api=async(path,init)=>{calls.push([path,init?.method]);assert.equal(init?.method,"GET");if(path==="/batches/batch_abc")return {ok:true,data:batch};if(path==="/files/file-output")return {ok:true,data:{id:"file-output",bytes:content.length,expires_at:1798761600}};if(path==="/files/file-output/content")return {ok:true,res:new Response(content)};throw Error("unexpected path")};
 const bucket={upload:async(path,data,opts)=>{assert.equal(opts.upsert,false);if(saved.has(path))return {error:{message:"already exists"}};saved.set(path,new Uint8Array(data));return {error:null}},download:async(path)=>({data:saved.has(path)?new Blob([saved.get(path)]):null,error:saved.has(path)?null:{message:"missing"}})};
 const db={storage:{getBucket:async()=>({data:{id:"wave2-provider-archive-v1",public:publicBucket},error:null}),from(name){assert.equal(name,"wave2-provider-archive-v1");return bucket}},from(table){const result=table==="rss_wave2_jobs"?job:[row];return {select(){return this},eq(){return this},order(){return this},maybeSingle:async()=>({data:result,error:null}),limit:async()=>({data:result,error:null})}},rpc:async(name,args)=>{if(name==="rss_wave2_archive_scope_v1")return {data:enabled};if(name==="rss_wave2_archive_note_v1"){notes.push(args);return {data:true}}if(name==="rss_wave2_archive_pending_v1")return {data:[{job_id:jid}]};if(name==="rss_wave2_archive_status_v1")return {data:{complete:1}};throw Error("unexpected rpc")}};
 return {db,api,saved,calls,notes};
}
test("historical exact request, valid standalone correction and stale source protection",()=>{
 assert.equal(exactHistoricalManifest(job,[row]),true);
 const a=analyzeArchivedWave2(job,[row],[raw]);assert.equal(a.available,true);assert.equal(a.invalid_rows,1);assert.equal(a.completed_invalid,1);assert.equal(a.structural_candidate_count,1);assert.equal(a.candidates[0].correction.replacement,snapshot.source.title);
 assert.equal(a.candidates[0].state,"requires_independent_validation");assert.equal(a.candidates[0].current_source,"unchecked");
 const current=analyzeArchivedWave2(job,[row],[raw],new Map([[target,snapshot]]));assert.equal(current.candidates[0].current_source,"exact");
 const stale=analyzeArchivedWave2(job,[row],[raw],new Map([[target,{...snapshot,fingerprint:"b".repeat(64)}]]));assert.equal(stale.structural_candidate_count,0);assert.equal(stale.stale_candidate_count,1);
 assert.equal(exactHistoricalManifest(job,[{...row,fingerprint:"b".repeat(64)}]),false);
});
test("duplicate/unknown/missing output fails closed; raw archive is independent",()=>{
 assert.equal(analyzeArchivedWave2(job,[row],[raw,raw]).reason,"unknown_or_duplicate_custom_id");
 assert.equal(analyzeArchivedWave2(job,[row],[enc.encode("{}\n")]).reason,"unknown_or_duplicate_custom_id");
 assert.equal(analyzeArchivedWave2(job,[row],[]).reason,"manifest_missing_outputs");
 assert.equal(analyzeArchivedWave2(job,[row],[enc.encode("not-json")]).reason,"malformed_jsonl_or_utf8");
 const incomplete={...line,response:{status_code:200,body:{...body,status:"incomplete"}}};
 const a=analyzeArchivedWave2(job,[row],[enc.encode(JSON.stringify(incomplete))]);assert.equal(a.nonrecoverable_response_rows,1);assert.equal(a.structural_candidate_count,0);
});
test("archive GET-only exact raw bytes, private immutable readback and count-only receipt",async()=>{
 const f=fake();const a=await archiveExistingWave2Job(f.db,f.api,org,jid);assert.equal(a.archived,true);assert.equal(a.analysis.structural_candidate_count,1);assert.equal("candidates" in a.analysis,false);
 assert.deepEqual(f.saved.get("scope-631/"+jid+"/output-file-output.jsonl"),raw);
 assert.equal(f.notes.at(-1).p_state,"complete");assert.equal(f.notes.at(-1).p_receipt.objects.length,5);
 assert.equal(JSON.stringify(a).includes("Kiss Anna"),false);
 const first=new Map(f.saved);assert.equal((await archiveExistingWave2Job(f.db,f.api,org,jid)).archived,true);assert.deepEqual(f.saved,first);
 assert.deepEqual(f.calls.map(x=>x[1]),Array(6).fill("GET"));
});
test("malformed provider JSONL still retained and reported unavailable, never published",async()=>{
 const content=enc.encode("malformed output"),f=fake({content});const a=await archiveExistingWave2Job(f.db,f.api,org,jid);
 assert.equal(a.archived,true);assert.equal(a.analysis.available,false);assert.deepEqual(f.saved.get("scope-631/"+jid+"/output-file-output.jsonl"),content);
});
test("default-off and wrong bucket or provider identity no content downloaded",async()=>{
 const disabled=fake({enabled:false});assert.equal((await archiveExistingWave2Job(disabled.db,disabled.api,org,jid)).blocked,"archive_scope_disabled_or_drift");assert.equal(disabled.calls.length,0);
 const bad=fake({wrongBatch:true});assert.equal((await archiveExistingWave2Job(bad.db,bad.api,org,jid)).blocked,"archive_batch_identity");assert.equal(bad.saved.size,0);assert.equal(bad.calls.length,1);
 const publicBucket=fake({publicBucket:true});assert.equal((await archiveExistingWave2Job(publicBucket.db,publicBucket.api,org,jid)).blocked,"archive_bucket_not_private");assert.equal(publicBucket.calls.length,0);
});
test("archive tick uses bounded existing job selection only",async()=>{
 const f=fake();const a=await wave2ArchiveTick(f.db,f.api,org);assert.equal(a.results.length,1);assert.equal(a.status.complete,1);assert.equal(a.results[0].archived,true);
});
