const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import {readFile} from 'node:fs/promises';
import assert from'node:assert/strict';
const db=new PGlite(),id='becb56d1-1666-4b32-a85d-972652d8774e',rss='https://lexfridman.com/feed/podcast/';
const eps=['193fb7d1-5e50-43c3-b732-2f3aa0113ae1','90c980e3-3ecd-4e56-bc4e-e0c86cf9b4cb','92489088-125d-40e9-b96c-1bce48b29552','9fd22208-4084-43ee-9850-3fa5a06e051e','a6567d83-502d-4192-9891-3a6fa9e806e8'];
const epSet="("+eps.map(x=>"'"+x+"'::uuid").join(",")+")";
await db.exec(`
CREATE TABLE podcasts(id uuid primary key,title text,slug text,description text,rss_url text,publisher_feed_url text,spotify_id text,apple_url text,language_decision text,is_hungarian boolean,language_evidence jsonb,language_rejection_reason text);
CREATE TABLE episodes(id uuid primary key,podcast_id uuid REFERENCES podcasts(id),title text,description text,guid text,published_at timestamptz,episode_url text,youtube_video_id text,youtube_url text);
CREATE TABLE people(id uuid primary key,is_public boolean,is_indexable boolean,gated_episode_count int,gated_podcast_count int);
CREATE TABLE rss_url_history(podcast_id uuid,old_url text,new_url text);
CREATE TABLE podcast_feed_blocklist(rss_url_key text primary key,rss_url text,title text,reason text,blocked_by text);
CREATE TABLE foreign_show_identity_blocks_v1(identity_kind text,identity_key text,PRIMARY KEY(identity_kind,identity_key));
CREATE FUNCTION feed_url_key_v1(text) RETURNS text LANGUAGE SQL IMMUTABLE AS $$SELECT regexp_replace(lower(btrim($1)),'/+$','')$$;
CREATE TABLE discovery_queue(rss_url text);
CREATE TABLE podcast_discovery_leads(rss_url text,apple_id text,spotify_id text,known_podcast_id uuid);
CREATE TABLE podcast_language_cleanup_log(podcast_id uuid,title text,rss_url text,deletion_reason text,deleted_related_episode_count int,deleted_embedding_count int,evidence jsonb);
CREATE TABLE foreign_purge_backup_20261007(id uuid,rss_url text);
CREATE TABLE foreign_purge_backup_20261013_podcasts(id uuid,rss_url text);
CREATE TABLE foreign_purge_backup_20261013_episodes(id uuid,podcast_id uuid);
CREATE TABLE ai_enrichment_jobs(target_id uuid,status text);
CREATE TABLE legacy_editorial_review_items(episode_id uuid);
CREATE TABLE promo_editorial_review_items(episode_id uuid);
CREATE TABLE person_relevance_batch_items(episode_id uuid);
CREATE TABLE episode_enrichment_pilot_items(episode_id uuid);
CREATE TABLE search_query_cache(rerank jsonb);
CREATE TABLE pi_feed_staging(rss_url text,payload text);
`);
const manifest=[{"h":"c60999945d1f763475e49bde97664aca","n":5,"t":"episode_cards"},{"h":"4c5b27bfbe36ba57513ad52897c0694b","n":5,"t":"episode_clean_text"},{"h":"2ef84e6c6cad8dbc42e909541b7fabdd","n":5,"t":"episode_derivation_state"},{"h":"beb5208f94a7b5536a8e7bdef7d4624a","n":5,"t":"episode_embeddings"},{"h":"300deac315bb2f09b1481fcbf53b0725","n":28,"t":"episode_extracted_topics"},{"h":"8cf985e869d972b323d94373776b97dd","n":24,"t":"episode_organization_map"},{"h":"f944881cf14cd164d1b04224beb48a58","n":5,"t":"episode_spotify_meta"},{"h":"657c07e88e32607d943bc84cfd1e8824","n":3,"t":"episode_topic_map"},{"h":"218599b3ee801f1bb0b0f9c3cc198cdd","n":5,"t":"episodes"},{"h":"58103998d1708f7bc13bd2a5ca53039b","n":9,"t":"person_episode_mentions"},{"h":"8deb13d3692a46936c79af5046004f42","n":5,"t":"person_extractor_episode_inputs"},{"h":"207947d24426a5302c2ecda52cc916cd","n":9,"t":"person_podcast_map"},{"h":"159846f035e22e562da73ecf733e2928","n":1,"t":"podcast_channel_meta"},{"h":"7e2733fd1187c0629ce303e130306dec","n":1,"t":"podcast_charts"},{"h":"2634d9b9f8948448741f34a56354d4a4","n":1,"t":"podcast_embeddings"},{"h":"1ae214e059cbf7b3242ef29d967c89b9","n":3,"t":"podcast_topic_map"},{"h":"76c298e4e27c272e8172fc6073969bef","n":1,"t":"podcast_youtube_candidate_recheck_state"},{"h":"b514ca6b7524e82246bbd7ff2a0f9cb9","n":5,"t":"podcast_youtube_candidates"},{"h":"9874e13652ea350f68cc42e487487a18","n":1,"t":"podcast_youtube_first_party_state"},{"h":"d0324236ef8403cf25dd6b1ba73e0a8f","n":1,"t":"podcasts"},{"h":"b863997027135afe4155efe803e124f8","n":1,"t":"pi_feed_staging"},{"h":"6a3f7781bd5fdf73be2e17744e4ce82f","n":1,"t":"podcast_language_cleanup_log"}], refs=[{"keys":"episode_id,podcast_id","table_name":"episode_cards"},{"keys":"episode_id","table_name":"episode_clean_text"},{"keys":"episode_id","table_name":"episode_derivation_state"},{"keys":"episode_id,podcast_id","table_name":"episode_embeddings"},{"keys":"episode_id","table_name":"episode_extracted_topics"},{"keys":"episode_id,podcast_id","table_name":"episode_organization_map"},{"keys":"episode_id,podcast_id","table_name":"episode_spotify_meta"},{"keys":"episode_id","table_name":"episode_topic_map"},{"keys":"podcast_id","table_name":"episodes"},{"keys":"episode_id,podcast_id","table_name":"person_episode_mentions"},{"keys":"episode_id","table_name":"person_extractor_episode_inputs"},{"keys":"podcast_id","table_name":"person_podcast_map"},{"keys":"rss_url,rss_url_norm","table_name":"pi_feed_staging"},{"keys":"podcast_id","table_name":"podcast_channel_meta"},{"keys":"podcast_id","table_name":"podcast_charts"},{"keys":"podcast_id","table_name":"podcast_embeddings"},{"keys":"podcast_id,rss_url","table_name":"podcast_language_cleanup_log"},{"keys":"podcast_id","table_name":"podcast_topic_map"},{"keys":"podcast_id","table_name":"podcast_youtube_candidate_recheck_state"},{"keys":"podcast_id","table_name":"podcast_youtube_candidates"},{"keys":"podcast_id","table_name":"podcast_youtube_first_party_state"},{"keys":"rss_url,rss_url_norm,spotify_id","table_name":"podcasts"}];
const dependent=manifest.filter(x=>!['podcasts','episodes','pi_feed_staging','podcast_language_cleanup_log'].includes(x.t));
const keys=t=>refs.find(x=>x.table_name===t).keys.split(',').filter(k=>['episode_id','podcast_id','target_id'].includes(k));
for(const h of dependent){let cols=keys(h.t).map(k=>k+' uuid'+(k==='episode_id'&&['episode_cards','episode_topic_map','person_episode_mentions'].includes(h.t)?' REFERENCES episodes(id) ON DELETE CASCADE':k==='podcast_id'&&['person_podcast_map','podcast_channel_meta'].includes(h.t)?' REFERENCES podcasts(id) ON DELETE CASCADE':''));
if(h.t==='person_episode_mentions')cols.push('person_id uuid REFERENCES people(id)');
await db.exec("CREATE TABLE "+h.t+"("+cols.join(",")+",payload text)");}
const guard=await readFile(new URL('../supabase/migrations/20261227233000_durable_show_language_ingest.sql',import.meta.url),'utf8');
await db.exec(guard.slice(guard.indexOf("CREATE OR REPLACE FUNCTION public.skip_blocked_podcast_feed_v1()"),guard.indexOf("CREATE OR REPLACE FUNCTION public.skip_foreign_episode_ingest_v1()")));
await db.exec(`INSERT INTO podcasts VALUES('${id}','Lex Fridman','lex-fridman','synthetic fixture','${rss}',null,'2MAi0BvDc6GTFvKFPXnkCL','https://podcasts.apple.com/us/podcast/lex-fridman-podcast/id1434243584','reject_foreign',false,'{"manual_correction":{"audit_verdict":"foreign_verified","verified_decision":"reject_foreign","reason":"Verified foreign publisher feed and real episode corpus; excluded from HU, retained without deletion under deployed manual-decision and cleanup protection."}}','fixture'); INSERT INTO podcasts VALUES('11111111-1111-1111-1111-111111111111','HU','hu','control','https://hu/feed',null,null,null,'accept_hungarian',true,'{}',null); INSERT INTO pi_feed_staging VALUES('${rss}','payload'); INSERT INTO podcast_language_cleanup_log VALUES(null,'old source row','${rss}','prior',0,0,'{"evidence":"synthetic"}');`);
for(const e of eps)await db.query("insert into episodes values($1,$2,'English episode','test','g',now(),null,null,null)",[e,id]);
const people=[];for(let i=0;i<9;i++){let p="eeeeeeee-eeee-eeee-eeee-"+String(i).padStart(12,"0");people.push(p);await db.query("insert into people values($1,false,false,0,0)",[p]);}
for(const h of dependent)for(let i=0;i<h.n;i++){const cols=keys(h.t),args=cols.map(k=>k==='episode_id'?eps[i%eps.length]:id);if(h.t==='person_episode_mentions'){cols.push('person_id');args.push(people[i]);}cols.push("payload");args.push("row"+i);await db.query("insert into "+h.t+"("+cols.join(",")+") values("+args.map((_,j)=>'$'+(j+1)).join(",")+")",args);}
let sql=await readFile(new URL('./test-foreign-purge-lex-fridman-staging.sql',import.meta.url),'utf8');
const sh=(await db.query("select md5(jsonb_build_array(p.id,p.title,p.description,p.rss_url,p.publisher_feed_url,p.spotify_id,p.apple_url,p.language_decision,p.is_hungarian,p.language_evidence,p.language_rejection_reason)::text) h from podcasts p where id=$1",[id])).rows[0].h;
const eh=(await db.query("select md5(coalesce(jsonb_agg(jsonb_build_array(e.id,e.title,e.description,e.guid,e.published_at,e.episode_url) ORDER BY e.id)::text,'[]')) h from episodes e where podcast_id=$1",[id])).rows[0].h;
sql=sql.replace('3cbe4902348822257d92797a2e53023f',sh).replace('4c23d75ad154885cf119af4b10a2f08e',eh);
for(const h of manifest){let where=h.t==="podcasts"?"id='"+id+"'":h.t==="pi_feed_staging"?"feed_url_key_v1(rss_url)='https://lexfridman.com/feed/podcast'":h.t==="podcast_language_cleanup_log"?"podcast_id='"+id+"' or feed_url_key_v1(rss_url)='https://lexfridman.com/feed/podcast'":keys(h.t).map(k=>k==='episode_id'?k+" IN "+epSet:k+"='"+id+"'").join(" OR ");
const actual=(await db.query("select md5(coalesce(string_agg(to_jsonb(x)::text,E'\\n' order by to_jsonb(x)::text),'')) h from "+h.t+" x where "+where)).rows[0].h;sql=sql.replace(h.h,actual);}
const result=await db.exec(sql);assert(result.some(x=>x.rows?.some(r=>r.result==="rollback_verified")));
assert.equal((await db.query("select count(*) n from podcasts")).rows[0].n,2);assert.equal((await db.query("select count(*) n from episodes")).rows[0].n,5);assert.equal((await db.query("select count(*) n from people")).rows[0].n,9);
assert.equal((await db.query("select count(*) n from foreign_show_identity_blocks_v1")).rows[0].n,0);
console.log("nonzero rollback canary: 124 exact rows restored, 9 people intact");
await db.query("insert into ai_enrichment_jobs values($1,'processing')",[eps[0]]);
await assert.rejects(db.exec(sql),/work item now exists/);await db.exec("ROLLBACK");
await db.exec("delete from ai_enrichment_jobs");
await db.query("update episode_embeddings set payload='drift' where episode_id=$1",[eps[0]]);
await assert.rejects(db.exec(sql),/exact dependency CAS changed/);await db.exec("ROLLBACK");assert.equal((await db.query("select count(*) n from episodes")).rows[0].n,5);
console.log("active job and derived row drift fail closed");
await db.close();
