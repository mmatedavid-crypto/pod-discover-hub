import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './probe.mjs';

test('Each audit uses a fresh read-only transaction and a bounded wait', () => {
  for (const [name,...args] of [['archive',0],['shows',4],['episodes',1],['ann'],['quotes'],['phrases'],['recent',7,0]]) {
    const sql = probe(name,...args);
    assert.ok(sql.startsWith("BEGIN READ ONLY;\nSET LOCAL statement_timeout='12s';"));
    assert.ok(sql.endsWith('ROLLBACK;'));
    assert.doesNotMatch(sql,/\b(?:insert|update|delete|merge|truncate|alter|execute|revoke|grant|drop|create|commit|set_config|http_post)\b/i);
    assert.doesNotMatch(sql,/cron\.schedule|auth\.users|user_id\b|search_logs/i);
  }
});

test('Only supported bounded cases may be rendered', () => {
  for (const args of [['constructor'],['unknown'],['shows'],['ann',0],['quotes','all'],
    ['archive','1; SELECT 1'],['recent',15,0],['recent',7,-1],['recent',7,0,2],
    ['episodes',8],['episodes','1.5'],['episodes',0],['shows',' 1']])
    assert.throws(() => probe(...args));
  assert.match(probe('archive',80),/OFFSET 80 LIMIT 40/);
  assert.match(probe('episodes',7),/SELECT 7 AS ordinal/);
  assert.match(probe('shows',8),/OFFSET 8 LIMIT 4/);
  assert.match(probe('recent',90,3),/interval '90 days'[\s\S]+OFFSET 3 LIMIT 1/);
  assert.match(probe('recent',14,6),/interval '14 days'[\s\S]+OFFSET 6 LIMIT 6/);
});

test('Guarded reads retain original order and test missing and changed copies', () => {
  assert.match(probe('phrases'),/CASE WHEN b\.usable THEN c\.fields ELSE h\.fields END/);
  assert.match(probe('phrases'),/'guarded',k\.apos,true/);
  const a = probe('archive',0);
  for (const k of ['disabled','stale','absent','partial','changed']) assert.ok(a.includes("'" + k + "'"));
  assert.match(a,/allowed AND fresh AND private_years=original/);
  assert.match(a,/CASE WHEN ok THEN private_years ELSE original END/);
  assert.match(probe('episodes',1),/overlay\.source_ref='public\.episodes\.raw_labels:v7'/);
  assert.match(probe('shows',0),/show_shadow_rank:current/);
});
