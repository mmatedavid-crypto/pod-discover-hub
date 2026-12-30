import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './probe.mjs';

// Print a PostgreSQL truth table for the actual decision expressions without touching live data.
function pilotFixture() {
  const pilot = probe('pilot',0);
  const start = pilot.indexOf('CASE WHEN fresh IS TRUE');
  const end = pilot.indexOf('FROM summary CROSS JOIN signatures;', start);
  assert.ok(start > 0 && end > start);
  const decisions = pilot.slice(start,end);
  return `BEGIN READ ONLY;
SET LOCAL statement_timeout='2s';
WITH examples(label,fresh,fixtures,live,proposed,differences,wrong_window,want_drift,want_pass,want_stop) AS (
  VALUES ('match',true,1,60,60,0,0,0,true,false),
    ('changed',true,1,60,60,1,0,1,false,false),
    ('short',true,1,60,59,1,0,1,false,false),
    ('no_fixture',false,0,0,0,0,0,NULL,false,false),
    ('empty_live',false,1,0,0,0,0,NULL,false,false),
    ('empty_pilot',true,1,60,0,60,0,NULL,false,false),
    ('stale_closed',false,1,60,0,60,0,NULL,false,true),
    ('stale_open',false,1,60,60,0,0,NULL,false,false),
    ('unknown',NULL,1,60,0,60,0,NULL,false,false),
    ('wrong_window',false,1,60,0,60,1,NULL,false,false),
    ('wrong_window_fresh',true,1,60,60,0,1,0,false,false)
), checks AS (
  SELECT examples.*, ${decisions}FROM examples
)
SELECT count(*) checked,count(*) FILTER (WHERE drift IS DISTINCT FROM want_drift
  OR eligible IS DISTINCT FROM want_pass OR stale_stopped IS DISTINCT FROM want_stop) failures
FROM checks;
ROLLBACK;`;
}

if (process.argv[2] === '--pilot-fixture') {
  console.log(pilotFixture());
  process.exit(0);
}

// The final literal of a privilege predicate names permissions, not statements.
// Keep its arguments and any actual statements visible to the mutation check.
function withoutPrivilegeNames(sql) {
  return sql.replace(/(\bhas_(?:table|column|any_column|function|schema)_privilege\s*\([^;]*?,\s*)'[a-z_, ]+'(\s*\))/gi, "$1''$2");
}

test('Each audit uses a fresh read-only transaction and a bounded wait', () => {
  for (const [name,...args] of [['archive',0],['shows',4],['episodes',1],['ann'],['quotes'],['phrases'],['recent',7,0],
    ['private',1],['baseline',1],['coverage'],['pilot',0],['rollout'],['slice',0],
    ['expanded',0],['yearpilot',0],['replay',8],['reviews'],['snapshots']]) {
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
  assert.match(a,/podiverzum_design\.recent_catalog_ready_v1\(\)/);
  assert.doesNotMatch(a,/ORDER BY started_at DESC LIMIT 1/);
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
  assert.match(pilot,/fresh IS FALSE AND fixtures=1 AND live=60 AND proposed=0 AND wrong_window=0 AS stale_stopped/);
  assert.match(probe('slice',17),/SELECT 17 AS page/);
  assert.match(probe('rollout'),/baseline_supported/);
  for (const invalid of [['slice',18],['slice'],['slice',-1],['rollout',1],['pilot'],['pilot','0; SELECT 1']])
    assert.throws(() => probe(...invalid));
});

test('Missing or unusable seeds cannot certify a stale guard or displace the next seed', () => {
  const pilot = probe('pilot',10000);
  assert.match(pilot,/OFFSET 10000 LIMIT 1[\s\S]+baseline_supported AND pilot_supported AND length\(q\)<=1200/);
  assert.match(pilot,/public\.vector_dims\(vec\)=768 THEN public\.l2_norm\(vec::public\.halfvec\(768\)\)>0/);
  assert.match(pilot,/CASE WHEN fresh IS TRUE AND fixtures=1 AND live>0 AND proposed>0 THEN differences END AS drift/);
  assert.match(pilot,/fresh IS TRUE AND fixtures=1 AND live=60 AND proposed=60 AND differences=0 AND wrong_window=0 AS eligible/);
  const controls = pilotFixture();
  assert.doesNotMatch(controls,/public\.|podiverzum_design\.|cron\./);
  assert.match(controls,/stale_closed[\s\S]+stale_open/);
  assert.ok(controls.endsWith('ROLLBACK;'));
});

test('Pool comparison is bidirectional and all pilot probes pin both RPCs', () => {
  const rollout = probe('rollout');
  for (const sql of [probe('pilot',0),probe('replay',0),rollout]) {
    assert.match(sql,/search_episodes_recent_v1\(text,vector,timestamptz,integer,text,numeric\)'::regprocedure\)\)\s*='f589be552d7f917c82468ec15ebef239' baseline_supported/);
    assert.match(sql,/search_episodes_recent_pilot_v1\(text,vector,timestamptz\)'::regprocedure\)\)\s*='b9dd91810ad9a6673c64157fab882855' pilot_supported/);
  }
  assert.match(rollout,/public_pool a FULL JOIN private_pool b USING\(id\)/);
  assert.match(rollout,/WHERE b\.id IS NULL\) public_only/);
  assert.match(rollout,/WHERE a\.id IS NULL\) private_only/);
  assert.match(rollout,/public_eligible>0 AND public_only=0 AND private_only=0 AND pool_metadata_drift=0 AS pools_match/);
  assert.match(rollout,/t\.tgrelid=x\.rel AND t\.tgname=x\.name/);
});

test('A cached replay needs a fresh result with all positions matched for every seed', () => {
  for (const args of [[],[-1],[10001],['01'],['1; SELECT 1'],[0,8]])
    assert.throws(() => probe('replay',...args));
  const replay = probe('replay',16);
  assert.match(replay,/ORDER BY p\.slot,p\.q_norm OFFSET 16 LIMIT 8[\s\S]+baseline_supported AND pilot_supported AND length\(q\)<=1200/);
  assert.match(replay,/md5\(string_agg\(slot,'' ORDER BY slot\)\) FROM pool\) cohort/);
  assert.match(replay,/FULL JOIN pilot b USING\(i,ordinality\)/);
  assert.match(replay,/fixtures f LEFT JOIN pairs a USING \(i\) GROUP BY f\.i/);
  assert.match(replay,/fresh IS TRUE AND baseline_supported AND pilot_supported AND fixtures=selected_rows AND fixtures>0\s+AND full_pairs=fixtures AND differences=0 AS passed/);
  assert.match(replay,/FILTER\(WHERE live=60 AND proposed=60\) full_pairs/);
  assert.doesNotMatch(replay.slice(replay.indexOf('SELECT now() checked_at')),/\b(?:q_norm|vec|embedding|episode_id)\b/);
});

test('Role diagnostics bound the scanned slice and return only aggregate causes', () => {
  for (const name of ['reviews','snapshots']) {
    assert.throws(() => probe(name,0));
    const sql = probe(name);
    assert.match(sql,/coalesce\((?:r\.)?summary->>'trigger','cron'\)='cron'/);
    assert.match(sql,/LIMIT 5001[\s\S]+>5000 AS truncated/);
    const output = sql.slice(sql.lastIndexOf('\nSELECT '));
    assert.match(output,/jsonb_agg\(jsonb_build_object\([\s\S]+AS by_cause;/);
    assert.doesNotMatch(output,/\b(?:id|did|evidence|payload|excerpt|source_ref|actor|person_id|episode_id|decision_id)\b/);
  }
  const reviews = probe('reviews');
  assert.match(reviews,/LIMIT 3000[\s\S]+h\.status='succeeded'[\s\S]+LIMIT 2[\s\S]+count\(\*\) FROM receipts\)=1 AND slot BETWEEN 0 AND 511/);
  assert.match(reviews,/receipt_reviews[\s\S]+estimated_reviews[\s\S]+distinct_mentions/);
  const snapshots = probe('snapshots');
  assert.match(snapshots,/recent WHERE slot BETWEEN 0 AND 511\)=1 AS has_slot/);
  for (const label of ['existing_public_pair','existing_shadow_pair','already_approved','sensitive_source','snapshot_key_in_use'])
    assert.ok(snapshots.includes("'" + label + "'"));
  assert.match(snapshots,/cardinality\(blockers\)=0\) AS eligible_now/);
});

test('Expanded recent searches require lexical and semantic coverage', () => {
  const sql = probe('expanded',17);
  assert.match(sql,/OFFSET 17 LIMIT 1/);
  assert.equal(sql.match(/md5\(pg_get_functiondef/g)?.length,2);
  assert.match(sql,/fresh IS TRUE AND baseline_supported AND pilot_supported AND length\(q\)<=1200/);
  assert.match(sql,/public.vector_dims\(vec\)=768 THEN public.l2_norm/);
  assert.doesNotMatch(sql.slice(sql.indexOf('), counts AS')),/\b(q|vec|q_norm|episode_id|embedding)\b/);
  const shapes = [...sql.matchAll(/\('([a-z]+)','([^']*)'\)/g)];
  assert.deepEqual(shapes.map(([,name,q])=>[name,q ? q.split(' OR ').length : 0]),
    [['empty',0],['single',1],['phrase',1],['four',4],['twelve',12]]);
  for (const [,,q] of shapes) for (const term of q.split(' OR '))
    if (term.includes(' ')) assert.match(term,/^"[^"]+"$/);
  assert.equal(sql.match(/WITH ORDINALITY/g)?.length,2);
  assert.match(sql,/FULL JOIN pilot b USING\(k,ordinality\)/);
  assert.match(sql,/WHERE moved OR score_drift OR rank_drift/);
  assert.match(sql,/cases=5 AND full_pairs=5\s+AND lanes_exercised IS TRUE AND differences=0 AS passed/);
});

test('The archive RPC check calls both full lists and distinguishes absence from equality', () => {
  const sql = probe('yearpilot',40);
  assert.match(sql,/OFFSET 40 LIMIT 40/);
  assert.equal(sql.match(/md5\(pg_get_functiondef/g)?.length,2);
  assert.equal(sql.match(/WITH ORDINALITY/g)?.length,2);
  assert.match(sql,/get_podcast_archive_years_v1\(p.id,3\)/);
  assert.match(sql,/get_podcast_archive_years_pilot_v1\(p.id\)/);
  assert.match(sql,/candidate IS NOT NULL AND original=candidate/);
  assert.match(sql,/excluded OR NOT\(enabled AND fresh\)/);
  assert.match(sql,/candidate IS NOT NULL AND original IS DISTINCT FROM candidate/);
  for (const id of ['expanded','yearpilot']) {
    assert.throws(() => probe(id,-1));
    assert.throws(() => probe(id,10001));
    assert.throws(() => probe(id,2,2));
    assert.throws(() => probe(id,'0; SELECT 1'));
  }
});

test('archive paging fingerprints the actual order and breaks down every absent candidate', () => {
  const sql = probe('yearpilot',1600);
  assert.match(sql,/ORDER BY p.priority DESC,p.excluded DESC,p.id OFFSET 1600 LIMIT 40/);
  assert.match(sql,/string_agg\(id::text\|\|':'\|\|excluded::text,',' ORDER BY priority DESC,excluded DESC,id\)/);
  assert.match(sql,/candidate IS NULL AND original IS NOT NULL AND excluded\) excluded_lists/);
  assert.match(sql,/candidate IS NULL AND original IS NOT NULL AND NOT excluded\) missing_lists/);
  assert.match(sql,/candidate IS NULL AND original IS NULL\) both_empty/);
});

test('one-day hybrid parity is independent of exercising the default top 60', () => {
  const sql = probe('baseline',1);
  assert.match(sql,/\(1,'hybrid_day','podcast OR magyar OR ev',true,1,NULL,'hu',NULL\)/);
  assert.match(sql,/\(1,'hybrid','podcast OR magyar OR ev',true,7,NULL,'hu',NULL\)/);
  assert.match(sql,/fixture_ready AND actual_n=reference_n AND position_drift\+score_drift\+rank_drift=0/);
  assert.match(sql,/WHEN 'hybrid_day' THEN lexical_n>0 AND semantic_n>0 AND reference_n BETWEEN 1 AND 60/);
  assert.match(sql,/WHEN 'hybrid' THEN lexical_n>0 AND semantic_n>0 AND reference_n=60/);
});

test('checked replay needs two full sets, exact ordered scores, service access and a fresh receipt', () => {
  const sql = probe('checked',12);
  assert.match(sql,/OFFSET 12 LIMIT 6/);
  assert.match(sql,/FULL JOIN checked b USING\(i,ordinality\)/);
  assert.match(sql,/b.result_count IS DISTINCT FROM 60 OR/);
  assert.match(sql,/fresh IS TRUE AND baseline_supported AND checked_supported/);
  assert.match(sql,/full_pairs=fixtures AND differences=0/);
  assert.match(sql,/NOT has_function_privilege\('anon',oid,'EXECUTE'\)/);
  assert.match(sql,/NOT has_function_privilege\('authenticated',oid,'EXECUTE'\)/);
  assert.doesNotMatch(withoutPrivilegeNames(sql),/\b(?:insert|update|delete|merge|truncate|alter|execute|revoke|grant|drop|create|commit|set_config|http_post)\b/i);
  assert.throws(()=>probe('checked','0; SELECT 1'));
  assert.throws(()=>probe('checked',-1));
  assert.throws(()=>probe('checked',0,1));
});

test('checked inputs aggregate uses the production eligibility and both fallback branches', () => {
  const sql = probe('inputs');
  assert.match(sql,/FROM authorized a/);
  assert.match(sql,/v.published_at=a.published_at AND v.show_id=a.show_id/);
  assert.match(sql,/CASE WHEN checks.same_inputs THEN v.lexemes ELSE live.lexemes END/);
  assert.match(sql,/CASE WHEN checks.same_inputs THEN v.embedding ELSE live.embedding END/);
  assert.match(sql,/eligible=unique_ids AND verified>0 AND unsafe_inputs=0/);
  assert.doesNotMatch(sql,/p_since|q_embedding|search_query_cache|\/\* .* selection \*\//);
  assert.doesNotMatch(withoutPrivilegeNames(sql),/\b(?:insert|update|delete|merge|truncate|alter|execute|revoke|grant|drop|create|commit|set_config|http_post)\b/i);
  assert.throws(()=>probe('inputs',1));
});

test('checked archive probes compare to private legacy functions, including after rollout', () => {
  for (const [mode, base] of [['inventory','years'], ['annual','page']]) {
    const sql = probe(mode,80);
    assert.ok(sql.includes('podiverzum_design.archive_' + base + '_legacy_v1('));
    assert.match(sql,/OFFSET 80 LIMIT 40/);
    assert.match(sql,/recent_catalog_ready_v1\(\) fresh/);
    assert.doesNotMatch(sql,/\b(insert|update|delete|merge|truncate|alter|execute|revoke|grant|drop|create|commit|set_config|http_post)\b/i);
    assert.throws(()=>probe(mode,-1));
    assert.throws(()=>probe(mode,'1;SELECT 1'));
    assert.throws(()=>probe(mode,0,1));
  }
  assert.match(probe('annual',0),/original<>candidate/);
  assert.match(probe('inventory',0),/actual IS DISTINCT FROM original/);
});
