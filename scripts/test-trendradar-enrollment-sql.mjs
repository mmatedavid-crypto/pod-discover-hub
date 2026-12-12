// Isolated PostgreSQL/WASM regression. No production connection and no network calls.
// PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node scripts/test-trendradar-enrollment-sql.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const db = new PGlite();
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE readonly_codex;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO readonly_codex;
    CREATE TABLE public.app_settings(key text PRIMARY KEY,value jsonb,updated_at timestamptz DEFAULT now());
    CREATE TABLE public.podcasts(id uuid PRIMARY KEY,title text,language text,language_decision text,youtube_channel_id text,youtube_channel_title text);
    CREATE TABLE public.episodes(id uuid PRIMARY KEY,title text,duration_seconds int,is_prefetch_placeholder boolean DEFAULT false);
    CREATE TABLE public.episode_youtube_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),episode_id uuid,podcast_id uuid,
      youtube_video_id text NOT NULL,youtube_channel_id text,youtube_title text,youtube_published_at timestamptz,
      youtube_duration_seconds integer,status text NOT NULL,created_at timestamptz DEFAULT now());
    CREATE INDEX idx_eyl_status ON public.episode_youtube_links(status);
    CREATE INDEX eyl_confirmed_video_trendradar ON public.episode_youtube_links(youtube_video_id) WHERE status='confirmed' AND youtube_video_id IS NOT NULL;
    CREATE TABLE public.trendradar_video_observations(youtube_video_id text,milestone_hours integer,status text,promotion_state text,observed_at timestamptz);
    -- Fault injection belongs only to this isolated harness. The actual claim and
    -- enrollment definitions are loaded unchanged from the versioned migrations.
    CREATE FUNCTION public.trendradar_video_obs_promote_v1(p_limit int) RETURNS jsonb LANGUAGE plpgsql AS $$
    DECLARE failure text:=current_setting('test.radar_promote_error',true);
    BEGIN
      IF failure='57014' THEN RAISE EXCEPTION USING ERRCODE='57014',MESSAGE='canceling statement due to statement timeout'; END IF;
      IF failure='55P03' THEN RAISE EXCEPTION USING ERRCODE='55P03',MESSAGE='canceling statement due to lock timeout'; END IF;
      RETURN jsonb_build_object('promoted',0,'already_same',0,'conflict',0,'window_mismatch',0);
    END $$;
  `);
  const ledger = await read("drizzle/migrations/0200_trendradar_milestone_ledger.sql");
  await db.exec(ledger.slice(0, ledger.indexOf("-- Schedules still-reachable")));
  await db.exec("ALTER TABLE public.trendradar_milestones ADD COLUMN claim_token text;");
  const schedule = await read("drizzle/migrations/0223_trendradar_reliable_schedule.sql");
  const start = schedule.indexOf("CREATE INDEX eyl_trendradar_confirmed_published");
  const end = schedule.indexOf("\nREVOKE ALL ON FUNCTION", start);
  assert.ok(start > 0 && end > start, "versioned enrollment/claim definitions found");
  await db.exec(schedule.slice(start, end));
  await db.exec(`
    REVOKE ALL ON FUNCTION public.trendradar_milestone_claim_v2(integer,integer) FROM PUBLIC,anon,authenticated;
    GRANT EXECUTE ON FUNCTION public.trendradar_milestone_claim_v2(integer,integer) TO service_role;
    INSERT INTO public.app_settings(key,value) VALUES('trendradar_collector_state','{}'),('trendradar_discovery_controls','{"enabled":true,"promote_enabled":true}');
  `);
  await db.exec(await read("drizzle/migrations/0227_trendradar_enrollment_index_and_diagnostics.sql"));
  try {
    await db.exec(await read("supabase/tests/trendradar_enrollment_plan.sql"));
    throw new Error("SQL suite completed without its rollback marker");
  } catch (error) {
    if (!String(error.message).startsWith("ALL_PASS ")) throw error;
    console.log(error.message);
  }
  const result = await db.query(`SELECT (SELECT count(*) FROM public.episode_youtube_links) AS links,
    (SELECT count(*) FROM public.trendradar_milestones) AS checkpoints,
    (SELECT value FROM public.app_settings WHERE key='trendradar_collector_state') AS state,
    to_regclass('pg_temp.radar_enroll_plan_fixture') IS NULL AS temp_removed`);
  assert.deepEqual(result.rows[0], { links: 0, checkpoints: 0, state: {}, temp_removed: true });
  console.log("PASS rollback: no fixture links/checkpoints, no retained lease, no temporary planner table");
} catch (error) {
  console.error(JSON.stringify({ message: error.message, detail: error.detail, where: error.where, code: error.code }));
  process.exitCode = 1;
} finally {
  await db.close();
}
