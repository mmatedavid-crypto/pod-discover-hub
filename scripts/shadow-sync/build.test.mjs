import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { build, jobs } from './build.mjs';

const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
test('No accidental mode, job or backfill scope', () => {
  assert.throws(() => build('unknown'));
  assert.throws(() => build('roles', 'install'));
  assert.throws(() => build('content', 'backfill-apply'));
});
const minutes = new Set([14, 29, 44, 59]);
for (const [key,def] of Object.entries(jobs)) {
  test(key+' / reversible by default, trial and manual apply have identical logic', () => {
    const trial = build(key);
    assert.match(trial, /^BEGIN ISOLATION LEVEL REPEATABLE READ;/);
    assert.ok(trial.endsWith('ROLLBACK;'));
    assert.equal(build(key,'apply'),trial.replace(/ROLLBACK;$/,'COMMIT;'));
    const cmd=build(key,'command');
    assert.ok(cmd.endsWith('COMMIT;'));
    const manual=cmd.replace("'trigger','cron'","'trigger','manual'");
    const end=manual.indexOf('  \nEND;\n$shadow$;');
    assert.ok(end>0);
    assert.equal(manual.slice(0,end),trial.slice(0,trial.indexOf("  PERFORM set_config('podcheck.result'")));
    for (const word of ['pg_try_advisory_xact_lock','has_schema_privilege','has_any_column_privilege','relrowsecurity','shadow_catalog_v4','podcast_feed_blocklist','statement_timeout','lock_timeout']) assert.ok(cmd.includes(word));
    assert.ok(cmd.indexOf('Shadow access changed') < cmd.indexOf('INSERT INTO podiverzum_design.runs'));
    assert.doesNotMatch(cmd, /\b(?:CREATE|DROP|TRUNCATE|ALTER|DELETE\s+FROM|GRANT|REVOKE|EXECUTE|COPY)\s+(?!privilege)/i);
    for(const [,table] of cmd.replace(/DO UPDATE SET/gi,'').matchAll(/\b(?:INSERT\s+INTO|UPDATE)\s+([a-z0-9._]+)/ig)) {
      if (key==='state') { assert.match(table,/^podiverzum_design\.(profiles|user_state|events|runs)$/); continue; }
      assert.match(table,/^podiverzum_design\.(sources|source_versions|source_links|evidence|relations|decisions|texts|search_units|runs)$/);
    }
    assert.doesNotMatch(cmd,/\b(?:net\.|http_post\(|cron\.|service_role_key|api\.openai\.com)/i);
  });
  test(key+' / exact command guard on both registration and pause', () => {
    for(const mode of ['schedule','pause-trial','pause']) {
      const sql=build(key,mode);
      assert.equal(sql.split('$job$')[1],build(key,'command'));
      assert.ok(sql.includes('prior_job.command IS DISTINCT FROM wanted'));
      assert.ok(sql.includes("current_user AND database=current_database()"));
    }
    assert.match(build(key,'pause-trial'),/active:=false[\s\S]*ROLLBACK;$/);
    assert.ok(build(key,'schedule').includes('Respecting paused job'));
    for (const minute of def.minute.split(',').map(Number)) {
      assert.ok(minute>=0 && minute<60 && !minutes.has(minute));
      minutes.add(minute);
    }
  });
}
test('Transcripts stay private, exact source hashes required', () => {
  const t=read('transcripts.sql');
  assert.match(t,/rights_status,false,false,false/);
  assert.match(t,/sha256\(convert_to\(transcript,'UTF8'\)\)/);
  assert.match(t,/l\.char_end<=c\.chars/);
  assert.match(t,/l\.indexed_at,false/);
});
test('Role decision protection and append-only undated observations', () => {
  const r=read('roles.sql');
  assert.match(r,/NOT d.locked/);
  assert.match(r,/pr.shadow_outcome IS DISTINCT FROM 'accepted'/);
  assert.match(r,/old_d.outcome='pending' AND old_d.actor='unknown'/);
  assert.match(r,/x.ai_judged_at<=old_d.made_at/);
  assert.match(r,/'source_updated_at',NULL/);
});
test('Platform decisions cannot overwrite manual choices or promote rejected videos',()=>{
  const t=read('platforms.sql');
  assert.doesNotMatch(t,/\bupdate\s+podiverzum_design/i);
  assert.match(t,/y.status='confirmed' and e.youtube_pairing_status='paired'/);
  assert.match(t,/pl.status='rejected' then 'rejected'/);
  assert.match(t,/match_confidence>=0.8/);
});
test('Audits only read',()=>{
  for(const name of ['signal_labels_check','roles_check','role_conflicts_check','transcripts_check','editorial_check','routing_check','platforms_check','video_check','descriptions_check','state_check','pages_check','pagination_check','role_pending_check','role_confidence_check','show_order_check','health']) {
    assert.doesNotMatch(read(name+'.sql'),/\b(?:update|insert|delete|create|drop|truncate|alter|execute|grant|revoke)\b/i);
  }
});

test('The backfill is one-off and never part of a scheduled pass', () => {
  const b=build('links','backfill-trial');
  assert.match(b,/SET LOCAL timezone='UTC';[\s\S]*LIMIT 360[\s\S]*set_config\('podcheck.platform_ids'/);
  assert.match(b,/select k as id from unnest\(pl_keys\)/);
  assert.match(b,/shadow_links_v5_backfill/);
  assert.equal(b.replace(/ROLLBACK;$/,'COMMIT;'),build('links','backfill-apply'));
  assert.doesNotMatch(build('links','command'),/set_config\('podcheck.platform_ids'/);
});
test('Rotation covers all UUID prefixes exactly once per cycle',()=>{
  for (const [part,slots,digits,stride] of [['roles',512,3,8],['transcripts',256,2,1],['platforms',128,2,2],['editorial',1024,3,4]]) {
    const sql = read(part+'.sql');
    assert.match(sql,new RegExp('v_slot\\s*%\\s*'+slots));
    const prefixes=new Set();
    for(let i=0;i<slots;i++) {
      for(let j=0;j<stride;j++) prefixes.add((i*stride+j).toString(16).padStart(digits,'0'));
    }
    assert.equal(prefixes.size,16**digits);
    assert.ok(prefixes.has('0'.repeat(digits)) && prefixes.has('f'.repeat(digits)));
  }
});

test('The description copy has an origin, a hard limit and no public activation',()=>{
  const text=read('descriptions.sql');
  assert.match(text,/FROM diff WHERE ok ORDER BY stamp,id,k LIMIT 60/);
  assert.match(text,/'legacy_private',false,false,false/);
  assert.match(text,/ds_clean\+ds_cards<>ds_proofs/);
  assert.match(text,/nullif\(btrim\(f.body\),''\) IS NOT NULL OR t.id IS NOT NULL/);
  assert.doesNotMatch(text,/\bUPDATE\s+|\bDELETE\s+|\bON CONFLICT DO UPDATE/i);
  assert.match(read('descriptions_check.sql'),/public.get_episode_public_clean_description_v2/);
});
test('Source and evidence checks precede any mutation',()=>{
  const roles=read('roles.sql');
  const links=read('platforms.sql');
  assert.ok(roles.indexOf('IF payload ~* v_bad')>=0 &&
    roles.indexOf('IF payload ~* v_bad')<roles.indexOf('UPDATE podiverzum_design.decisions'));
  assert.match(links,/prior.item_id<>pl.item_id and prior.valid_to is null and prior.is_primary/);
  assert.match(links,/where pl_keys is null and m.updated_at/);
  assert.match(links,/where pl_keys is null and nullif\(btrim\(p.spotify_id/);
});

test('The original companion job commands remain byte-compatible',()=>{
  const deployed={
    content:'ca211dc759677c1f5cc15328114759bc',
    roles:'989ceaac47fb3553b82382110571491f',
    links:'4095a3bf9bf317e86ca2b281b74f23ee'
  };
  for (const [k,digest] of Object.entries(deployed)) {
    assert.equal(createHash('md5').update(build(k,'command')).digest('hex'),digest);
  }
});
test('State requires a complete source, a matching profile and the original parent',()=>{
  const sql=build('state','command');
  assert.match(sql,/SET LOCAL row_security=off/);
  assert.match(sql,/SET LOCAL statement_timeout='20s'/);
  assert.match(sql,/cur\.updated_at<excluded\.updated_at/);
  assert.match(sql,/cur\.auth_user=excluded\.auth_user/);
  assert.match(sql,/p\.user_id<>ALL\(st_unsaved\)/);
  assert.match(sql,/x\.owner_id=ANY\(st_owners\)/);
  assert.match(sql,/x\.user_id=ANY\(st_owners\)/);
  assert.equal(sql.match(/d\.show_id=ep\.podcast_id/g)?.length,2);
  assert.match(sql,/\(s\.profile_id,s\.item_id,s\.state_type\) IS DISTINCT FROM \(x\.owner_id,x\.item,x\.typ\)/);
  assert.match(sql,/ON CONFLICT\(profile_id,item_id,state_type\)/);
  assert.doesNotMatch(sql,/public\.user_roles|podiverzum_design\.memberships|auth\.users|x\.source(?! IS NOT NULL)/);
});
test('Removed marks and follows are reversible. Playback and events are preserved',()=>{
  const sql=read('state.sql');
  const disabled=sql.slice(sql.indexOf('UPDATE podiverzum_design.user_state'),sql.indexOf('GET DIAGNOSTICS st_hidden'));
  assert.match(disabled,/SET flag=false,note=NULL/);
  assert.doesNotMatch(disabled,/playback_progress/);
  assert.match(disabled,/NOT EXISTS\(SELECT FROM public\.user_episode_marks m WHERE m\.id=s\.id\)/);
  assert.match(disabled,/NOT EXISTS\(SELECT FROM public\.user_podcast_follows f WHERE f\.id=s\.id\)/);
  assert.match(sql,/cur\.flag IS FALSE AND cur\.note IS NULL/);
  assert.match(sql,/cur\.id=excluded\.id AND cur\.note IS NULL\s+AND excluded\.updated_at>cur\.updated_at/);
  for(const kind of ['play_start','play_30s','play_complete','like','dislike','skip','dismiss']) {
    assert.ok(sql.includes("'legacy:interaction:"+kind+"'"));
  }
  assert.match(sql,/LIMIT 500 ON CONFLICT\(id\) DO NOTHING/);
  assert.doesNotMatch(sql,/UPDATE podiverzum_design\.events/i);
});

test('Pending source snapshots stay isolated from the scheduler and from publication decisions',()=>{
  const trial=build('roles','snapshot-trial');
  assert.equal(build('roles','snapshot-apply'),trial.replace(/ROLLBACK;$/,'COMMIT;'));
  for (const k of ['content','state','links','signals']) assert.throws(()=>build(k,'snapshot-apply'));
  assert.ok(trial.includes('shadow_roles_v5_snapshot') && trial.endsWith('ROLLBACK;'));
  assert.equal(trial.match(/INSERT INTO [a-z._]+/gi).join('|'),
    'INSERT INTO podiverzum_design.evidence|INSERT INTO podiverzum_design.runs');
  assert.doesNotMatch(trial,/\b(?:UPDATE\s+|DELETE FROM|TRUNCATE\s+|ALTER\s+|EXECUTE\s+|CREATE\s+)/i);
  assert.match(trial,/d\.locked IS FALSE AND d\.actor='unknown'/);
  assert.match(trial,/x\.unchanged_decision AND NOT x\.has_observation/);
  assert.match(trial,/x\.base_source='ai_summary' AND x\.source='entity_backfill_v5'/);
  assert.match(trial,/NOT EXISTS \(SELECT FROM podiverzum_design\.approved_roles/);
  assert.match(trial,/'unverified',true/);
  assert.match(trial,/'source_updated_at',NULL/);
  assert.match(trial,/ORDER BY id LIMIT 20 ON CONFLICT\(id\) DO NOTHING/);
  assert.doesNotMatch(build('roles','command'),/pending_source|shadow_roles_v5_snapshot/);
  assert.ok(trial.includes(read('role_confidence_check.sql').split('-- Aggregate only')[0].trimEnd()));
});
test('The scheduled state command still matches the reviewed revision',()=>{
  assert.equal(createHash('md5').update(build('state','command')).digest('hex'),'90faf25c13d8d4cc09b7e192361d4445');
});

test('Signal snapshots only touch owned private overlays and their receipts',()=>{
  const cmd=build('signals','command');
  assert.match(cmd,/SET LOCAL row_security=off/);
  assert.match(cmd,/SET LOCAL statement_timeout='25s'/);
  assert.match(cmd,/'trigger','cron'/);
  assert.equal(cmd.match(/INSERT INTO [a-z._]+/gi).join('|'),
    'INSERT INTO podiverzum_design.evidence|INSERT INTO podiverzum_design.evidence|INSERT INTO podiverzum_design.runs');
  assert.equal(cmd.match(/\bUPDATE [a-z._]+/gi).join('|'),
    'UPDATE podiverzum_design.evidence|UPDATE podiverzum_design.evidence');
  assert.equal(cmd.match(/e\.data=b\.prior_data AND e\.captured_at=b\.prior_at AND e\.captured_at<b\.stamp/g)?.length,2);
  assert.equal(cmd.match(/o\.decision_id IS NULL AND o\.relation_id IS NULL/g)?.length,2);
  for(const kind of ['episode_signals:current','show_shadow_rank:current'])
    assert.ok(cmd.includes("e.evidence_kind='"+kind+"'"));
  assert.match(cmd,/stamp>greatest\(base_at,prior_at\)/);
  assert.match(cmd,/health IS NULL OR health IN/);
  assert.match(cmd,/CASE WHEN prior IS NULL THEN original_health ELSE prior_data/);
  assert.match(cmd,/LIMIT 60/);
  assert.match(cmd,/LIMIT 120/);
  assert.match(cmd,/payload::text !~\*/);
  assert.match(cmd,/octet_length\(payload::text\)<=65536/);
  assert.doesNotMatch(cmd,/transcript|entity_extraction_evidence|e\.description|approved_roles|latest slot|signal candidates/);
  assert.match(cmd,/e\.id=x\.id AND e\.show_id=x\.podcast_id/);
  assert.match(cmd,/SELECT \(v_slot\) % 128 AS n/);
  assert.match(cmd,/lpad\(to_hex\(n\*2\),2,'0'\)/);
  assert.match(cmd,/lpad\(to_hex\(n\*2\+1\),2,'0'\)/);
  assert.ok(read('health.sql').includes("'podiverzum-shadow-signals-v7','shadow_signals_v7',interval '15 min',9,interval '25 seconds'"));
  assert.equal(createHash('md5').update(cmd).digest('hex'),'1079cb5973ff62cde00581f4f6e84583');
});
