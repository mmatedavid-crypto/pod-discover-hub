import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sql = readFileSync(new URL('../../supabase/migrations/20261230182200_catalog_rss_delta.sql',import.meta.url),'utf8');
const health = readFileSync(new URL('./health.sql',import.meta.url),'utf8');
const command = sql.split('$catalog$')[1];

test('catalog upgrade preserves the single writer and bounded slot', () => {
  assert.match(sql,/current_user <> 'postgres'/);
  assert.match(sql,/target IS DISTINCT FROM 326/);
  assert.match(sql,/cron\.schedule\('podiverzum-shadow-catalog-v4','14,29,44,59 \* \* \* \*'/);
  assert.match(command,/^begin isolation level repeatable read;set local lock_timeout='2s';set local statement_timeout='90s';/);
  assert.match(health,/shadow_catalog_v4'.*14,interval '90 seconds'/);
  assert.match(command,/pg_try_advisory_xact_lock\(hashtextextended\('podiverzum_design.refresh_catalog_v4',0\)\)/);
  assert.match(command,/'trigger','cron','timings',v_times/);
  assert.match(command,/\$sync\$;commit;$/);
  assert.doesNotMatch(command,/\b(?:insert into|update|delete from)\s+public\.|\b(?:truncate|drop|grant|execute)\b/i);
  assert.equal((command.match(/has_schema_privilege\(/g) || []).length,3);
  assert.match(command,/case when v_review>0 then 'review' else 'completed' end/);
});

test('both GUID lookups keep byte equality and can use the existing composite index', () => {
  assert.match(command,/ee.guid=e.guid and ee.guid COLLATE "C"=e.guid COLLATE "C"/);
  assert.match(command,/other.guid=fresh.guid and other.guid collate "C"=fresh.guid collate "C"/);
  assert.match(command,/other.id<>fresh.id/);
});

test('suspension visits both levels once without changing protected links', () => {
  const block = command.slice(command.indexOf('with suspended as'), command.indexOf('-- New URLs'));
  assert.match(block,/p.id=any\(v_sh\)/);
  assert.match(block,/p.rss_status is distinct from 'active' or p.language_decision is distinct from 'accept_hungarian' or p.is_hungarian is not true/);
  assert.match(block,/select id from suspended\s+union all\s+select ep.id from podiverzum_design.episodes ep join suspended p on p.id=ep.show_id/);
  assert.match(block,/set is_primary=false\s+from affected a where l.item_id=a.id and l.channel='rss' and l.match_method='legacy_catalog' and l.is_primary and not l.manual_lock;/);
  assert.doesNotMatch(block,/valid_to|l.item_id in/i);
});
