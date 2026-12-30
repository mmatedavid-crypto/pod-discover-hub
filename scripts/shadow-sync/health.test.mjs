import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sql = readFileSync(new URL('./health.sql',import.meta.url),'utf8').trim();
const cases = {
  manual_after:'completed', tagged_inside:'completed', retry:'completed', stale:'stale',
  late:'late', multiple:'ambiguous_receipt', backfill:'missing_receipt', no_receipt:'missing_receipt',
  outside:'missing_receipt', manual_only:'missing_receipt', reversed:'missing_receipt',
  paused:'paused', absent:'missing_job', no_history:'no_dispatch', running:'in_progress',
  stalled:'overdue', slow:'timeout', failed:'dispatch_failed', review:'review',
  blocked:'blocked', limited:'review', bad_receipt:'receipt_error'
};

// --fixture prints a standalone query against synthetic rows. All real tables are replaced.
function fixture() {
  const subject = sql.slice(sql.indexOf('), history AS')+1,-1)
    .replaceAll('cron.job_run_details','sample_runs').replaceAll('cron.job','sample_jobs')
    .replaceAll('podiverzum_design.runs','sample_receipts').replaceAll('now()', "timestamptz '2000-01-01 12:03+00'");
  const samples = Object.entries(cases).map(([k,v],i)=>`(${i+1},'${k}','${v}')`).join(',\n');
  return `WITH examples(id,k,expected) AS (VALUES ${samples}),
sample_wanted AS (
  SELECT k name,k kind,interval '15 min' cadence,0 offset_min,interval '20 seconds' budget FROM examples
), sample_jobs AS (
  SELECT id jobid,k jobname,current_database() AS database,current_user AS username,
    k<>'paused' active,'' AS schedule,'' AS command FROM examples WHERE k<>'absent'
), periods AS (
  SELECT *,timestamptz '2000-01-01 12:00+00'+CASE k WHEN 'stale' THEN interval '-30 min'
    WHEN 'late' THEN interval '-15 min' WHEN 'running' THEN interval '175 seconds'
    ELSE interval '0' END AS dt FROM examples
), sample_runs AS (
  SELECT id jobid,id*2 runid,dt start_time,
    CASE WHEN k NOT IN ('running','stalled') THEN dt+interval '8 seconds' END end_time,
    CASE WHEN k IN ('slow','failed') THEN 'failed' WHEN k IN ('running','stalled') THEN 'running'
      ELSE 'succeeded' END AS status,
    CASE WHEN k='slow' THEN 'statement timeout' ELSE 'example failure' END return_message
  FROM periods WHERE k<>'no_history'
  UNION ALL SELECT id,id*2-1,dt,dt+interval '1 second','failed','' FROM periods WHERE k='retry'
), sample_receipts AS (
  SELECT CASE WHEN k='backfill' THEN k||'_backfill' ELSE k END run_type,dt+interval '1 second' started_at,
    dt+CASE k WHEN 'reversed' THEN interval '0' WHEN 'outside' THEN interval '8.01 seconds'
      ELSE interval '3 seconds' END finished_at,
    CASE k WHEN 'bad_receipt' THEN 'error' WHEN 'review' THEN 'review' ELSE 'completed' END state,
    jsonb_build_object('elapsed_ms',2000,'at_limit',k='limited','blocked',k='blocked',
      'editorial_last','hidden','private_note','hidden') AS summary
  FROM periods WHERE k NOT IN ('no_receipt','manual_only')
  UNION ALL SELECT k,dt+CASE WHEN k='manual_after' THEN interval '8.01 seconds' ELSE interval '5 seconds' END,
    dt+CASE WHEN k='manual_after' THEN interval '9 seconds' ELSE interval '6 seconds' END,
    'review',CASE WHEN k IN ('tagged_inside','manual_only') THEN '{"trigger":"manual"}'::jsonb ELSE '{}'::jsonb END
  FROM periods WHERE k IN ('manual_after','tagged_inside','manual_only','multiple')
), report AS (WITH wanted AS (SELECT * FROM sample_wanted)${subject})
SELECT count(*) checked,count(*) FILTER (WHERE failed) failures,
  array_agg(k ORDER BY k) FILTER (WHERE failed) failing_examples
FROM (SELECT k,health IS DISTINCT FROM expected OR (k='retry' AND attempts_in_slot IS DISTINCT FROM 2)
  OR coalesce(metrics ?| ARRAY['private_note','editorial_last'],false) AS failed
  FROM examples FULL JOIN report ON k=name) result;`;
}

if(process.argv.includes('--fixture')) console.log(fixture());
else {
  test('Synthetic SQL covers the actual health decision without live tables',()=>{
    const q=fixture();
    assert.doesNotMatch(q,/cron\.|podiverzum_design\.|\b(?:update|insert|delete|create|drop|truncate|alter|execute|grant|revoke)\b/i);
    assert.ok(q.includes('receipt_count>1') && q.includes('attempts_in_slot'));
    for (const health of new Set(Object.values(cases))) assert.ok(sql.includes("'"+health+"'"));
  });
  test('A later manual pass cannot replace a scheduled receipt',()=>{
    assert.match(sql,/r\.started_at>=j\.dispatch_start AND r\.finished_at<=j\.dispatch_end/);
    assert.match(sql,/r\.finished_at>=r\.started_at/);
    assert.match(sql,/r\.run_type=j\.kind/);
    assert.match(sql,/coalesce\(r\.summary->>'trigger','cron'\)='cron'/);
    assert.match(sql,/ORDER BY runid DESC LIMIT 3000/);
  });
}
