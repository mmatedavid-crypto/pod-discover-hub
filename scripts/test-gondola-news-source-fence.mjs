import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const module = process.env.PGLITE_MODULE;
if (!module) throw Error("Set PGLITE_MODULE to an installed disposable @electric-sql/pglite module");
const {PGlite}=await import(module);
const db=new PGlite();
const id='d96406cc-ea69-44b6-8ef8-d3bd2a401a34', other='11111111-1111-4111-8111-111111111111';
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE readonly_codex; CREATE ROLE sandbox_exec;
CREATE FUNCTION public.feed_url_key_v1(p_url text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO public AS $ SELECT nullif(regexp_replace(lower(btrim(coalesce(p_url,''))), '/+
CREATE TABLE episodes(id uuid primary key,podcast_id uuid,guid text,audio_url text,youtube_url text,youtube_video_id text,spotify_url text,apple_url text,title text);
INSERT INTO podcasts VALUES('${id}','https://gondola.hu/gondola.rss','Gondola',NULL),('${other}','https://example.test/feed','Other',NULL);
INSERT INTO episodes VALUES(gen_random_uuid(),'${id}','https://gondola.hu/hirek/322567',NULL,NULL,NULL,NULL,NULL,'Existing article'),(gen_random_uuid(),'${id}','Buzzsprout-17950137','https://www.buzzsprout.com/2542927/episodes/17950137.mp3',NULL,NULL,NULL,NULL,'Genuine');`);
const before=(await db.query("SELECT md5(string_agg(to_jsonb(p)::text,',' ORDER BY id)) h FROM podcasts p")).rows[0].h;
await db.exec(readFileSync(new URL("../supabase/migrations/20261228043000_gondola_news_source_fence.sql",import.meta.url),"utf8"));
assert.equal((await db.query("SELECT md5(string_agg(to_jsonb(p)::text,',' ORDER BY id)) h FROM podcasts p")).rows[0].h,before);
await assert.rejects(db.exec("INSERT INTO podcasts VALUES(gen_random_uuid(),'https://gondola.hu/gondola.rss','new duplicate',NULL)"),/reviewed_non_podcast_news_feed/);
await assert.rejects(db.exec(`UPDATE podcasts SET rss_url='http://gondola.hu/gondola.rss/' WHERE id='${other}'`),/reviewed_non_podcast_news_feed/);
await db.exec(`UPDATE podcasts SET rss_url=rss_url WHERE id='${id}'`);
await assert.rejects(db.exec(`UPDATE podcasts SET publisher_feed_url=' HTTPS://GONDOLA.HU/gondola.rss/ ' WHERE id='${other}'`),/reviewed_non_podcast_news_feed/);
await db.exec(`UPDATE podcasts SET publisher_feed_url='https://gondolahu.buzzsprout.com/' WHERE id='${id}'`);
await db.exec(`UPDATE episodes SET title='Existing article edit' WHERE guid='https://gondola.hu/hirek/322567'`);
await assert.rejects(db.exec(`INSERT INTO episodes VALUES(gen_random_uuid(),'${id}','https://gondola.hu/cikkek/123',NULL,NULL,NULL,NULL,NULL,'News')`),/reviewed_non_podcast_news_article/);
await db.exec(`INSERT INTO episodes VALUES(gen_random_uuid(),'${id}','https://gondola.hu/cikkek/123','https://media.example.test/a.mp3',NULL,NULL,NULL,NULL,'Actual audio'),(gen_random_uuid(),'${id}','Buzzsprout-18943079','https://www.buzzsprout.com/2542927/episodes/18943079.mp3',NULL,NULL,NULL,NULL,'Genuine'),(gen_random_uuid(),'${other}','https://example.test/link-only',NULL,NULL,NULL,NULL,NULL,'Legitimate link-only');`);
await db.exec(`UPDATE podcasts SET rss_url='https://rss.buzzsprout.com/2542927.rss' WHERE id='${id}'`);
await assert.rejects(db.exec(`UPDATE podcasts SET rss_url='https://gondola.hu/gondola.rss' WHERE id='${id}'`),/reviewed_non_podcast_news_feed/);
for (const role of ['anon','authenticated','readonly_codex','sandbox_exec']) {
  assert.equal((await db.query("SELECT has_function_privilege($1,'public.reject_gondola_news_feed_v1()','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
  assert.equal((await db.query("SELECT has_function_privilege($1,'public.reject_gondola_article_episode_v1()','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
}
assert.equal((await db.query("SELECT count(*)::int n FROM episodes")).rows[0].n,5);
await db.close();
console.log("PASS exact prospective guard: existing data unchanged, wrong feed and new no-media news blocked, true audio/link-only/other source preserved; public function ACL denied");
, ''), '') $;
CREATE TABLE podcasts(id uuid primary key,rss_url text,title text,publisher_feed_url text);
CREATE TABLE episodes(id uuid primary key,podcast_id uuid,guid text,audio_url text,youtube_url text,youtube_video_id text,spotify_url text,apple_url text,title text);
INSERT INTO podcasts VALUES('${id}','https://gondola.hu/gondola.rss','Gondola'),('${other}','https://example.test/feed','Other');
INSERT INTO episodes VALUES(gen_random_uuid(),'${id}','https://gondola.hu/hirek/322567',NULL,NULL,NULL,NULL,NULL,'Existing article'),(gen_random_uuid(),'${id}','Buzzsprout-17950137','https://www.buzzsprout.com/2542927/episodes/17950137.mp3',NULL,NULL,NULL,NULL,'Genuine');`);
const before=(await db.query("SELECT md5(string_agg(to_jsonb(p)::text,',' ORDER BY id)) h FROM podcasts p")).rows[0].h;
await db.exec(readFileSync(new URL("../supabase/migrations/20261228043000_gondola_news_source_fence.sql",import.meta.url),"utf8"));
assert.equal((await db.query("SELECT md5(string_agg(to_jsonb(p)::text,',' ORDER BY id)) h FROM podcasts p")).rows[0].h,before);
await assert.rejects(db.exec("INSERT INTO podcasts VALUES(gen_random_uuid(),'https://gondola.hu/gondola.rss','new duplicate')"),/reviewed_non_podcast_news_feed/);
await assert.rejects(db.exec(`UPDATE podcasts SET rss_url='http://gondola.hu/gondola.rss/' WHERE id='${other}'`),/reviewed_non_podcast_news_feed/);
await db.exec(`UPDATE podcasts SET rss_url=rss_url WHERE id='${id}'`);
await db.exec(`UPDATE episodes SET title='Existing article edit' WHERE guid='https://gondola.hu/hirek/322567'`);
await assert.rejects(db.exec(`INSERT INTO episodes VALUES(gen_random_uuid(),'${id}','https://gondola.hu/cikkek/123',NULL,NULL,NULL,NULL,NULL,'News')`),/reviewed_non_podcast_news_article/);
await db.exec(`INSERT INTO episodes VALUES(gen_random_uuid(),'${id}','https://gondola.hu/cikkek/123','https://media.example.test/a.mp3',NULL,NULL,NULL,NULL,'Actual audio'),(gen_random_uuid(),'${id}','Buzzsprout-18943079','https://www.buzzsprout.com/2542927/episodes/18943079.mp3',NULL,NULL,NULL,NULL,'Genuine'),(gen_random_uuid(),'${other}','https://example.test/link-only',NULL,NULL,NULL,NULL,NULL,'Legitimate link-only');`);
await db.exec(`UPDATE podcasts SET rss_url='https://rss.buzzsprout.com/2542927.rss' WHERE id='${id}'`);
await assert.rejects(db.exec(`UPDATE podcasts SET rss_url='https://gondola.hu/gondola.rss' WHERE id='${id}'`),/reviewed_non_podcast_news_feed/);
for (const role of ['anon','authenticated','readonly_codex','sandbox_exec']) {
  assert.equal((await db.query("SELECT has_function_privilege($1,'public.reject_gondola_news_feed_v1()','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
  assert.equal((await db.query("SELECT has_function_privilege($1,'public.reject_gondola_article_episode_v1()','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
}
assert.equal((await db.query("SELECT count(*)::int n FROM episodes")).rows[0].n,5);
await db.close();
console.log("PASS exact prospective guard: existing data unchanged, wrong feed and new no-media news blocked, true audio/link-only/other source preserved; public function ACL denied");
