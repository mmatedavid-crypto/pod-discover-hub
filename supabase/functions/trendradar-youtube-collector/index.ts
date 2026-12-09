// trendradar-youtube-collector — daily raw public YouTube view snapshots for every
// confirmed Hungarian episode↔YouTube link. No AI. videos.batchGetStats: 1 unit per
// call of ≤50 videos (statistics-only quota). No videos.list fallback.
// Writes only trendradar_youtube_view_snapshots (via RPC); never touches
// episode_youtube_links (so no content-source trigger / updated_at change).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { fetchVideoViewCounts } from "../_shared/youtube-batch-stats.ts";

const JOB = "trendradar-youtube-collector";
const Body = z.object({ mode: z.enum(["collect", "cleanup"]).default("collect"), limit: z.number().int().min(1).max(1500).optional() });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await denyUntrustedCaller(req, JOB);
  if (denied) return denied;
  const parsed = Body.safeParse(req.method === "POST" ? await req.json().catch(() => ({})) : {});
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const guard = await checkBackgroundJobsAllowed(sb, JOB);
  if (guard.blocked) return json({ ok: false, skipped: guard.reason });

  if (parsed.data.mode === "cleanup") {
    const { data, error } = await sb.rpc("trendradar_cleanup_v1");
    return json(error ? { ok: false, error: error.message } : { ok: true, deleted: data }, error ? 500 : 200);
  }

  const { data: ctl } = await sb.from("app_settings").select("value").eq("key", "trendradar_collector_controls").maybeSingle();
  const c: any = ctl?.value ?? {};
  if (c.enabled === false) return json({ ok: false, skipped: "disabled" });
  const { data: st } = await sb.from("app_settings").select("value").eq("key", "trendradar_collector_state").maybeSingle();
  const today = new Date().toISOString().slice(0, 10);
  const q: any = (st?.value as any)?.quota ?? {};
  const usedToday = q.day === today ? Number(q.units) || 0 : 0;
  const quotaCap = Math.min(Number(c.daily_quota_units) || 2000, 9000);
  if (usedToday >= quotaCap) return json({ ok: false, skipped: "daily_quota_budget_reached", usedToday });

  const maxBatch = Math.min(Number(c.max_batch_videos) || 1500, 1500);
  let limit = Math.min(parsed.data.limit ?? (Number(c.batch_videos) || 1000), maxBatch);
  limit = Math.min(limit, (quotaCap - usedToday) * 50);

  const { data: rows, error: claimErr } = await sb.rpc("trendradar_claim_batch_v1", { p_limit: limit, p_lease_seconds: 900 });
  if (claimErr) return json({ ok: false, error: claimErr.message }, 500);
  if (!rows?.length) {
    // Either nothing left today or another run holds the lease: do not touch state.
    return json({ ok: true, claimed: 0 });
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
  return json({ ok: !lastError, claimed: ids.length, recorded, notFound, invalid, apiCalls, lastError, pendingToday: (state as any)?.pending_today });
});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
