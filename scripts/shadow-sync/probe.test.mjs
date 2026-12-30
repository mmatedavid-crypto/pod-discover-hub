import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './probe.mjs';

// The final literal of a privilege predicate names permissions, not statements.
// Keep its arguments and any actual statements visible to the mutation check.
function withoutPrivilegeNames(sql) {
  return sql.replace(/(\bhas_(?:table|column|any_column|function|schema)_privilege\s*\([^;]*?,\s*)'[a-z_, ]+'(\s*\))/gi, "$1''$2");
}

test('Each audit uses a fresh read-only transaction and a bounded wait', () => {
  for (const [name,...args] of [['archive',0],['shows',4],['episodes',1],['ann'],['quotes'],['phrases'],['recent',7,0],
    ['private',1],['baseline',1],['coverage'],['pilot',0],['rollout'],['slice',0]]) {
    const sql = probe(name,...args);
    assert.ok(sql.startsWith("BEGIN READ ONLY;\nSET LOCAL statement_timeout='12s';"));
    assert.ok(sql.endsWith('ROLLBACK;'));
    assert.doesNotMatch(['coverage','rollout'].includes(name) ? withoutPrivilegeNames(sql) : sql,/\b(?:insert|update|delete|merge|truncate|alter|execute|revoke|grant|drop|create|commit|set_config|http_post)\b/i);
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

test('Private vector and public reference batches are explicit and bounded', () => {
  for (const [name, rpc] of [['private','podiverzum_design.search_episode_vectors_v1('],
    ['baseline','public.search_episodes_recent_v1(']]) {
    for (const batch of [1,2,3]) {
      const sql = probe(name,String(batch));
      assert.ok(sql.includes('SELECT ' + batch + ' AS batch'));
      assert.ok(sql.includes(rpc));
    }
    for (const args of [[],[0],[4],[-1],['1.5'],['01'],[' 1'],['1; SELECT 1'],[1,2]])
      assert.throws(() => probe(name,...args));
  }
  assert.throws(() => probe('coverage',1));
});

test('Only the privilege argument is omitted from the check', () => {
  const predicate = "SELECT has_table_privilege(r, c.oid, 'SELECT,INSERT,UPDATE,DELETE')";
  assert.equal(withoutPrivilegeNames(predicate), "SELECT has_table_privilege(r, c.oid, '')");
  assert.ok(withoutPrivilegeNames(predicate + ", 'UPDATE' AS marker").endsWith(", 'UPDATE' AS marker"));
});

test('The recent replay checks source identity and keeps activation guards', () => {
  const recent = probe('recent',90,0);
  assert.match(recent,/md5\(pg_get_functiondef[\s\S]+='[a-f0-9]{32}' supported/);
  assert.match(recent,/episode_vectors_v1 b ON b\.unit_id=vu\.id AND b\.input_hash=vu\.input_hash/);
  assert.match(recent,/b\.episode_id=e\.id AND b\.embedding_id=md5/);
  assert.match(recent,/activated_vectors FROM policy\)>0 OR EXISTS \(SELECT FROM catalog WHERE enabled\)/);
  const coverage = probe('coverage');
  for (const field of ['missing_private','source_drift','missing_vector','missing_lexical',
    'wrong_date','unexpected_private','activated_vectors','isolated','missing_triggers'])
    assert.ok(coverage.includes(field));
});

test('The pilot uses the live pair and bounded coverage reports', () => {
  const pilot = probe('pilot',7);
  assert.match(pilot,/OFFSET 7 LIMIT 1/);
  assert.match(pilot,/search_episodes_recent_v1\(f\.q,f\.vec,f\.since,60,'hu',0\.45\)/);
  assert.match(pilot,/search_episodes_recent_pilot_v1\(f\.q,f\.vec,f\.since\)/);
  assert.match(pilot,/FULL JOIN pilot b USING\(ordinality\)/);
  assert.match(pilot,/NOT fresh AND proposed=0 AS stale_stopped/);
  assert.match(probe('slice',17),/SELECT 17 AS page/);
  assert.match(probe('rollout'),/baseline_supported/);
  for (const invalid of [['slice',18],['slice'],['slice',-1],['rollout',1],['pilot'],['pilot','0; SELECT 1']])
    assert.throws(() => probe(...invalid));
});
