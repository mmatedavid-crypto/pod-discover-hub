import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { probe } from './probe.mjs';
const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
const sql = read('checked_prerender.sql');
const edge = read('../../supabase/functions/prerender/index.ts');

test('only the server can call the bounded entry point, with no grants on the private reader',()=>{
  assert.equal(sql.match(/GRANT EXECUTE/gi)?.length,1);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.get_checked_prerender_v1\(text,text,timestamptz\) TO service_role/);
  assert.match(sql,/REVOKE ALL ON FUNCTION podiverzum_design\.prerender_catalog_v1[^;]+FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec/);
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.get_checked_prerender_v1[^;]+FROM PUBLIC,anon,authenticated,readonly_codex,sandbox_exec/);
  assert.equal(sql.match(/SET search_path=pg_catalog,pg_temp SET lock_timeout='120ms'/g)?.length,2);
  assert.match(sql,/podiverzum_design\.prerender_catalog_v1[^;]*STABLE SECURITY INVOKER/);
  assert.match(sql,/a.key='catalog_prerender_checked_v1'/);
  assert.match(sql,/p_episode_slug IS NULL AND a.value='\{"shows":true,"episodes":false\}'/);
  assert.doesNotMatch(sql,/\b(insert|update|delete|truncate|alter|drop)\b/i);
});

test('reject unverified projections, ambiguous ordering and a changed visibility contract',()=>{
  for (const token of ["pg_get_expr(p.polqual,p.polrelid)","has_table_privilege('anon'","p.is_hungarian IS TRUE",
    "p.language_decision='accept_hungarian'","p.rss_status IS DISTINCT FROM 'inactive'",
    "podiverzum_design.recent_catalog_ready_v1() IS NOT TRUE","e.title=d.title","e.published_at=d.published_at",
    "e.duration_seconds IS NOT DISTINCT FROM d.duration_seconds","r.status_code=200","e.is_prefetch_placeholder IS FALSE",
    "WHERE m.alias_episode_id=e.id AND m.status='active'","count(*)=count(DISTINCT x.published_at)","LIMIT 51",
    "FULL JOIN candidate c USING(id,published_at)", "v_unique<>least(v_total,50)"]) assert.ok(sql.includes(token),token);
  assert.doesNotMatch(sql,/to_jsonb\([epd]\)|transcript|private_summary|raw_labels/i);
});

test('the verified result is optional and cannot change the anonymous fallback or bypass redirects',()=>{
  const helper=edge.slice(edge.indexOf('async function checkedCatalog('),edge.indexOf('async function buildPodcast('));
  assert.match(helper,/readCheckedCatalog\(async signal/);
  assert.match(helper,/SUPABASE_URL \+ "\/rest\/v1\/rpc\/get_checked_prerender_v1"/);
  assert.match(helper,/redirect: "error", signal/);
  assert.doesNotMatch(helper,/req\.headers|res\.text|createClient|console\.(error|warn)/);
  assert.equal(edge.match(/const verified = await checkedCatalog\(/g)?.length,2);
  assert.equal(edge.match(/if \(aliasRedirect\) return aliasRedirect;\s*(?:const nowIso = new Date\(\).toISOString\(\);\s*)?const verified = await checkedCatalog/g)?.length,2);
  assert.equal(edge.match(/verified \? \{ data: verified.pod, error: null \} : await supabase/g)?.length,2);
  assert.ok(edge.includes('verified ? { data: verified.episodes } : supabase'));
  assert.ok(edge.includes('verified ? { count: verified.total } : supabase'));
  assert.ok(edge.includes('verified ? { data: verified.episode, error: null } : await supabase'));
  assert.ok(edge.includes('.rpc("get_podcast_archive_years_v1"'));
  assert.doesNotMatch(edge,/get_podcast_archive_years_pilot_v1/);
});

test('show and detail rehearsal is an aggregate-only read and validates the offset',()=>{
  const p=probe('prerender',40);
  assert.match(p,/OFFSET 40 LIMIT 40/);
  assert.match(p,/c.show_drift=0 AND c.episode_drift=0/);
  assert.doesNotMatch(p,/\b(insert|update|delete|truncate|alter|drop|grant|commit)\b/i);
  assert.throws(()=>probe('prerender',-1));
  assert.throws(()=>probe('prerender','0; select 1'));
});
