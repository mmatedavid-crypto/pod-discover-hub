import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { jobs } from './build.mjs';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const sql = read('./vector_catchup.sql');
const cmd = read('../../supabase/migrations/20261230182200_catalog_rss_delta.sql').split('$catalog$')[1];

test('the operator must verify the live schedule and a single capped dispatch', () => {
  const revision = createHash('md5').update(cmd).digest('hex');
  assert.ok(sql.includes("md5(command)='"+revision+"'"));
  assert.match(sql,/jobid=326 AND jobname='podiverzum-shadow-catalog-v4'/);
  assert.match(sql,/INTO STRICT dispatch FROM history/);
  assert.match(sql,/INTO STRICT parent FROM podiverzum_design.runs/);
  assert.match(sql,/dispatch.status IS DISTINCT FROM 'succeeded'/);
  assert.match(sql,/parent.started_at<dispatch.start_time OR parent.finished_at>dispatch.end_time/);
  assert.match(sql,/parent.summary->>'vectors' IS DISTINCT FROM '100'/);
  assert.match(sql,/parent.summary->>'review' IS DISTINCT FROM '0'/);
  assert.match(sql,/summary->>'trigger'='cron' AND started_at BETWEEN slot_start AND now\(\)/);
  assert.match(sql,/pg_try_advisory_xact_lock\(hashtextextended\('podiverzum_design.refresh_catalog_v4',0\)\)/);
  const minutes = [14,29,44,59,...Object.values(jobs).flatMap(j=>j.minute.split(',').map(Number))].sort((a,b)=>a-b);
  assert.ok(sql.includes('extract(minute FROM m) IN ('+minutes.join(',')+')'));
  assert.match(sql,/utc_now\+interval '40 seconds'/);
});

test('one bounded, isolated, inactive batch and a separate manual receipt only', () => {
  assert.match(sql,/BEGIN ISOLATION LEVEL REPEATABLE READ;/);
  assert.match(sql,/SET LOCAL statement_timeout='20s'/);
  assert.match(sql,/ROLLBACK;\s*$/);
  assert.doesNotMatch(sql,/\b(?:CREATE|DROP|ALTER|COMMIT|EXECUTE|GRANT|REVOKE)\b|DELETE FROM|cron\.schedule|http_post/i);
  assert.deepEqual(sql.match(/(?:UPDATE|INSERT INTO) [a-z._]+/g),
    ['UPDATE podiverzum_design.search_units','UPDATE podiverzum_design.embeddings','INSERT INTO podiverzum_design.runs']);
  assert.match(sql,/NOT u.active AND NOT b.usable/);
  assert.match(sql,/e.published_at<now\(\)-interval '94 days'/);
  assert.match(sql,/b.input_hash=u.input_hash AND b.input_hash<>v.content_hash/);
  assert.match(sql,/b.created_at<v.updated_at/);
  assert.match(sql,/public.podcast_feed_blocklist/);
  assert.match(sql,/podiverzum_design.exclusions/);
  assert.match(sql,/LIMIT 2000/);
  assert.match(sql,/ORDER BY v.updated_at,v.episode_id LIMIT 100/);
  assert.equal(sql.match(/affected<>cardinality\(ids\)/g)?.length,3);
  assert.match(sql,/x.embedding::text=\(v.embedding::public.halfvec\(768\)\)::text/);
  assert.match(sql,/VALUES\(receipt,'shadow_vector_catchup_v1','v1',parent.id/);
  assert.match(sql,/'trigger','manual'/);
});
