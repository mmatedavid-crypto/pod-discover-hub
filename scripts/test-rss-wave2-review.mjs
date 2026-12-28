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

const ZERO_COST_SQL=readFileSync(new URL('../supabase/migrations/20261228234800_rss_wave2_exact_zero_cost_reconciliation.sql',import.meta.url),'utf8');
const zeroJob='b25e8d99-4686-4dbb-899b-58572ca2bce3',zeroBatch='batch_6b32c147a4088190b095cce44cf9ca24',zeroOrg='org-XiCu9aHgxyjN0Ei1gW1Tdpt2';
async function zeroFixture(db){
 await db.exec(stub);await db.exec(SQL+CONTRACT_SQL+CAP_SQL+QUARANTINE_SQL+EXTENSION_SQL);
 await db.exec(`UPDATE app_settings SET value=value||'{"verified_organization_id":"${zeroOrg}"}' WHERE key='promo_editorial_review_controls'; UPDATE app_settings SET value=value||'{"enabled":false,"organization_id":"${zeroOrg}"}' WHERE key='rss_wave2_review_controls';
 INSERT INTO rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd,actual_usd,input_file,batch_id,updated_at) VALUES('${zeroJob}','episode','ingested','${zeroOrg}','gpt-6.2-sol',1.045673,1.045673,'file-historical','${zeroBatch}','2026-12-28 20:34:57.456818+00');
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,actual_usd,status,updated_at) VALUES('rss_wave2:${zeroJob}','openai_promo_editorial_review_2026_12_27','legacy',1.045673,1.045673,'settled','2026-12-28 20:34:57.456818+00');
 INSERT INTO rss_wave2_items(job_id,lane,target_id,fingerprint,snapshot,request_line,custom_id,status) SELECT '${zeroJob}','episode',('99999999-9999-9999-9999-'||lpad(n::text,12,'0'))::uuid,repeat('a',64),'{}'::jsonb,'{"body":{"model":"gpt-6.2-sol","max_output_tokens":800,"reasoning":{"effort":"none"}}}'::jsonb,'fixture-'||n,'provider_error' FROM generate_series(1,99)n;
 INSERT INTO rss_wave2_jobs(id,lane,status,organization_id,model,reserved_usd,actual_usd,batch_id) VALUES('${j}','episode','ingested','${zeroOrg}','gpt-6.2-sol',0.2,0.2,'batch_other');
 INSERT INTO external_ai_budget_ledger(ref,grant_id,lane,reserved_usd,actual_usd,status) VALUES('rss_wave2:${j}','openai_promo_editorial_review_2026_12_27','legacy',0.2,0.2,'settled');`);
}
const zeroManifestSql=`SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_object('target_id',target_id,'fingerprint',fingerprint,'custom_id',custom_id,'status',status,'actual_usd',actual_usd,'result_is_null',result IS NULL,'effort',request_line->'body'->'reasoning'->>'effort','max_output_tokens',request_line->'body'->>'max_output_tokens','model',request_line->'body'->>'model') ORDER BY target_id)::text,'UTF8')),'hex') AS sha FROM rss_wave2_items WHERE job_id=$1`;
async function zeroProof(db){return {scope:'dec28_wave2_confirmed_zero_cost_v1',job_id:zeroJob,batch_id:zeroBatch,organization_id:zeroOrg,support_case_id:'24511156',support_message_ref:'gmail:1a2beb33f199382e',support_received_at_utc:'2026-12-28T22:09:06Z',total_count:99,failed_count:99,completed_count:0,observed_lines:99,missing_lines:0,unsupported_value_count:99,input_tokens:0,output_tokens:0,reasoning_tokens:0,actual_usd:0,old_accounted_usd:1.045673,provider_diagnostic_ref:'SYNTHETIC GET fixture',owner_authorization_ref:'SYNTHETIC owner fixture',manifest_sha256:(await q(db,zeroManifestSql,[zeroJob]))[0].sha};}
test('exact supported 99-row zero cost reconciliation requires independent proof, retains immutable history and is idempotent',async()=>{
 const db=new PGlite();await zeroFixture(db);await db.exec(ZERO_COST_SQL);const p=await zeroProof(db);
 const reconcile=(proof,job=zeroJob)=>q(db,"SELECT rss_wave2_reconcile_confirmed_zero_cost_v1($1,$2) AS result",[job,JSON.stringify(proof)]);
 const items=await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"); const otherJob=await q(db,"SELECT * FROM rss_wave2_jobs WHERE id=$1",[j]);const otherLedger=await q(db,"SELECT * FROM external_ai_budget_ledger WHERE ref=$1",['rss_wave2:'+j]);const grants=await q(db,"SELECT * FROM external_ai_budget_grants");const controls=await q(db,"SELECT * FROM app_settings");
 const op=(k,v)=>assert.rejects(reconcile({...p,[k]:v}),/confirmed_zero_cost_exact_proof_required/);
 for(const [k,v] of Object.entries({support_case_id:'wrong',support_message_ref:'other',support_received_at_utc:'wrong',batch_id:'batch_other',organization_id:'org-other',provider_diagnostic_ref:'',owner_authorization_ref:null,input_tokens:1,output_tokens:1,reasoning_tokens:1,actual_usd:0.001,total_count:98,missing_lines:1,unsupported_value_count:98,old_accounted_usd:1.045}))await op(k,v);
 await assert.rejects(reconcile(p,j),/confirmed_zero_cost_exact_proof_required/);
 await assert.rejects(reconcile({...p,unexpected_raw:'private'}),/confirmed_zero_cost_exact_proof_required/);await op('provider_diagnostic_ref','x'.repeat(201));
 await assert.rejects(reconcile({...p,manifest_sha256:'0'.repeat(64)}),/confirmed_zero_cost_manifest_mismatch/);
 await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":true}' WHERE key='rss_wave2_review_controls'");await assert.rejects(reconcile(p),/confirmed_zero_cost_requires_disabled_same_org/);await db.exec("UPDATE app_settings SET value=value||'{\"enabled\":false}' WHERE key='rss_wave2_review_controls'");
 await q(db,"UPDATE rss_wave2_items SET actual_usd=0.01 WHERE job_id=$1 AND custom_id='fixture-1'",[zeroJob]);await assert.rejects(reconcile(await zeroProof(db)),/confirmed_zero_cost_manifest_mismatch/);await q(db,"UPDATE rss_wave2_items SET actual_usd=NULL WHERE job_id=$1 AND custom_id='fixture-1'",[zeroJob]);
 await q(db,"UPDATE external_ai_budget_ledger SET actual_usd=1 WHERE ref=$1",['rss_wave2:'+zeroJob]);await assert.rejects(reconcile(p),/confirmed_zero_cost_exact_old_cas_failed/);await q(db,"UPDATE external_ai_budget_ledger SET actual_usd=1.045673 WHERE ref=$1",['rss_wave2:'+zeroJob]);
 const beforeJob=(await q(db,"SELECT to_jsonb(j) AS row FROM rss_wave2_jobs j WHERE j.id=$1",[zeroJob]))[0].row;const beforeLedger=(await q(db,"SELECT to_jsonb(l) AS row FROM external_ai_budget_ledger l WHERE l.ref=$1",['rss_wave2:'+zeroJob]))[0].row;
 // Production service role has BYPASSRLS and existing app/ledger access. Verify
 // the new log is insert/select-only and SECURITY INVOKER works without UPDATE.
 await db.exec("ALTER ROLE service_role BYPASSRLS; GRANT SELECT ON app_settings TO service_role; GRANT SELECT,UPDATE ON external_ai_budget_ledger TO service_role; SET ROLE service_role");
 const result=(await reconcile(p))[0].result;await db.exec('RESET ROLE');assert.deepEqual(result,{already_reconciled:false,corrected_usd:0,released_conservative_estimate_usd:1.045673,affected_failed_rows:99});
 const audit=(await q(db,"SELECT * FROM rss_wave2_zero_cost_reconciliation_log"))[0];assert.deepEqual(audit.original_job,beforeJob);assert.deepEqual(audit.original_ledger,beforeLedger);assert.deepEqual(audit.proof,p);assert.equal(audit.manifest_sha256,p.manifest_sha256);
 assert.equal(Number((await q(db,"SELECT actual_usd FROM rss_wave2_jobs WHERE id=$1",[zeroJob]))[0].actual_usd),0);assert.equal(Number((await q(db,"SELECT reserved_usd FROM rss_wave2_jobs WHERE id=$1",[zeroJob]))[0].reserved_usd),1.045673);
 assert.equal(Number((await q(db,"SELECT rss_wave2_settle_v1($1) AS cost",[zeroJob]))[0].cost),0);
 await db.exec('SET ROLE service_role');assert.deepEqual((await reconcile(p))[0].result,{...result,already_reconciled:true});await db.exec('RESET ROLE');assert.equal((await q(db,"SELECT count(*)::int AS n FROM rss_wave2_zero_cost_reconciliation_log"))[0].n,1);
 await assert.rejects(reconcile({...p,owner_authorization_ref:'different'}),/confirmed_zero_cost_replay_mismatch/);
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),items);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs WHERE id=$1",[j]),otherJob);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger WHERE ref=$1",['rss_wave2:'+j]),otherLedger);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_grants"),grants);assert.deepEqual(await q(db,"SELECT * FROM app_settings"),controls);
 assert.equal((await q(db,"SELECT has_function_privilege('anon','rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb)','EXECUTE') AS ok"))[0].ok,false);assert.equal((await q(db,"SELECT has_function_privilege('service_role','rss_wave2_reconcile_confirmed_zero_cost_v1(uuid,jsonb)','EXECUTE') AS ok"))[0].ok,true);
 assert.equal((await q(db,"SELECT has_table_privilege('service_role','rss_wave2_zero_cost_reconciliation_log','UPDATE') AS ok"))[0].ok,false);await db.close();
});
test('exact zero-cost managed rollback rehearses actual immutable 99-row history and returns no ledger changes',async()=>{
 const db=new PGlite();await zeroFixture(db);const jobs=await q(db,"SELECT * FROM rss_wave2_jobs ORDER BY id"),items=await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),ledger=await q(db,"SELECT * FROM external_ai_budget_ledger ORDER BY ref");
 const rehearsal=readFileSync(new URL('../supabase/ops/rss_wave2_zero_cost_rollback_rehearsal.sql',import.meta.url),'utf8');await db.exec('BEGIN');await assert.rejects(db.exec(ZERO_COST_SQL+'\n'+rehearsal),/ZERO_COST_EXACT_BATCH_REHEARSAL_PASSED_ROLLBACK_REQUIRED/);await db.exec('ROLLBACK');
 assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_jobs ORDER BY id"),jobs);assert.deepEqual(await q(db,"SELECT * FROM rss_wave2_items ORDER BY target_id"),items);assert.deepEqual(await q(db,"SELECT * FROM external_ai_budget_ledger ORDER BY ref"),ledger);assert.equal((await q(db,"SELECT to_regclass('rss_wave2_zero_cost_reconciliation_log') AS log"))[0].log,null);await db.close();
});
