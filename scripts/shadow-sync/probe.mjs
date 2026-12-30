import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Emit exactly one bounded aggregate. All arguments are validated before interpolation.
function substitute(sql, needle, value) {
  if (sql.split(needle).length !== 2) throw new Error('Review the probe template');
  return sql.replace(needle, value);
}

function integer(input, min, max) {
  if (!/^(0|[1-9][0-9]*)$/.test(String(input)) || Number(input) < min || Number(input) > max)
    throw new Error('Invalid probe argument');
  return Number(input);
}

export function probe(name, ...args) {
  const cases = {
    archive: ['archive_years', 40], shows: ['show_recommendations', 4],
    episodes: ['related_episodes'], ann: ['ann'], quotes: ['search'],
    phrases: ['phrase_filter'], recent: ['recent_search'],
    pilot: ['recent_pilot', 1], rollout: ['recent_pilot_coverage'], slice: ['recent_pilot_slice'],
    prerender: ['prerender_catalog', 40], inventory: ['archive_inventory_batch', 40], annual: ['archive_page_batch', 40], inputs: ['checked_inputs'], checked: ['checked_replay', 6], expanded: ['recent_expanded', 1], yearpilot: ['archive_candidate', 40],
    replay: ['recent_replay', 8], reviews: ['role_review_reasons'], snapshots: ['role_snapshot_reasons'],
    private: ['private_vector'], baseline: ['recent_rpc_reference'], coverage: ['vector_coverage'],
  };
  if (!Object.hasOwn(cases, name)) throw new Error('Unknown probe');
  const [file, size] = cases[name];
  let sql = readFileSync(new URL('./' + file + '_check.sql', import.meta.url), 'utf8').trim();
  if (name === 'inputs') {
    // Reuse the production joins, null semantics and choice of both inputs verbatim.
    const source = readFileSync(new URL('./checked_recent.sql', import.meta.url), 'utf8');
    const take = (a,b) => {
      const start = source.indexOf(a), end = source.indexOf(b,start);
      if (start < 0 || end <= start || source.lastIndexOf(a)!==start || source.lastIndexOf(b)!==end)
        throw new Error('Review the checked RPC');
      return source.slice(start,end).replaceAll('p_since', "(now()-interval '2160 hours')");
    };
    sql = substitute(sql, '/* authorized selection */', take('authorized AS MATERIALIZED', ', input AS MATERIALIZED'));
    sql = substitute(sql, '/* checked selection */', take('FROM authorized a', '\n  ), lexical AS'));
  } else if (name === 'episodes') {
    sql = substitute(sql, '1 AS ordinal', integer(args.shift(), 1, 7) + ' AS ordinal');
  } else if (name === 'private' || name === 'baseline') {
    sql = substitute(sql, 'SELECT 1 AS batch', 'SELECT ' + integer(args.shift(), 1, 3) + ' AS batch');
  } else if (name === 'slice') {
    sql = substitute(sql, 'SELECT 0 AS page', 'SELECT ' + integer(args.shift(), 0, 17) + ' AS page');
  } else if (name === 'recent') {
    const days = integer(args.shift(), 7, 90);
    if (![7,14,30,90].includes(days)) throw new Error('Unsupported window');
    const start = integer(args.shift(), 0, 1000);
    sql = substitute(sql, "interval '7 days'", "interval '" + days + " days'");
    sql = substitute(sql, 'OFFSET 0 LIMIT 6', 'OFFSET ' + start + ' LIMIT ' + (days === 90 ? 1 : 6));
  } else if (size) {
    const start = integer(args.shift(), 0, 10000);
    sql = substitute(sql, 'OFFSET 0 LIMIT ' + size, 'OFFSET ' + start + ' LIMIT ' + size);
  }
  if (args.length) throw new Error('Unexpected probe argument');
  return "BEGIN READ ONLY;\nSET LOCAL statement_timeout='12s';\nSET LOCAL lock_timeout='1s';\n" + sql + "\nROLLBACK;";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(probe(...process.argv.slice(2)));
