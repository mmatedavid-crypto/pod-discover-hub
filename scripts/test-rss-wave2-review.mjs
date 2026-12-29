import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {buildLine as buildCurrentLine,conservativeCost,validProposal,parseOutput,billedUsage,MODEL} from "../supabase/functions/_shared/rss-wave2-review.ts";
import {wave2Submit,wave2Poll,wave2Preflight,wave2ErrorDiagnostics} from "../supabase/functions/_shared/rss-wave2-worker.ts";
const ORIGINAL_SQL=readFileSync(new URL("../supabase/migrations/20261228100500_rss_wave2_review_only.sql",import.meta.url),"utf8");
const FIX_SQL=readFileSync(new URL("../supabase/migrations/20261228104500_rss_wave2_null_safe_transition.sql",import.meta.url),"utf8");
const CONTRACT_SQL=readFileSync(new URL("../supabase/migrations/20261228202500_rss_wave2_sol_low_canary.sql",import.meta.url),"utf8");
const SQL=ORIGINAL_SQL+"\n"+FIX_SQL;
// Earlier migration regression tests deliberately replay the original historical
// request shape; the current contract is exercised separately below.
const buildLow800=s=>{const line=buildCurrentLine(s);line.body.max_output_tokens=800;return line};
const buildLine=s=>{const line=buildLow800(s);line.body.reasoning.effort="none";return line};
const id="11111111-1111-1111-1111-111111111111",pid="22222222-2222-2222-2222-222222222222",j="33333333-3333-3333-3333-333333333333",j2="44444444-4444-4444-4444-444444444444",org="org-test123";
const raw="Kiss Anna kutató az adott epizódban a kutatási eredményekről, a módszer előnyeiről és az új vizsgálati lehetőségekről beszél. A műsor bemutatja az eredmények korlátait és értelmezését.";
const stub=`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE episodes(id uuid PRIMARY KEY,podcast_id uuid,title text,description text,episode_url text,ai_summary text,ai_summary_source text,seo_title text,seo_description text,people text[],companies text[],topics text[],published_at timestamptz,is_prefetch_placeholder bool,audio_url text,youtube_url text,spotify_url text,apple_url text,entity_extraction_evidence jsonb);
CREATE TABLE podcasts(id uuid PRIMARY KEY,title text,description text,rss_url text,language_decision text,rss_status text,category text,ai_category_needs_review bool,ai_category_at timestamptz,ai_category_model text);
CREATE TABLE episode_clean_text(episode_id uuid PRIMARY KEY,cleaned_text text,source_hash text,source_type text,quality_status text,cleaner_method text,quality_version text);
CREATE TABLE legacy_editorial_review_items(episode_id uuid); CREATE TABLE promo_editorial_review_items(episode_id uuid);
CREATE TABLE legacy_editorial_review_apply_log(episode_id uuid); CREATE TABLE ai_enrichment_jobs(target_type text,target_id uuid,status text);
CREATE TABLE episode_derivation_state(episode_id uuid,seo_status text);
CREATE TABLE app_settings(key text PRIMARY KEY,value jsonb);
CREATE TABLE external_ai_budget_grants(id text PRIMARY KEY,total_cap_usd numeric,legacy_cap_usd numeric,account_ceiling_usd numeric,daily_cap_usd numeric,status text,starts_at timestamptz,expires_at timestamptz);
CREATE TABLE external_ai_budget_ledger(ref text PRIMARY KEY,grant_id text,lane text,reserved_usd numeric,actual_usd numeric,status text,updated_at timestamptz DEFAULT now());
CREATE TABLE promo_editorial_review_jobs(last_error text); CREATE TABLE legacy_editorial_review_jobs(actual_cost_usd numeric,reserved_cost_usd numeric);
CREATE FUNCTION promo_unified_account_ok_v1() RETURNS bool LANGUAGE SQL AS $$ SELECT true $$;
CREATE FUNCTION promo_editorial_expiry_v1() RETURNS timestamptz LANGUAGE SQL AS $$ SELECT expires_at FROM external_ai_budget_grants WHERE id='openai_promo_editorial_review_2026_12_27' $$;
CREATE FUNCTION episode_ingest_excluded_v1(jsonb) RETURNS bool LANGUAGE SQL AS $$ SELECT false $$;
INSERT INTO external_ai_budget_grants VALUES('openai_promo_editorial_review_2026_12_27',185,185,185,185,'active',now()-interval '1h',now()+interval '38h');
INSERT INTO app_settings VALUES('background_jobs','{"enabled":true}'),('promo_editorial_review_controls','{"organization_verified":true,"organization_verification_ref":"test","verified_organization_id":"org-test123","scope":"dec27_promo_review_v1"}');
INSERT INTO app_settings VALUES('rss_wave2_review_controls',jsonb_build_object('enabled',true,'organization_id','org-test123','scope','dec28_rss_review_only_v1','authorization_ref','test-only','balance_ref','test','rate_ref','test','model','gpt-6.2-sol','batch_input_usd_per_m',1,'batch_output_usd_per_m',5,'verified_balance_at',now(),'available_promo_credit_usd',199.98,'authorized_cap_usd',120,'model_queue_verified_at',now(),'available_batch_input_tokens',1000000));
INSERT INTO podcasts VALUES('${pid}','Tudomány','${raw}','https://example.test/rss','accept_hungarian','active','Music',true,now(),'old-test');
INSERT INTO episodes VALUES('${id}','${pid}','Kiss Anna kutató','${raw}','https://example.test/article','Kiss Anna énekes.','description',NULL,NULL,ARRAY['Kiss Anna'],ARRAY[]::text[],ARRAY[]::text[],now(),false,'https://example.test/audio.mp3',NULL,NULL,NULL,'{}');
INSERT INTO episode_clean_text VALUES('${id}','${raw}',encode(sha256(convert_to('deterministic_v4::'||'${raw}','UTF8')),'hex'),'rss','valid','deterministic_v4','v1');
INSERT INTO episodes SELECT '55555555-5555-5555-5555-555555555555',podcast_id,'Második kutatási eredmény',description||' Második forrás.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '1 day',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}';
INSERT INTO episodes SELECT '66666666-6666-6666-6666-666666666666',podcast_id,'Harmadik kutatási eredmény',description||' Harmadik forrás.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '2 days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}';
INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id<>'${id}';

`;
const q=async(db,s,params=[])=> (await db.query(s,params)).rows;
test("real PL/pgSQL reserve, CAS, no duplicate, shared ledger, stale evidence, settlement",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL);
 const [x]=await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS snapshot",[id]);
 assert(x.snapshot);assert(!JSON.stringify(x.snapshot).includes("transcript"));
 const line=buildLine(x.snapshot), args=[j,"episode",org,JSON.stringify([line])];
 const bad=structuredClone(line);bad.body.input=JSON.stringify({...x.snapshot,fingerprint:"0".repeat(64)});
 await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",[j,"episode",org,JSON.stringify([bad])]));
 let [a]=await q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4) AS amount",args);
 assert(Number(a.amount)>=conservativeCost(line));
 assert.equal((await q(db,"SELECT grant_id,status FROM external_ai_budget_ledger"))[0].grant_id,"openai_promo_editorial_review_2026_12_27");
 await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",[j2,...args.slice(1)]));
 assert.equal((await q(db,"SELECT rss_wave2_transition_v1($1,$2,'reserved','uploading') AS ok",[j,org]))[0].ok,true);
 assert.equal((await q(db,"SELECT rss_wave2_transition_v1($1,$2,'reserved','uploading') AS ok",[j,org]))[0].ok,false);
 assert.equal((await q(db,"SELECT rss_wave2_transition_v1($1,$2,'uploading','submitting','file-123',NULL) AS ok",[j,org]))[0].ok,true);
 assert.equal((await q(db,"SELECT rss_wave2_transition_v1($1,$2,'submitting','submitted',NULL,'batch_123') AS ok",[j,org]))[0].ok,true);
 await db.exec("UPDATE episodes SET seo_title='later approved edit' WHERE id='11111111-1111-1111-1111-111111111111'");
 const proposal={decision:"review_needed",corrections:[{field:"seo_title",action:"replace",old_value:"",replacement:"Kiss Anna kutató",evidence_field:"title",evidence:"Kiss Anna kutató",reason:"Forrás"}]};
 assert(validProposal(x.snapshot,proposal));
 let p=[j,line.custom_id,JSON.stringify(proposal),"proposed",0.0007];
 assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,$3,$4,$5) AS ok",p))[0].ok,true);
 assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,$3,$4,$5) AS ok",p))[0].ok,true);
 assert.deepEqual((await q(db,"SELECT status,result FROM rss_wave2_items"))[0],{status:"stale",result:null});
 assert.equal(Number((await q(db,"SELECT rss_wave2_settle_v1($1) AS amount",[j]))[0].amount),0.0007);
 assert.equal(Number((await q(db,"SELECT rss_wave2_settle_v1($1) AS amount",[j]))[0].amount),0.0007);
 assert.equal((await q(db,"SELECT seo_title FROM episodes WHERE id=$1",[id]))[0].seo_title,"later approved edit");
 const status=(await q(db,"SELECT rss_wave2_status_v1() AS status"))[0].status;assert.equal(status.applied,0);assert.equal(status.independently_validated,0);assert.deepEqual(status.item_counts,[{n:1,lane:"episode",status:"stale"}]);
 await db.close();
});
test("actual SQL deadline, budget, token queue, media, transcript, duplicate and show guard",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL);
 let [x]=await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[id]);assert(x.s);
 await db.exec("UPDATE episodes SET audio_url=NULL WHERE id='11111111-1111-1111-1111-111111111111'");assert.equal((await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[id]))[0].s,null);
 await db.exec("UPDATE episodes SET audio_url='https://example.test/audio.mp3',ai_summary_source='transcript' WHERE id='11111111-1111-1111-1111-111111111111'");assert.equal((await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[id]))[0].s,null);
 await db.exec("UPDATE episodes SET ai_summary_source='description' WHERE id='11111111-1111-1111-1111-111111111111'; INSERT INTO promo_editorial_review_items VALUES ('"+id+"')");assert.equal((await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[id]))[0].s,null);
 const [show]=await q(db,"SELECT rss_wave2_input_v1('show',$1) AS s",[pid]);assert(show.s);assert(!show.s.current.ai_summary);assert(show.s.source.description.includes("Második kutatási eredmény"));assert(show.s.source.description.includes("Harmadik kutatási eredmény"));
 const category={decision:"review_needed",corrections:[{field:"category",action:"replace",old_value:"Music",replacement:"Science & Ideas",evidence_field:"description",evidence:"Kiss Anna kutató",evidence_2:"Második kutatási eredmény",evidence_3:"Harmadik kutatási eredmény",reason:"Három kutatási téma."}]};
 // The first quote also appears in all shared descriptions: prove it must be unique to its own sample.
 assert(!validProposal(show.s,category));category.corrections[0].evidence="Kiss Anna kutató\nKiss Anna kutató";assert(validProposal(show.s,category));
 const line=buildLine(show.s);const args=[j,"show",org,JSON.stringify([line])];
 await db.exec("INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('earlier','openai_promo_editorial_review_2026_12_27','legacy',185,'reserved')");
 await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",args),/wave_budget_cap/);
 await db.exec("DELETE FROM external_ai_budget_ledger; UPDATE external_ai_budget_grants SET expires_at=now()+interval '24h'");
 await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",args),/wave_gate/);
 await db.exec("UPDATE external_ai_budget_grants SET expires_at=now()+interval '38h'; UPDATE app_settings SET value=value||'{\"available_batch_input_tokens\":10000}' WHERE key='rss_wave2_review_controls'");
 // Existing exact model wave jobs reserve byte-bound queued tokens too; refusal via fixture.
 await db.exec("UPDATE app_settings SET value=value||'{\"available_promo_credit_usd\":0.001}' WHERE key='rss_wave2_review_controls'");
 await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",args),/wave_budget_cap/);
 await db.close();
});
test("provider guard and actual request/response evidence",async()=>{
 const snapshot={lane:"episode",id,fingerprint:"a".repeat(64),source:{title:"Kiss Anna kutató",description:raw},current:{ai_summary:"Kiss Anna énekes.",seo_title:null,seo_description:null,people:["Kiss Anna"],companies:[],topics:[]}};
 const line=buildCurrentLine(snapshot);
 assert.equal(line.body.model,MODEL);assert.equal(line.body.max_output_tokens,2400);
 const calls=[];const db={rpc:async(n,a)=>{calls.push(n);return{data:n==="rss_wave2_allowed_v1"?true:n==="rss_wave2_inputs_v1"?[snapshot]:n==="rss_wave2_reserve_v1"?0.04:true}}};
 let posts=0;let files=0;
 const provider=async(path,init)=>{if(path==="/models")return{ok:true,organization:org,data:{data:[{id:MODEL}]}};if(path==="/files"){files++;return{ok:true,data:{id:"file-123"}}}if(path==="/batches"){posts++;return{ok:true,data:{id:"batch_123"}}}throw Error(path)};
 const no=await wave2Submit(db,async()=>({ok:true,organization:"org-other",data:{data:[{id:MODEL}]}}),org,"episode",[id]);assert(no.blocked);assert.equal(posts,0);
 const yes=await wave2Submit(db,provider,org,"episode",[id]);assert.equal(yes.submitted,1);assert.equal(files,1);assert.equal(posts,1);
 assert(calls.indexOf("rss_wave2_reserve_v1")<calls.indexOf("rss_wave2_transition_v1"));
 const good={decision:"review_needed",corrections:[{field:"ai_summary",action:"replace",old_value:"Kiss Anna énekes.",replacement:"Kiss Anna kutató a kutatási eredményekről beszél.",evidence_field:"description",evidence:"Kiss Anna kutató az adott epizódban",reason:"A forrás megnevezi a szerepet."}]};
 assert(validProposal(snapshot,good));assert(!validProposal(snapshot,{...good,corrections:[{...good.corrections[0],evidence:"Nincs ilyen"}]}));
 const body={status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(good)}]}]};
 assert.deepEqual(parseOutput(snapshot,body),good);
});

test("terminal import joins output + error by exact ID, skips stale/replayed, reserves missing or unknown-model usage",async()=>{
 const snapshot={lane:"episode",id,fingerprint:"a".repeat(64),source:{title:"Kiss Anna kutató",description:raw},current:{ai_summary:"Kiss Anna énekes.",seo_title:null,seo_description:null,people:["Kiss Anna"],companies:[],topics:[]}};
 const good={decision:"review_needed",corrections:[{field:"ai_summary",action:"replace",old_value:"Kiss Anna énekes.",replacement:"Kiss Anna kutató.",evidence_field:"title",evidence:"Kiss Anna kutató",reason:"Forrás."}]};
 const rows=["first","second","missing","wrongmodel","already"].map(custom_id=>({custom_id,snapshot,status:custom_id==="already"?"proposed":"pending"}));
 const job={id:j,status:"submitted",organization_id:org,input_file:"file-1",batch_id:"batch_1"};
 const payload={status:"completed",model:MODEL,usage:{input_tokens:100,output_tokens:20},output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(good)}]}]};
 const out=(key,body)=>JSON.stringify({custom_id:key,response:{status_code:200,body}});
 const lines={"/files/file-output/content":[out("wrongmodel",{...payload,model:"different"}),out("first",payload),out("already",payload)].join("\n"),
 "/files/file-error/content":JSON.stringify({custom_id:"second",error:{code:"batch_expired"}})};
 const imported=[];
 const db={from:table=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:job}),limit:async()=>({data:rows})}),
 rpc:async(n,a)=>{if(n==="rss_wave2_import_v1"){imported.push(a);return{data:true}}return{data:0.1}}};
 const tr=async(path)=>path==="/batches/batch_1"?{ok:true,data:{id:"batch_1",status:"completed",input_file_id:"file-1",endpoint:"/v1/responses",metadata:{rss_wave2_job_id:j,policy:"dec28_rss_review_only_v1"},output_file_id:"file-output",error_file_id:"file-error"}}:{ok:true,res:new Response(lines[path])};
 const result=await wave2Poll(db,tr,org,j);assert.equal(result.ingested,true);assert.equal(imported.length,4);
 const byId=Object.fromEntries(imported.map(x=>[x.p_custom,x]));
 assert.equal(byId.first.p_status,"proposed");assert.equal(byId.first.p_cost,0.0002);
 assert.equal(byId.second.p_status,"provider_error");assert.equal(byId.second.p_cost,null);
 assert.equal(byId.missing.p_status,"missing_output");assert.equal(byId.missing.p_cost,null);
 assert.equal(byId.wrongmodel.p_status,"invalid");assert.equal(byId.wrongmodel.p_cost,null);
 // A duplicate or unsolicited output line aborts the import and must not settle.
 lines["/files/file-error/content"]=JSON.stringify({custom_id:"first"});
 imported.length=0;assert.equal((await wave2Poll(db,tr,org,j)).blocked,"duplicate_or_unknown_output");assert.equal(imported.length,0);
 const nonId=await wave2Preflight(async()=>({ok:true,status:200,organization:"Personal",data:{data:[{id:MODEL}]}}),org);
 assert(nonId.ok);assert.equal(nonId.organization_id_match,null);
});

test("adversarial NULL/misplaced file and batch IDs fail closed without changing job/item/ledger",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL);
 const [x]=await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS snapshot",[id]);
 const line=buildLine(x.snapshot);
 const args=[j,"episode",org,JSON.stringify([line])];
 await q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",args);
 const guard=async(from,to,file=null,batch=null)=>(await q(db,"SELECT rss_wave2_transition_v1($1,$2,$3,$4,$5,$6) AS ok",[j,org,from,to,file,batch]))[0].ok;
 const ledger=await q(db,"SELECT * FROM external_ai_budget_ledger");
 const state=()=>q(db,"SELECT status,input_file,batch_id,updated_at FROM rss_wave2_jobs");
 let before=await state();
 assert.equal(await guard("reserved","uploading","file-injected"),false);
 assert.equal(await guard("reserved","uploading",null,"batch_injected"),false);
 assert.equal(await guard("reserved",null),false);
 assert.deepEqual(await state(),before);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);
 // Unknown expiry used to produce nullable allowed(); no permission from NULL.
 await db.exec("CREATE OR REPLACE FUNCTION promo_editorial_expiry_v1() RETURNS timestamptz LANGUAGE SQL AS $$ SELECT NULL::timestamptz $$");
 assert.equal((await q(db,"SELECT rss_wave2_allowed_v1($1) AS ok",[org]))[0].ok,false);
 assert.equal(await guard("reserved","uploading"),false);
 assert.deepEqual(await state(),before);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);
 await db.exec("CREATE OR REPLACE FUNCTION promo_editorial_expiry_v1() RETURNS timestamptz LANGUAGE SQL AS $$ SELECT expires_at FROM external_ai_budget_grants WHERE id='openai_promo_editorial_review_2026_12_27' $$");
 assert.equal(await guard("reserved","uploading"),true);before=await state();
 for(const [file,batch] of [[null,null],["not-a-file",null],["file-valid","batch_injected"]])assert.equal(await guard("uploading","submitting",file,batch),false);
 assert.deepEqual(await state(),before);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);
 assert.equal(await guard("uploading","submitting","file-valid"),true);before=await state();
 for(const [file,batch] of [[null,null],[null,"not-a-batch"],["file-replace","batch_valid"]])assert.equal(await guard("submitting","submitted",file,batch),false);
 assert.deepEqual(await state(),before);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);
 assert.equal(await guard("submitting","submitted",null,"batch_valid"),true);
 assert.equal((await state())[0].input_file,"file-valid");
 assert.equal((await q(db,"SELECT has_function_privilege('anon','rss_wave2_transition_v1(uuid,text,text,text,text,text)','EXECUTE') AS ok"))[0].ok,false);
 assert.equal((await q(db,"SELECT has_function_privilege('service_role','rss_wave2_transition_v1(uuid,text,text,text,text,text)','EXECUTE') AS ok"))[0].ok,true);
 const initialItem=await q(db,"SELECT * FROM rss_wave2_items");
 for(const [status,result,cost] of [[null,null,null],["proposed",null,0],["proposed",{decision:"review_needed",corrections:null},0],["proposed",{decision:"review_needed",corrections:[]},0],["missing_output",null,"NaN"],["provider_error",null,"Infinity"],["provider_error",null,-1]]){
  assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,$3,$4,$5) AS ok",[j,line.custom_id,result===null?null:JSON.stringify(result),status,cost]))[0].ok,false);
 }
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items"),initialItem);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);
 // Unknown cost is intentional and conservatively settles the held amount.
 assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,'missing_output',NULL) AS ok",[j,line.custom_id]))[0].ok,true);
 assert.equal((await q(db,"SELECT rss_wave2_settle_v1($1) AS amount",[j]))[0].amount,ledger[0].reserved_usd);
 await db.close();
});
test("nullable guard inputs, nonfinite balance, unknown source exclusion do not admit or reserve",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL);
 const [x]=await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS snapshot",[id]);const line=buildLine(x.snapshot);
 for(const args of [[j,null,org,JSON.stringify([line])],[j,"episode",org,null],[null,"episode",org,JSON.stringify([line])],[j,"episode",org,"null"],[j,"episode",org,"{}"]]){
  await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",args),/wave_gate/);
 }
 for(const balance of ["NaN","Infinity"]){
  await q(db,"UPDATE app_settings SET value=value||jsonb_build_object('available_promo_credit_usd',$1::text) WHERE key='rss_wave2_review_controls'",[balance]);
  assert.equal((await q(db,"SELECT rss_wave2_allowed_v1($1) AS ok",[org]))[0].ok,false);
  await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,$2,$3,$4)",[j,"episode",org,JSON.stringify([line])]),/wave_gate/);
 }
 await db.exec("CREATE OR REPLACE FUNCTION episode_ingest_excluded_v1(jsonb) RETURNS bool LANGUAGE SQL AS $$ SELECT NULL::boolean $$");
 assert.equal((await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS snapshot",[id]))[0].snapshot,null);
 assert.equal((await q(db,"SELECT count(*)::int AS n FROM external_ai_budget_ledger"))[0].n,0);
 assert.equal((await q(db,"SELECT count(*)::int AS n FROM rss_wave2_jobs"))[0].n,0);
 await db.close();
});

test("live-compatible Sol low contract: tiny real-output canary, no prior job replay, same hard cost envelope",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL);
 const ids=[id,"55555555-5555-5555-5555-555555555555","66666666-6666-6666-6666-666666666666"];
 const extra="77777777-7777-7777-7777-777777777777",oldJob="88888888-8888-8888-8888-888888888888";
 // A historical none-effort job remains immutable, including conservative reservation/settlement.
 const old=(await q(db,"SELECT rss_wave2_input_v1('show',$1) AS s",[pid]))[0].s;
 const oldLine=buildLine(old);await q(db,"SELECT rss_wave2_reserve_v1($1,'show',$2,$3)",[oldJob,org,JSON.stringify([oldLine])]);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'reserved','uploading')",[oldJob,org]);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'uploading','submitting','file-old',NULL)",[oldJob,org]);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'submitting','submitted',NULL,'batch_old')",[oldJob,org]);
 await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,'provider_error',NULL)",[oldJob,oldLine.custom_id]);
 await q(db,"SELECT rss_wave2_settle_v1($1)",[oldJob]);
 const oldJobs=await q(db,"SELECT * FROM rss_wave2_jobs"),oldItems=await q(db,"SELECT * FROM rss_wave2_items"),oldLedger=await q(db,"SELECT * FROM external_ai_budget_ledger");
 await db.exec(CONTRACT_SQL);
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs"),oldJobs);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items"),oldItems);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),oldLedger);
 await db.exec(`INSERT INTO episodes SELECT '${extra}',podcast_id,'Negyedik kutatási eredmény',description||' Negyedik forrás.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '4 days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}'; INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id='${extra}';`);
 const get=async eid=>(await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[eid]))[0].s;
 const shots=await Promise.all(ids.map(get)),lines=shots.map(buildLow800),additional=buildLow800(await get(extra));
 assert(lines.every(l=>l.body.reasoning.effort==="low"&&l.body.max_output_tokens===800&&l.body.model===MODEL));
 assert(lines.every(l=>conservativeCost(l)<=0.02));
 const reserve=(job,ls)=>q(db,"SELECT rss_wave2_reserve_v1($1,'episode',$2,$3) AS amount",[job,org,JSON.stringify(ls)]);
 await assert.rejects(reserve(j,shots.map(buildLine)),/invalid_or_stale_input/);
 await assert.rejects(reserve(j,lines.slice(0,1)),/wave_first_low_canary_3_to_5/);
 await assert.rejects(reserve(j,lines.slice(0,2)),/wave_first_low_canary_3_to_5/);
 const reservation=Number((await reserve(j,lines))[0].amount);assert(reservation>0&&reservation<=0.06);
 await assert.rejects(reserve(j2,[additional]),/wave_first_low_canary_not_verified/);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'reserved','uploading')",[j,org]);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'uploading','submitting','file-new',NULL)",[j,org]);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'submitting','submitted',NULL,'batch_new')",[j,org]);
 await assert.rejects(reserve(j2,[additional]),/wave_first_low_canary_not_verified/);
 // Actual worker only sets these states after parsing complete valid JSON.
 for(const l of lines)assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,'no_change',0.001) AS ok",[j,l.custom_id]))[0].ok,true);
 await q(db,"SELECT rss_wave2_settle_v1($1)",[j]);
 assert(Number((await reserve(j2,[additional]))[0].amount)>0);
 // No old ID can ever be admitted again, including previous successful/failed rows.
 await assert.rejects(reserve("99999999-9999-9999-9999-999999999999",lines),/invalid_or_stale_input/);
 assert.deepEqual((await q(db,"SELECT * FROM rss_wave2_jobs WHERE id=$1",[oldJob]))[0],oldJobs[0]);
 assert.deepEqual((await q(db,"SELECT * FROM rss_wave2_items WHERE job_id=$1",[oldJob]))[0],oldItems[0]);
 await db.close();
});
test("800 includes reasoning tokens; incomplete returned JSON is not a valid proposal or a passed canary",async()=>{
 const snapshot={lane:"episode",id,fingerprint:"a".repeat(64),source:{title:"Kiss Anna kutató",description:raw},current:{ai_summary:null,seo_title:null,seo_description:null,people:[],companies:[],topics:[]}};
 const line=buildLow800(snapshot);
 assert.equal(line.body.reasoning.effort,"low");assert.equal(line.body.max_output_tokens,800);
 const incomplete={model:MODEL,status:"incomplete",incomplete_details:{reason:"max_output_tokens"},usage:{input_tokens:1000,output_tokens:800,output_tokens_details:{reasoning_tokens:800}},output:[{type:"message",content:[{type:"output_text",text:'{"decision":"no_change","corrections":[]}'}]}]};
 assert.equal(parseOutput(snapshot,incomplete),null);
 assert.equal(billedUsage(incomplete),0.005);
 const db=new PGlite();await db.exec(stub);await db.exec(SQL+CONTRACT_SQL);
 const ids=[id,"55555555-5555-5555-5555-555555555555","66666666-6666-6666-6666-666666666666"];
 const lines=[];for(const eid of ids)lines.push(buildLow800((await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[eid]))[0].s));
 await q(db,"SELECT rss_wave2_reserve_v1($1,'episode',$2,$3)",[j,org,JSON.stringify(lines)]);
 await q(db,"SELECT rss_wave2_transition_v1($1,$2,'reserved','uploading')",[j,org]);await q(db,"SELECT rss_wave2_transition_v1($1,$2,'uploading','submitting','file-test',NULL)",[j,org]);await q(db,"SELECT rss_wave2_transition_v1($1,$2,'submitting','submitted',NULL,'batch_test')",[j,org]);
 for(let i=0;i<lines.length;i++)await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,$3,$4)",[j,lines[i].custom_id,i===0?"invalid":"no_change",0.005]);
 await q(db,"SELECT rss_wave2_settle_v1($1)",[j]);
 const show=buildLow800((await q(db,"SELECT rss_wave2_input_v1('show',$1) AS s",[pid]))[0].s);
 await assert.rejects(q(db,"SELECT rss_wave2_reserve_v1($1,'show',$2,$3)",[j2,org,JSON.stringify([show])]),/wave_first_low_canary_not_verified/);
 await db.close();
});
test("read-only exact job diagnostics allowlist aggregate errors and never expose messages/custom IDs",async()=>{
 const job={id:j,status:"ingested",organization_id:org,input_file:"file-input",batch_id:"batch_recorded"};
 const manifest=["a-private-id","b-private-id","c-private-id","d-private-id"].map(custom_id=>({custom_id}));
 let calls=[];let reads=[];
 const db={from(table){reads.push(table);return {select(cols){assert(!cols.includes("snapshot")&&!cols.includes("request_line"));return this},eq(){return this},maybeSingle:async()=>({data:job}),limit:async()=>({data:manifest})}}};
 const providerBatch={id:job.batch_id,status:"completed",endpoint:"/v1/responses",input_file_id:job.input_file,metadata:{rss_wave2_job_id:j,policy:"dec28_rss_review_only_v1"},request_counts:{total:4,completed:2,failed:2},error_file_id:"file-errors",output_file_id:"file-output"};
 const err=[{custom_id:manifest[0].custom_id,response:{status_code:400,body:{error:{type:"invalid_request_error",code:"unsupported_value",param:"reasoning.effort",message:"PRIVATE SOURCE OR KEY secret123"}}}},{custom_id:manifest[1].custom_id,error:{code:"private-marvellous-unique-code",type:"private-type",param:"private-param",message:"private-error-message"}}];
 const out=[{custom_id:manifest[2].custom_id,response:{status_code:200,body:{status:"incomplete",incomplete_details:{reason:"max_output_tokens"},output:[{text:"PRIVATE SOURCE"}]}}},{custom_id:manifest[3].custom_id,response:{status_code:200,body:{status:"completed",output:[{text:"PRIVATE RESULT"}]}}}];
 const tr=async(path,init)=>{calls.push({path,method:init.method});if(path.startsWith("/batches/"))return{ok:true,data:providerBatch};return {ok:true,res:new Response((path.includes("errors")?err:out).map(x=>JSON.stringify(x)).join("\n"))}};
 const result=await wave2ErrorDiagnostics(db,tr,org,j);
 assert.equal(result.observed_lines,4);assert.equal(result.completed_lines,1);assert.equal(result.missing_lines,0);
 assert(result.error_buckets.some(x=>x.code==="unsupported_value"&&x.param==="reasoning.effort"&&x.http_status===400&&x.count===1));
 assert(result.error_buckets.some(x=>x.kind==="incomplete"&&x.code==="max_output_tokens"&&x.http_status===200));
 assert(result.error_buckets.some(x=>x.code==="other"&&x.param==="other"&&x.type==="other"));
 const serialized=JSON.stringify(result);for(const privateText of ["private-marvellous","private-type","private-param","private-error-message","secret123","PRIVATE SOURCE","PRIVATE RESULT","a-private-id","file-errors","batch_recorded"])assert(!serialized.includes(privateText),privateText);
 assert(calls.every(c=>c.method==="GET"));assert.deepEqual(reads,["rss_wave2_jobs","rss_wave2_items"]);
 calls.length=0;assert.equal((await wave2ErrorDiagnostics(db,tr,"org-wrong",j)).blocked,"job_or_org_mismatch");assert.equal(calls.length,0);
 providerBatch.metadata.rss_wave2_job_id=j2;assert.equal((await wave2ErrorDiagnostics(db,tr,org,j)).blocked,"batch_identity_unverified");assert.equal(calls.length,1);
});

const CAP_SQL=readFileSync(new URL("../supabase/migrations/20261228220000_rss_wave2_sol_2400_canary.sql",import.meta.url),"utf8");
test("2400 cap canary ignores failed 800, preserves history, bounds reservation, rejects old and duplicate IDs, and gates second admission",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL+CONTRACT_SQL);
 const oldIds=[id,"55555555-5555-5555-5555-555555555555","66666666-6666-6666-6666-666666666666"];
 const more=Array.from({length:7},(_,i)=>`77777777-7777-7777-7777-77777777777${i}`);
 for(const [i,eid] of more.entries())await db.exec(`INSERT INTO episodes SELECT '${eid}',podcast_id,'Forrás ${i}',description||' Egyedi forrás ${i}.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '${i+4} days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}'; INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id='${eid}';`);
 const get=async eid=>(await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[eid]))[0].s;
 const oldLines=await Promise.all(oldIds.map(async eid=>buildLow800(await get(eid))));
 const reserve=(job,ls)=>q(db,"SELECT rss_wave2_reserve_v1($1,'episode',$2,$3) AS amount",[job,org,JSON.stringify(ls)]);
 const guard=async(job,from,to,file=null,batch=null)=>(await q(db,"SELECT rss_wave2_transition_v1($1,$2,$3,$4,$5,$6) AS ok",[job,org,from,to,file,batch]))[0].ok;
 const open=async job=>{assert.equal(await guard(job,'reserved','uploading'),true);assert.equal(await guard(job,'uploading','submitting','file-'+job),true);assert.equal(await guard(job,'submitting','submitted',null,'batch_'+job),true)};
 const oldJob="88888888-8888-8888-8888-888888888888";
 await reserve(oldJob,oldLines);await open(oldJob);
 for(const [i,l] of oldLines.entries())assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,$3,$4) AS ok",[oldJob,l.custom_id,i===0?'invalid':'no_change',0.005]))[0].ok,true);
 await q(db,"SELECT rss_wave2_settle_v1($1)",[oldJob]);
 const prior=await q(db,"SELECT to_jsonb(j) AS j FROM rss_wave2_jobs j");const priorItems=await q(db,"SELECT to_jsonb(i) AS i FROM rss_wave2_items i ORDER BY target_id");const priorLedger=await q(db,"SELECT * FROM external_ai_budget_ledger");
 await db.exec(CAP_SQL);
 assert.deepEqual(await q(db,"SELECT to_jsonb(j) AS j FROM rss_wave2_jobs j"),prior);assert.deepEqual(await q(db,"SELECT to_jsonb(i) AS i FROM rss_wave2_items i ORDER BY target_id"),priorItems);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),priorLedger);
 const lines=await Promise.all(more.map(async eid=>buildCurrentLine(await get(eid))));
 assert(lines.every(l=>l.body.max_output_tokens===2400&&l.body.reasoning.effort==='low'&&conservativeCost(l)<=0.028));
 await assert.rejects(reserve(j,oldLines),/invalid_or_stale_input/);
 await assert.rejects(reserve(j,lines.slice(0,3).map(l=>({...l,body:{...l.body,max_output_tokens:800}}))),/invalid_or_stale_input/);
 await assert.rejects(reserve(j,lines.slice(0,3).map(l=>({...l,body:{...l.body,reasoning:{effort:'none'}}}))),/invalid_or_stale_input/);
 await assert.rejects(reserve(j,[lines[0],lines[0],lines[1]]),/invalid_or_stale_input/);
 await assert.rejects(reserve(j,lines.slice(0,1)),/wave_first_2400_canary_3_to_5/);
 await assert.rejects(reserve(j,lines.slice(0,6)),/wave_first_2400_canary_3_to_5/);
 const taken=lines.slice(0,5),held=Number((await reserve(j,taken))[0].amount);
 assert(held>=taken.reduce((a,l)=>a+conservativeCost(l),0)&&held<=0.14);
 const second=()=>reserve(j2,[lines[5]]);
 await assert.rejects(second(),/wave_first_2400_canary_not_verified/);
 // Tampered cap prevents a new POST even with valid ledger/source; old POST reconciliation remains possible.
 await q(db,"UPDATE rss_wave2_items SET request_line=jsonb_set(request_line,'{body,max_output_tokens}','800') WHERE target_id=$1",[more[0]]);
 assert.equal(await guard(j,'reserved','uploading'),false);
 await q(db,"UPDATE rss_wave2_items SET request_line=jsonb_set(request_line,'{body,max_output_tokens}','2400') WHERE target_id=$1",[more[0]]);
 await open(j);await assert.rejects(second(),/wave_first_2400_canary_not_verified/);
 const complete={model:MODEL,status:'completed',usage:{input_tokens:1000,output_tokens:1400},output:[{type:'message',content:[{type:'output_text',text:'{"decision":"no_change","corrections":[]}'}]}]};
 const tooLong={...complete,status:'incomplete',incomplete_details:{reason:'max_output_tokens'},usage:{input_tokens:1000,output_tokens:2400}};
 assert.equal(parseOutput(taken[0].body.input?JSON.parse(taken[0].body.input):null,tooLong),null);
 for(const l of taken){const snap=JSON.parse(l.body.input);assert.deepEqual(parseOutput(snap,complete),{decision:'no_change',corrections:[]});assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,'no_change',$3) AS ok",[j,l.custom_id,billedUsage(complete)]))[0].ok,true);}
 await assert.rejects(second(),/wave_first_2400_canary_not_verified/);
 await q(db,"SELECT rss_wave2_settle_v1($1)",[j]);
 // Adversarial fixture only: individual incomplete/unknown usage must keep scaling closed.
 for(const [status,cost] of [['invalid',0.013],['no_change',null],['stale',0.008]]){
  await q(db,"UPDATE rss_wave2_items SET status=$2,actual_usd=$3 WHERE target_id=$1",[more[0],status,cost]);await assert.rejects(second(),/wave_first_2400_canary_not_verified/);
 }
 await q(db,"UPDATE rss_wave2_items SET status='no_change',actual_usd=$2 WHERE target_id=$1",[more[0],billedUsage(complete)]);
 assert(Number((await second())[0].amount)>0);
 await assert.rejects(reserve("99999999-9999-9999-9999-999999999999",taken),/invalid_or_stale_input/);
 assert.deepEqual(await q(db,"SELECT to_jsonb(j) AS j FROM rss_wave2_jobs j WHERE j.id=$1",[oldJob]),prior);
 assert.deepEqual(await q(db,"SELECT to_jsonb(i) AS i FROM rss_wave2_items i WHERE i.job_id=$1 ORDER BY target_id",[oldJob]),priorItems);
 assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger WHERE ref=$1",['rss_wave2:'+oldJob]),priorLedger);
 assert.equal((await q(db,"SELECT has_function_privilege('anon','rss_wave2_reserve_v1(uuid,text,text,jsonb)','EXECUTE') AS ok"))[0].ok,false);
 await db.close();
});
test("2400 correction blocks new old-contract uploads but preserves GET-only reconciliation and settlement with controls off",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL);
 const source=async eid=>(await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[eid]))[0].s;
 const oldNone=buildLine(await source(id));await q(db,"SELECT rss_wave2_reserve_v1($1,'episode',$2,$3)",[j,org,JSON.stringify([oldNone])]);
 await db.exec(CONTRACT_SQL);
 const other=["55555555-5555-5555-5555-555555555555","66666666-6666-6666-6666-666666666666"];
 const third="77777777-7777-7777-7777-777777777777";
 await db.exec(`INSERT INTO episodes SELECT '${third}',podcast_id,'Negyedik kutatási eredmény',description||' Negyedik forrás.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '4 days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}'; INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id='${third}';`);
 const oldLow=await Promise.all([...other,third].map(async eid=>buildLow800(await source(eid))));
 await q(db,"SELECT rss_wave2_reserve_v1($1,'episode',$2,$3)",[j2,org,JSON.stringify(oldLow)]);
 const tr=(job,from,to,file=null,batch=null)=>q(db,"SELECT rss_wave2_transition_v1($1,$2,$3,$4,$5,$6) AS ok",[job,org,from,to,file,batch]);
 assert.equal((await tr(j2,'reserved','uploading'))[0].ok,true);assert.equal((await tr(j2,'uploading','submitting','file-oldlow'))[0].ok,true);
 await db.exec(CAP_SQL);assert.equal((await tr(j,'reserved','uploading'))[0].ok,false);
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 assert.equal((await tr(j2,'submitting','submitted',null,'batch_oldlow'))[0].ok,true);
 for(const l of oldLow)assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,'invalid',0.005) AS ok",[j2,l.custom_id]))[0].ok,true);
 assert.equal(Number((await q(db,"SELECT rss_wave2_settle_v1($1) AS amount",[j2]))[0].amount),0.015);
 assert.equal((await q(db,"SELECT rss_wave2_allowed_v1($1) AS ok",[org]))[0].ok,false);await db.close();
});
test("managed rehearsal file is executable and deliberately rolls back all fixture state",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL+CONTRACT_SQL);
 for(let i=0;i<3;i++){const eid=`99999999-9999-9999-9999-99999999999${i}`;await db.exec(`INSERT INTO episodes SELECT '${eid}',podcast_id,'Forrás ${i}',description||' Egyedi forrás ${i}.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '${i+4} days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}'; INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id='${eid}';`);}
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 const controls=await q(db,"SELECT * FROM app_settings");const script=readFileSync(new URL("../supabase/ops/rss_wave2_2400_rollback_rehearsal.sql",import.meta.url),"utf8");
 await db.exec('BEGIN');await assert.rejects(db.exec(CAP_SQL+'\n'+script),/WAVE2400_REHEARSAL_PASSED_ROLLBACK_REQUIRED/);await db.exec('ROLLBACK');
 assert.deepEqual(await q(db,"SELECT * FROM app_settings"),controls);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs"),[]);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items"),[]);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),[]);
 assert((await q(db,"SELECT prosrc FROM pg_proc WHERE proname='rss_wave2_reserve_v1'"))[0].prosrc.includes('wave_first_low_canary_3_to_5'));await db.close();
});

const QUARANTINE_SQL=readFileSync(new URL("../supabase/migrations/20261228222000_rss_wave2_exact_quarantine_proof.sql",import.meta.url),"utf8");
test("exact owner-approved quarantine proof for three valid and two quarantined invalid rows, no other relaxation",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL+CONTRACT_SQL+CAP_SQL);
 const extra=Array.from({length:5},(_,i)=>`99999999-9999-9999-9999-99999999999${i}`);
 for(const [i,eid] of extra.entries())await db.exec(`INSERT INTO episodes SELECT '${eid}',podcast_id,'Forrás ${i}',description||' Egyedi forrás ${i}.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '${i+4} days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}'; INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id='${eid}';`);
 const ids=[id,"55555555-5555-5555-5555-555555555555","66666666-6666-6666-6666-666666666666",...extra];
 const lines=await Promise.all(ids.map(async eid=>buildCurrentLine((await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[eid]))[0].s)));
 const reserve=(job,ls)=>q(db,"SELECT rss_wave2_reserve_v1($1,'episode',$2,$3) AS amount",[job,org,JSON.stringify(ls)]);
 const tr=(job,from,to,file=null,batch=null)=>q(db,"SELECT rss_wave2_transition_v1($1,$2,$3,$4,$5,$6) AS ok",[job,org,from,to,file,batch]);
 await reserve(j,lines.slice(0,5));assert.equal((await tr(j,'reserved','uploading'))[0].ok,true);assert.equal((await tr(j,'uploading','submitting','file-verified'))[0].ok,true);assert.equal((await tr(j,'submitting','submitted',null,'batch_verified'))[0].ok,true);
 for(const [i,l] of lines.slice(0,5).entries())assert.equal((await q(db,"SELECT rss_wave2_import_v1($1,$2,NULL,$3,0.008) AS ok",[j,l.custom_id,i<3?'no_change':'invalid']))[0].ok,true);
 assert.equal(Number((await q(db,"SELECT rss_wave2_settle_v1($1) AS amount",[j]))[0].amount),0.04);
 const originalJobs=await q(db,"SELECT * FROM rss_wave2_jobs");const originalItems=await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id");const originalLedger=await q(db,"SELECT * FROM external_ai_budget_ledger");
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 const controlBefore=await q(db,"SELECT * FROM app_settings");
 const rehearsal=readFileSync(new URL("../supabase/ops/rss_wave2_quarantine_rollback_rehearsal.sql",import.meta.url),"utf8");
 await db.exec('BEGIN');await assert.rejects(db.exec(QUARANTINE_SQL+'\n'+rehearsal),/WAVE2400_QUARANTINE_REHEARSAL_PASSED_ROLLBACK_REQUIRED/);await db.exec('ROLLBACK');
 assert.deepEqual(await q(db,"SELECT * FROM app_settings"),controlBefore);
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":true}' WHERE key='rss_wave2_review_controls'");
 await db.exec(QUARANTINE_SQL);
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs"),originalJobs);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),originalItems);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),originalLedger);
 const testNext=()=>reserve(j2,[lines[5]]);const blocked=()=>assert.rejects(testNext(),/wave_first_2400_canary_not_verified/);
 await blocked();
 const digest=(await q(db,`SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'status',status,'actual_usd',actual_usd,'result_sha256',CASE WHEN result IS NULL THEN NULL ELSE encode(sha256(convert_to(result::text,'UTF8')),'hex') END) ORDER BY target_id)::text,'UTF8')),'hex') AS sha FROM rss_wave2_items WHERE job_id=$1`,[j]))[0].sha;
 const proof={scope:'dec28_rss_review_only_v1',purpose:'review_only_per_row_quarantine',contract:'gpt-6.2-sol:low:2400',job_id:j,batch_id:'batch_verified',organization_id:org,manifest_sha256:digest,authorization_ref:'synthetic-explicit-owner',diagnostic_ref:'synthetic-GET-diagnostic',verified_at:new Date().toISOString(),total_count:5,completed_count:5,http_200_count:5,accepted_count:3,invalid_count:2,provider_error_count:0,missing_count:0,incomplete_count:0,actual_usd:0.04};
 const setProof=async p=>q(db,"UPDATE app_settings SET value=jsonb_set(value,'{canary_quarantine_proof}',$1::jsonb) WHERE key='rss_wave2_review_controls'",[JSON.stringify(p)]);
 // The proof is one concrete canary only; missing fields, wrong identity, missing/error/invalid provider status, or stale proof fail closed.
 for(const [k,v] of Object.entries({authorization_ref:'',diagnostic_ref:null,job_id:j2,batch_id:'batch_other',organization_id:'org-other',manifest_sha256:'0'.repeat(64),completed_count:4,http_200_count:4,provider_error_count:1,missing_count:1,incomplete_count:1,accepted_count:2,invalid_count:3,actual_usd:0.05,verified_at:'bad-date'})){await setProof({...proof,[k]:v});await blocked();}
 await setProof({...proof,verified_at:new Date(Date.now()-7200000).toISOString()});await blocked();
 await setProof({...proof,verified_at:new Date(Date.now()+3600000).toISOString()});await blocked();
 await setProof(proof);
 for(const status of ['provider_error','missing_output','stale','pending']){await q(db,"UPDATE rss_wave2_items SET status=$2 WHERE target_id=$1",[ids[3],status]);await blocked();}
 await q(db,"UPDATE rss_wave2_items SET status='invalid',actual_usd=NULL WHERE target_id=$1",[ids[3]]);await blocked();
 await q(db,"UPDATE rss_wave2_items SET actual_usd=0.008,result='{}'::jsonb WHERE target_id=$1",[ids[3]]);await blocked();
 await q(db,"UPDATE rss_wave2_items SET result=NULL WHERE target_id=$1",[ids[3]]);
 await q(db,"UPDATE episodes SET seo_title='drift' WHERE id=$1",[ids[3]]);await blocked();
 await q(db,"UPDATE episodes SET seo_title=NULL WHERE id=$1",[ids[3]]);
 assert.equal((await q(db,"SELECT rss_wave2_canary_gate_v2($1,$2) AS ok",[j,org]))[0].ok,true);
 // No real provider requests in fixtures. Existing budget and cutoff remain active.
 await db.exec("UPDATE app_settings SET value=value||'{\"authorized_cap_usd\":0.041}' WHERE key='rss_wave2_review_controls'");await assert.rejects(testNext(),/wave_budget_cap/);
 await db.exec("UPDATE app_settings SET value=value||'{\"authorized_cap_usd\":120}' WHERE key='rss_wave2_review_controls'");
 await db.exec("UPDATE external_ai_budget_grants SET expires_at=now()+interval '24 hours'");await assert.rejects(testNext(),/wave_gate/);
 await db.exec("UPDATE external_ai_budget_grants SET expires_at=now()+interval '38 hours'");
 assert(Number((await testNext())[0].amount)>0);
 // At pre-upload and pre-POST, proof revocation or source drift denies advancement.
 await setProof({...proof,diagnostic_ref:''});assert.equal((await tr(j2,'reserved','uploading'))[0].ok,false);
 await setProof(proof);assert.equal((await tr(j2,'reserved','uploading'))[0].ok,true);
 await setProof({...proof,missing_count:1});assert.equal((await tr(j2,'uploading','submitting','file-new'))[0].ok,false);
 await setProof(proof);assert.equal((await tr(j2,'uploading','submitting','file-new'))[0].ok,true);
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 assert.equal((await tr(j2,'submitting','submitted',null,'batch_new'))[0].ok,true);
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":true}' WHERE key='rss_wave2_review_controls'");
 await assert.rejects(reserve('88888888-8888-8888-8888-888888888888',lines.slice(3,5)),/invalid_or_stale_input/);
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items WHERE job_id=$1 ORDER BY target_id",[j]),originalItems);
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs WHERE id=$1",[j]),originalJobs);
 assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger WHERE ref=$1",['rss_wave2:'+j]),originalLedger);
 assert.equal((await q(db,"SELECT has_function_privilege('anon','rss_wave2_canary_gate_v2(uuid,text)','EXECUTE') AS ok"))[0].ok,false);assert.equal((await q(db,"SELECT has_function_privilege('service_role','rss_wave2_canary_gate_v2(uuid,text)','EXECUTE') AS ok"))[0].ok,true);
 await db.close();
});

const EXTENSION_SQL=readFileSync(new URL("../supabase/migrations/20261228230500_rss_wave2_24h15_credit_deadline.sql",import.meta.url),"utf8");
test("explicit same-grant 24h15 extension preserves default deadline, every existing gate and strict cutoff",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL+CONTRACT_SQL+CAP_SQL+QUARANTINE_SQL);
 const allowed=async orgId=>(await q(db,"SELECT rss_wave2_allowed_v1($1) AS ok",[orgId??org]))[0].ok;
 const expiry=async interval=>{await q(db,"UPDATE external_ai_budget_grants SET expires_at=now()+$1::interval WHERE id='openai_promo_editorial_review_2026_12_27'",[interval]);return (await q(db,`SELECT to_char(promo_editorial_expiry_v1() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS expiry`))[0].expiry};
 const update=async p=>q(db,"UPDATE app_settings SET value=value||$1::jsonb WHERE key='rss_wave2_review_controls'",[JSON.stringify(p)]);
 const setProof=async (p)=>update({deadline_extension_proof:p});
 const priorAcl=await q(db,"SELECT proacl::text,prosecdef,provolatile,proconfig FROM pg_proc WHERE proname='rss_wave2_allowed_v1'");
 const priorFns=await q(db,"SELECT proname,prosrc FROM pg_proc WHERE proname LIKE 'rss_wave2_%' AND proname<>'rss_wave2_allowed_v1' ORDER BY proname");
 assert.equal(await allowed(),true);const until=await expiry('24 hours 40 minutes');assert.equal(await allowed(),false);
 const priorGrant=await q(db,"SELECT * FROM external_ai_budget_grants");const priorControls=await q(db,"SELECT * FROM app_settings");
 await db.exec(EXTENSION_SQL);
 assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_grants"),priorGrant);assert.deepEqual(await q(db,"SELECT * FROM app_settings"),priorControls);assert.deepEqual(await q(db,"SELECT proacl::text,prosecdef,provolatile,proconfig FROM pg_proc WHERE proname='rss_wave2_allowed_v1'"),priorAcl);assert.deepEqual(await q(db,"SELECT proname,prosrc FROM pg_proc WHERE proname LIKE 'rss_wave2_%' AND proname<>'rss_wave2_allowed_v1' ORDER BY proname"),priorFns);
 assert.equal(await allowed(),false);
 const p={scope:'dec28_wave2_24h15_credit_only',grant_id:'openai_promo_editorial_review_2026_12_27',organization_id:org,expires_at_utc:until,completion_window_hours:24,buffer_minutes:15,authorization_ref:'synthetic-explicit-owner-new-approval'};
 for(const [k,v] of Object.entries({scope:'else',grant_id:'other',organization_id:'org-other',expires_at_utc:'2099-12-30T00:00:00Z',completion_window_hours:23,buffer_minutes:0,authorization_ref:''})){await setProof({...p,[k]:v});assert.equal(await allowed(),false,k);}
 await setProof(p);assert.equal(await allowed(),true);assert.equal(await allowed('org-other'),false);
 await update({enabled:false});assert.equal(await allowed(),false);await update({enabled:true});
 await update({available_promo_credit_usd:'NaN'});assert.equal(await allowed(),false);await update({available_promo_credit_usd:199.98});
 await update({authorized_cap_usd:121});assert.equal(await allowed(),false);await update({authorized_cap_usd:120});
 await update({available_batch_input_tokens:9999});assert.equal(await allowed(),false);await update({available_batch_input_tokens:1000000});
 await update({batch_output_usd_per_m:4});assert.equal(await allowed(),false);await update({batch_output_usd_per_m:5});
 await update({verified_balance_at:new Date(Date.now()-3*3600000).toISOString()});assert.equal(await allowed(),false);await update({verified_balance_at:new Date(Date.now()-1000).toISOString()});
 await update({model_queue_verified_at:new Date(Date.now()-3*3600000).toISOString()});assert.equal(await allowed(),false);await update({model_queue_verified_at:new Date(Date.now()-1000).toISOString()});
 await db.exec("UPDATE app_settings SET value=value||'{\"incident_mode\":true}' WHERE key='background_jobs'");assert.equal(await allowed(),false);await db.exec("UPDATE app_settings SET value=value||'{\"incident_mode\":false}' WHERE key='background_jobs'");
 await db.exec("INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,status) VALUES('rss_wave2:old','openai_promo_editorial_review_2026_12_27','legacy',121,'reserved')");assert.equal(await allowed(),false);await db.exec("DELETE FROM external_ai_budget_ledger");
 assert.equal(await allowed(),true);
 // At the exact new boundary, even otherwise valid bound proof cannot permit admission. The old branch remains unchanged above 25h.
 for(const interval of ['24 hours 15 minutes','24 hours 14 minutes','24 hours']){await setProof({...p,expires_at_utc:await expiry(interval)});assert.equal(await allowed(),false,interval);}
 await setProof({...p,expires_at_utc:await expiry('24 hours 16 minutes')});assert.equal(await allowed(),true);
 await setProof(null);assert.equal(await allowed(),false);
 await expiry('25 hours 10 minutes');assert.equal(await allowed(),true);
 // Unknown grant expiry remains fail-closed in both branches.
 await db.exec("CREATE OR REPLACE FUNCTION promo_editorial_expiry_v1() RETURNS timestamptz LANGUAGE SQL AS $$ SELECT NULL::timestamptz $$");await setProof(p);assert.equal(await allowed(),false);
 assert.equal((await q(db,"SELECT has_function_privilege('anon','rss_wave2_allowed_v1(text)','EXECUTE') AS ok"))[0].ok,false);
 assert.equal((await q(db,"SELECT count(*)::int AS n FROM rss_wave2_jobs"))[0].n,0);assert.equal((await q(db,"SELECT count(*)::int AS n FROM external_ai_budget_ledger"))[0].n,0);
 await db.close();
});
test("managed 24h15 rehearsal is executable, deliberate rollback leaves prior settings, expiry and SQL unchanged",async()=>{
 const db=new PGlite();await db.exec(stub);await db.exec(SQL+CONTRACT_SQL+CAP_SQL+QUARANTINE_SQL);
 await db.exec("UPDATE external_ai_budget_grants SET expires_at=now()+interval '24 hours 40 minutes'; UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 const prior=await q(db,"SELECT * FROM app_settings");const grants=await q(db,"SELECT * FROM external_ai_budget_grants");const fn=await q(db,"SELECT prosrc FROM pg_proc WHERE proname='rss_wave2_allowed_v1'");
 const script=readFileSync(new URL('../supabase/ops/rss_wave2_24h15_rollback_rehearsal.sql',import.meta.url),'utf8');
 await db.exec('BEGIN');await assert.rejects(db.exec(EXTENSION_SQL+'\n'+script),/WAVE24H15_REHEARSAL_PASSED_ROLLBACK_REQUIRED/);await db.exec('ROLLBACK');
 assert.deepEqual(await q(db,"SELECT * FROM app_settings"),prior);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_grants"),grants);assert.deepEqual(await q(db,"SELECT prosrc FROM pg_proc WHERE proname='rss_wave2_allowed_v1'"),fn);await db.close();
});

const SUPPORT_SQL=readFileSync(new URL('../supabase/migrations/20261228234100_promo_support_verified_credit_expiry.sql',import.meta.url),'utf8');
const supportProof={scope:'dec28_support_verified_promo_expiry',grant_id:'openai_promo_editorial_review_2026_12_27',organization_id:'org-XiCu9aHgxyjN0Ei1gW1Tdpt2',support_case_id:'24511156',support_message_ref:'gmail:1a2beb33f199382e',support_received_at_utc:'2026-12-28T22:09:06Z',original_credit_usd:200,old_expiry_utc:'2026-12-30T00:00:00Z',verified_expiry_utc:'2026-12-30T21:01:00Z',authorization_ref:'Sentinel_3593896429648191a52c107d30db186d',cash_purchase_authorized:false};
async function supportFixture(db){
 await db.exec(stub);await db.exec(SQL+CONTRACT_SQL+CAP_SQL+QUARANTINE_SQL+EXTENSION_SQL);
 await db.exec(`ALTER TABLE external_ai_budget_grants ADD COLUMN provider text, ADD COLUMN pilot_cap_usd numeric, ADD COLUMN paused_reason text, ADD COLUMN granted_by text, ADD COLUMN baseline jsonb, ADD COLUMN created_at timestamptz, ADD COLUMN updated_at timestamptz;
 UPDATE external_ai_budget_grants SET provider='openai_promo_editorial_review',pilot_cap_usd=0,granted_by='owner_confirmed_expiring_promo_only',baseline='{"cutoff":"2026-12-30T00:00:00Z","cash_purchase_authorized":false,"combined_cap_usd":190,"verified_promo_balance_usd":199.98}',starts_at='2026-12-27 10:22:57.774457+00',created_at='2026-12-27 10:22:57.774457+00',updated_at='2026-12-27 10:22:57.774457+00',expires_at='2026-12-30 00:00:00+00';
 CREATE OR REPLACE FUNCTION public.promo_editorial_expiry_v1() RETURNS timestamptz LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$ SELECT least(expires_at,'2026-12-30 00:00:00+00'::timestamptz) FROM external_ai_budget_grants WHERE id='openai_promo_editorial_review_2026_12_27' AND provider='openai_promo_editorial_review' AND status='active' AND now()>=starts_at $$;
 REVOKE ALL ON FUNCTION public.promo_editorial_expiry_v1() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.promo_editorial_expiry_v1() TO service_role;
 UPDATE app_settings SET value=value||'{"verified_organization_id":"org-XiCu9aHgxyjN0Ei1gW1Tdpt2"}' WHERE key='promo_editorial_review_controls';
 UPDATE app_settings SET value=value||'{"organization_id":"org-XiCu9aHgxyjN0Ei1gW1Tdpt2","enabled":false}' WHERE key='rss_wave2_review_controls';`);
}
test('support verified exact original grant CAS changes ONLY expiry, immutable history and old fallback proof gate',async()=>{
 const db=new PGlite();await supportFixture(db);
 await assert.rejects(db.exec(SUPPORT_SQL),/support_expiry_proof_or_disabled_control_missing/);
 const setProof=async (p)=>q(db,"UPDATE app_settings SET value=jsonb_set(value,'{support_expiry_correction_proof}',$1::jsonb) WHERE key='rss_wave2_review_controls'",[JSON.stringify(p)]);
 for(const [k,v] of Object.entries({support_case_id:'fake',support_message_ref:'different',authorization_ref:'other',organization_id:'org-other',cash_purchase_authorized:true,verified_expiry_utc:'2026-12-31T21:01:00Z'})){await setProof({...supportProof,[k]:v});await assert.rejects(db.exec(SUPPORT_SQL),/support_expiry_proof_or_disabled_control_missing/);}
 await setProof(supportProof);await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":true}' WHERE key='rss_wave2_review_controls'");await assert.rejects(db.exec(SUPPORT_SQL),/support_expiry_proof_or_disabled_control_missing/);await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 await db.exec("UPDATE external_ai_budget_grants SET total_cap_usd=184");await assert.rejects(db.exec(SUPPORT_SQL),/support_expiry_exact_original_grant_cas_failed/);await db.exec("UPDATE external_ai_budget_grants SET total_cap_usd=185");
 const before=(await q(db,"SELECT to_jsonb(g)-'expires_at' AS row FROM external_ai_budget_grants g"))[0];const acl=await q(db,"SELECT proacl::text,prosecdef,provolatile,proconfig FROM pg_proc WHERE proname='promo_editorial_expiry_v1'");const other=await q(db,"SELECT proname,prosrc FROM pg_proc WHERE proname LIKE 'rss_wave2_%' ORDER BY proname");const controls=await q(db,"SELECT * FROM app_settings");
 await db.exec(SUPPORT_SQL);assert.deepEqual((await q(db,"SELECT to_jsonb(g)-'expires_at' AS row FROM external_ai_budget_grants g"))[0],before);assert.deepEqual(await q(db,"SELECT * FROM app_settings"),controls);assert.deepEqual(await q(db,"SELECT proname,prosrc FROM pg_proc WHERE proname LIKE 'rss_wave2_%' ORDER BY proname"),other);assert.deepEqual(await q(db,"SELECT proacl::text,prosecdef,provolatile,proconfig FROM pg_proc WHERE proname='promo_editorial_expiry_v1'"),acl);
 const getExpiry=async()=> (await q(db,"SELECT to_char(promo_editorial_expiry_v1() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') AS expiry"))[0].expiry;
 assert.equal(await getExpiry(),'2026-12-30 21:01:00');assert.equal((await q(db,"SELECT to_char((promo_editorial_expiry_v1()-interval '24 hours 15 minutes') AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') AS cutoff"))[0].cutoff,'2026-12-29 20:46:00');
 assert.equal((await q(db,"SELECT rss_wave2_allowed_v1($1) AS ok",[supportProof.organization_id]))[0].ok,false);
 await setProof({...supportProof,support_case_id:'invalid'});assert.equal(await getExpiry(),'2026-12-30 00:00:00');await setProof(supportProof);assert.equal(await getExpiry(),'2026-12-30 21:01:00');
 await db.exec("UPDATE external_ai_budget_grants SET expires_at='2026-12-31 00:00:00+00'");assert.equal(await getExpiry(),'2026-12-30 21:01:00');await db.exec("UPDATE external_ai_budget_grants SET expires_at='2026-12-30 20:00:00+00'");assert.equal(await getExpiry(),'2026-12-30 20:00:00');
 assert.equal((await q(db,"SELECT count(*)::int AS n FROM external_ai_budget_ledger"))[0].n,0);assert.equal((await q(db,"SELECT count(*)::int AS n FROM rss_wave2_jobs"))[0].n,0);await db.close();
});
test('actual support expiry managed before/migration/after rehearsal deliberately rolls back all settings/grant/functions',async()=>{
 const db=new PGlite();await supportFixture(db);await q(db,"UPDATE app_settings SET value=jsonb_set(value,'{support_expiry_correction_proof}',$1::jsonb) WHERE key='rss_wave2_review_controls'",[JSON.stringify(supportProof)]);
 const settings=await q(db,"SELECT * FROM app_settings");const grants=await q(db,"SELECT * FROM external_ai_budget_grants");const resolver=await q(db,"SELECT prosrc FROM pg_proc WHERE proname='promo_editorial_expiry_v1'");
 const before=readFileSync(new URL('../supabase/ops/rss_wave2_support_expiry_rollback_before.sql',import.meta.url),'utf8'),after=readFileSync(new URL('../supabase/ops/rss_wave2_support_expiry_rollback_after.sql',import.meta.url),'utf8');
 await db.exec('BEGIN');await assert.rejects(db.exec(before+'\n'+SUPPORT_SQL+'\n'+after),/SUPPORT_EXPIRY_REHEARSAL_PASSED_ROLLBACK_REQUIRED/);await db.exec('ROLLBACK');
 assert.deepEqual(await q(db,"SELECT * FROM app_settings"),settings);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_grants"),grants);assert.deepEqual(await q(db,"SELECT prosrc FROM pg_proc WHERE proname='promo_editorial_expiry_v1'"),resolver);await db.close();
});

test("read-only validation reasons explain current parser rejections, not independent factual acceptance",async()=>{
 const {diagnoseValidationOutput}=await import('../supabase/functions/_shared/rss-wave2-review.ts');
 const s={lane:'episode',id,fingerprint:'a'.repeat(64),source:{title:'Kiss Anna kutató',description:'Kiss Anna kutató a forrásban.\nA pontos idézet itt áll.'},current:{ai_summary:'Régi összefoglaló',seo_title:null,seo_description:null,people:['Kiss Anna'],companies:[],topics:[]}};
 const base={field:'seo_title',action:'replace',old_value:'',replacement:'Kiss Anna kutató',evidence_field:'title',evidence:'Kiss Anna kutató',evidence_2:'',evidence_3:'',reason:'Forrás.'};
 const decision=corrections=>({decision:'review_needed',corrections});
 const body=x=>({status:'completed',model:MODEL,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(x)}]}]});
 const check=(c,reason)=>{const x=decision([c]);const d=diagnoseValidationOutput(s,body(x));assert.equal(parseOutput(s,body(x)),null);assert.equal(d.accepted,false);assert.equal(d.reason,reason);assert.equal(d.individual_structural_reject,1);assert.deepEqual(d.individual_reasons,[reason]);};
 assert.equal(diagnoseValidationOutput(s,body(decision([base]))).accepted,true);
 check({...base,replacement:'a'.repeat(61)},'seo_title_length');
 check({...base,field:'seo_description',replacement:'a'.repeat(161)},'seo_description_length');
 check({...base,field:'ai_summary',old_value:s.current.ai_summary,replacement:'a'.repeat(901)},'summary_length');
 check({...base,old_value:'wrong'},'scalar_old_value_mismatch');
 check({...base,old_value:'a'.repeat(1201)},'old_value_length');
 check({...base,evidence:'Kiss Anna tanár'},'exact_quote_mismatch');
 check({...base,evidence:'Kiss  Anna kutató'},'exact_quote_normalization_only');
 check({...base,evidence:'kiss anna kutató'},'exact_quote_case_only');
 check({...base,field:'person',action:'remove',old_value:'Kiss  Anna',replacement:''},'entity_old_value_normalization_only');
 check({...base,field:'person',action:'remove',old_value:'Unknown',replacement:''},'entity_old_value_missing');
 check({...base,field:'person',action:'add',replacement:'Kiss Júlia'},'entity_new_name_not_in_quote');
 check({...base,field:'person',action:'reclassify',old_value:'Kiss Anna',replacement:'topic'},'entity_reclassify_type');
 check({...base,evidence_2:'unexpected'},'episode_extra_evidence');
 check({...base,action:'create'},'action_invalid');
 check({...base,field:'unknown'},'field_invalid');
 const mixed=decision([base,{...base,field:'seo_description',replacement:'a'.repeat(161)}]);
 const d=diagnoseValidationOutput(s,body(mixed));assert.equal(d.accepted,false);assert.equal(d.individual_structural_pass,1);assert.equal(d.individual_structural_reject,1);assert.equal(d.corrections_examined,2);assert.equal(d.reason,'seo_description_length');
 const dup=diagnoseValidationOutput(s,body(decision([base,base])));assert.equal(dup.reason,'duplicate_correction');assert.equal(dup.individual_structural_pass,2);
 const bad={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'not JSON PRIVATE'}]}]};assert.equal(diagnoseValidationOutput(s,bad).reason,'invalid_json');
 assert.equal(diagnoseValidationOutput(s,{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'PRIVATE'}]}]}).reason,'refusal');
 assert.equal(diagnoseValidationOutput(s,{status:'incomplete'}).reason,'response_not_completed');
 assert.equal(diagnoseValidationOutput(s,{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'a'.repeat(16001)}]}]}).reason,'output_byte_limit');
});
test("exact tiny ingested manifest diagnostic returns safe aggregate reasons only via GET, never changes imports or source",async()=>{
 const ids=[id,pid,j,j2,'55555555-5555-5555-5555-555555555555'];
 const rows=ids.map((eid,i)=>{const snapshot={lane:'episode',id:eid,fingerprint:String(i+1).repeat(64),source:{title:'PRIVATE Kiss Anna kutató',description:'PRIVATE SOURCE'},current:{seo_title:null,seo_description:null,people:[],companies:[],topics:[]}};const request_line=buildCurrentLine(snapshot);return {target_id:eid,lane:snapshot.lane,fingerprint:snapshot.fingerprint,custom_id:request_line.custom_id,snapshot,request_line,status:i<3?'no_change':'invalid'}});
 const job={id:j,status:'ingested',organization_id:org,input_file:'file-input-private',batch_id:'batch_stored_private'};
 const base={field:'seo_title',action:'replace',old_value:'',replacement:'Kiss Anna kutató',evidence_field:'title',evidence:'Kiss Anna kutató',evidence_2:'',evidence_3:'',reason:'PRIVATE REASON'};
 const outBody=x=>({status:'completed',model:MODEL,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(x)}]}]});
 const providerRows=rows.map((r,i)=>({custom_id:r.custom_id,response:{status_code:200,body:outBody(i<3?{decision:'no_change',corrections:[]}:{decision:'review_needed',corrections:[base,{...base,field:'seo_description',replacement:'a'.repeat(161),evidence:i===3?base.evidence:'not in source PRIVATE'}]})}}));
 let reads=[],calls=[];
 const db={from(table){reads.push(table);return {select(cols){this.cols=cols;return this},eq(){return this},maybeSingle:async()=>({data:job}),limit:async function(){return {data:this.cols==='custom_id'?rows.map(r=>({custom_id:r.custom_id})):rows}}}},rpc(){throw Error('no write or RPC')}};
 const batch={id:job.batch_id,status:'completed',endpoint:'/v1/responses',input_file_id:job.input_file,metadata:{rss_wave2_job_id:j,policy:'dec28_rss_review_only_v1'},request_counts:{total:5,completed:5,failed:0},output_file_id:'file-output-private'};
 const transport=async(path,init)=>{calls.push({path,method:init.method});if(path.startsWith('/batches/'))return {ok:true,data:batch};return {ok:true,res:new Response(providerRows.map(r=>JSON.stringify(r)).join('\n'))}};
 const result=await wave2ErrorDiagnostics(db,transport,org,j,true);const a=result.validation_analysis;
 assert.equal(a.available,true);assert.equal(a.parser_accepted_rows,3);assert.equal(a.parser_rejected_rows,2);assert.equal(a.stored_status_disagreements,0);assert.equal(a.invalid_row_corrections_examined,4);assert.equal(a.individual_structural_pass,2);assert.equal(a.individual_structural_reject,2);assert.equal(a.independently_fact_validated,0);
 assert.deepEqual(a.rejection_buckets,[{reason:'exact_quote_mismatch',count:1},{reason:'seo_description_length',count:1}]);
 assert.deepEqual(a.individual_rejection_buckets,a.rejection_buckets);assert(calls.every(c=>c.method==='GET'));assert.deepEqual(reads,['rss_wave2_jobs','rss_wave2_items','rss_wave2_items']);
 const exported=JSON.stringify(result);for(const privateText of ['PRIVATE SOURCE','PRIVATE REASON','PRIVATE Kiss Anna','not in source PRIVATE','file-output-private','batch_stored_private',...rows.map(r=>r.custom_id)])assert(!exported.includes(privateText));
 const ordinary=await wave2ErrorDiagnostics(db,transport,org,j);assert.equal(ordinary.validation_analysis,undefined);
 rows[0].request_line.body.max_output_tokens=800;assert.equal((await wave2ErrorDiagnostics(db,transport,org,j,true)).blocked,'validation_manifest_contract_mismatch');rows[0].request_line.body.max_output_tokens=2400;
 rows[0].snapshot.current.seo_title='different';assert.equal((await wave2ErrorDiagnostics(db,transport,org,j,true)).blocked,'validation_manifest_contract_mismatch');rows[0].snapshot.current.seo_title=null;
 providerRows.pop();assert.deepEqual((await wave2ErrorDiagnostics(db,transport,org,j,true)).validation_analysis,{available:false,reason:'validation_manifest_missing_output'});
 job.status='submitted';assert.equal((await wave2ErrorDiagnostics(db,transport,org,j,true)).blocked,'validation_analysis_not_tiny_ingested_canary');
});

const RECOVERY_SQL=readFileSync(new URL('../supabase/migrations/20261229000700_rss_wave2_exact_canary_recovery_queue.sql',import.meta.url),'utf8');
const {RECOVERY_JOB,RECOVERY_BATCH,RECOVERY_ORG,RECOVERY_DIAGNOSTIC,inspectRejectedRow,selectConflictFreeRecovery,recoveredCandidateSetSha,recoverySha256}=await import('../supabase/functions/_shared/rss-wave2-recovery.ts');
const {wave2RecoverCanary}=await import('../supabase/functions/_shared/rss-wave2-worker.ts');
function sampleCanaryResponses(snapshots){
 const decision=corrections=>({decision:'review_needed',corrections});
 return snapshots.map((s,i)=>{
  const base={field:'seo_title',action:'replace',old_value:s.current.seo_title??'',replacement:'Ellenőrzött új cím',evidence_field:'title',evidence:s.source.title,evidence_2:'',evidence_3:'',reason:'Forrás.'};
  const missingName={...base,field:'person',action:'add',old_value:'',replacement:'Nem szereplő név'};
  const x=i<3?decision([base]):i===3?decision([base,{...base,field:'seo_description',old_value:s.current.seo_description??'',replacement:'Pontos rövid leírás.'},missingName,{...base,field:'topic',action:'add',old_value:'',replacement:'Kutatás'}]):decision([{...base,field:'ai_summary',old_value:s.current.ai_summary??'',replacement:'Új forrásalapú összefoglaló.'},missingName,{...base,field:'seo_description',old_value:s.current.seo_description??'',replacement:'Másik leírás.',evidence:'x'.repeat(301)}]);
  return {x,body:{status:'completed',model:MODEL,usage:{input_tokens:i===4?1017:1000,output_tokens:740},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(x)}]}]}};
 });
}
const recoveryManifestSql=`SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'status',status,'actual_usd',actual_usd,'result_sha256',CASE WHEN result IS NULL THEN NULL ELSE encode(sha256(convert_to(result::text,'UTF8')),'hex') END) ORDER BY target_id)::text,'UTF8')),'hex') AS sha FROM rss_wave2_items WHERE job_id=$1`;
async function recoveryFixture(db){
 await db.exec(stub);await db.exec(SQL+CONTRACT_SQL+CAP_SQL+QUARANTINE_SQL+EXTENSION_SQL);
 const extra=['77777777-7777-7777-7777-777777777777','88888888-8888-8888-8888-888888888888'];
 for(const [i,eid] of extra.entries())await db.exec(`INSERT INTO episodes SELECT '${eid}',podcast_id,'Forrás ${i}',description||' Egyedi forrás ${i}.',episode_url,ai_summary,ai_summary_source,seo_title,seo_description,people,companies,topics,published_at-interval '${i+4} days',false,audio_url,NULL,NULL,NULL,'{}' FROM episodes WHERE id='${id}'; INSERT INTO episode_clean_text SELECT id,description,encode(sha256(convert_to('deterministic_v4::'||description,'UTF8')),'hex'),'rss','valid','deterministic_v4','v1' FROM episodes WHERE id='${eid}';`);
 const ids=[id,'55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666',...extra];
 const snaps=await Promise.all(ids.map(async eid=>(await q(db,"SELECT rss_wave2_input_v1('episode',$1) AS s",[eid]))[0].s));const responses=sampleCanaryResponses(snaps);const lines=snaps.map(buildCurrentLine);
 await q(db,"INSERT INTO rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd,actual_usd,batch_id,input_file) VALUES($1,'episode','ingested',$2,$3,0.10,0.023517,$4,'file-input')",[RECOVERY_JOB,RECOVERY_ORG,MODEL,RECOVERY_BATCH]);
 await q(db,"INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,actual_usd,status) VALUES($1,'openai_promo_editorial_review_2026_12_27','legacy',0.023517,0.023517,'settled')",['rss_wave2:'+RECOVERY_JOB]);
 for(const [i,s] of snaps.entries())await q(db,"INSERT INTO rss_wave2_items(job_id,lane,target_id,fingerprint,snapshot,request_line,custom_id,status,result,actual_usd) VALUES($1,'episode',$2,$3,$4,$5,$6,$7,$8,$9)",[RECOVERY_JOB,s.id,s.fingerprint,JSON.stringify(s),JSON.stringify(lines[i]),lines[i].custom_id,i<3?'proposed':'invalid',i<3?JSON.stringify(responses[i].x):null,billedUsage(responses[i].body)]);
 const sha=(await q(db,recoveryManifestSql,[RECOVERY_JOB]))[0].sha;
 const proof={enabled:true,scope:'dec28_wave2_canary_recovery_v1',job_id:RECOVERY_JOB,batch_id:RECOVERY_BATCH,organization_id:RECOVERY_ORG,diagnostic_ref:RECOVERY_DIAGNOSTIC,authorization_ref:'SYNTHETIC owner approval only',expected_invalid_rows:2,expected_corrections_examined:7,expected_individual_pass:4,manifest_sha256:sha};
 await q(db,"UPDATE app_settings SET value=value||jsonb_build_object('verified_organization_id',$1::text) WHERE key='promo_editorial_review_controls'",[RECOVERY_ORG]);
 await q(db,"UPDATE app_settings SET value=value||jsonb_build_object('organization_id',$1::text,'enabled',false) WHERE key='rss_wave2_review_controls'",[RECOVERY_ORG]);
 const selected=selectConflictFreeRecovery(responses.slice(3).flatMap((x,i)=>inspectRejectedRow(snaps[i+3],x.body,String(i+1).repeat(64)).candidates));assert.equal(selected.candidates.length,4);
 proof.candidate_set_sha256=await recoveredCandidateSetSha(selected.candidates);proof.provider_output_file_sha256=await recoverySha256("file-output");
 return {snaps,responses,lines,proof,selected};
}
test('safe exact review-only salvage: existing individual validator, no raw output, dedupe and conflicts',async()=>{
 const s={lane:'episode',id,fingerprint:'a'.repeat(64),source:{title:'Kiss Anna kutató',description:'Pontos forrás.'},current:{seo_title:null,seo_description:null,people:[],companies:[],topics:[]}};
 const base={field:'seo_title',action:'replace',old_value:'',replacement:'Első cím',evidence_field:'title',evidence:'Kiss Anna kutató',evidence_2:'',evidence_3:'',reason:'Forrás.'};
 const body={status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({decision:'review_needed',corrections:[base,{...base,replacement:'Másik cím'},{...base,field:'person',action:'add',replacement:'Nem szerepel'}]})}]}]};
 const r=inspectRejectedRow(s,body,'a'.repeat(64));assert.equal(r.diagnosis.individual_structural_pass,2);assert.equal(r.candidates.length,2);assert.equal(selectConflictFreeRecovery(r.candidates).conflictHeld,2);
 const duplicate=selectConflictFreeRecovery([r.candidates[0],{...r.candidates[0],candidate_index:3}]);assert.equal(duplicate.duplicates,1);assert.equal(duplicate.candidates.length,1);
 assert.equal(inspectRejectedRow(s,{...body,status:'incomplete'},'a'.repeat(64)),null);
});
test('exact recovery SQL requires owner proof/current snapshot, independently checks structural evidence and queues append-only, idempotent',async()=>{
 const db=new PGlite();const f=await recoveryFixture(db);await db.exec(RECOVERY_SQL);
 const rows=f.selected.candidates;const queue=rs=>q(db,"SELECT rss_wave2_queue_recovered_canary_v1($1,$2,'file-output',$3) AS result",[RECOVERY_JOB,RECOVERY_ORG,JSON.stringify(rs)]);
 const setProof=p=>q(db,"UPDATE app_settings SET value=jsonb_set(value,'{canary_recovery_proof}',$1::jsonb) WHERE key='rss_wave2_review_controls'",[JSON.stringify(p)]);
 await assert.rejects(queue(rows),/recovery_requires_scoped_owner_approval_and_off/);
 await setProof({...f.proof,authorization_ref:''});await assert.rejects(queue(rows),/recovery_requires_scoped_owner_approval_and_off/);
 await setProof({...f.proof,manifest_sha256:'bad'});await assert.rejects(queue(rows),/recovery_manifest_or_current_source_mismatch/);await setProof(f.proof);
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":true}' WHERE key='rss_wave2_review_controls'");await assert.rejects(queue(rows),/recovery_requires_scoped_owner_approval_and_off/);await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 await q(db,"UPDATE episodes SET seo_title='drift' WHERE id=$1",[rows[0].target_id]);await assert.rejects(queue(rows),/recovery_manifest_or_current_source_mismatch/);await q(db,"UPDATE episodes SET seo_title=NULL WHERE id=$1",[rows[0].target_id]);
 await assert.rejects(queue([{...rows[0],correction:{...rows[0].correction,evidence:'bad exact quote'}}]),/recovery_exact_quote_required/);
 await assert.rejects(queue([{...rows[0],correction:{...rows[0].correction,old_value:'bad old'}}]),/recovery_scalar_contract/);
 await assert.rejects(queue([rows[0],rows[0]]),/recovery_duplicate_candidate/);
 await assert.rejects(queue([rows[0],{...rows[0],candidate_index:3,correction:{...rows[0].correction,replacement:'Másik pontos cím'}}]),/recovery_conflicting_candidates/);
 const history=await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),jobs=await q(db,"SELECT * FROM rss_wave2_jobs"),ledger=await q(db,"SELECT * FROM external_ai_budget_ledger"),episodes=await q(db,"SELECT * FROM episodes ORDER BY id");
 await db.exec("ALTER ROLE service_role BYPASSRLS; GRANT SELECT ON app_settings,episodes,podcasts,episode_clean_text,legacy_editorial_review_items,promo_editorial_review_items,legacy_editorial_review_apply_log,ai_enrichment_jobs,episode_derivation_state TO service_role; GRANT SELECT,UPDATE ON external_ai_budget_ledger TO service_role; SET ROLE service_role");
 assert.deepEqual((await queue(rows))[0].result,{queued:4,already_queued:false,independently_fact_validated:0,applied:0});assert.deepEqual((await queue(rows))[0].result,{queued:4,already_queued:true,independently_fact_validated:0,applied:0});await db.exec('RESET ROLE');
 await assert.rejects(queue(rows.slice(0,3)),/recovery_preview_proof_changed/);await assert.rejects(queue(rows.map((r,i)=>i===0?{...r,response_sha256:'f'.repeat(64)}:r)),/recovery_preview_proof_changed/);
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),history);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs"),jobs);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);assert.deepEqual(await q(db,"SELECT * FROM episodes ORDER BY id"),episodes);
 assert.equal((await q(db,"SELECT count(*)::int AS n FROM rss_wave2_recovered_canary_corrections WHERE review_status='requires_independent_validation'"))[0].n,4);
 assert.equal((await q(db,"SELECT has_function_privilege('anon','rss_wave2_queue_recovered_canary_v1(uuid,text,text,jsonb)','EXECUTE') AS ok"))[0].ok,false);assert.equal((await q(db,"SELECT has_table_privilege('service_role','rss_wave2_recovered_canary_corrections','UPDATE') AS ok"))[0].ok,false);await db.close();
});
test('actual recovery entry uses exact persisted job/manifest and GET only; preview aggregate and scoped queue mode',async()=>{
 const dbFixture=new PGlite();const f=await recoveryFixture(dbFixture);const manifest=await q(dbFixture,"SELECT * FROM rss_wave2_items WHERE job_id=$1 ORDER BY target_id",[RECOVERY_JOB]);const job=(await q(dbFixture,"SELECT * FROM rss_wave2_jobs WHERE id=$1",[RECOVERY_JOB]))[0];await dbFixture.close();
 const payload=f.lines.map((l,i)=>({custom_id:l.custom_id,response:{status_code:200,body:f.responses[i].body}}));
 let cfg={enabled:false,organization_id:RECOVERY_ORG,canary_recovery_proof:f.proof};let calls=[],writes=[],drift=false;
 const db={from(table){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:table==='app_settings'?{value:cfg}:job}),limit:async()=>({data:manifest})}},rpc:async(n,a)=>{if(n==='rss_wave2_input_v1')return{data:drift?{}:f.snaps.find(s=>s.id===a.p_id)};if(n==='rss_wave2_queue_recovered_canary_v1'){writes.push(a);return{data:{queued:a.p_rows.length,already_queued:false}}}throw Error('forbidden RPC')}};
 const batch={id:RECOVERY_BATCH,status:'completed',endpoint:'/v1/responses',input_file_id:job.input_file,metadata:{rss_wave2_job_id:RECOVERY_JOB,policy:'dec28_rss_review_only_v1'},request_counts:{total:5,completed:5,failed:0},output_file_id:'file-output'};
 const tr=async(path,init)=>{calls.push({path,method:init.method});return path.startsWith('/batches/')?{ok:true,data:batch}:{ok:true,res:new Response(payload.map(x=>JSON.stringify(x)).join('\n'))}};
 const p=await wave2RecoverCanary(db,tr,RECOVERY_ORG,RECOVERY_JOB,'preview');assert.equal(p.review_candidates,4);assert.equal(p.queued,0);assert.equal(p.independently_fact_validated,0);assert.equal(writes.length,0);assert(calls.every(c=>c.method==='GET'));
 assert(!JSON.stringify(p).includes('Kiss Anna')&&!JSON.stringify(p).includes('file-output')&&!JSON.stringify(p).includes(f.lines[0].custom_id));
 cfg={...cfg,canary_recovery_proof:{...cfg.canary_recovery_proof,candidate_set_sha256:p.candidate_set_sha256,provider_output_file_sha256:p.provider_output_file_sha256}};
 cfg={...cfg,enabled:true};assert.equal((await wave2RecoverCanary(db,tr,RECOVERY_ORG,RECOVERY_JOB,'queue_review_only')).blocked,'recovery_requires_scoped_owner_approval_and_off');cfg={...cfg,enabled:false};
 const saved=await wave2RecoverCanary(db,tr,RECOVERY_ORG,RECOVERY_JOB,'queue_review_only');assert.equal(saved.queued,4);assert.equal(writes.length,1);assert.equal(writes[0].p_rows.length,4);assert.equal(saved.applied,0);
 drift=true;assert.equal((await wave2RecoverCanary(db,tr,RECOVERY_ORG,RECOVERY_JOB,'preview')).blocked,'recovery_current_source_changed');drift=false;
 payload.pop();assert.equal((await wave2RecoverCanary(db,tr,RECOVERY_ORG,RECOVERY_JOB,'preview')).blocked,'recovery_diagnostic_mismatch');assert.equal(writes.length,1);
});
test('managed recovery rehearsal rolls back all synthetic review-only records and original state',async()=>{
 const db=new PGlite();await recoveryFixture(db);const items=await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),jobs=await q(db,"SELECT * FROM rss_wave2_jobs"),ledger=await q(db,"SELECT * FROM external_ai_budget_ledger"),settings=await q(db,"SELECT * FROM app_settings"),episodes=await q(db,"SELECT * FROM episodes ORDER BY id");
 const rehearsal=readFileSync(new URL('../supabase/ops/rss_wave2_canary_recovery_rollback_rehearsal.sql',import.meta.url),'utf8');await db.exec('BEGIN');await assert.rejects(db.exec(RECOVERY_SQL+'\n'+rehearsal),/RECOVERY_QUEUE_REHEARSAL_PASSED_ROLLBACK_REQUIRED/);await db.exec('ROLLBACK');
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),items);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs"),jobs);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger"),ledger);assert.deepEqual(await q(db,"SELECT * FROM app_settings"),settings);assert.deepEqual(await q(db,"SELECT * FROM episodes ORDER BY id"),episodes);assert.equal((await q(db,"SELECT to_regclass('rss_wave2_recovered_canary_corrections') AS rel"))[0].rel,null);await db.close();
});
test('private recovered screen adapter feeds exact grouped row to future existing screen, not stored status/public apply',async()=>{
 const {prepareRecoveredScreenInput}=await import('../supabase/functions/_shared/rss-wave2-recovery.ts');const db=new PGlite();const f=await recoveryFixture(db);await db.close();
 const s=f.snaps[3];const rows=f.selected.candidates.filter(r=>r.target_id===s.id).map((r,i)=>({...r,job_id:RECOVERY_JOB,review_status:'requires_independent_validation',correction_key:String(i+1).repeat(64)}));
 const screen=prepareRecoveredScreenInput(s,s,rows);assert.equal(screen.provenance,'recovered_canary_review_only');assert.equal(screen.status,'proposed');assert.equal(screen.protection,null);assert.equal(screen.applied,0);assert.equal(screen.independently_fact_validated,0);assert.equal(screen.result.corrections.length,rows.length);assert(validProposal(s,screen.result));
 assert.equal(prepareRecoveredScreenInput(s,{...s,current:{...s.current,seo_title:'changed'}},rows),null);assert.equal(prepareRecoveredScreenInput(s,s,[...rows,rows[0]]),null);assert.equal(prepareRecoveredScreenInput(s,s,rows.map(r=>({...r,review_status:'approved'}))),null);
});
