import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// language-cleanup-runner: cascades deletion of podcasts that have been classified
// as confirmed non-Hungarian. Writes a row to podcast_language_cleanup_log per podcast
// with full per-table delete counts BEFORE removing data. Safe to re-run; only
// touches podcasts whose `language_decision` is a known foreign rejection.
//
// Body:
//   { dry_run?: boolean (default true), limit?: number (default 200),
//     podcast_ids?: string[] (override: only delete these IDs if they are
//     classified non-Hungarian),
//     block_feed?: boolean (default false) — owner-confirmed permanent deletion:
//     the feed URL goes into podcast_feed_blocklist so it can never be imported again }
//
// A show whose language_evidence.manual_correction has preserve_manual_decision:true
// and no allow_cleanup:true is never deleted, also when its ID is passed explicitly
// (see cleanup.ts).
//
// Only the service role (internal callers) or a signed-in admin may call this.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { runLanguageCleanup } from "./cleanup.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function sameToken(a: string, b: string) {
  if (a.length < 32 || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function authorized(admin: any, req: Request) {
  const given = req.headers.get("x-internal-token") || "";
  if (given) {
    const { data } = await admin.from("internal_job_tokens").select("token").eq("job", "language-cleanup-runner").maybeSingle();
    if (sameToken(String(data?.token || ""), given)) return true;
  }
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return false;
  if (jwt === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const { data: u } = await admin.auth.getUser(jwt).catch(() => ({ data: null as any }));
  if (!u?.user?.id) return false;
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  return !!role;
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "language-cleanup-runner"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const started = Date.now();
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (!(await authorized(admin, req))) {
    return new Response(JSON.stringify({ ok: false, error: "forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const dryRun = body?.dry_run !== false;
    // Legacy REST deletes are not transactional and have no source-reviewed immutable manifest.
    // Keep diagnostic dry run, never let model/audit decisions trigger destructive cleanup.
    if (!dryRun) return new Response(JSON.stringify({ ok: false, error: "reviewed_atomic_purge_required" }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const blockFeed = body?.block_feed === true;
    const blockReason = String(body?.block_reason || "owner_confirmed_non_hungarian").slice(0, 200);
    const limit = Math.max(1, Math.min(2000, Number(body?.limit) || 200));
    const explicitIds: string[] | null = Array.isArray(body?.podcast_ids) ? body.podcast_ids : null;

    const summary = await runLanguageCleanup(admin, { dryRun, blockFeed, blockReason, limit, explicitIds, started });

    summary.elapsed_ms = Date.now() - started;
    return new Response(JSON.stringify(summary, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e: any) {
    const msg = e?.message || JSON.stringify(e);
    console.error("language-cleanup-runner error:", msg, e);
    return new Response(JSON.stringify({ ok: false, error: msg }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
