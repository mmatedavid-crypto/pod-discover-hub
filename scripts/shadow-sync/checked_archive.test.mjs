import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Offline source checks. Live parity still needs a same-snapshot comparison with the legacy helpers.
const sql = readFileSync(new URL('./checked_archive.sql', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const compact = s => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const digest = body => createHash('md5').update(body).digest('hex');
const definitions = [...sql.matchAll(
  /(create(?:\s+or\s+replace)?\s+function\s+([\w.]+)\s*\([^)]*\)[^;]*?\bas\s+)(\$\w*\$)([\s\S]*?)\3\s*(;?)/gi
)];
const helpers = ['archive_years_legacy_v1', 'archive_page_legacy_v1', 'archive_inventory_v1', 'archive_page_candidate_v1'];
const years = 'public.get_podcast_archive_years_v1';
const page = 'public.get_podcast_year_archive_page_v1';
const privateName = name => 'podiverzum_design.' + name;
const functions = new Map(definitions.map(([, header, name, , body]) =>
  [name.toLowerCase(), { header: compact(header), body }]));

test('check both previously deployed functions before changing either one', () => {
  const preflight = compact(sql.split(/create\s+(?:or\s+replace\s+)?function\s/i)[0]);
  assert.ok(preflight.includes("'" + years + "(uuid,integer)'::regprocedure,'4ec1944f572cd406b925744e6a52fa15'"));
  assert.ok(preflight.includes("'" + page + "(text,integer,integer,integer)'::regprocedure,'61fa15f73091b2f0ffce1cb335fabda5'"));
  assert.match(preflight, /md5\(pg_get_functiondef\(p.oid\)\)=expected.digest and p.proowner=current_user::regrole/);
  assert.match(preflight, /p.prosecdef and p.provolatile='s'\)<>2 then raise exception/);
  assert.match(preflight, /value \? 'checked_archive'\) then raise exception/);
});

test('only replace the two existing archive readers, without writing data or granting access', () => {
  const source = compact(sql);
  for (const [, , name, , , end] of definitions) assert.equal(end, ';', name + ' missing semicolon');
  assert.equal(definitions.length, helpers.length + 2);
  assert.deepEqual([...functions.keys()].sort(), [years, page, ...helpers.map(privateName)].sort());
  assert.doesNotMatch(source, /\b(?:grant|insert|update|delete|merge|truncate|drop|alter|copy|call|execute)\b|\bcreate\s+(?!function\b|or replace function\b)|cron\.|net\.http/);
  for (const [name, { header }] of functions) {
    assert.match(header, /\bstable\b/, name);
    assert.match(header, /\bset search_path\s*(?:=|to)\s*pg_catalog,\s*pg_temp\b/, name);
    if (name.startsWith('public.')) {
      assert.match(header, /^create or replace function public\./, name);
      assert.match(header, /\bsecurity definer\b/, name);
    } else {
      assert.match(header, /\bsecurity invoker\b/, name);
    }
  }
});

test('all four private helpers remain inaccessible to client and operator roles', () => {
  const revokes = [...compact(sql).matchAll(/revoke (?:all(?: privileges)?|execute) on function ([^;]+?) from ([^;]+);/g)];
  for (const helper of helpers) {
    const name = privateName(helper);
    const denied = revokes.filter(([, targets]) => targets.includes(name + '('))
      .flatMap(([, , roles]) => roles.split(/,\s*/));
    for (const role of ['public', 'anon', 'authenticated', 'service_role', 'readonly_codex', 'sandbox_exec']) {
      assert.ok(denied.includes(role), name + ' missing revocation for ' + role);
    }
  }
});

test('the fallback bodies are byte-identical to migration 0230 except for the private year call', () => {
  const list = functions.get(privateName('archive_years_legacy_v1')).body;
  const oldPage = functions.get(privateName('archive_page_legacy_v1')).body;
  assert.equal(digest(list), '17ce9bcaf66ad1644e0e10e84ea75341');
  assert.match(oldPage, /FROM podiverzum_design\.archive_years_legacy_v1\(v_pod\.id, 3\)/);
  assert.equal(digest(oldPage.replace('podiverzum_design.archive_years_legacy_v1', years)),
    'b4eb0b7d6f6076bef223e9d37dfa32c6');
});

test('the inventory requires a fresh, accepted show and an exact two-way ID and timestamp match', () => {
  const inventory = compact(functions.get(privateName('archive_inventory_v1')).body);
  assert.match(inventory, /recent_catalog_ready_v1\(\) is not true then return/);
  assert.match(inventory, /p.language_decision='accept_hungarian' and p.rss_status is distinct from 'inactive'/);
  assert.match(inventory, /s.language_state='accept_hungarian' and s.status is distinct from 'inactive'/);
  assert.match(inventory, /c.retired_at is null and c.visibility='private' and c.indexable is false/);
  assert.match(inventory, /r.route_type='canonical' and r.until_at is null and r.status_code=200/);
  for (const source of ['public.podcast_canonical_mappings', 'public.episode_ingest_exclusions',
    'public.episode_canonical_mappings', 'podiverzum_design.exclusions']) {
    assert.ok(inventory.includes('not exists (select from ' + source), source);
  }
  assert.match(inventory, /not exists \(select from public\.episodes ph where ph.podcast_id=p.id and ph.is_prefetch_placeholder=true\)/);
  assert.match(inventory, /m.alias_episode_id=e.id and m.status='active' and m.alias_podcast_id=m.canonical_podcast_id/);
  assert.match(inventory, /d.is_placeholder is not true/);
  for (const alias of ['e', 'd']) {
    assert.ok(inventory.includes(alias + ".published_at<=now() and " + alias +
      ".published_at>=timestamptz '2000-01-01 00:00+00' and " + alias + ".published_at<timestamptz '2101-01-01 00:00+00'"));
  }
  assert.match(inventory, /extract\(year from d.published_at at time zone 'utc'\)/);
  assert.match(inventory, /array_agg\(d.id order by d.published_at desc,d.id desc\)/);
  assert.match(inventory, /where not exists \(select from live l full join candidate x using\(id,published_at\) where l.id is null or x.id is null\)/);
});

test('only explicitly enabled default requests can take the checked path; errors and misses use the originals', () => {
  const list = functions.get(years);
  const detail = functions.get(page);
  assert.ok(list.header.includes(years + '(p_podcast_id uuid,p_min_episodes integer default 3)'));
  assert.ok(list.header.includes('returns table(year integer,episode_count bigint,latest_published_at timestamptz)'));
  assert.ok(detail.header.includes(page + '( p_podcast_slug text,p_year integer,p_page integer default 1,p_page_size integer default 100) returns jsonb'));
  for (const { body } of [list, detail]) {
    assert.match(compact(body), /exists \(select from public\.app_settings a where a\.key='archive_years_pilot' and a\.value/);
    assert.doesNotMatch(body, /\bget_podcast_\w+\(|\bget_podcast_archive_years_pilot_v1\b|\benabled":true/);
  }
  const y = compact(list.body);
  const p = compact(detail.body);
  const both = `'{"enabled":false,"checked_archive":"both"}'::jsonb`;
  assert.ok(y.includes(`a.value in ('{"enabled":false,"checked_archive":"years"}'::jsonb, ${both})) then`));
  assert.ok(p.includes('a.value=' + both + ') then'));
  assert.match(y, /if p_min_episodes=3 and exists/);
  assert.match(y, /return query select i.yr,i.n,i.latest from podiverzum_design\.archive_inventory_v1\(p_podcast_id\) i where i.n>=3 order by i.yr desc; if found then return; end if;/);
  assert.match(y, /exception when others then [^;]*; end; return query select y.year,y.episode_count,y.latest_published_at from podiverzum_design\.archive_years_legacy_v1\(p_podcast_id,p_min_episodes\) y order by y.year desc; end;$/);
  assert.match(p, /if p_page_size=100 and exists/);
  assert.match(p, /v_answer:=podiverzum_design\.archive_page_candidate_v1\(p_podcast_slug,p_year,p_page,p_page_size\); if v_answer is not null then return v_answer; end if;/);
  assert.match(p, /exception when others then [^;]*; end; return podiverzum_design\.archive_page_legacy_v1\(p_podcast_slug,p_year,p_page,p_page_size\); end;$/);
});

test('annual pages reject partial results, duplicate IDs, changed metadata and unavailable routes', () => {
  const p = compact(functions.get(privateName('archive_page_candidate_v1')).body);
  assert.match(p, /p_year not between 2000 and 2100 or p_page is null or p_page<1 or p_page_size is distinct from 100 then return null/);
  assert.match(p, /from podiverzum_design\.archive_inventory_v1\(v_pod.id\) where n>=3/);
  assert.match(p, /if not found or cardinality\(v_ids\) is distinct from v_total then return null/);
  assert.match(p, /if p_page>v_total_pages then return null; end if; v_offset:=\(p_page-1\)\*100/);
  assert.match(p, /unnest\(v_ids\[v_offset\+1:v_offset\+100\]\) with ordinality as k\(id,position_no\)/);
  assert.match(p, /e.id=d.id and e.podcast_id=v_pod.id and e.slug=d.slug and e.published_at=d.published_at and e.title is not distinct from d.title/);
  assert.match(p, /e.is_prefetch_placeholder is not true and e.published_at<=now\(\)/);
  assert.match(p, /r.item_id=d.id and r.route_type='canonical' and r.until_at is null and r.status_code=200 and r.path='\/podcast\/'\|\|v_pod.slug\|\|'\/'\|\|d.slug/);
  assert.match(p, /count\(distinct t.id\)::integer into v_episodes,v_unique/);
  assert.match(p, /if v_unique<>least\(100,v_total-v_offset\) or jsonb_array_length\(v_episodes\) is distinct from v_unique then return null/);
});

test('the checked page emits only the existing public card fields and preserves the original order', () => {
  const p = compact(functions.get(privateName('archive_page_candidate_v1')).body);
  const fields = part => part.split(',').map(col => col.trim());
  const show = p.match(/select ([^;]+?) into v_pod from public\.podcasts/)[1];
  const episodes = p.match(/from \( select (.+?) from unnest\(/)[1];
  assert.deepEqual(fields(show), fields('p.id,p.slug,p.title,p.display_title,p.description,p.summary,p.image_url,p.category,p.language'));
  assert.deepEqual(fields(episodes), fields('k.position_no,d.id,d.title,e.display_title,d.slug,d.published_at,' +
    'e.summary,e.description,e.ai_summary,ec.card_summary,e.audio_url,e.audio_health_status,' +
    'e.audio_manual_override,e.image_url,e.episode_url,e.spotify_url,e.apple_url,e.youtube_url'));
  assert.match(p, /jsonb_agg\(to_jsonb\(t\)-'position_no' order by t.position_no\)/);
  assert.match(p, /'episodes',v_episodes,'years',v_years,'available_years',v_years\); end;$/);
});
