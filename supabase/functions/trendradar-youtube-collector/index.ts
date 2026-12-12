// trendradar-youtube-collector — raw public YouTube view counts. No AI.
// mode "milestones" (scheduled, default): measures only videos whose age checkpoint (D1/D3/D7/D30…)
//   is due right now, into the private ledgers (rules live in the database): trendradar_milestones for
//   episode-linked videos and trendradar_video_observations for every verified video of a watched channel.
//   One lease, one API call per ≤50 distinct videos, one unit reserved before each call.
// mode "collect" (legacy, explicit only): one batch of the old daily all-video snapshot. videos.batchGetStats: 1 unit per
// call of ≤50 videos (statistics-only quota). No videos.list fallback.
// Writes only trendradar_youtube_view_snapshots (via RPC); never touches
// episode_youtube_links (so no content-source trigger / updated_at change).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { denyUntrustedCaller, isTrustedSchedulerCaller } from "../_shared/internal-auth.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { fetchVideoViewCounts } from "../_shared/youtube-batch-stats.ts";
import { buildMilestoneResults, boundedVideosByDeadline, type ClaimedMilestone } from "../_shared/trendradar-milestones.ts";
import { withTrendradarRun } from "../_shared/trendradar-run-slots.ts";
import { readClaimDiagnostics } from "../_shared/trendradar-claim-diagnostics.ts";

const JOB = "trendradar-youtube-collector";
const Body = z.object({ mode: z.enum(["milestones", "collect", "cleanup"]).default("milestones"), limit: z.number().int().min(1).max(1500).optional(), schedule: z.object({ scheduled_for: z.string().datetime({ offset: true }), attempt_token: z.string().uuid() }).optional() });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const managedCronRequest = authenticateCronRequest(req) === null;
  const denied = managedCronRequest ? null : await denyUntrustedCaller(req, JOB);
  if (denied) return denied;
  const cronRequest = managedCronRequest || isTrustedSchedulerCaller(req);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const parsed = Body.safeParse(req.method === "POST" ? await req.json().catch(() => ({})) : {});
  if (!parsed.success) {
    const invalid = await withTrendradarRun(sb, JOB, { scheduled: false, meta: { stage: "body_validation" } },
      async () => ({ body: { ok: false, error: "invalid_request_body", fields: parsed.error.flatten().fieldErrors }, status: 400 }));
    return json(invalid.body, invalid.status);
  }
  const result = await withTrendradarRun(sb, JOB, {
    scheduled: cronRequest && parsed.data.mode === "milestones",
    schedule: parsed.data.schedule, meta: { mode: parsed.data.mode },
  }, async ({ log }) => {
    const reply = (body: Record<string, any>, status = 200) => ({ body, status });
    let ownedToken: string | null = null;
    try {
  const started = Date.now();

  const guard = await checkBackgroundJobsAllowed(sb, JOB);
  if (guard.blocked) return reply({ ok: false, skipped: guard.reason, paused: true });

  if (parsed.data.mode === "cleanup") {
    const { data, error } = await sb.rpc("trendradar_cleanup_v1");
    return reply(error ? { ok: false, error: error.message } : { ok: true, deleted: data }, error ? 500 : 200);
  }

  const { data: ctl } = await sb.from("app_settings").select("value").eq("key", "trendradar_collector_controls").maybeSingle();
  const c: any = ctl?.value ?? {};
  if (c.enabled === false) return reply({ ok: false, skipped: "disabled" });
  const { data: st } = await sb.from("app_settings").select("value").eq("key", "trendradar_collector_state").maybeSingle();
  const today = new Date().toISOString().slice(0, 10);
  const q: any = (st?.value as any)?.quota ?? {};
  const usedToday = q.day === today ? Number(q.units) || 0 : 0;
  const quotaCap = Math.min(Number(c.daily_quota_units) || 2000, 9000);
  if (usedToday >= quotaCap) return reply({ ok: false, skipped: "daily_quota_budget_reached", usedToday });

  if (parsed.data.mode === "milestones") {
    const { data: mctl } = await sb.from("app_settings").select("value").eq("key", "trendradar_milestone_controls").maybeSingle();
    const mc: any = mctl?.value ?? {};
    if (mc.enabled === false) return reply({ ok: false, skipped: "milestones_disabled" });
    const perRun = Math.min(Math.max(Number(mc.max_ids_per_run) || 500, 1), 1500);
    const lim = Math.min(parsed.data.limit ?? perRun, perRun, (quotaCap - usedToday) * 50);
    // The RPC enrolls only indexed near-due checkpoints before taking the state lock.
    // A failed claim is visible and retried by the durable slot watchdog.
    await log.beat("claim");
    const { data: claim, error: mErr } = await sb.rpc("trendradar_milestone_claim_v2", { p_limit: lim, p_lease_seconds: 300 });
    if (mErr) return reply({ ok: false, error: mErr.message, ...readClaimDiagnostics(mErr.details) }, 500);
    const claimDiagnostics = readClaimDiagnostics(claim);
    // Another run holds the lease: step aside and leave its lease, claims and state alone.
    if ((claim as any)?.acquired !== true) return reply({ ok: true, mode: "milestones", skipped: "lease_held", ...claimDiagnostics });
    const runToken = String((claim as any).token);
    ownedToken = runToken;
    // The claim attached every stored video-first value to its confirmed episode before choosing these rows.
    const prePromote = (claim as any).pre_promote ?? null;
    const due = ((claim as any).rows ?? []) as ClaimedMilestone[];
    const budgetMs = Math.min(Math.max(Number(mc.time_budget_ms) || 100000, 20000), 110000); // well inside the 300 s lease
    let leaseLost = false, timeStop = false;
    // Video-first checkpoints (watched channels, no episode needed) share this run's lease, API calls and budget.
    const { data: dctl } = await sb.from("app_settings").select("value").eq("key", "trendradar_discovery_controls").maybeSingle();
    const dc: any = dctl?.value ?? {};
    let vdue: ClaimedMilestone[] = [];
    let lastError = "";
    if (dc.enabled === true) {
      const { data: vclaim, error: vErr } = await sb.rpc("trendradar_video_obs_claim_v1", { p_token: runToken, p_limit: lim, p_lease_seconds: 300 });
      if (vErr) lastError = `video_claim_failed: ${vErr.message.slice(0, 120)}`;
      else vdue = ((vclaim as any)?.rows ?? []) as ClaimedMilestone[];
    }
    const key = Deno.env.get("YOUTUBE_API_KEY");
    const tally = { valid: 0, retry: 0, closed: 0, late: 0, skipped: 0 };
    const vtally = { valid: 0, retry: 0, closed: 0, late: 0, skipped: 0 };
    let apiCalls = 0, budgetStop = "", vstale = 0, stale = 0;
    const ids = boundedVideosByDeadline(lim, due, vdue); // each video once, the nearest deadline first
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      if (!key) { lastError = "youtube_api_key_missing"; break; }
      if (Date.now() - started > budgetMs) { timeStop = true; break; } // the rest stays claimable inside its window
      // one unit reserved before the call, under the lease: old and new checkpoints can never overrun or double-charge the cap
      const { data: rsv, error: rErr } = await sb.rpc("trendradar_stats_reserve_v1", { p_token: runToken, p_units: 1 });
      if (rErr) { lastError = `reserve_failed: ${rErr.message.slice(0, 120)}`; break; }
      if ((rsv as any)?.ok !== true) {
        if ((rsv as any)?.reason === "lease_not_held") { leaseLost = true; break; }
        budgetStop = String((rsv as any)?.reason || "refused"); break;
      }
      const res = await fetchVideoViewCounts(chunk, key);
      const observedAt = new Date(); // the real observation time, right after the answer
      apiCalls++;
      if (!res.ok) {
        lastError = res.error; // sanitized; untouched checkpoints stay pending for the next run inside their window
        if (res.stop) break;
        continue;
      }
      const inChunk = new Set(chunk);
      const rows = buildMilestoneResults(due.filter((d) => inChunk.has(d.youtube_video_id)), res, observedAt);
      if (rows.length) {
        const { data: rec, error } = await sb.rpc("trendradar_milestone_record_v2", { p_token: runToken, p_rows: rows });
        if (error) { lastError = `record_failed: ${error.message.slice(0, 120)}`; break; }
        if ((rec as any)?.lease_lost === true) { leaseLost = true; break; }
        stale += Number((rec as any)?.stale) || 0; // rows the database refused: not this run's claim, or another clock
        for (const k of Object.keys(tally) as (keyof typeof tally)[]) tally[k] += Number((rec as any)?.[k]) || 0;
      }
      const vrows = buildMilestoneResults(vdue.filter((d) => inChunk.has(d.youtube_video_id)), res, observedAt);
      if (vrows.length) {
        const { data: rec, error } = await sb.rpc("trendradar_video_obs_record_v2", { p_token: runToken, p_rows: vrows });
        if (error) { lastError = `video_record_failed: ${error.message.slice(0, 120)}`; break; }
        if ((rec as any)?.lease_lost === true) { leaseLost = true; break; }
        vstale += Number((rec as any)?.stale) || 0;
        for (const k of Object.keys(vtally) as (keyof typeof vtally)[]) vtally[k] += Number((rec as any)?.[k]) || 0;
      }
    }
    // Attach stored video-first values to episodes whose link is confirmed by now (idempotent, original time and count).
    let promote: unknown = null;
    // A run that lost its lease writes nothing more: no record, no attachment, and it does not end another run's state.
    if (leaseLost) lastError = "lease_lost";
    if (!leaseLost && dc.enabled === true && dc.promote_enabled !== false) {
      const { data: pr, error: pErr } = await sb.rpc("trendradar_video_obs_promote_v1", { p_limit: 500 });
      if (pErr) { if (!lastError) lastError = `promote_failed: ${pErr.message.slice(0, 120)}`; } else promote = pr;
    }
    // Ends the run it owns (also with nothing due): releases its own lease and refreshes the state. Units were reserved above.
    const { data: state, error: fErr } = await sb.rpc("trendradar_milestone_finish_run_v1", {
      p_patch: { run_token: runToken, api_calls: 0, last_error: lastError, last_claimed: due.length, last_recorded: tally.valid, last_not_found: tally.retry + tally.closed,
        last_video_first_claimed: vdue.length, last_video_first_recorded: vtally.valid, last_budget_stop: budgetStop },
    });
    if (fErr && !lastError) lastError = `finish_failed: ${fErr.message.slice(0, 120)}`;
    const summary = { mode: "milestones", ...claimDiagnostics, claimed: due.length, videoFirstClaimed: vdue.length, videos: ids.length, ...tally, videoFirst: vtally, stale, videoFirstStale: vstale, prePromote, promote, apiCalls, budgetStop, timeStop, leaseLost, lastError,
      dueNow: (state as any)?.milestone_due_now, videoFirstDueNow: (state as any)?.video_first_due_now, nextDueAt: (state as any)?.milestone_next_due_at };
    ownedToken = null;
    return reply({ ok: !lastError, ...summary }, lastError ? 500 : 200);
  }

  const maxBatch = Math.min(Number(c.max_batch_videos) || 1500, 1500);
  let limit = Math.min(parsed.data.limit ?? (Number(c.batch_videos) || 1000), maxBatch);
  limit = Math.min(limit, (quotaCap - usedToday) * 50);

  const { data: rows, error: claimErr } = await sb.rpc("trendradar_claim_batch_v1", { p_limit: limit, p_lease_seconds: 900 });
  if (claimErr) return reply({ ok: false, error: claimErr.message }, 500);
  if (!rows?.length) {
    // Either nothing left today or another run holds the lease: do not touch state.
    return reply({ ok: true, claimed: 0 });
  }

  const key = Deno.env.get("YOUTUBE_API_KEY");
  let apiCalls = 0, recorded = 0, notFound = 0, invalid = 0, lastError = "";
  const byVid = new Map<string, { e: string; p: string }>();
  for (const r of rows as any[]) byVid.set(r.youtube_video_id, { e: r.episode_id, p: r.podcast_id });
  const ids = [...byVid.keys()];
  try {
    if (!key) throw new Error("youtube_api_key_missing");
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const res = await fetchVideoViewCounts(chunk, key);
      apiCalls++;
      if (!res.ok) {
        lastError = res.error; // sanitized: status + reason only
        if (res.stop) break; // quota/auth: stop, resume next run
        continue;
      }
      const out: any[] = [];
      for (const [v, n] of res.views) {
        const m = byVid.get(v);
        if (m) out.push({ v, e: m.e, p: m.p, n }); // real counts only (0 is a real count)
      }
      invalid += res.invalid.length;
      notFound += chunk.length - out.length; // omitted (deleted/private) or unusable count: no snapshot
      if (out.length) {
        const { data: n, error } = await sb.rpc("trendradar_record_snapshots_v1", { p_rows: out });
        if (error) { lastError = `record_failed: ${error.message.slice(0, 120)}`; break; }
        recorded += Number(n) || 0;
      }
      await new Promise((res) => setTimeout(res, 120)); // gentle rate limit
    }
  } catch (e) {
    lastError = String((e as Error)?.message || e).slice(0, 160);
  }
  const { data: state } = await sb.rpc("trendradar_finish_run_v1", {
    p_patch: { api_calls: apiCalls, last_error: lastError, last_claimed: ids.length, last_recorded: recorded, last_not_found: notFound },
  });
  return reply({ ok: !lastError, claimed: ids.length, recorded, notFound, invalid, apiCalls, lastError, pendingToday: (state as any)?.pending_today });
    } catch (error) {
      // Release only our collector lease. A stale/late attempt cannot release B's lease.
      if (ownedToken) {
        try {
          await sb.rpc("trendradar_milestone_finish_run_v1", { p_patch: {
            run_token: ownedToken, api_calls: 0,
            last_error: String((error as Error)?.message ?? error).slice(0, 160),
          } });
        } catch { /* the durable slot lease detects a killed/unreleased worker */ }
      }
      throw error;
    }
  });
  return json(result.body, result.status);

});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
