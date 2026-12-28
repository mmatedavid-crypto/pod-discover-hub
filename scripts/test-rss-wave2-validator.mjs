import test from "node:test";
import assert from "node:assert/strict";
import {screenWave2Row,summarizeScreens,isWholeSourceSentence,VALIDATOR_VERSION} from "../supabase/functions/_shared/rss-wave2-validator.ts";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
const now=Date.parse("2026-12-28T20:30:00Z");
const sentence="Kiss Anna kutató az új mérési módszerről és az eredmények korlátairól beszél.";
const source={title:"Kiss Anna: új mérési módszer",description:sentence+" A kutatás a környezeti változásokat vizsgálja."};
const base={lane:"episode",id:"11111111-1111-1111-1111-111111111111",fingerprint:"a".repeat(64),source,current:{ai_summary:null,seo_title:null,seo_description:null,people:[],companies:[],topics:[]}};
const all=["ai_summary","seo_title","seo_description","person","organization","topic","category"];
const protection=(s=base)=>({id:s.id,fingerprint:s.fingerprint,complete:true,public_identity_verified:true,overlays_checked:true,active_writer:false,protected_fields:[],writable_fields:all,observed_at:new Date(now).toISOString()});
const c=(field,replacement,patch={})=>({field,action:"replace",old_value:"",replacement,evidence_field:"description",evidence:sentence,evidence_2:"",evidence_3:"",reason:"Ellenőrzött forrás.",...patch});
const row=(corrections,s=base,patch={})=>({lane:s.lane,target_id:s.id,status:"proposed",snapshot:structuredClone(s),current_snapshot:structuredClone(s),protection:protection(s),result:{decision:"review_needed",corrections},...patch});
const classify=(r)=>screenWave2Row(r,now);
test("three exact safe extractive replacements are canary candidates, not approved/applied",()=>{
 const r=classify(row([c("seo_title",source.title,{evidence_field:"title",evidence:source.title}),c("seo_description",sentence),c("ai_summary",sentence)]));
 assert.equal(r.source_status,"current_proposal_screened");
 assert.deepEqual(r.fields.map(x=>x.state),["canary_candidate","canary_candidate","canary_candidate"]);
 assert(r.fields.every(x=>x.before===null));
 const totals=summarizeScreens([r]);assert.equal(totals.canary_candidate_rows,1);assert.equal(totals.canary_candidate_fields,3);assert.equal(totals.independently_validated,0);assert.equal(totals.approved,0);assert.equal(totals.applied,0);
});
test("exact current fingerprint and entire snapshot/source/old values required",()=>{
 const input=row([c("seo_title",source.title,{evidence_field:"title",evidence:source.title})]);
 for(const current of [null,{...base,fingerprint:"b".repeat(64)},{...base,current:{...base.current,seo_title:"Későbbi szerkesztés"}},{...base,source:{...source,description:source.description+" új"}}]){
  const r=classify({...input,current_snapshot:current});assert.equal(r.source_status,"stale");assert.equal(r.fields.length,0);
 }
 assert.equal(classify({...input,target_id:"wrong"}).source_status,"invalid_snapshot");
 assert.equal(classify({...input,result:{decision:"review_needed",corrections:[c("seo_title",source.title,{old_value:"Másik régi érték"})]}}).source_status,"invalid_proposal");
 assert.equal(classify({...input,result:{decision:"no_change",corrections:[]}}).source_status,"invalid_proposal");
});
test("missing protected field proof, human/overlay edit, active writer and stale proof hold",()=>{
 const input=row([c("seo_title",source.title,{evidence_field:"title",evidence:source.title})]);
 for(const p of [null,{...protection(),complete:false},{...protection(),overlays_checked:false},{...protection(),active_writer:true},{...protection(),public_identity_verified:false},{...protection(),protected_fields:["seo_title"]},{...protection(),writable_fields:[]},{...protection(),observed_at:new Date(now-25*3600000).toISOString()}]){
  assert.equal(classify({...input,protection:p}).fields[0].state,"protected");
 }
});
test("meaningful old summary never overwritten solely because RSS lacks a claim",()=>{
 const s={...base,current:{...base.current,ai_summary:"A műsor korábbi kutatási eredményeket is tárgyal."}};
 const v=classify(row([c("ai_summary",sentence,{old_value:s.current.ai_summary})],s));
 assert.equal(v.fields[0].state,"review_required");
 assert.equal(v.fields[0].reason,"meaningful_current_field_requires_independent_review");
 const generic={...s,current:{...s.current,ai_summary:"Nincs elérhető leírás."}};
 assert.equal(classify(row([c("ai_summary",sentence,{old_value:generic.current.ai_summary})],generic)).fields[0].state,"canary_candidate");
 const dupe={...base,current:{...base.current,seo_description:source.title}};
 assert.equal(classify(row([c("seo_description",sentence,{old_value:source.title})],dupe)).fields[0].state,"canary_candidate");
});
test("source evidence, invented numbers/roles, promotional text and clipped extraction fail closed",()=>{
 for(const bad of [
  c("ai_summary","Kiss Anna pszichiáter az új mérési módszerről beszél."),
  c("ai_summary","Kiss Anna kutató 2027-ben beszél a mérési módszerről."),
  c("seo_description","🎧 Hallgasd meg a podcastot"),
  c("seo_description",sentence.slice(0,-1)+"…"),
  c("seo_description","Anna kutató",{evidence:"iss Anna kutató"}),
 ])assert.equal(classify(row([bad])).fields[0].state,"rejected",JSON.stringify(bad));
 assert(isWholeSourceSentence(source.description,sentence));
 assert(!isWholeSourceSentence("Nem igaz, hogy "+sentence,sentence));
 assert(!isWholeSourceSentence("Ezt állítja: "+sentence,sentence));
 const q={...base,source:{title:"Kérdés",description:"A befektetés garantált hozamot ad. További feltételek is vannak."}};
 const h=c("seo_description","A befektetés garantált hozamot ad.",{evidence:"A befektetés garantált hozamot ad."});
 assert.equal(classify(row([h],q)).fields[0].state,"review_required");
 const contextless={...base,source:{title:"Egy beszélgetés",description:"A kutatásról van szó. Ez nagyon fontos a további vizsgálatok szempontjából."}};
 const z=c("seo_description","Ez nagyon fontos a további vizsgálatok szempontjából.",{evidence:"Ez nagyon fontos a további vizsgálatok szempontjából."});
 assert.equal(classify(row([z],contextless)).fields[0].state,"review_required");
});
test("person identity and roles, entity type and topic remain review-required; invented role rejected",()=>{
 const person=c("person","Kiss Anna",{action:"add",reason:"A kutató megnevezése."});
 assert.equal(classify(row([person])).fields[0].reason,"canonical_identity_and_local_role_verification");
 assert.equal(classify(row([{...person,reason:"Pszichiáter szerep."}])).fields[0].state,"rejected");
 const s={...base,current:{...base.current,companies:["Kiss Anna"]}};
 const reclass=c("organization","person",{action:"reclassify",old_value:"Kiss Anna",reason:"Kutató megnevezése."});
 assert.equal(classify(row([reclass],s)).fields[0].state,"review_required");
 const topic=c("topic","Mérési módszerek",{action:"add"});
 assert.equal(classify(row([topic])).fields[0].state,"review_required");
 const conflicting=row([person,c("organization","Kiss Anna",{action:"add",reason:"Forrás."})]);
 assert(classify(conflicting).fields.every(f=>f.reason==="conflicting_or_duplicate_target_proposals"));
});
test("conflicting scalar replacements held, show category needs three evidence quotes and independent taxonomy review",()=>{
 const two=classify(row([c("seo_description",sentence),c("seo_description","A kutatás a környezeti változásokat vizsgálja.",{evidence:"A kutatás a környezeti változásokat vizsgálja."})]));
 assert(two.fields.every(x=>x.reason==="conflicting_or_duplicate_target_proposals"));
 const s={lane:"show",id:"22222222-2222-2222-2222-222222222222",fingerprint:"c".repeat(64),source:{title:"Tudomány",description:"Fizikai kísérlet.\n\n---RSS-EPISODE---\n\nÚj kémiai mérés.\n\n---RSS-EPISODE---\n\nBiológiai eredmény."},current:{category:"Music"}};
 const proposal=c("category","Science & Ideas",{old_value:"Music",evidence:"Fizikai kísérlet.",evidence_2:"Új kémiai mérés.",evidence_3:"Biológiai eredmény."});
 assert.equal(classify(row([proposal],s)).fields[0].state,"review_required");assert.equal(classify(row([{...proposal,evidence_3:"Új kémiai mérés."}],s)).source_status,"invalid_proposal");
});
test("actual offline CLI rejects duplicates before output and reports field/row coverage",()=>{
 const dir=mkdtempSync(join(tmpdir(),"rss-wave2-validator-"));
 try{
  const path=join(dir,"input.ndjson");
  const input=row([c("seo_title",source.title,{evidence_field:"title",evidence:source.title})]);
  writeFileSync(path,JSON.stringify(input)+"\n");
  const tool=new URL("./screen-rss-wave2-proposals.mjs",import.meta.url);
  const run=spawnSync(process.execPath,[tool.pathname,path,new Date(now).toISOString()],{encoding:"utf8"});
  assert.equal(run.status,0,run.stderr);
  assert.equal(JSON.parse(run.stdout).fields[0].state,"canary_candidate");
  const stat=JSON.parse(run.stderr.trim().split("\n").at(-1));assert.equal(stat.validator,VALIDATOR_VERSION);assert.equal(stat.applied,0);assert.equal(stat.canary_candidate_fields,1);
  writeFileSync(path,JSON.stringify(input)+"\n"+JSON.stringify(input)+"\n");
  const duplicate=spawnSync(process.execPath,[tool.pathname,path,new Date(now).toISOString()],{encoding:"utf8"});
  assert.notEqual(duplicate.status,0);assert.equal(duplicate.stdout,"");
 }finally{rmSync(dir,{recursive:true,force:true})}
});
