import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const sql=read('checked_sitemap.sql');
const candidate=sql.split('$verified$')[1],service=sql.split('$items$')[1],payload=sql.split('$json$')[1];

test('preserve both service signatures and defaults and keep the new helper private',()=>{
  assert.equal(sql.match(/CREATE OR REPLACE FUNCTION public\.list_sitemap_podcast_annual_archives(?:_json)?_v1\(p_min_episodes integer DEFAULT 3, p_page_size integer DEFAULT 100\)/g)?.length,2);
  assert.match(sql,/md5\(pg_get_functiondef\(p.oid\)\)=expected.digest/);
  assert.equal(sql.match(/SET search_path=pg_catalog,pg_temp/g)?.length,3);
  assert.match(sql,/REVOKE ALL ON FUNCTION podiverzum_design\.archive_sitemap_items_v1[^;]*FROM PUBLIC,anon,authenticated,service_role,readonly_codex,sandbox_exec/);
  assert.doesNotMatch(sql,/\b(insert|update|delete|grant|drop|truncate|alter)\b/i);
});

test('same published membership and same-show alias exclusion on either path',()=>{
  const membership=part=>part.slice(part.indexOf('FROM public.podcasts p'),part.indexOf('    )\n',part.indexOf('OR COALESCE(e.youtube_video_id'))).trim();
  assert.equal(membership(candidate),membership(service));
  for (const part of [candidate,service]) {
    assert.match(part,/am.alias_episode_id=e.id AND am.status='active'\s+AND am.alias_podcast_id=am.canonical_podcast_id/);
    assert.ok(part.includes('public.episode_ingest_exclusions'));
    assert.ok(part.includes('e.is_prefetch_placeholder IS NOT TRUE'));
    assert.ok(part.includes('e.published_at <= now()'));
    assert.ok(part.includes('EXTRACT(YEAR FROM e.published_at AT TIME ZONE \'UTC\') BETWEEN 2000 AND 2100'));
  }
  assert.ok(candidate.includes('LEFT JOIN podiverzum_design.episodes d ON d.id=s.id'));
  assert.ok(candidate.includes('d.show_id=s.show_id AND d.published_at=s.published_at AND d.is_placeholder IS NOT TRUE'));
  assert.ok(candidate.includes('coalesce(d.published_at,s.published_at)'));
  assert.ok(candidate.includes('d.source_changed_at IS NOT DISTINCT FROM s.updated_at'));
});

test('use checked dates only for eligible fresh annual calls and build unpaged JSON on the server',()=>{
  assert.match(service,/p_min_episodes=3 AND p_page_size=100/);
  assert.match(service,/archive_sitemap_checked_v1/);
  assert.match(service,/recent_catalog_ready_v1\(\) IS TRUE/);
  assert.match(service,/IF FOUND THEN RETURN; END IF;/);
  assert.match(payload,/FROM public.list_sitemap_podcast_annual_archives_v1\(p_min_episodes,p_page_size\) r/);
  assert.match(payload,/ORDER BY a.podcast_slug ASC, a.year DESC/);
  assert.doesNotMatch(payload,/\blimit\b|\boffset\b|rank_label/i);
  const check=read('sitemap_annual_check.sql');
  assert.match(check,/json_drift=0 AND table_drift=0/);
  assert.doesNotMatch(check,/\b(insert|update|delete|grant|drop|truncate|alter|commit)\b/i);
});
