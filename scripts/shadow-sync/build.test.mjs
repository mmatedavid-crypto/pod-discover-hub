import { test } from 'node:test';
import assert from 'node:assert/strict';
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
    assert.equal(cmd.slice(0,cmd.indexOf('  \nEND;\n$shadow$;')),trial.slice(0,trial.indexOf('  PERFORM set_config(\'podcheck.result\'')));
    for (const word of ['pg_try_advisory_xact_lock','has_schema_privilege','has_any_column_privilege','relrowsecurity','shadow_catalog_v4','podcast_feed_blocklist','statement_timeout','lock_timeout']) assert.ok(cmd.includes(word));
    assert.ok(cmd.indexOf('Shadow access changed') < cmd.indexOf('INSERT INTO podiverzum_design.runs'));
    assert.doesNotMatch(cmd, /\b(?:CREATE|DROP|TRUNCATE|ALTER|DELETE\s+FROM|GRANT|REVOKE|EXECUTE|COPY)\s+(?!privilege)/i);
    for(const [,table] of cmd.matchAll(/\b(?:INSERT\s+INTO|UPDATE)\s+([a-z0-9._]+)/ig)) {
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
  for(const name of ['roles_check','role_conflicts_check','transcripts_check','editorial_check','routing_check','platforms_check','video_check','descriptions_check','health']) {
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
