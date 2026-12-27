import assert from 'node:assert/strict';
import {promoEditorialTick,promoEditorialDrain,reviewPairReserve,SECOND_RESERVE_USD,billedUsage} from '../supabase/functions/_shared/promo-editorial-review-worker.ts';
import {buildLegacyReviewRequest,buildIndependentReviewRequest,secondRequestReservationBound,validateLegacyReview,validateIndependentReview,estimatedMaximumBatchCost} from '../supabase/functions/_shared/promo-editorial-review-batch.ts';

const id='12345678-1234-1234-1234-123456789abc';
const fingerprint='a'.repeat(32),clean_hash='b'.repeat(32);
const input={episode_id:id,fingerprint,clean_hash,summary_source:'description',protected_reason:null,source_complete:true,published_at:'2026-01-01',facts:{title:'Pincelesen',show:'Bor',description:'A Mokos Pincészet Palkonyán található. A borok és a gyümölcsborok kerülnek szóba.',transcript:''},fields:{ai_summary:'A Mokos Pincészet Villányban található.',seo_title:'Pincelesen',seo_description:'A Mokos Pincészet Villányban található.'},signals:[]};
const initialItem=()=>({episode_id:id,ordinal:1,expected_clean_hash:clean_hash,expected_summary_source:'description',signals:['test'],status:'selected',priority:1,admitted_fingerprint:fingerprint,fingerprint,proposals:null,job_id:null,primary_usd:null,second_usd:null});
class Q{
 constructor(db,table){this.db=db;this.table=table;this.filters=[];}
 select(){return this;}
 eq(k,v){this.filters.push(r=>r[k]===v);return this;}
 gt(k,v){this.filters.push(r=>r[k]>v);return this;}
 order(){return this;}
 limit(){return this;}
 maybeSingle(){this.singleFlag=true;return this;}
 update(v){this.patch=v;return this;}
 insert(v){this.inserted=v;return this;}
 single(){this.singleFlag=true;return this;}
 then(resolve,reject){
  try{
   const t=this.db.tables[this.table]||[];const items=t.filter(r=>this.filters.every(f=>f(r)));
   if(this.patch) for(const r of items) Object.assign(r,this.patch);
   if(this.inserted) return Promise.resolve({data:{id:'test-log'}}).then(resolve,reject);
   return Promise.resolve({data:this.singleFlag?structuredClone(items[0]||null):structuredClone(items)}).then(resolve,reject);
  }catch(e){return Promise.reject(e).then(resolve,reject);}
 }
}
class DB{
 constructor(o={}){
  this.deadline='2999-12-01';this.stages=[];this.o=o;this.events=[];this.input=structuredClone(input);this.reserved=0;
  this.tables={app_settings:[{key:'promo_editorial_review_controls',value:{enabled:true}}],promo_editorial_review_jobs:[],promo_editorial_review_items:[initialItem()]};}
 from(t){return new Q(this,t);}
 get job(){return this.tables.promo_editorial_review_jobs[0]}
 get item(){return this.tables.promo_editorial_review_items[0]}
 get items(){return this.tables.promo_editorial_review_items;}
 async rpc(name,p){
  this.events.push(name);
  let data;
  switch(name){
   case 'claim_promo_editorial_review_job_v1':{
    if(!this.job){this.tables.promo_editorial_review_jobs.push({id:'job1',status:'preparing',reserved_cost_usd:0,files:[]});for(const i of this.items)Object.assign(i,{job_id:'job1',status:'prepared'});}
    if(this.job.status==='ingested') data={blocked:'no_selected'};
    else {Object.assign(this.job,{lease_token:'token',lease_until:'2999-12-01'});data=structuredClone(this.job);}break;
   }
   case 'promo_editorial_review_allowed_v1':data=true;break;
   case 'promo_editorial_review_input_v1':data=structuredClone(this.input);break;
   case 'promo_editorial_read_inputs_v1':assert(p.p_ids.length<=50);data=p.p_ids.map(episode_id=>({...structuredClone(this.input),episode_id}));break;
   case 'promo_editorial_expiry_v1':data=this.deadline;break;
   case 'patch_promo_editorial_review_item_v1':{const i=this.items.find(i=>i.episode_id===p.p_episode);assert.equal(p.p_token,'token');assert.equal(p.p_expected,i.status);Object.assign(i,p.p_patch);data=true;break;}
   case 'patch_promo_editorial_review_items_v1':assert(p.p_changes.length<=100);for(const r of p.p_changes){const i=this.items.find(i=>i.episode_id===r.episode_id);assert.equal(r.expected,i.status);Object.assign(i,r.patch);}data=p.p_changes.length;break;
   case 'reserve_promo_editorial_review_v1':assert.equal(p.p_token,'token');this.stages.push(p.p_stage);data=!this.o.rejectBudget&&!(p.p_stage==='second'&&this.o.rejectSecond);if(data){if(p.p_stage==='primary'){assert(p.p_second>0);this.job.second_reserved_usd=p.p_second;this.job.primary_accounted_usd=p.p_amount;this.reserved=p.p_amount+p.p_second;}else {assert(p.p_amount<=this.job.second_reserved_usd+1e-8);this.reserved=this.items.reduce((v,i)=>v+(i.primary_usd||0),0)+p.p_amount;this.job.second_reserved_usd=p.p_amount;}this.job.reserved_cost_usd=this.reserved;}break;
   case 'promo_editorial_review_may_submit_v1':data=this.reserved>0;break;
   case 'settle_promo_editorial_review_v1':assert.equal(this.job.status,'cleanup');data=p.p_complete?p.p_cost:Math.max(p.p_cost,this.reserved);Object.assign(this.job,{status:'ingested',actual_cost_usd:data});break;
   default:throw Error('unknown rpc '+name);
  }
  return {data};
 }
}
const keep={action:'keep',old_excerpt:null,replacement:null,evidence:[],reason:''};
const replace={action:'replace',old_excerpt:'Villányban található',replacement:'A Mokos Pincészet Palkonyán található.',evidence:[{field:'description',quote:'A Mokos Pincészet Palkonyán található.'}],reason:'Helyszín'};
const primary={ai_summary:replace,seo_title:keep,seo_description:replace};
const second={decisions:[{field:'ai_summary',accept:true,evidence:replace.evidence,reason:'yes'},{field:'seo_description',accept:false,evidence:[],reason:'no'}]};
function transport(db,o={}){
 const files=new Map(),posts=[],deletes=[],batches=new Map(),responses=new Map();
 let counter=0;
 const api=async(path,opt={})=>{
  const m=opt.method||'GET';
  if(path==='/files'&&m==='POST'){
   assert(db.reserved>0&&db.job.second_reserved_usd>0,'reserve both stages before primary upload');
   assert.equal(opt.body.get('expires_after[seconds]'),'259200');
   const f='file'+(++counter);const lines=(await opt.body.get('file').text()).trim().split('\n').map(JSON.parse);
   files.set(f,lines);return {ok:true,status:200,data:{id:f}};
  }
  if(path==='/batches'&&m==='POST'){
   const v=JSON.parse(opt.body);assert.equal(v.output_expires_after.seconds,259200);
   assert.equal(v.completion_window,'24h');assert.equal(db.job.status,v.metadata.stage+'_submitting');
   posts.push(v);if(o.rejectPost)return {ok:false,status:429,data:{error:{code:'insufficient_quota'}}};const b='batch'+posts.length;const out='out'+posts.length;
   const obj={id:b,status:o.waiting?'in_progress':'completed',metadata:v.metadata,input_file_id:v.input_file_id,output_file_id:out};
   batches.set(b,obj);
   const result=v.metadata.stage==='primary'?(o.noChange?{ai_summary:keep,seo_title:keep,seo_description:keep}:primary):second;
   responses.set(out,files.get(v.input_file_id).map(l=>({custom_id:l.custom_id,response:{status_code:200,body:{status:'completed',usage:{input_tokens:100,output_tokens:50},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]}}})));
   if(o.ambiguous&&posts.length===1) throw Error('network timeout after acceptance');
   return {ok:true,status:200,data:{id:b}};
  }
  if(path.startsWith('/batches?'))return {ok:true,status:200,data:{data:[...batches.values()],has_more:false}};
  if(path.startsWith('/batches/'))return {ok:true,status:200,data:batches.get(path.split('/')[2])};
  if(path.endsWith('/content')){
   const x=responses.get(path.split('/')[2]);return {ok:true,res:new Response(x.map(JSON.stringify).join('\n'))};
  }
  if(path.startsWith('/files/')&&m==='DELETE'){deletes.push(path.split('/')[2]);return {ok:true,status:200};}
  throw Error('unexpected network call '+path);
 };
 return {api,posts,deletes};
}
async function run(){
 const db=new DB(), t=transport(db);
 assert(reviewPairReserve(buildLegacyReviewRequest(input))>SECOND_RESERVE_USD);
 assert.equal(JSON.parse(buildLegacyReviewRequest(input).body.input).published_at,input.published_at);
 assert.equal(billedUsage('primary',{usage:{input_tokens:100,output_tokens:50}}),0.0000175);
 assert.equal(billedUsage('second',{}),null);
 assert.equal((await promoEditorialTick(db,t.api)).submitted,'primary');
 assert.equal(db.job.status,'primary_submitted');
 assert.equal((await promoEditorialTick(db,t.api)).ingested,'primary');
 assert.equal(db.item.status,'primary_done');
 assert.equal((await promoEditorialTick(db,t.api)).submitted,'second');
 assert.equal((await promoEditorialTick(db,t.api)).ingested,'second');
 assert.equal(db.item.status,'reviewed');
 assert.deepEqual(db.item.final_fields,{ai_summary:replace.replacement});
 assert.equal(db.item.proposals,null,'do not retain source snippets after review');
 const done=await promoEditorialTick(db,t.api);
 assert(done.settled&&!done.uncertain);
 assert.equal(t.posts.length,2);assert.deepEqual(db.stages,['primary','second']);
 assert.equal(t.posts[1].metadata.stage,'second');
 assert.equal(t.deletes.length,4,'delete input and output file for both stages');
 assert(done.accounted_usd<db.reserved);
 assert(db.events.indexOf('reserve_promo_editorial_review_v1')<db.events.lastIndexOf('promo_editorial_review_may_submit_v1'));

 // Uncertain POST: reconcile exact existing metadata, never duplicate POST.
 const db2=new DB(), t2=transport(db2,{ambiguous:true});
 await assert.rejects(promoEditorialTick(db2,t2.api),/network timeout/);
 assert.equal(db2.job.status,'primary_submitting');
 assert.equal((await promoEditorialTick(db2,t2.api)).reconciled,'primary');
 assert.equal(t2.posts.length,1);

 // Provider cap denied: no provider calls, even upload.
 const db3=new DB({rejectBudget:true}),t3=transport(db3);
 assert.equal((await promoEditorialTick(db3,t3.api)).blocked,'grant_or_cap');
 assert.equal(t3.posts.length,0);

 // Change source after primary: no second paid call, no accepted fields.
 const db4=new DB(),t4=transport(db4);
 await promoEditorialTick(db4,t4.api);await promoEditorialTick(db4,t4.api);
 db4.input.fingerprint='c'.repeat(32);
 await promoEditorialTick(db4,t4.api);assert.equal(db4.item.status,'stale');assert.equal(t4.posts.length,1);
 await promoEditorialTick(db4,t4.api);assert.equal(db4.job.status,'ingested');

 // Unapproved source: no paid call and no evidence package stored.
 const db5=new DB(),t5=transport(db5);db5.input={episode_id:id,source_complete:false,protected_reason:'approved_clean_source_needed'};
 await promoEditorialTick(db5,t5.api);assert.equal(db5.item.status,'source_needed');assert.equal(t5.posts.length,0);
 // Explicit provider rejection pauses this job; no repeat POST on later tick.
 const db6=new DB(),t6=transport(db6,{rejectPost:true});
 assert.equal((await promoEditorialTick(db6,t6.api)).blocked,'provider_rejected');
 assert.equal((await promoEditorialTick(db6,t6.api)).blocked,'provider_rejected_operator_review');
 assert.equal(t6.posts.length,1);
 // Pending provider poll delays this job, allowing the actual SQL claim
 // scheduler to prepare another within max 4 outstanding reservations.
 const db7=new DB(),t7=transport(db7,{waiting:true});
 await promoEditorialTick(db7,t7.api);
 assert.equal((await promoEditorialTick(db7,t7.api)).waiting,'primary');
 assert(new Date(db7.job.next_poll_at).getTime()-Date.now()>4*60000);
 // Defense in depth: no transcript leaves the initial RSS-only scope.
 const db8=new DB(),t8=transport(db8);db8.input.facts.transcript='private source';await promoEditorialTick(db8,t8.api);assert.equal(db8.item.status,'source_needed');assert.equal(t8.posts.length,0);
 // Cheap no-change rows incur no independent-review reservation or POST.
 const db9=new DB(),t9=transport(db9,{noChange:true});
 await promoEditorialTick(db9,t9.api);await promoEditorialTick(db9,t9.api);
 assert.equal(db9.item.status,'no_change');
 await promoEditorialTick(db9,t9.api);await promoEditorialTick(db9,t9.api);
 assert.equal(t9.posts.length,1);assert.deepEqual(db9.stages,['primary']);
 // Second stage must be separately reserved, and stops before upload.
 const db10=new DB({rejectSecond:true}),t10=transport(db10);
 await promoEditorialTick(db10,t10.api);await promoEditorialTick(db10,t10.api);
 assert.equal((await promoEditorialTick(db10,t10.api)).blocked,'grant_or_cap_second');
 assert.equal(t10.posts.length,1);assert.equal(db10.item.status,'primary_done');
 db10.deadline=new Date(Date.now()+24.5*3600e3).toISOString();
 assert.equal((await promoEditorialTick(db10,t10.api)).skipped,'second_expiry');
 assert.equal(db10.item.status,'deferred_budget');assert.equal(t10.posts.length,1);
 // First stage refuses if two full 24-hour batch windows do not fit.
 const db11=new DB(),t11=transport(db11);db11.deadline=new Date(Date.now()+49.5*3600e3).toISOString();
 assert.equal((await promoEditorialTick(db11,t11.api)).skipped,'primary_expiry');assert.equal(t11.posts.length,0);
 // Empty SEO metadata is a real fixable defect, not unsupported old claim.
 const missing=structuredClone(input);missing.fields.seo_title=null;
 const fill={action:'replace',old_excerpt:null,replacement:'Mokos Pincészet Palkonyán',evidence:replace.evidence,reason:'Hiányzó cím'};
 const v=validateLegacyReview(missing,{ai_summary:keep,seo_title:fill,seo_description:keep});
 assert.equal(v.proposals.length,1);assert.equal(v.proposals[0].old_excerpt,null);
 assert.equal(validateIndependentReview(missing,v.proposals,{decisions:[{field:'seo_title',accept:true,evidence:replace.evidence,reason:'yes'}]})[0].status,'reviewed_suggestion');
 assert.equal(validateLegacyReview(input,{ai_summary:keep,seo_title:fill,seo_description:keep}).proposals.length,0);
 assert.equal(validateLegacyReview({...missing,fields:{...missing.fields,ai_summary:null}},{ai_summary:fill,seo_title:keep,seo_description:keep}).proposals.length,0);
 // The actual independent request is within the prefunded bound.
 const xcopy=structuredClone(input);const proposal=validateLegacyReview(xcopy,primary).proposals;
 assert(estimatedMaximumBatchCost(buildIndependentReviewRequest(xcopy,proposal))<=secondRequestReservationBound(xcopy));
 // 500 real worker fixture outputs: five atomic batches, not fifty minutes
 // of cron waits. No actual provider or database calls in the fixture.
 const many=new DB();many.tables.promo_editorial_review_items=Array.from({length:500},(_,k)=>({...initialItem(),ordinal:k+1,episode_id:'12345678-1234-1234-1234-'+String(k+1).padStart(12,'0')}));
 const mt=transport(many,{noChange:true});
 assert.equal((await promoEditorialTick(many,mt.api)).submitted,'primary');
 const ingest=await promoEditorialTick(many,mt.api);assert.equal(ingest.ingested,'primary');
 assert.equal(many.items.filter(i=>i.status==='no_change').length,500);
 assert.equal(many.events.filter(x=>x==='patch_promo_editorial_review_items_v1').length,5);
 const drainDb=new DB(),drainTransport=transport(drainDb);
 const drain=await promoEditorialDrain(drainDb,drainTransport.api);
 assert.equal(drain.drained,4);assert.equal(drainTransport.posts.length,2);
 assert.equal(drainDb.item.status,'reviewed');
 console.log('Promo review worker fixtures: reserve-before-upload, two-pass review, provider TTL/cleanup, ambiguous POST reconciliation, cap refusal, stale input, protected source all passed (offline transport/DB).');
}
await run();
