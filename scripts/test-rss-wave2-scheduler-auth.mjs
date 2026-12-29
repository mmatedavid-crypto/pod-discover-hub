import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const file=readFileSync(new URL("../supabase/functions/person-relevance-openai-batch/index.ts",import.meta.url),"utf8");
const listStart=file.indexOf("const RSS_WAVE2_SCHEDULER_ACTIONS = new Set(");
const handlerStart=file.indexOf("async function handleWave2Action(",listStart);
const serveStart=file.indexOf("Deno.serve(async (req) => {",handlerStart);
assert(listStart>=0&&handlerStart>listStart&&serveStart>handlerStart);
const json=(value,status=200)=>Response.json(value,{status});
const actionNames=["rss_wave2_status","rss_wave2_provider_preflight","rss_wave2_submit","rss_wave2_poll","rss_wave2_error_diagnostics","rss_wave2_archive_tick","rss_wave2_archive_status"];
test("actual request-entry route requires verified scheduler provenance, explicit POST trigger and exact action",async()=>{
 const end=file.indexOf("    const controls = await loadControls(db);",serveStart);
 assert(end>serveStart);
 const prefix=file.slice(listStart,handlerStart)+file.slice(serveStart,end)+
   'return json({admin_dispatch:true}); } catch (e) { return json({error:String(e)},500); } });';
 let serve,dispatch=[],ticks=0,adminChecks=0;
 const verified=new WeakSet();
 const Deno={serve:f=>{serve=f},env:{get:()=>""}};
 const deny=async(req,job)=>{
  assert.equal(job,"person-relevance-openai-batch");
  const kind=req.headers.get("test-kind");
  if(kind==="scheduler"){verified.add(req);return null;}
  return ["function-token","service","admin"].includes(kind)?null:json({error:"forbidden"},403);
 };
 const requireAdmin=async(db,req)=>{adminChecks++;return req.headers.get("test-kind")==="admin"?"admin-user":null};
 new Function("Deno","denyUntrustedCaller","corsHeaders","createClient","tickAction","json","isTrustedSchedulerCaller","requireAdmin","handleWave2Action",stripTypeScriptTypes(prefix))(
   Deno,deny,{},()=>({}),async()=>{ticks++;return{tick:true}},json,req=>verified.has(req),requireAdmin,
   async(db,body)=>{dispatch.push(body.action);return json({wave:body.action})});
 const request=async(kind,body,method="POST")=>serve(new Request("https://test.example",{method,headers:{"test-kind":kind,"content-type":"application/json"},body:JSON.stringify(body)}));
 for(const action of actionNames){
  const body={action,trigger:"rss_wave2_scheduler"};
  const r=await request("scheduler",body);assert.equal(r.status,200);assert.deepEqual(await r.json(),{wave:action});
  for(const kind of ["public","function-token","service"]){
   const bad=await request(kind,{...body,isTrustedSchedulerCaller:true,scheduler:true});assert.equal(bad.status,403,kind+action);
  }
  assert.equal((await request("scheduler",{action})).status,403);
  assert.equal((await request("scheduler",{action,trigger:"cron"})).status,403);
  assert.equal((await request("scheduler",body,"PUT")).status,403);
 }
 assert.deepEqual(dispatch,actionNames);
 for(const action of ["promo_editorial_admit","promo_editorial_review_tick","promo_editorial_apply","legacy_editorial_review_seed","status","rss_wave2_submit_extra","tick"])
  assert.equal((await request("scheduler",{action,trigger:"rss_wave2_scheduler"})).status,403,action);
 assert.equal(ticks,0);
 const tick=await request("scheduler",{action:"tick",trigger:"cron"});assert.deepEqual(await tick.json(),{tick:true});assert.equal(ticks,1);
 const admin=await request("admin",{action:"promo_editorial_apply"});assert.deepEqual(await admin.json(),{admin_dispatch:true});
 assert(adminChecks>0);
 const switchEnd=file.indexOf('case "promo_editorial_review_status":',end);
 const sw=file.slice(end,switchEnd);
 for(const action of actionNames)assert(sw.includes('case "'+action+'"'));
 assert(sw.includes("return await handleWave2Action(db,body)"));
});
test("actual shared action handler has exact action allowlist and one exact organization transport, no bypass of worker",async()=>{
 const code=stripTypeScriptTypes(file.slice(listStart,serveStart));
 let settingsReads=0;let workerCalls=[];let provider=[];
 const expected="org-test123";let cfg={scope:"dec27_promo_review_v1",organization_verified:true,verified_organization_id:expected};
 const db={from(table){assert.equal(table,"app_settings");settingsReads++;return {select(){return this},eq(key,value){assert.equal(key,"key");assert.equal(value,"promo_editorial_review_controls");return this},maybeSingle:async()=>({data:{value:cfg}})}}};
 const exactHeaders=(headers,org)=>({...headers,"OpenAI-Organization":org});
 const api=async(path,init)=>{provider.push({path,org:init.headers["OpenAI-Organization"]});return {ok:true}};
 const status=async()=>({status:"ok"});
 const preflight=async(transport,org)=>{workerCalls.push(["preflight",org]);return transport("/models")};
 const submit=async(db,transport,org,lane,ids)=>{workerCalls.push(["submit",org,lane,ids]);return transport("/mock-submit")};
 const poll=async(db,transport,org,id)=>{workerCalls.push(["poll",org,id]);return transport("/mock-poll")};
 const diag=async(db,transport,org,id,inspect)=>{workerCalls.push(["diagnostics",org,id,inspect]);return transport("/mock-diagnostics")};
 const archive=async(db,transport,org)=>{workerCalls.push(["archive_tick",org]);return transport("/mock-archive",{method:"GET"})};
 const rpc=async(db,name,args)=>{assert.equal(name,"rss_wave2_archive_status_v1");workerCalls.push(["archive_status",args.p_org]);return {complete:0}};
 const handle=new Function("json","promoScopedOrganization","openai","explicitOrganizationHeaders","wave2Status","wave2Preflight","wave2Submit","wave2Poll","wave2ErrorDiagnostics","wave2ArchiveTick","rpc",code+";return handleWave2Action;")(
   json,c=>c?.organization_verified?c.verified_organization_id:null,api,exactHeaders,status,preflight,submit,poll,diag,archive,rpc);
 assert.equal((await handle(db,{action:"promo_editorial_apply"})).status,403);assert.equal(settingsReads,0);
 assert.equal((await handle(db,{action:"rss_wave2_status"})).status,200);assert.equal(settingsReads,0);
 for(const action of actionNames.slice(1))assert.equal((await handle(db,{action,lane:"episode",ids:["abc"],job_id:"id",organization_id:"org-attacker"})).status,200);
 assert.equal(settingsReads,6);assert.deepEqual(workerCalls,[["preflight",expected],["submit",expected,"episode",["abc"]],["poll",expected,"id"],["diagnostics",expected,"id",false],["archive_tick",expected],["archive_status",expected]]);assert(provider.every(x=>x.org===expected));
 assert.equal((await handle(db,{action:"rss_wave2_error_diagnostics",job_id:"id",validation_reasons:true})).status,200);assert.deepEqual(workerCalls.at(-1),["diagnostics",expected,"id",true]);
 assert.equal((await handle(db,{action:"rss_wave2_error_diagnostics",job_id:"id",validation_reasons:"true"})).status,200);assert.deepEqual(workerCalls.at(-1),["diagnostics",expected,"id",false]);
 cfg={...cfg,organization_verified:false};assert.equal((await handle(db,{action:"rss_wave2_submit"})).status,409);assert.equal(provider.length,7);
});
