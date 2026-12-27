// Disposable PostgreSQL/WASM integration; no production connection.
// PGLITE_DIR=<pglite/dist path> node scripts/test-publisher-transcript-exact-sql.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const base=process.env.PGLITE_DIR||"@electric-sql/pglite/dist";
const { PGlite }=await import(base+"/index.js");
const { unaccent }=await import(base+"/contrib/unaccent.js");
const db=new PGlite({extensions:{unaccent}});
await db.exec(`
 CREATE EXTENSION unaccent;
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE TABLE podcasts(id uuid PRIMARY KEY,language_decision text,rss_status text,slug text);
 CREATE TABLE episodes(id uuid PRIMARY KEY,podcast_id uuid,slug text,is_prefetch_placeholder boolean DEFAULT false,excluded boolean DEFAULT false);
 CREATE TABLE episode_transcripts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),episode_id uuid,podcast_id uuid,model text,transcript text,
   content_hash text,status text,rights_status text,public_display boolean DEFAULT false,language text DEFAULT 'hu',
   created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE episode_canonical_mappings(alias_episode_id uuid,alias_podcast_id uuid,canonical_podcast_id uuid,status text);
 CREATE TABLE app_settings(key text PRIMARY KEY,value jsonb);
 CREATE FUNCTION episode_ingest_excluded_v1(p_item jsonb) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT coalesce((p_item->>''excluded'')::boolean,false)';
 GRANT SELECT ON podcasts,episodes,episode_transcripts,episode_canonical_mappings,app_settings TO service_role;
`);
const old=await readFile(new URL("../drizzle/migrations/0069_spotify_source_transcript_lexical_index.sql",import.meta.url),"utf8");
const indexSql=old.slice(old.indexOf("-- 3) Internal lexical transcript index"),old.indexOf("-- Read-only dry run:"));
await db.exec(indexSql);
await db.exec("GRANT SELECT ON episode_transcript_lexical_chunks TO anon,authenticated");
const migration=process.env.MIGRATION_FILE||new URL("../supabase/migrations/20261227113000_publisher_transcript_exact_search.sql",import.meta.url);
await db.exec(await readFile(migration,"utf8"));
const E=n=>"00000000-1111-4111-8111-"+String(n).padStart(12,"0");
const H=E(90),F=E(91),I=E(92);
const hash=s=>createHash("sha256").update(s,"utf8").digest("hex");
const long=x=>("Ez egy hosszú bevezető szöveg a műsorról. ".repeat(45))+" "+x+" "+("A további témákról is beszélgettünk. ".repeat(45));
const model="rss_podcast_transcript_tag:text/vtt";
await db.query("INSERT INTO podcasts VALUES ($1,'accept_hungarian','active','hu'),($2,'reject_foreign','active','en'),($3,'accept_hungarian','inactive','inactive')",[H,F,I]);
for(let n=1;n<=19;n++) await db.query("INSERT INTO episodes VALUES ($1,$2,$3,$4,$5)",[E(n),n===9?F:n===12?I:H,"ep-"+n,n===11,n===18]);
const crossing="Bevezető szöveg. ".repeat(100).slice(0,1600)+" Hajós "+("-".repeat(650))+" András "+long("A további rész.");
const phrase=long("Hajós András volt a műsor vendége.");
async function add(n,{text=phrase,source=model,rights="rss_public_index_only",display=false,status="ok",pod=n===9?F:n===12?I:H,h=hash(text),date="2026-01-01"}={}){
 return (await db.query(`INSERT INTO episode_transcripts(episode_id,podcast_id,model,transcript,content_hash,status,rights_status,public_display,language,created_at,updated_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,'hu',$9,$9) RETURNING id`,[E(n),pod,source,text,h,status,rights,display,date])).rows[0].id;
}
await add(1,{text:crossing});
await add(2,{text:long("Hajós Andrásról és Miller Andrásról beszéltünk.")});
await add(3,{source:"supadata-youtube"});
await add(4); await add(5); await add(6); await add(7); await add(8);
await add(9); await add(10); await add(11); await add(12); await add(13,{pod:F});
await add(14); await add(15); await add(16,{h:"0".repeat(64)}); await add(17); await add(18); await add(19,{display:true});
await db.query("INSERT INTO episode_canonical_mappings VALUES($1,$2,$2,'active')",[E(10),H]);
const eligible=(await db.query("SELECT episode_id FROM publisher_transcript_exact_current_v1(NULL) ORDER BY episode_id")).rows.map(x=>x.episode_id);
assert.deepEqual(eligible,[1,2,4,5,6,7,8,14,15,17].map(E));
const idx=()=>db.query("SELECT index_publisher_transcript_exact_v1($1::uuid[]) AS r",[[1,2,3,4,5,6,7,8,9,10,11,12,13,14,16,17,18,19].map(E)]);
const a=(await idx()).rows[0].r;assert.equal(a.indexed_episodes,9);assert.equal(a.skipped_ineligible,9);
assert.equal((await idx()).rows[0].r.unchanged,9);
assert.deepEqual((await db.query("SELECT episode_id FROM publisher_transcript_exact_index_targets_v1(50)")).rows.map(x=>x.episode_id),[E(15)]);
assert.equal((await db.query("SELECT count(*)::int AS n FROM episode_transcript_lexical_chunks WHERE source_class<>'publisher_rss_transcript'")).rows[0].n,0);

// Old index can contain a stale/revoked/forged row, which new search must
// reject even if its cached tokens match. Change only after indexing.
await db.query("UPDATE episode_transcripts SET rights_status='unknown' WHERE episode_id=$1",[E(4)]);
await db.query("UPDATE episode_transcripts SET content_hash=$2 WHERE episode_id=$1",[E(5),"f".repeat(64)]);
const changed=long("Másik szöveg a gazdaságról.");
await db.query("UPDATE episode_transcripts SET transcript=$2,content_hash=$3 WHERE episode_id=$1",[E(6),changed,hash(changed)]);
await add(7,{source:"other",status:"failed",date:"2026-01-02"});
await add(8,{source:"supadata-youtube",date:"2026-01-02"});
await db.query("UPDATE episode_transcript_lexical_chunks SET rights_status='unknown' WHERE episode_id=$1",[E(14)]);
await db.query("UPDATE episode_transcripts SET transcript=transcript||' változás' WHERE episode_id=$1",[E(17)]);
const find=async(tokens)=> (await db.query("SELECT * FROM search_publisher_transcript_exact_v1($1::text[],50)",[tokens])).rows;
assert.deepEqual(await find(["hajos","andras"]),[],"default off");
await db.exec(`INSERT INTO app_settings VALUES('search_engine','{"publisher_transcript_exact_enabled":true}')`);
assert.deepEqual(await find(["hajos","andras"]),[],"requires staging reference");
await db.exec(`UPDATE app_settings SET value=value||'{"publisher_transcript_exact_staging_ref":"fixture"}'::jsonb`);
assert.deepEqual(await find(["hajos","andras"]),[{episode_id:E(1)}],"only current publisher, exact phrase, including cross-chunk boundary");
assert.deepEqual(await find(["andras","hajos"]),[],"word order");
assert.deepEqual(await find(["hajos","andrasrol"]),[{episode_id:E(2)}],"exact suffix form only when requested");
assert.deepEqual(await find(["nincs","ilyen","kifejezes"]),[]);
assert.deepEqual(await find(["hajos"]),[]);
assert.deepEqual(await find(["hajos","andras:*"]),[]);
assert.deepEqual(await find(["hajos",null]),[]);
assert.deepEqual(await find(["hajos","andras","extra"]),[]);
// Existing old phrase RPC cannot be used as proof: it has stale candidates.
assert((await db.query("SELECT episode_id FROM search_transcript_lexical_v1('Hajós András')")).rows.some(x=>x.episode_id===E(4)));
for(const role of ["anon","authenticated"]){
 assert.equal((await db.query("SELECT has_table_privilege($1,'episode_transcript_lexical_chunks','SELECT') AS v",[role])).rows[0].v,false);
 assert.equal((await db.query("SELECT has_function_privilege($1,'search_publisher_transcript_exact_v1(text[],integer)','EXECUTE') AS v",[role])).rows[0].v,false);
}
await db.exec("SET ROLE service_role");
assert.deepEqual(await find(["hajos","andras"]),[{episode_id:E(1)}]);
await db.exec("RESET ROLE");
await db.exec(`UPDATE app_settings SET value='{"publisher_transcript_exact_enabled":false,"publisher_transcript_exact_staging_ref":"fixture"}'::jsonb`);
assert.deepEqual(await find(["hajos","andras"]),[]);
await db.close();
console.log("Publisher transcript SQL integration: exact hash, latest-any, rights downgrade, class, visibility, stale index, cross-boundary phrase, unknown/absent, grants, service role, default-off all passed");
