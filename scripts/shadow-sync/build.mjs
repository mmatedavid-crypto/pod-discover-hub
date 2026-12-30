import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// PostgreSQL operator scripts only. No Supabase client, service key, network or DDL.
export const jobs = Object.freeze({
  signals: { minute: '9,24,39,54', parts: ['episode_signals','show_signals'], version: 'v7', timeout: 25 },
  state: { minute: '6,21,36,51', parts: ['state'], version: 'v6', timeout: 20 },
  content: { minute: '3,33', parts: ['editorial', 'descriptions', 'transcripts'] },
  roles: { minute: '11,41', parts: ['roles'] },
  links: { minute: '18,48', parts: ['platforms'] },
});
const fragment = name => readFileSync(new URL('./' + name + '.sql', import.meta.url), 'utf8').trim();
const version = key => jobs[key].version ?? 'v5';
const jobName = key => 'podiverzum-shadow-' + key + '-' + version(key);
const runType = key => 'shadow_' + key + '_' + version(key);

function body(key, options) {
  const parts = options.snapshot ? ['pending_source'] : jobs[key].parts;
  const source = part => {
    if (part === 'episode_signals') {
      const blocks = fragment('signal_labels_check').split('-- Aggregate only');
      const slot = /\/\* latest slot \*\/[\s\S]*?\/\* end slot \*\//g;
      const template = fragment(part);
      if (blocks.length !== 2 || !blocks[0].trimEnd().endsWith(')') ||
          blocks[0].match(slot)?.length !== 1 || template.split('/* signal candidates */').length !== 2)
        throw new Error('Labels audit changed');
      return template.replace('/* signal candidates */', () => blocks[0].trimEnd().replace(slot, 'v_slot'));
    }
    if (part !== 'pending_source') return fragment(part);
    const sections = fragment('role_confidence_check').split('-- Aggregate only');
    if (sections.length !== 2 || !sections[0].trimEnd().endsWith(')')) throw new Error('Pending audit changed');
    return fragment(part).replace('/* pending candidates */', () => sections[0].trimEnd());
  };
  const origin = ['state','signals'].includes(key) ? "v_note:=v_note||jsonb_build_object('trigger','" + (options.capture?'manual':'cron') + "');\n" : '';
  const code = parts.map(part => source(part) + "\nv_note:=v_note||jsonb_build_object('" + part + "_end_ms',round(extract(epoch FROM clock_timestamp()-v_start)*1000));").join('\n');
  return `DO $shadow$
DECLARE
  v_start timestamptz := clock_timestamp();
  v_note jsonb := '{}'::jsonb;
  v_prev jsonb;
  v_core record;
  v_slot integer;
  v_review boolean;
  v_bad text := '(://[^/?#[:space:]]+@|[?&#](access_token|api[_-]?key|auth|authorization|bearer|credential|key|pass(word)?|secret|sig(nature)?|token|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))=)';
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('podiverzum_design.refresh_catalog_v4',0)) THEN
    RAISE EXCEPTION 'Catalog refresh already running';
  END IF;
  IF EXISTS (
    SELECT FROM (VALUES ('anon'),('authenticated'),('service_role')) AS roles(r)
    CROSS JOIN pg_class c
    WHERE c.relnamespace='podiverzum_design'::regnamespace AND c.relkind IN ('r','p','v','m')
    AND (has_schema_privilege(r,c.relnamespace,'USAGE')
      OR has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      OR has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
      OR (c.relkind IN ('r','p') AND NOT c.relrowsecurity))
  ) OR EXISTS (SELECT FROM podiverzum_design.catalog WHERE visibility IS DISTINCT FROM 'private' OR indexable IS NOT FALSE)
    OR EXISTS (SELECT FROM podiverzum_design.search_units WHERE active)
  THEN RAISE EXCEPTION 'Shadow access changed'; END IF;
  SELECT state,finished_at,summary INTO v_core FROM podiverzum_design.runs
    WHERE run_type='shadow_catalog_v4' ORDER BY started_at DESC LIMIT 1;
  IF v_core.finished_at IS NULL OR v_core.finished_at < now()-interval '45 minutes' THEN
    RAISE EXCEPTION 'Missing recent catalog completion';
  END IF;
  SELECT summary INTO v_prev FROM podiverzum_design.runs
    WHERE run_type='${runType(key)}' AND summary ? 'slot' ORDER BY started_at DESC LIMIT 1;
  v_slot:=coalesce((v_prev->>'slot')::int+1,0);
  IF v_core.state IS DISTINCT FROM 'completed' OR (v_core.summary->>'review')::int IS DISTINCT FROM 0
    OR EXISTS (SELECT FROM public.podcast_feed_blocklist b WHERE NOT EXISTS (
      SELECT FROM podiverzum_design.exclusions ex WHERE ex.key_kind='rss_url_key' AND ex.match_key=b.rss_url_key))
    OR EXISTS (SELECT FROM podiverzum_design.shows s LEFT JOIN public.podcasts p ON p.id=s.id
      WHERE p.id IS NULL OR p.language_decision='reject_foreign' OR EXISTS (
        SELECT FROM podiverzum_design.exclusions ex WHERE ex.key_kind='rss_url_key' AND ex.match_key IN (p.rss_url,p.rss_url_norm)))
  THEN
    v_note:=jsonb_build_object('core_review',1,'blocked',true);
  ELSE
    v_note:=jsonb_build_object('slot',v_slot);
${code}
  END IF;
${origin}  SELECT EXISTS (SELECT FROM jsonb_each_text(v_note) AS m(k,v)
    WHERE (k ~ '_review$' AND v <> '0') OR (k ~ '_at_limit$' AND v='true')) INTO v_review;
  v_note:=v_note||jsonb_build_object('elapsed_ms',round(extract(epoch FROM clock_timestamp()-v_start)*1000));
  INSERT INTO podiverzum_design.runs(id,run_type,version_tag,state,started_at,finished_at,summary)
  VALUES(gen_random_uuid(),'${runType(key)}${options.backfill?'_backfill':options.snapshot?'_snapshot':''}','${version(key)}',CASE WHEN v_review THEN 'review' ELSE 'completed' END,
         v_start,clock_timestamp(),v_note);
  ${options.capture ? "PERFORM set_config('podcheck.result',v_note::text,true);" : ''}
END;
$shadow$;`;
}

export function build(key, mode='trial') {
  if (!Object.hasOwn(jobs,key)) throw new Error('Unknown job');
  if (!['trial','backfill-trial','backfill-apply','snapshot-trial','snapshot-apply','apply','command','schedule','pause-trial','pause'].includes(mode)) throw new Error('Unknown mode');
  if (mode.startsWith('backfill') && key!=='links') throw new Error('Platform backfill is links-only');
  if (mode.startsWith('snapshot') && key!=='roles') throw new Error('Pending snapshots are roles-only');
  const job=jobName(key);
  const expression=jobs[key].minute + ' * * * *';
  const sql = `BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL search_path=pg_catalog,podiverzum_design;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='${jobs[key].timeout ?? 45}s';
SET LOCAL timezone='UTC';${['state','signals'].includes(key) ? "\nSET LOCAL row_security=off;" : ''}
${mode.startsWith('backfill') ? fragment('backfill') : ''}
${body(key,{capture:mode!=='command',backfill:mode.startsWith('backfill'),snapshot:mode.startsWith('snapshot')})}`;
  if (mode==='command') return sql+'\nCOMMIT;';
  if (mode==='schedule' || mode.startsWith('pause')) {
    const install=mode==='schedule';
    return `BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';
SET LOCAL search_path=pg_catalog;
DO $manage$
DECLARE
  wanted text := $job$${build(key,'command')}$job$;
  prior_job record;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('podiverzum_design.refresh_catalog_v4',0))
    THEN RAISE EXCEPTION 'Refresh busy'; END IF;
  SELECT jobid,active,schedule,command INTO prior_job FROM cron.job
    WHERE jobname='${job}' AND username=current_user AND database=current_database();
  IF FOUND AND (prior_job.schedule IS DISTINCT FROM '${expression}' OR prior_job.command IS DISTINCT FROM wanted)
    THEN RAISE EXCEPTION 'Job has changed'; END IF;
  ${install ? `IF NOT FOUND THEN
    PERFORM cron.schedule('${job}','${expression}',wanted);
  ELSIF NOT prior_job.active THEN RAISE EXCEPTION 'Respecting paused job'; END IF;`
  : `IF NOT FOUND THEN RAISE EXCEPTION 'No matching job'; END IF;
  PERFORM cron.alter_job(prior_job.jobid,active:=false);`}
END;
$manage$;
SELECT jobid,jobname,schedule,active,md5(command) AS revision FROM cron.job
WHERE jobname='${job}' AND username=current_user AND database=current_database();
${mode==='pause-trial'?'ROLLBACK':'COMMIT'};`;
  }
  return sql+"\nSELECT current_setting('podcheck.result')::jsonb AS result;\n"+(mode.endsWith('apply')?'COMMIT':'ROLLBACK')+';';
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  console.log(build(process.argv[2],process.argv[3]));
}
