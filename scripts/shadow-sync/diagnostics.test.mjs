import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL('./'+name+'_check.sql',import.meta.url),'utf8');
const roles = read('roles');
const order = read('show_order');

// Use the real aggregate expressions and a set of fixed examples, without live data.
function between(text,start,end) {
  const pos=text.indexOf(start), stop=text.indexOf(end,pos+start.length);
  assert.ok(pos>=0 && stop>pos);
  return text.slice(pos,stop);
}

function fixture() {
  const gap = between(order,'count(*) FILTER(WHERE copied_id IS NULL AND updated_at','count(*) FILTER(WHERE copied_id IS NULL) missing,');
  const snapshot = between(roles,'count(*) FILTER(WHERE audit.changed)','count(*) FILTER(WHERE d.outcome=');
  const recorded = between(roles,'snap.id IS NOT NULL AND obs.id IS NULL',' AS recorded');
  return `WITH receipt(snapshot_start) AS (VALUES (10),(NULL::int)),
  examples(copied_id,updated_at) AS (VALUES (NULL::int,11),(NULL,10),(NULL,9),(NULL,NULL),(1,11)),
  gaps AS (
    SELECT r.snapshot_start,counts.* FROM receipt r CROSS JOIN LATERAL (
      WITH receipt AS (SELECT r.snapshot_start)
      SELECT ${gap} count(*) FILTER(WHERE copied_id IS NULL) AS missing FROM examples
    ) counts
  ), cases(k,want) AS (VALUES ('match',true),('current_pair',false),('private_pair',false),
    ('later',false),('judged',false),('protected',false),('trusted',false),('score',false),
    ('changed',false),('dated',false),('missing',false),('unknown',false)),
  evidence AS (
    SELECT k,want,${recorded} AS recorded FROM cases
    CROSS JOIN LATERAL (SELECT 'guest' AS mention_type,'a' AS source,'b' AS evidence,0.9 AS confidence,
      timestamptz '2026-01-01 10:00+00' AS created_at,'c'::text AS source_evidence,NULL::text AS ai_evidence_phrases,
      'pending' AS relevance_status,
      CASE WHEN k='judged' THEN now() END AS ai_judged_at,NULL::text AS validation_source,0.8 AS role_confidence) m
    CROSS JOIN LATERAL (SELECT CASE WHEN k='later' THEN 1 END AS id) obs
    CROSS JOIN LATERAL (SELECT CASE WHEN k='current_pair' THEN 1 END AS person_id) src
    CROSS JOIN LATERAL (SELECT CASE WHEN k='private_pair' THEN 1 END AS id) pr
    CROSS JOIN LATERAL (SELECT 'pending' AS outcome,'unknown' AS actor,k='protected' AS locked) d
    CROSS JOIN LATERAL (SELECT CASE WHEN k<>'missing' THEN 1 END AS id,'guest' AS raw_label,'a' AS source_ref,
      CASE WHEN k='changed' THEN 'new' ELSE 'b' END AS excerpt,0.9 AS confidence,
      jsonb_build_object('unverified',k<>'trusted','source_updated_at',CASE WHEN k='dated' THEN now() END,
        'source_created_at',m.created_at AT TIME ZONE 'UTC','role_confidence',CASE WHEN k='score' THEN 0.1 ELSE 0.8 END,
        'snapshot',jsonb_build_object('source_evidence','c','ai_evidence_phrases',NULL))
        - (CASE WHEN k='unknown' THEN 'unverified' ELSE 'absent_key' END) AS data) snap
  ), stats AS (
    SELECT ${snapshot} count(*) FILTER(WHERE (recorded IS TRUE)<>want) AS mismatches
    FROM (SELECT *,true AS changed FROM evidence UNION ALL SELECT 'unchanged',false,false,false) audit
  )
  SELECT (SELECT count(*) FROM gaps WHERE missing<>4 OR missing_edited_after_start<>
      CASE WHEN snapshot_start IS NULL THEN 0 ELSE 1 END
      OR missing<>missing_edited_after_start+missing_older_or_unknown) AS bad_gaps,stats.* FROM stats;`;
}

if(process.argv.includes('--fixture')) console.log(fixture());
else {
  test('diagnostic splits handle unknown timestamps and unverified evidence separately',()=>{
    const sql = fixture();
    assert.doesNotMatch(sql,/public\.|podiverzum_design\.|cron\.|\b(?:update|insert|delete|create|drop|truncate|alter|execute|grant|revoke)\b/i);
    assert.match(sql,/audit.recorded IS NOT TRUE/);
    assert.match(sql,/missing_older_or_unknown/);
  });
  test('the original scheduled comparison and approval gate are retained',()=>{
    assert.match(order,/summary->>'trigger'='cron'/);
    assert.match(order,/count\(\*\) FILTER\(WHERE source_pos IS DISTINCT FROM copied_pos\) rank_drift/);
    assert.match(roles,/snap.relation_id=m.id AND snap.decision_id=d.id AND snap.data->>'base_evidence_id'=ev.id::text/);
    assert.match(roles,/pair.outcome IS DISTINCT FROM 'accepted'/);
    assert.doesNotMatch(between(roles,'count(*) FILTER(WHERE d.outcome=', 'FROM eligible m'),/snap\.|audit\./);
  });
}
