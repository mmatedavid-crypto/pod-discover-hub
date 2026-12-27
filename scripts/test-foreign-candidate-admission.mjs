import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(process.env.PGLITE_PATH ? pathToFileURL(process.env.PGLITE_PATH).href : "@electric-sql/pglite");
const sql = readFileSync(new URL("../supabase/migrations/20261227215000_foreign_candidate_admission_guards.sql",import.meta.url),"utf8");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const db=new PGlite();
await db.exec(`
CREATE TABLE podcasts(id uuid primary key, language_decision text);
CREATE TABLE episodes(id uuid primary key,podcast_id uuid,description text,ai_summary_source text,is_prefetch_placeholder boolean,entity_extraction_evidence jsonb,clean_text_status text);
CREATE TABLE episode_clean_text(episode_id uuid,cleaner_method text,quality_status text,source_type text,cleaned_text text,source_hash text,updated_at timestamptz,created_at timestamptz);
CREATE TABLE episode_clean_text_quarantine(episode_id uuid,resolved_at timestamptz);
CREATE TABLE episode_clean_text_repair_backups(episode_id uuid,rolled_back_at timestamptz);
CREATE TABLE existing_rss_quality_revalidation_log(episode_id uuid,rolled_back_at timestamptz);
CREATE TABLE ai_enrichment_jobs(id uuid primary key,status text,locked_until timestamptz,started_at timestamptz,attempts int,kind text,target_type text,target_id uuid,priority int,created_at timestamptz);
CREATE TABLE app_settings(key text,value jsonb);
CREATE TABLE person_relevance_batch_jobs(id uuid,tier text,status text);
CREATE TABLE person_relevance_batch_items(id uuid,person_id uuid,episode_id uuid,identity_risk boolean,decision jsonb,final_status text,created_at timestamptz,applied_at timestamptz,tier text,status text);
CREATE TABLE person_episode_mentions(person_id uuid,episode_id uuid,relevance_status text,validation_source text);
CREATE TABLE person_relevance_work(person_id uuid,episode_id uuid,claim_token uuid,lease_until timestamptz,source_hash text,updated_at timestamptz,primary key(person_id,episode_id));
CREATE TABLE person_host_rule_resolutions(person_id uuid,episode_id uuid,rule_id uuid);
CREATE TABLE person_host_rules(id uuid,active boolean);
CREATE FUNCTION person_judge_source(_person uuid,_episode uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('episode',_episode)$$;
INSERT INTO podcasts VALUES ('${id(1)}','accept_hungarian'),('${id(2)}','reject_foreign'),('${id(3)}','uncertain'),('${id(5)}','confirmed_foreign'),('${id(6)}','reject_non_hungarian');
INSERT INTO episodes SELECT ('00000000-0000-0000-0000-'||lpad((10+n)::text,12,'0'))::uuid,
 ('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,repeat('source ',10),'description',false,'{}','done' FROM generate_series(1,6) n;
INSERT INTO episode_clean_text SELECT id,'deterministic_v4',NULL,'rss',repeat('clean ',10),encode(sha256(convert_to('deterministic_v4::'||btrim(description),'UTF8')),'hex'),now()-interval '2 days',now()-interval '2 days' FROM episodes;
INSERT INTO app_settings VALUES ('person_relevance_openai_batch_controls','{"enabled":true,"escalation_enabled":true}');
INSERT INTO person_relevance_batch_jobs VALUES ('${id(50)}','escalation','claimed');
INSERT INTO person_relevance_batch_items SELECT ('00000000-0000-0000-0000-'||lpad((100+n)::text,12,'0'))::uuid, '${id(80)}', ('00000000-0000-0000-0000-'||lpad((10+n)::text,12,'0'))::uuid,false,'{"ai_suggested_status":"accepted"}','needs_review',now()-interval '1 day',now()-interval '1 day','primary','applied' FROM generate_series(1,6) n;
INSERT INTO person_episode_mentions SELECT person_id,episode_id,'needs_review','person_openai_batch_v1' FROM person_relevance_batch_items;
`);
await db.exec(sql);
const rows=async(q,p=[]) => (await db.query(q,p)).rows;
test("metadata exact candidate only admits currently accepted parent; rejects foreign/uncertain/missing",async()=>{
 const q="select e.id,existing_rss_backfill_candidate_v1(e,c) allowed from episodes e join episode_clean_text c on e.id=c.episode_id order by e.id";
 assert.deepEqual((await rows(q)).map(x=>x.allowed),[true,false,false,false,false,false]);
 await db.query("update podcasts set language_decision='reject_foreign' where id=$1",[id(1)]);
 assert.equal((await rows(q))[0].allowed,false);
 await db.query("update podcasts set language_decision='accept_hungarian' where id=$1",[id(1)]);
});
async function resetJobs(){
 await db.exec("TRUNCATE ai_enrichment_jobs");
 const data=[
  [201,"pending",null,"seo_episode","episode",12,999],
  [202,"processing","2000-01-01","seo_episode","episode",12,998],
  [203,"pending",null,"seo_episode","episode",14,997],
  [204,"pending",null,"seo_episode","podcast",2,996],
  [205,"processing","2100-01-01","seo_episode","episode",11,995],
  [206,"pending",null,"seo_episode","episode",11,10],
  [207,"pending",null,"seo_episode","episode",13,9],
  [208,"pending",null,"seo_episode","podcast",1,8],
  [209,"pending",null,"seo_episode","other",999,7],
  [210,"pending",null,"seo_episode","episode",15,994],
  [211,"pending",null,"seo_episode","podcast",5,993],
  [212,"pending",null,"seo_episode","episode",16,992],
  [213,"pending",null,"seo_episode","podcast",6,991]
 ];
 for(const [i,status,lock,kind,type,target,priority] of data) await db.query("INSERT INTO ai_enrichment_jobs VALUES($1,$2,$3,NULL,0,$4,$5,$6,$7,now())",[id(i),status,lock,kind,type,id(target),priority]);
}
for(const [name,query] of [["generic","SELECT id FROM claim_ai_jobs(4,120)"],["by kind","SELECT id FROM claim_ai_jobs_by_kind('seo_episode',4,120)"]]){
 test(name+" claim excludes only rejected/missing parents before LIMIT, leaves other types and existing active untouched",async()=>{
  await resetJobs();
  assert.deepEqual((await rows(query)).map(x=>x.id).sort(),[206,207,208,209].map(id));
  assert.deepEqual((await rows("select attempts from ai_enrichment_jobs where id::text like '00000000-0000-0000-0000-00000000020%' order by id limit 5")).map(x=>x.attempts),[0,0,0,0,0]);
  assert.deepEqual((await rows("select attempts from ai_enrichment_jobs where id::text like '00000000-0000-0000-0000-00000000021%' order by id")).map(x=>x.attempts),[0,0,0,0]);
 });
}
test("new person escalation only claims currently accepted parent; prior items remain intact",async()=>{
 const result=await rows("select claim_person_openai_escalation_pairs($1,10) item",[id(50)]);
 assert.equal(result.length,1);assert.equal(result[0].item.episode_id,id(11));
 assert.equal((await rows("select count(*)::int n from person_relevance_work"))[0].n,1);
 assert.equal((await rows("select count(*)::int n from person_relevance_batch_items"))[0].n,6);
});
test("migration strictly limits edits to the four admission functions",()=>{
 assert.deepEqual([...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map(m=>m[1]).sort(),["claim_ai_jobs","claim_ai_jobs_by_kind","claim_person_openai_escalation_pairs","existing_rss_backfill_candidate_v1"].sort());
 assert.doesNotMatch(sql,/legacy_editorial_review_jobs|promo_editorial_review_jobs|external_ai_budget_grants|settle_/);
});
test.after(async()=>await db.close());
