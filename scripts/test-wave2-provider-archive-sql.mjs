import test from "node:test";import assert from "node:assert/strict";import {PGlite} from "@electric-sql/pglite";import {readFileSync} from "node:fs";
const raw=readFileSync(new URL("../supabase/migrations/20261229200000_wave2_provider_archive.sql",import.meta.url),"utf8");
test("archive migration private ACL, exact scope digest, oldest invalid first, receipt idempotency, stale source check",async()=>{
 const db=new PGlite();
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE readonly_codex;CREATE ROLE service_role;
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint);
 CREATE SCHEMA wave2_audit_private;
 CREATE TABLE app_settings(key text PRIMARY KEY,value jsonb);
 CREATE TABLE rss_wave2_jobs(id uuid PRIMARY KEY,organization_id text,status text,batch_id text,input_file text,created_at timestamptz);
 CREATE TABLE rss_wave2_items(job_id uuid,target_id uuid,lane text,status text,result jsonb,snapshot jsonb);
 CREATE FUNCTION rss_wave2_input_v1(l text,p uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"fingerprint":"current"}'::jsonb$$;
 INSERT INTO rss_wave2_jobs SELECT ('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'org-XiCu9aHgxyjN0Ei1gW1Tdpt2','ingested','batch_'||n,'file-'||n,'2026-12-29 10:00:00+00'::timestamptz FROM generate_series(1,631) n;
 INSERT INTO rss_wave2_items VALUES('00000000-0000-0000-0000-000000000010','11111111-1111-1111-1111-111111111111','episode','invalid',NULL,'{"fingerprint":"current"}');
 `);
 const q=async(s)=>(await db.query(s)).rows;
 const digest=(await q("SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_object('id',id,'batch_id',batch_id,'input_file',input_file) ORDER BY id)::text,'UTF8')),'hex') h FROM rss_wave2_jobs"))[0].h;
 // Execute the exact migration with ONLY the fixed real manifest digest
 // swapped for a synthetic 631-job digest; never execute against production.
 const sql=raw.replaceAll("8f77ea18915ba69eb5bc0d221d328e4d29e89b90e249364aeac194a288364eb6",digest);
 await db.exec(sql);
 assert.equal((await q("SELECT public,file_size_limit FROM storage.buckets WHERE id='wave2-provider-archive-v1'"))[0].public,false);
 assert.equal((await q("SELECT has_table_privilege('anon','wave2_audit_private.provider_archive_receipt','SELECT') yes"))[0].yes,false);
 assert.equal((await q("SELECT has_function_privilege('authenticated','rss_wave2_archive_pending_v1(text,integer)','execute') yes"))[0].yes,false);
 const org="org-XiCu9aHgxyjN0Ei1gW1Tdpt2";
 assert.equal((await q("SELECT rss_wave2_archive_scope_v1('"+org+"') yes"))[0].yes,false);
 await db.exec("INSERT INTO app_settings VALUES('rss_wave2_archive_controls',jsonb_build_object('enabled',true,'scope','historical_631_archive_only','organization_id','"+org+"','scope_sha','"+digest+"','approval_ref','test','expires_at',now()+interval '1 hour'))");
 assert.equal((await q("SELECT rss_wave2_archive_scope_v1('"+org+"') yes"))[0].yes,true);
 const ids=await q("SELECT * FROM rss_wave2_archive_pending_v1('"+org+"',4)");assert.equal(ids.length,4);assert.equal(ids[0].job_id,"00000000-0000-0000-0000-000000000010");
 const receipt=JSON.stringify({manifest_sha:"a".repeat(64),objects:[{},{}],analysis:{available:true},invalid_rows:1,bytes:100});
 assert.equal((await db.query("SELECT rss_wave2_archive_note_v1($1,$2,'complete',$3::jsonb) yes",[ids[0].job_id,org,receipt])).rows[0].yes,true);
 assert.equal((await db.query("SELECT rss_wave2_archive_note_v1($1,$2,'blocked','{\"reason\":\"x\"}') yes",[ids[0].job_id,org])).rows[0].yes,true);
 assert.equal((await q("SELECT state FROM wave2_audit_private.provider_archive_receipt"))[0].state,"complete");
 assert.equal((await q("SELECT rss_wave2_archive_status_v1('"+org+"') s"))[0].s.complete,1);
 assert.equal((await db.query("SELECT * FROM rss_wave2_archive_current_v1($1,$2)",[ids[0].job_id,org])).rows[0].current_exact,true);
 await db.exec("UPDATE rss_wave2_items SET snapshot='{\"fingerprint\":\"stale\"}'");
 assert.equal((await db.query("SELECT * FROM rss_wave2_archive_current_v1($1,$2)",[ids[0].job_id,org])).rows[0].current_exact,false);
 await db.exec("UPDATE rss_wave2_jobs SET batch_id='changed' WHERE id='"+ids[0].job_id+"'");
 assert.equal((await q("SELECT rss_wave2_archive_scope_v1('"+org+"') yes"))[0].yes,false);
 assert.equal((await q("SELECT * FROM rss_wave2_archive_pending_v1('"+org+"',4)")).length,0);
 await db.close();
});
