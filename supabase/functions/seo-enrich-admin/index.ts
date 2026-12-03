import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// Admin endpoint: status, controls update, scope expansion, manual enqueue/run.
// Requires admin role for any write action; reads are public-safe (no secrets exposed).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: any, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function isAdmin(admin: any, authHeader: string | null) {
  if (!authHeader) return false;
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return false;
  const { data: r } = await admin.from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  return !!r;
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "seo-enrich-admin"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "status";

  try {
    if (action === "status") {
      const { data: ctrlRow } = await admin.from("app_settings").select("value").eq("key", "ai_seo_controls").maybeSingle();
      const ctrl = (ctrlRow?.value || {}) as any;
      const today = new Date().toISOString().slice(0, 10);
      const { data: spend } = await admin.from("ai_spend_daily").select("*").eq("day", today).maybeSingle();

      // Job counts
      const counts: Record<string, number> = {};
      for (const s of ["pending", "processing", "done", "failed"]) {
        const { count } = await admin.from("ai_enrichment_jobs").select("id", { count: "exact", head: true }).eq("status", s);
        counts[s] = count || 0;
      }

      // Coverage by current scope
      const allowedTiers = ctrl.tiers || ["S", "A", "B", "C", "D"];
      const { count: podsInScope } = await admin.from("podcasts")
        .select("id", { count: "exact", head: true })
        .in("rank_label", allowedTiers)
        .not("full_backfill_completed_at", "is", null);
      const { count: podsDone } = await admin.from("podcasts")
        .select("id", { count: "exact", head: true })
        .in("rank_label", allowedTiers)
        .not("full_backfill_completed_at", "is", null)
        .not("seo_title", "is", null);

      // ETA
      const { data: recent } = await admin.from("ai_enrichment_jobs")
        .select("completed_at, started_at, cost_usd")
        .eq("status", "done")
        .order("completed_at", { ascending: false })
        .limit(50);
      const avgCost = (recent || []).reduce((a, r) => a + Number(r.cost_usd || 0), 0) / Math.max(1, (recent || []).length);
      const dailyBudget = Number(ctrl.daily_budget_usd || 1);
      const remainingBudget = Math.max(0, dailyBudget - Number(spend?.spend_usd || 0));
      const jobsPossibleToday = avgCost > 0 ? Math.floor(remainingBudget / avgCost) : 0;

      return json({
        ok: true,
        controls: ctrl,
        spend: spend || { day: today, spend_usd: 0, calls: 0 },
        jobs: counts,
        scope: { tiers: allowedTiers, podcasts_in_scope: podsInScope || 0, podcasts_done: podsDone || 0 },
        avg_cost_per_job_usd: avgCost,
        jobs_possible_today: jobsPossibleToday,
      });
    }

    // Writes require admin
    const ok = await isAdmin(admin, req.headers.get("Authorization"));
    if (!ok) return json({ error: "forbidden" }, 403);

    const body = await req.json().catch(() => ({}));

    if (action === "set_controls") {
      const ALLOWED_TIERS = new Set(["S", "A", "B", "C", "D", "E"]);
      const patch: Record<string, unknown> = {};
      if ("enabled" in body) {
        if (typeof body.enabled !== "boolean") return json({ error: "invalid enabled" }, 400);
        patch.enabled = body.enabled;
      }
      if ("daily_budget_usd" in body) {
        const b = Number(body.daily_budget_usd);
        if (!Number.isFinite(b) || b < 0 || b > 100) return json({ error: "invalid daily_budget_usd" }, 400);
        patch.daily_budget_usd = b;
      }
      if ("min_rank" in body) {
        const mr = Number(body.min_rank);
        if (![1, 4, 6, 8].includes(mr)) return json({ error: "invalid min_rank" }, 400);
        patch.min_rank = mr;
      }
      if ("batch_size" in body) {
        const bs = Math.trunc(Number(body.batch_size));
        if (!Number.isFinite(bs) || bs < 1 || bs > 200) return json({ error: "invalid batch_size" }, 400);
        patch.batch_size = bs;
      }
      if ("concurrency" in body) {
        const conc = Math.trunc(Number(body.concurrency));
        if (!Number.isFinite(conc) || conc < 1 || conc > 24) return json({ error: "invalid concurrency" }, 400);
        patch.concurrency = conc;
      }
      if ("max_podcasts_per_run" in body) {
        const mp = Math.trunc(Number(body.max_podcasts_per_run));
        if (!Number.isFinite(mp) || mp < 1 || mp > 500) return json({ error: "invalid max_podcasts_per_run" }, 400);
        patch.max_podcasts_per_run = mp;
      }
      if ("max_episodes_per_run" in body) {
        const me = Math.trunc(Number(body.max_episodes_per_run));
        if (!Number.isFinite(me) || me < 1 || me > 5000) return json({ error: "invalid max_episodes_per_run" }, 400);
        patch.max_episodes_per_run = me;
      }
      if ("tiers" in body) {
        if (!Array.isArray(body.tiers) || body.tiers.length === 0 || body.tiers.some((t: unknown) => typeof t !== "string" || !ALLOWED_TIERS.has(t))) {
          return json({ error: "invalid tiers" }, 400);
        }
        patch.tiers = Array.from(new Set(body.tiers));
      }
      if ("require_full_backfill" in body) {
        if (typeof body.require_full_backfill !== "boolean") return json({ error: "invalid require_full_backfill" }, 400);
        patch.require_full_backfill = body.require_full_backfill;
      }
      if (Object.keys(patch).length === 0) return json({ error: "no_allowed_fields" }, 400);
      const { data: ctrlRow } = await admin.from("app_settings").select("value").eq("key", "ai_seo_controls").maybeSingle();
      const ctrl = { ...(ctrlRow?.value || {}), ...patch };
      // Manual changes clear auto-pause reason
      if (patch.enabled === true) { delete ctrl.auto_paused_reason; delete ctrl.auto_paused_at; }
      await admin.from("app_settings").upsert({ key: "ai_seo_controls", value: ctrl, updated_at: new Date().toISOString() });
      return json({ ok: true, controls: ctrl });
    }

    if (action === "expand_scope") {
      // body.min_rank in {8,6,4,1}
      const next = Number(body.min_rank);
      if (![1,4,6,8].includes(next)) return json({ error: "invalid min_rank" }, 400);
      const { data: ctrlRow } = await admin.from("app_settings").select("value").eq("key", "ai_seo_controls").maybeSingle();
      const ctrl = { ...(ctrlRow?.value || {}), min_rank: next };
      await admin.from("app_settings").upsert({ key: "ai_seo_controls", value: ctrl, updated_at: new Date().toISOString() });
      return json({ ok: true, controls: ctrl });
    }

    if (action === "enqueue") {
      const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/seo-enrich-enqueue`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: JSON.stringify(body),
      });
      return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
    }

    if (action === "run") {
      const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/seo-enrich-runner`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: JSON.stringify(body),
      });
      return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
    }

    return json({ error: "unknown action" }, 400);
  } catch (e: any) {
    return json({ error: e?.message || "error" }, 500);
  }
});
