#!/usr/bin/env node
// Emits rollback-only SQL. Never connects to a database.
import { readFile } from 'node:fs/promises';
const read=(name)=>readFile(new URL(name,import.meta.url),'utf8');
const data=JSON.parse(await read('./foreign-purge-bounded-manifest.json'));
const args=process.argv.slice(2);
let digest=null;
if(args[0]==='--digest'){digest=args[1];args.splice(0,2);if(!/^[a-f0-9]{32}$/.test(digest||''))throw Error('exact MD5 manifest digest required');}
if(args.length<1||args.length>5||new Set(args).size!==args.length||args.some(id=>!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)))throw Error('pass 1..5 distinct reviewed show UUIDs');
const rows=args.map(id=>data.candidates.find(c=>c.id===id));
if(rows.some(c=>!c||c.state!=='source_candidate')||rows.reduce((n,c)=>n+c.episodes,0)>300)throw Error('unknown/held show or 300-episode cap exceeded');
const lit=x=>x==null?'NULL':typeof x==='number'||typeof x==='boolean'?String(x):"'"+String(x).replaceAll("'","''")+"'";
const tuples=xs=>xs.map(x=>'('+x.map(lit).join(',')+')').join(',\n');
const specs=Object.entries(data.spec);
if(specs.some(([name])=>!/^[a-z][a-z0-9_]*$/.test(name)))throw Error('invalid reviewed table name');
const prelude=`
-- Generated exact source scope. ROLLBACK ONLY, no COMMIT.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='120s';
CREATE TEMP TABLE fp_scope(id uuid primary key,show_hash text,source_hash text,history_hash text,eps int,prior_manual boolean,apple_verified text,spotify_verified text) ON COMMIT DROP;
INSERT INTO fp_scope VALUES
${tuples(rows.map(c=>[c.id,c.showHash,c.sourceHash,c.historyHash,c.episodes,c.priorManual,c.verifiedApple,c.verifiedSpotify]))};
CREATE TEMP TABLE fp_mode(expected_digest text) ON COMMIT DROP;
INSERT INTO fp_mode VALUES (${lit(digest)});
CREATE TEMP TABLE fp_episodes(id uuid primary key) ON COMMIT DROP;
CREATE TEMP VIEW fp_allids AS SELECT id FROM fp_scope UNION ALL SELECT id FROM fp_episodes;
CREATE TEMP TABLE fp_feeds(key text primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_provider(kind text,key text,PRIMARY KEY(kind,key)) ON COMMIT DROP;
CREATE TEMP TABLE fp_unverified(show_id uuid,kind text,key text) ON COMMIT DROP;
CREATE TEMP TABLE fp_old_show_ids(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_videos(key text primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_packs(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_credit_rules(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_host_rules(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_series_rules(id uuid primary key) ON COMMIT DROP;
CREATE TEMP TABLE fp_people_control(id uuid primary key,h text) ON COMMIT DROP;
CREATE TEMP TABLE fp_entity_control(table_name text,id uuid,h text,PRIMARY KEY(table_name,id)) ON COMMIT DROP;
CREATE TEMP TABLE fp_spec(table_name text primary key,predicate text not null) ON COMMIT DROP;
INSERT INTO fp_spec VALUES
${tuples(specs)};
CREATE TEMP TABLE fp_manifest(table_name text primary key,predicate text not null,n bigint not null,h text not null,depth int not null default 0) ON COMMIT DROP;
CREATE TEMP TABLE fp_digest(digest text) ON COMMIT DROP;
CREATE TEMP TABLE fp_backup(table_name text,row_data jsonb) ON COMMIT DROP;
CREATE TEMP TABLE fp_report(table_name text primary key,rows_count bigint) ON COMMIT DROP;
`;
process.stdout.write(prelude+'\n'+await read('./foreign-purge-bounded-prepare.sql')+'\n'+await read('./foreign-purge-bounded-scope.sql')+'\n'+await read('./foreign-purge-bounded-rollback.sql')+'\n');
