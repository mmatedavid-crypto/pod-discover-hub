// Offline integration with the live local TS sources. Node >= 24, no transpiler.
// Run from the project root: node scripts/test-episode-editorial.mjs
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const stubs = new Map([
  ['https://esm.sh/@supabase/supabase-js@2.45.0', 'export function createClient() {return globalThis.fixture.db}'],
  ['../_shared/internal-auth.ts', 'export async function denyUntrustedCaller() {return null}'],
  ['../_shared/incident-guard.ts', 'export async function checkBackgroundJobsAllowed() {return {blocked:false}}'],
  ['../_shared/language-manual-guard.ts', 'export const NOT_MANUALLY_PRESERVED_OR="stub";'],
  ['../_shared/google-gemini-direct.ts', 'export const callGeminiOpenAI = opts => globalThis.fixture.model(opts);'],
  ['../_shared/lovable-ai.ts', 'export const callLovableAI = opts => globalThis.fixture.model(opts); export const gatewayModel = x=>({"gemini-2.5-flash-lite":"google/gemini-3.1-flash-lite","gemini-2.5-flash":"google/gemini-3.8-flash"})[x]??x;'],
]);
registerHooks({
  resolve(specifier, context, next) {
    if(stubs.has(specifier)) return {shortCircuit:true, url:'data:text/javascript,'+encodeURIComponent(stubs.get(specifier))};
    if (/^https?:/i.test(specifier)) throw Error('Forbidden external import: '+specifier);
    return next(specifier,context);
  }
});
let handler;
globalThis.Deno={serve:fn=>{handler=fn},env:{get:k=>k==='SUPABASE_URL'?'https://fixture.invalid':'mock'}};
globalThis.fetch=async()=>{ throw Error('Offline test attempted fetch'); };
await import(pathToFileURL(resolve('supabase/functions/seo-enrich-runner/index.ts')));
assert.equal(typeof handler,'function');
const id='bb001100-1000-4000-8000-000000000001', jobId='cc001100-1000-4000-8000-000000000001';
const evidence='Hogyan befolyásolja a téli áramtermelés a megtérülést?';
const clean=evidence+' Az adásban a napelemek elszámolási módjáról és a mérőóra cseréjéről is szó esik.';
const fresh='A téli áramtermelés hogyan befolyásolja a megtérülést?';
const title='Napelemek a háztetőn';
const original='Az előző ajánlót a szerkesztő kézzel pontosította.';
const fingerprint='c'.repeat(64);
const malicious='OLD_PROMPT_DO_NOT_SEND_TO_MODEL';

function fixtureFor(config){
  const pod = {id:'aaaa1100-1000-4000-8000-000000000001',title:'Energia és otthon',language:'hu',language_decision:'accept_hungarian',hosts:[],...config.podcast};
  const episode = {id,podcast_id:pod.id,title,description:clean,display_title:null,ai_summary:null,ai_summary_source:null,seo_title:null,seo_description:null,published_at:new Date().toISOString(),entity_extraction_evidence:null,podcasts:pod,...config.episode};
  const job = {id:jobId,status:'processing',kind:'seo_episode',target_id:id,target_type:'episode',input_hash:'queued',attempts:1,result:{},created_at:new Date().toISOString(),...config.job};
  const out = {seo_title:title,seo_description:evidence,ai_summary:fresh,summary_evidence:[evidence],summary_needs_review:false,people:[],mentioned:[],companies:[],tickers:[],topics:[],detected_language:'hu',...config.parsed};
  const review = config.review??{unsupported_statements:[],promo_or_listener_call:false};
  const f = {job,pod,episode,seen:[],writes:[],jobs:[],logs:[],marks:[],spend:[],bad:[],ai:[],reads:[],summary:null};
  const fail=(msg)=>{ f.bad.push(msg); throw Error(msg); };
  const ok=(data=null)=>({data,error:null});
  f.model=async opts=>{
    const name=opts.tool_choice?.function?.name;
    f.ai.push({name,opts});
    if(!['episode_seo','summary_support_check'].includes(name)) fail('unrecognized model request '+name);
    if(name==='episode_seo' && config.writerCode) return {ok:false,status:config.writerCode};
    if(name==='episode_seo' && config.beforeReturn) config.beforeReturn(f);
    if(name==='summary_support_check' && config.reviewCode) return {ok:false,status:config.reviewCode};
    const args = name==='episode_seo'?out:review;
    return {ok:true,status:200,model_used:opts.model,data:{usage:{prompt_tokens:120, completion_tokens:48},choices:[{message:{tool_calls:[{function:{name,arguments:JSON.stringify(args)}}]}}]}};
  };
  f.db={
    async rpc(name,p={}) {
      f.seen.push(name);
      switch(name) {
        case 'reap_ai_stale_locks': return ok(0);
        case 'claim_ai_jobs':return ok(f.seen.filter(n=>n===name).length===1?[structuredClone(job)]:[]);
        case 'set_seo_enrich_runner_schedule': return ok(true);
        case 'merge_ai_spend': f.spend.push(p);return ok(true);
        case 'get_episode_derivation_inputs_v1': {
          if(!p.p_ids.includes(id))fail('wrong episode for derivation');
          const text=config.clean===undefined?clean:config.clean;
          return ok(!text?[]:[{episode_id:id,cleaned_text:text,cleaner_method:'deterministic_v4',clean_hash:fingerprint,quality_status:config.quality??'valid',source_type:'rss'}]);
        }
        case 'mark_episode_derivation_v1':f.marks.push(p);return ok(true);
        case 'apply_episode_seo_result_v1':{
          if(p.p_episode_id!==id) fail('wrong episode for write');
          f.writes.push({name,fields:p.p_fields,params:p});
          return ok('current');
        }
        default: fail('unrecognized RPC '+name);
      }
    },
    from(table){
      let verb='read',patch,single=false,count=false,keys={};
      const query={
        select(col,o){if(o?.count)count=true;return this;},
        insert(p){verb='insert';patch=p;return this;},
        update(p){verb='update';patch=p;return this;},
        eq(k,v){keys[k]=v;return this;}, order(){return this;}, limit(){return this;}, is(){return this;}, or(){return this;}, not(){return this;},in(){return this;},
        maybeSingle(){single=true;return this;},single(){single=true;return this;},
        then(resolve,reject){
          return Promise.resolve().then(()=>{
            const result=v=>ok(structuredClone(single?v:(v?[v]:[])));
            if(verb!=='read'){
              if(table==='ai_enrichment_jobs'){
                if(keys.id!==jobId)fail('unexpected job write target');
                f.jobs.push(structuredClone(patch));return result({id:jobId});
              }
              if(table==='pipeline_runner_runs'){f.logs.push(structuredClone(patch));return result({id:'stub-run'});}
              if(table==='episodes'){f.writes.push({name:verb,fields:structuredClone(patch)});return result({id});}
              fail('unexpected write '+verb+' '+table);
            }
            f.reads.push(table);
            switch(table) {
              case 'app_settings':return result(keys.key==='ai_seo_controls'?{value:{enabled:true,daily_budget_usd:20,max_attempts:3,...config.controls}}:null);
              case 'ai_spend_daily':return result(null);
              case 'episodes':return result(episode);
              case 'podcasts':return result(pod);
              case 'episode_transcripts':return result(config.transcript&&keys.status==='ok'?{transcript:config.transcript,id:'transcript',status:'ok'}:null);
              case 'episode_derivation_state':return result({episode_id:id,clean_hash:config.clean===null?null:fingerprint,seo_status:'awaiting_initial',seo_hash:null,...config.state});
              case 'episode_clean_text':return result(config.clean===null?null:{episode_id:id,cleaned_text:config.clean??clean,quality_status:'valid',cleaner_method:'deterministic_v4',clean_hash:fingerprint});
              case 'ai_enrichment_jobs':return count?{count:0,...ok()}:result(job);
              default:fail('unrecognized read '+table);
            }
          }).then(resolve,reject);
        }
      };
      return query;
    },
  };
  return f;
}

async function invoke(cfg={}){
  const f=globalThis.fixture=fixtureFor(cfg);
  const res=await handler(new Request('https://fixture.invalid/seo-enrich-runner',{method:'POST',body:JSON.stringify({batch:1,max_jobs_per_run:1,concurrency:1})}));
  const result=f.summary=await res.json();
  if(process.env.DEBUG_FIXTURE) console.info({result,bad:f.bad,reads:f.reads,seen:f.seen,last:f.jobs.at(-1),writes:f.writes,model:f.ai.map(a=>a.name)});
  assert.deepEqual(f.bad,[]);
  assert.equal(res.status,200,JSON.stringify(result));
  assert.equal(result.ok,true);
  assert.equal(result.processed,1);
  assert.equal(result.failed,cfg.expectedFailures??0,JSON.stringify(f.jobs));
  assert.equal(f.logs.at(-1)?.outcome,'ok');
  assert.ok(result.editorial_policy);
  assert.equal(result.editorial_policy,f.logs.at(-1).meta.editorial_policy);
  assert.equal(result.editorial_policy,f.logs[0].meta.editorial_policy);
  if(f.ai.length) assert.equal(f.ai[0].opts.prompt_version,result.editorial_policy);
  assert.ok(f.jobs.length,'no job result persisted');
  for(const a of f.ai)assert.ok(!JSON.stringify(a.opts.messages).includes(malicious),'legacy prompt actually sent');
  if(!f.ai.length||cfg.writerCode) assert.equal(f.spend.length,0);
  else assert.ok(f.spend[0]?.p_total_amount>0,'AI generation went unmetered');
  return f;
}
const names=f=>f.ai.map(x=>x.name);
const values=f=>f.writes.map(w=>w.fields.ai_summary).filter(Boolean);
const cleanWrite=f=>{
  assert.deepEqual(values(f),[fresh]);
  const w=f.writes.find(w=>w.fields.ai_summary===fresh);
  assert.equal(w.name,'apply_episode_seo_result_v1');
  assert.equal(w.params.p_used_hash,fingerprint);
  assert.equal(w.params.p_primary,'clean_text');
  assert.ok(!('summary_evidence' in w.fields));
  assert.equal(f.jobs.at(-1).status,'done');
  const {editorial,parsed,prompt}=f.jobs.at(-1).result;
  assert.equal(editorial.version,f.summary.editorial_policy);
  assert.equal(editorial.decision,'publish');
  assert.equal(editorial.evidence[0].field,'description');
  assert.equal(editorial.evidence[0].length,evidence.length);
  assert.equal(editorial.evidence[0].offset,0);
  assert.ok(!('summary_evidence' in parsed));
  assert.equal(prompt,null);
  assert.equal(f.summary.editorial.published,1);
  assert.equal(f.spend[0].p_calls,f.ai.length);
};
test('empty source including a legacy queued prompt does not call either model', async()=>{
  const f=await invoke({episode:{title:'Kovács Tamás, a Nemzeti Közszolgálati Egyetem docense',description:''},clean:null,job:{result:{prompt:malicious}}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(values(f),[]);
});
test('a repeated title is not independent episode evidence',async()=>{
  const t='Kovács Tamás, a Nemzeti Közszolgálati Egyetem docense az InfoRádió Aréna című műsorában';
  const f=await invoke({episode:{title:t,description:t},clean:t,job:{result:{prompt:malicious}}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(values(f),[]);
});
test('manually corrected description remains unchanged',async()=>{
  const f=await invoke({episode:{ai_summary:original,ai_summary_source:'chatgpt_publisher_rss_review'}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(f.writes,[]);
});
test('pre-existing normal summaries are kept during new-only rollout',async()=>{
  const f=await invoke({episode:{ai_summary:original,ai_summary_source:'description'}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(f.writes,[]);
});
test('a short grounded question is accepted with only one model call and the current source hash',async()=>{
  const f=await invoke({job:{result:{prompt:malicious}}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.ok(f.ai[0].opts.messages.some(m=>m.content.includes(clean)));
  cleanWrite(f);
});
for(const bad of ['Kiss Tibor és a téli áramtermelés hatása a megtérülésre.','A téli áramtermelés 60 százalékkal nőtt.']){
  test('unsupported claim never reaches public data: '+bad,async()=>{
    const f=await invoke({parsed:{ai_summary:bad,seo_description:bad,seo_title:bad}});
    assert.deepEqual(names(f),['episode_seo']);
    assert.deepEqual(values(f),[]);
    assert.doesNotMatch(JSON.stringify(f.writes),/Kiss Tibor|60 százalék/);
  });
}
test('cannot forge a supporting span',async()=>{
  const f=await invoke({parsed:{summary_evidence:['Nincsen ilyen mondat a forrásban.']}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(values(f),[]);
});
test('empty answer is a valid result, without second opinion',async()=>{
  const f=await invoke({parsed:{ai_summary:'',summary_evidence:[]}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(values(f),[]);
  assert.equal(f.jobs.at(-1).status,'done');
});
test('ambiguous draft is published only on verifier pass',async()=>{
  const f=await invoke({parsed:{summary_needs_review:true}});
  assert.deepEqual(names(f),['episode_seo','summary_support_check']);
  assert.notEqual(f.ai[0].opts.model,f.ai[1].opts.model);
  assert.ok(f.ai[1].opts.messages.some(m=>m.content.includes(fresh)&&m.content.includes(evidence)));
  cleanWrite(f);
});
for(const review of [{unsupported_statements:['nem igazolható'],promo_or_listener_call:false},{unsupported_statements:[],promo_or_listener_call:true},{}]){
  test('verifier refuses or malformed: '+JSON.stringify(review),async()=>{
    const f=await invoke({parsed:{summary_needs_review:true},review});
    assert.deepEqual(names(f),['episode_seo','summary_support_check']);
    assert.deepEqual(values(f),[]);
  });
}
test('an in-flight human edit prevents publication of the pending draft',async()=>{
  const f=await invoke({beforeReturn:f=>{f.episode.ai_summary=original;f.episode.ai_summary_source='chatgpt_metadata_review';}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(f.writes,[]);
});
test('source transcript can ground a short summary without a publisher description',async()=>{
  const transcript=clean+' A szomszéd házban használt napelemek télen kevesebb áramot termelnek, de a tető tájolása és dőlésszöge is hatással van a megtérülésre.';
  const f=await invoke({transcript,episode:{description:''},clean:null});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(values(f),[fresh]);
  assert.equal(f.writes[0].params.p_primary,'transcript');
  assert.equal(f.writes[0].params.p_used_hash,null);
});
test('model self-check cannot override a deterministic question-to-answer alert',async()=>{
  const f=await invoke({
    parsed:{ai_summary:'A téli áramtermelés befolyásolja a megtérülést.',summary_needs_review:false},
    review:{unsupported_statements:['Kérdésből állítás lett.'],promo_or_listener_call:false}
  });
  assert.deepEqual(names(f),['episode_seo','summary_support_check']);
  assert.deepEqual(values(f),[]);
});
test('Ildikó regression: title-only literary data cannot turn into an interview',async()=>{
  const t='T. Fiser Ildikó - Apróföld meséi: A mikulásmanók karácsonya';
  const f=await invoke({episode:{title:t,description:t},podcast:{id:'6f43ae8a-ff84-4617-b9d2-c8ec73c9d8e3',title:'Aludj el szépen!'},clean:t,job:{result:{prompt:malicious}},parsed:{ai_summary:'T. Fiser Ildikó az alkotói folyamatáról beszélget.',people:['T. Fiser Ildikó']}});
  assert.deepEqual(names(f),[]);
  assert.doesNotMatch(JSON.stringify(f.writes),/alkotói folyamat|beszélget/);
  for(const w of f.writes)assert.deepEqual(w.fields.people??[],[]);
});
test('a same-version completed job is not paid twice',async()=>{
  const f=await invoke({state:{seo_status:'current',seo_hash:fingerprint}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(f.writes,[]);
});
test('unverified names, organizations and tickers do not leak through auxiliary fields',async()=>{
  const f=await invoke({parsed:{people:['Kiss Tibor'],mentioned:['Nagy Endre'],companies:['Fenyő Kft.'],tickers:['NVDA']}});
  assert.doesNotMatch(JSON.stringify(f.writes),/Kiss Tibor|Nagy Endre|Fenyő Kft|NVDA/);
});
for(const code of [402,429]){
  for(const key of ['reviewCode','writerCode']){
    test(key+' provider outage '+code+' refunds attempt and does not publish',async()=>{
      const f=await invoke({parsed:{summary_needs_review:true},[key]:code,expectedFailures:1});
      assert.deepEqual(names(f),key==='reviewCode'?['episode_seo','summary_support_check']:['episode_seo']);
      assert.deepEqual(f.writes,[]);
      assert.equal(f.jobs.at(-1).status,'pending');
      assert.equal(f.jobs.at(-1).attempts,0);
      assert.equal(f.summary.rate_limited,1);
      if(key==='reviewCode')assert.equal(f.spend[0].p_calls,1);
    });
  }
}
test('unavailable reviewer fails closed',async()=>{
  const f=await invoke({parsed:{summary_needs_review:true},reviewCode:503});
  assert.deepEqual(names(f),['episode_seo','summary_support_check']);
  assert.deepEqual(values(f),[]);
  assert.equal(f.jobs.at(-1).result.editorial.review_result,'verifier_unavailable');
  assert.equal(f.summary.editorial.omitted,1);
});
test('short source quality valid_short is accepted and written with its hash',async()=>{
  const f=await invoke({clean:evidence,quality:'valid_short',episode:{description:'Rosszul tisztított leírás.'}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.ok(f.ai[0].opts.messages.some(m=>m.content.includes(evidence)));
  assert.ok(!f.ai[0].opts.messages.some(m=>m.content.includes('Rosszul tisztított leírás.')));
  cleanWrite(f);
});
test('explicitly rejected clean source is not bypassed by legacy prefilled job or RSS',async()=>{
  const f=await invoke({quality:'invalid',job:{result:{prompt:malicious}}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(values(f),[]);
});
test('missing self-check field fails closed',async()=>{
  const f=await invoke({parsed:{summary_needs_review:undefined}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(values(f),[]);
  assert.equal(f.jobs.at(-1).result.editorial.reason,'missing_self_check');
});
test('approved description repeated verbatim does not produce a redundant summary',async()=>{
  const f=await invoke({parsed:{ai_summary:clean,summary_evidence:[clean]}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(values(f),[]);
  assert.equal(f.jobs.at(-1).result.editorial.reason,'publisher_text_sufficient');
});
test('untrusted empty transcript job metadata cannot introduce source data',async()=>{
  const f=await invoke({episode:{description:''},clean:null,job:{result:{source:'transcript',prompt:malicious}}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(values(f),[]);
  assert.equal(f.summary.editorial.no_source,1);
});

test('placeholder never turns into a published recommendation', async()=>{
  const f=await invoke({episode:{is_prefetch_placeholder:true}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(f.writes,[]);
});
test('a private transcript cannot be copied as a public summary', async()=>{
  const transcript=clean + ' A szomszéd házban használt napelemek télen kevesebb áramot termelnek, de a tető tájolása és dőlésszöge is hatással van a megtérülésre.';
  const f=await invoke({transcript,episode:{description:''},clean:null,parsed:{ai_summary:evidence}});
  assert.deepEqual(values(f),[]);
  assert.equal(f.jobs.at(-1).result.editorial.reason,'transcript_verbatim');
});
test('a title with a link and no other facts cannot trigger a model call',async()=>{
  const f=await invoke({clean:null,episode:{description:title+" https://example.com/episode"}});
  assert.deepEqual(names(f),[]);
  assert.deepEqual(values(f),[]);
});

test('a valid summary cannot entrain a swapped speaker role in unreviewed SEO', async () => {
  const source = clean + ' Kovács Tamás a vendég, Exterde Tibor a műsorvezető.';
  const bad = 'Exterde Tibor a vendég.';
  const f = await invoke({episode:{description:source},clean:source,
    parsed:{seo_title:bad,seo_description:bad}});
  assert.deepEqual(names(f),['episode_seo']);
  assert.deepEqual(values(f),[fresh]);
  assert.doesNotMatch(JSON.stringify(f.writes),/Exterde Tibor a vendég/);
  assert.doesNotMatch(JSON.stringify(f.jobs.at(-1).result.parsed),/Exterde Tibor a vendég/);
});

test('a date from a different source claim needs a reviewer before publication', async () => {
  const source = '2024 a korábbi támadások éve. 2026 októberében megjelent a Mistral Large 4.';
  const bad = '2024 októberében megjelent a Mistral Large 4.';
  const f = await invoke({episode:{title:'Fekete október',description:source},clean:source,
    parsed:{ai_summary:bad,summary_evidence:[source],seo_title:bad,seo_description:bad},
    review:{unsupported_statements:[bad],promo_or_listener_call:false}});
  assert.deepEqual(names(f),['episode_seo','summary_support_check']);
  assert.deepEqual(values(f),[]);
  assert.doesNotMatch(JSON.stringify(f.writes),/2024 októberében/);
  assert.doesNotMatch(JSON.stringify(f.jobs.at(-1).result.parsed),/2024 októberében/);
});
