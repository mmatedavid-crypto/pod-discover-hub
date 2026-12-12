// trendradar-discovery — finds new public videos on every watched (trusted Hungarian) YouTube channel. No AI.
// Lanes per run, each bounded: (1) WebSub subscription requests/renewals, (2) fallback Atom feed checks,
// (3) uploads-playlist reconciliation for feed gaps, (4) identity check of queued videos via videos.list,
// (5) attaching stored measurements to confirmed episodes. View counts are never read here
// (trendradar-youtube-collector does that at the exact checkpoints).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { denyUntrustedCaller, isTrustedSchedulerCaller } from "../_shared/internal-auth.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { withTrendradarRun } from "../_shared/trendradar-run-slots.ts";
import { WEBSUB_HUB_URL, atomToIngestItems, channelFeedUrl, parseYoutubeAtom } from "../_shared/trendradar-websub.ts";
import { boundedPool, buildPlaylistItemsUrl, buildVerifyRows, buildVideosListUrl, feedHasGap, readPlaylistPage, youtubeGet } from "../_shared/trendradar-discovery.ts";

const JOB = "trendradar-discovery";
const Body = z.object({ lanes: z.array(z.enum(["subscribe", "feed", "uploads", "verify", "promote"])).max(5).optional(), schedule: z.object({ scheduled_for: z.string().datetime({ offset: true }), attempt_token: z.string().uuid() }).optional() });
const clamp = (v: unknown, d: number, lo: number, hi: number) => Math.min(Math.max(Number.isFinite(Number(v)) ? Number(v) : d, lo), hi);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const managedCronRequest = authenticateCronRequest(req) === null;
  const denied = managedCronRequest ? null : await denyUntrustedCaller(req, JOB);
  if (denied) return denied;
  const cronRequest = managedCronRequest || isTrustedSchedulerCaller(req);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const parsed = Body.safeParse(req.method === "POST" ? await req.json().catch(() => ({})) : {});
  if (!parsed.success) {
    const invalid = await withTrendradarRun(sb, JOB, { scheduled: false, meta: { stage: "body_validation" } },
      async () => ({ body: { ok: false, error: "invalid_request_body", fields: parsed.error.flatten().fieldErrors }, status: 400 }));
    return json(invalid.body, invalid.status);
  }
  const result = await withTrendradarRun(sb, JOB, {
    scheduled: cronRequest, schedule: parsed.data.schedule,
    meta: { lanes: parsed.data.lanes ?? "all" },
  }, async ({ log }) => {
    const reply = (body: Record<string, any>, status = 200) => ({ body, status });
    let ownedToken: string | null = null;
    try {
  const started = Date.now();

  const guard = await checkBackgroundJobsAllowed(sb, JOB);
  if (guard.blocked) return reply({ ok: false, skipped: guard.reason, paused: true });
  const readCtl = async () => ((await sb.from("app_settings").select("value").eq("key", "trendradar_discovery_controls").maybeSingle()).data?.value ?? {}) as any;
  let c = await readCtl();
  if (c.enabled !== true) return reply({ ok: false, skipped: "disabled" });
  const budgetMs = clamp(c.time_budget_ms, 100000, 20000, 110000);
  const left = () => budgetMs - (Date.now() - started);
  const want = (lane: string) => !parsed.data.lanes || parsed.data.lanes.includes(lane as any);

  const { data: begin, error: bErr } = await sb.rpc("trendradar_discovery_begin_v1", { p_lease_seconds: Math.ceil(budgetMs / 1000) + 40 });
  if (bErr) return reply({ ok: false, error: bErr.message.slice(0, 160) }, 500);
  if ((begin as any)?.acquired !== true) return reply({ ok: true, skipped: "lease_held" });
  const token = String((begin as any).token);
  ownedToken = token;
  const out: Record<string, any> = { registry: (begin as any).registry };
  const errors: string[] = [];
  // Each lane re-reads the switches, so an owner pause takes effect inside a run.
  const laneOn = async (flag: string) => { c = await readCtl(); const g = await checkBackgroundJobsAllowed(sb, JOB); return !g.blocked && c.enabled === true && c[flag] !== false; };

  try {
    // 1) WebSub: ask the hub; the subscription counts only after the hub calls our callback back.
    if (want("subscribe") && left() > 30000 && await laneOn("websub_enabled")) {
      await log.beat("subscribe");
      const { data: subs, error } = await sb.rpc("trendradar_websub_claim_v1", { p_limit: clamp(c.sub_batch, 120, 1, 300), p_renew_before_hours: clamp(c.renew_before_hours, 36, 1, 120) });
      if (error) errors.push(`subscribe_claim: ${error.message.slice(0, 120)}`);
      else if (subs?.length) {
        const base = `${Deno.env.get("SUPABASE_URL")}/functions/v1/trendradar-websub-callback`;
        const lease = String(clamp(c.lease_seconds, 864000, 86400, 864000));
        const deadline = Date.now() + Math.min(25000, left() - 20000);
        const { done, skipped } = await boundedPool(subs as any[], clamp(c.sub_concurrency, 8, 1, 16), async (s) => {
          const form = new URLSearchParams({ "hub.callback": `${base}?c=${s.youtube_channel_id}&t=${s.callback_token}`, "hub.mode": "subscribe", "hub.topic": s.topic_url,
            "hub.verify": "async", "hub.secret": s.hub_secret, "hub.lease_seconds": lease });
          try {
            const r = await fetch(WEBSUB_HUB_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(8000) });
            await r.body?.cancel();
            return { c: s.youtube_channel_id, g: s.request_gen, ok: r.status === 202 || r.status === 204, status: r.status, err: r.status === 202 || r.status === 204 ? null : `hub_http_${r.status}` };
          } catch { return { c: s.youtube_channel_id, g: s.request_gen, ok: false, status: null, err: "hub_network_error" }; }
        }, () => Date.now() > deadline);
        // requests never sent are handed back (no attempt, no backoff); every row names the request generation it belongs to
        const rows = [...done, ...skipped.map((s: any) => ({ c: s.youtube_channel_id, g: s.request_gen, skip: true }))];
        const { data: res, error: rErr } = await sb.rpc("trendradar_websub_request_result_v1", { p_rows: rows });
        if (rErr) errors.push(`subscribe_result: ${rErr.message.slice(0, 120)}`);
        out.subscribe = { claimed: subs.length, renewals: (subs as any[]).filter((s) => s.renewal).length, ...(res as any) };
      } else out.subscribe = { claimed: 0 };
    }

    // 2) Fallback: conditional GET of each due channel's Atom feed (fixed YouTube host, built from the channel ID).
    if (want("feed") && left() > 25000 && await laneOn("feed_enabled")) {
      await log.beat("feed");
      const { data: due, error } = await sb.rpc("trendradar_feed_claim_v1", { p_limit: clamp(c.feed_batch, 220, 1, 400) });
      if (error) errors.push(`feed_claim: ${error.message.slice(0, 120)}`);
      else if (due?.length) {
        const timeout = clamp(c.feed_timeout_ms, 8000, 2000, 15000);
        const deadline = Date.now() + Math.min(50000, left() - 20000);
        const { done, skipped } = await boundedPool(due as any[], clamp(c.feed_concurrency, 12, 1, 24), async (w) => {
          const headers: Record<string, string> = { "Accept": "application/atom+xml, text/xml" };
          if (w.feed_etag) headers["If-None-Match"] = w.feed_etag;
          if (w.feed_last_modified) headers["If-Modified-Since"] = w.feed_last_modified;
          try {
            const r = await fetch(channelFeedUrl(w.youtube_channel_id), { headers, redirect: "error", signal: AbortSignal.timeout(timeout) });
            if (r.status === 304) { await r.body?.cancel(); return { c: w.youtube_channel_id, ok: true, nm: true, status: 304 }; }
            if (!r.ok) { await r.body?.cancel(); return { c: w.youtube_channel_id, ok: false, status: r.status, err: `feed_http_${r.status}` }; }
            const atom = parseYoutubeAtom(await r.text());
            if (!atom.ok) return { c: w.youtube_channel_id, ok: false, status: r.status, err: `feed_${atom.error}` };
            if (atom.feedChannelId && atom.feedChannelId !== w.youtube_channel_id) return { c: w.youtube_channel_id, ok: false, status: r.status, err: "feed_channel_mismatch" };
            return { c: w.youtube_channel_id, ok: true, nm: false, status: r.status, etag: r.headers.get("etag"), lm: r.headers.get("last-modified"),
              items: atomToIngestItems(atom, w.youtube_channel_id), gap: feedHasGap(atom.entries, atom.entryCount, w.feed_baselined === true, w.feed_last_success_at) };
          } catch (e) { return { c: w.youtube_channel_id, ok: false, status: null, err: (e as Error)?.name === "TimeoutError" ? "feed_timeout" : "feed_network_error" }; }
        }, () => Date.now() > deadline);
        // channels not reached keep their due time: the claim simply lapses and they are first next run
        const { data: res, error: rErr } = await sb.rpc("trendradar_feed_result_v1", { p_rows: done });
        if (rErr) errors.push(`feed_result: ${rErr.message.slice(0, 120)}`);
        out.feed = { claimed: due.length, checked: done.length, not_reached: skipped.length, ...(res as any) };
      } else out.feed = { claimed: 0 };
    }

    const key = Deno.env.get("YOUTUBE_API_KEY");
    let quotaStop = "";
    const reserve = async () => {
      const { data, error } = await sb.rpc("trendradar_metadata_reserve_v1", { p_token: token, p_units: 1 });
      if (error) { quotaStop = "reserve_failed"; return false; }
      if ((data as any)?.ok !== true) { quotaStop = String((data as any)?.reason || "refused"); return false; }
      return true;
    };
    const noteStop = async (res: { stop: boolean; quota: boolean; error: string }) => {
      if (!res.stop) return;
      quotaStop = res.error;
      if (res.quota) await sb.rpc("trendradar_metadata_block_v1", { p_reason: res.error }); // the shared pool is spent: stop for the Pacific day
    };

    // 3) Feed gap: one page of the channel's own uploads playlist (never search.list).
    if (want("uploads") && key && left() > 20000 && await laneOn("verify_enabled")) {
      const { data: chans } = await sb.rpc("trendradar_uploads_claim_v1", { p_limit: clamp(c.uploads_reconcile_per_run, 3, 1, 10) });
      let pages = 0, found = 0, finished = 0, continuing = 0, failedReads = 0;
      const failReasons: Record<string, number> = {}; // sanitized reason → count, so a dead uploads list is visible
      const perChannel = clamp(c.uploads_pages_per_channel, 2, 1, 5);
      // The gap stays open until a page is really fetched and stored; a refused budget or a failed read leaves it for the next run.
      outer: for (const ch of (chans ?? []) as any[]) {
        let tokenNow: string | null = ch.page_token ?? null;
        for (let n = 0; n < perChannel; n++) {
          if (quotaStop || left() < 12000 || !(await reserve())) break outer; // not attempted: the claim lapses, nothing is counted as failed
          const res = await youtubeGet(buildPlaylistItemsUrl(ch.youtube_channel_id, key, tokenNow));
          pages++;
          const page = res.ok ? readPlaylistPage(res.payload) : null;
          if (!res.ok || !page || !page.ok) {
            await sb.rpc("trendradar_uploads_result_v1", { p_channel: ch.youtube_channel_id, p_ok: false });
            failedReads++;
            const why = !res.ok ? res.error : "uploads_bad_page";
            failReasons[why] = (failReasons[why] ?? 0) + 1;
            if (!res.ok) { await noteStop(res); if (res.stop) break outer; }
            continue outer;
          }
          const { data, error } = await sb.rpc("trendradar_uploads_page_v1", { p_channel: ch.youtube_channel_id, p_items: page.items, p_next_token: page.next });
          if (error) { await sb.rpc("trendradar_uploads_result_v1", { p_channel: ch.youtube_channel_id, p_ok: false }); errors.push("uploads_ingest_failed"); continue outer; }
          found += Number((data as any)?.new) || 0;
          if ((data as any)?.done === true) { finished++; continue outer; }
          tokenNow = page.next;
        }
        continuing++; // more pages remain: the stored page token continues next run
      }
      if (chans?.length) out.uploads = { channels: chans.length, pages, new_videos: found, finished, continuing, failed: failedReads, fail_reasons: failReasons };
    }

    // 4) Identity: the official metadata decides channel, visibility, type and the real publication clock.
    if (want("verify") && left() > 15000 && await laneOn("verify_enabled")) {
      await log.beat("verify");
      if (!key) errors.push("youtube_api_key_missing");
      else {
        const maxCalls = clamp(c.max_metadata_calls_per_run, 6, 1, 20);
        const { data: q, error } = await sb.rpc("trendradar_verify_claim_v1", { p_limit: maxCalls * 50 });
        if (error) errors.push(`verify_claim: ${error.message.slice(0, 120)}`);
        else {
          const ids = ((q ?? []) as any[]).map((r) => r.youtube_video_id);
          const tally: Record<string, number> = {};
          let calls = 0;
          for (let i = 0; i < ids.length && !quotaStop && left() > 8000; i += 50) {
            const chunk = ids.slice(i, i + 50);
            if (!(await reserve())) break;
            const res = await youtubeGet(buildVideosListUrl(chunk, key));
            calls++;
            if (!res.ok) { await noteStop(res); if (res.stop) break; continue; } // unanswered videos stay queued
            const { data: ap, error: aErr } = await sb.rpc("trendradar_verify_apply_v1", { p_rows: buildVerifyRows(chunk, res.payload) });
            if (aErr) { errors.push(`verify_apply: ${aErr.message.slice(0, 120)}`); break; }
            for (const [k, n] of Object.entries((ap ?? {}) as Record<string, number>)) tally[k] = (tally[k] || 0) + (Number(n) || 0);
          }
          out.verify = { queued: ids.length, calls, ...tally };
        }
      }
    }
    if (quotaStop) out.metadata_stop = quotaStop;

    // 5) Attach stored measurements to episodes whose link has since been confirmed.
    if (want("promote") && left() > 5000 && await laneOn("promote_enabled")) {
      const { data: pr, error } = await sb.rpc("trendradar_video_obs_promote_v1", { p_limit: 500 });
      if (error) errors.push(`promote: ${error.message.slice(0, 120)}`); else out.promote = pr;
    }
  } catch (e) {
    errors.push(`run: ${String((e as Error)?.message || e).slice(0, 160)}`);
  }

  const summary = { ...out, errors, elapsed_ms: Date.now() - started };
  const { error: finishError } = await sb.rpc("trendradar_discovery_finish_v1", { p_token: token, p_patch: { last: summary, last_error: errors[0] ?? "" } });
  if (finishError) errors.push(`finish: ${finishError.message.slice(0, 120)}`);
  else ownedToken = null;
  return reply({ ok: !errors.length, ...summary }, errors.length ? 500 : 200);
    } catch (error) {
      if (ownedToken) {
        try { await sb.rpc("trendradar_discovery_finish_v1", { p_token: ownedToken,
          p_patch: { last_error: String((error as Error)?.message ?? error).slice(0, 160) },
        }); } catch { /* the durable slot lease detects a killed/unreleased worker */ }
      }
      throw error;
    }
  });
  return json(result.body, result.status);

});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
