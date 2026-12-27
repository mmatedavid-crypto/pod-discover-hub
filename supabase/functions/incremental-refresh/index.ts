import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// Incremental refresh for already fully-backfilled podcasts.
// Picks podcasts where full_backfill_completed_at IS NOT NULL, oldest last_fetched_at first.
// Uses fetch-one.ts (bulk dedupe + bulk upsert). episodeCap small — only newest items matter.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { fetchOne } from "../_shared/fetch-one.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const TEMP_ADMIN_USER_ID = "7b92654a-2b5d-438c-ad67-7ad5f6709483";

function json(b: any, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function processPool<T>(items: T[], concurrency: number, fn: (it: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (true) {
      const idx = i++;
      if (idx >= items.length) return;
      await fn(items[idx]);
    }
  });
  await Promise.all(workers);
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "incremental-refresh"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const admin = createClient(SUPABASE_URL, SERVICE);
    const __guard = await checkBackgroundJobsAllowed(admin, "incremental-refresh");
    if (__guard.blocked) return new Response(JSON.stringify({ ok: true, skipped: true, reason: __guard.reason }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
    // Auth gate removed: idempotent runner gated by background_jobs kill switch.

    const body = await req.json().catch(() => ({}));
    // Targeted catch-up (admin or service role only): re-read specific feeds with a larger
    // episode cap, e.g. after a reader fix. No AI work; dedupe still applies.
    const targetIds: string[] = Array.isArray(body.podcast_ids) ? body.podcast_ids.slice(0, 60).map(String) : [];
    if (targetIds.length) {
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      let allowed = jwt === SERVICE;
      if (!allowed && jwt) {
        const { data: u } = await admin.auth.getUser(jwt).catch(() => ({ data: null as any }));
        if (u?.user?.id) {
          const { data: role } = await admin.from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
          allowed = !!role;
        }
      }
      if (!allowed) return json({ error: "forbidden" }, 403);
      const cap = Math.max(5, Math.min(100, Number(body.episode_cap) || 50));
      const { data: pods } = await admin.from("podcasts")
        .select("id, title, slug, rss_url, publisher_feed_url, feed_reconciliation, rss_status, image_url, language, podiverzum_rank, last_fetched_at, full_backfill_completed_at, crawl_state, refresh_interval_minutes, last_etag, last_modified, consecutive_failure_count, next_fetch_at")
        .in("id", targetIds).or("language_decision.is.null,language_decision.neq.reject_foreign").not("crawl_state", "in", "(dead,quarantined)");
      const out: any[] = [];
      const started = Date.now();
      await processPool((pods || []).filter((p: any) => !!p.rss_url), 4, async (p: any) => {
        if (Date.now() - started > 100_000) { out.push({ id: p.id, skipped: "time_budget" }); return; }
        // Ignore cached validators so a feed that answered 304 on stale data is read in full.
        const r = await fetchOne(admin, { ...p, last_etag: null, last_modified: null }, { episodeCap: cap, fetchTimeoutMs: 15_000, upsertDuplicates: false });
        out.push({ id: p.id, title: p.title, ok: r.ok, new: r.new, duplicates: r.duplicates, items: r.items, error: r.error, feed_reconciliation: r.feed_reconciliation });
      });
      return json({ ok: true, targeted: out.length, new_episodes: out.reduce((n, r) => n + (r.new || 0), 0), results: out });
    }
    const requestedLimit = Number(body.limit ?? body.batch);
    // Bumped from 3 → 40. Backlog of 1300+ HU podcasts needs much higher throughput.
    const limit = Math.max(1, Math.min(50, Number.isFinite(requestedLimit) ? requestedLimit : 40));
    const concurrency = Math.max(1, Math.min(8, Number(body.concurrency) || 4));
    const stale_hours = Math.max(0, Math.min(168, Number(body.stale_hours ?? 6)));
    const episodeCap = Math.max(3, Math.min(10, Number(body.episode_cap) || 5));
    const TIME_BUDGET_MS = Math.max(20_000, Math.min(30_000, Number(body.time_budget_ms) || 25_000));
    const PER_FEED_BUDGET_MS = Math.max(8_000, Math.min(12_000, Number(body.per_feed_timeout_ms) || 10_000));
    const trigger = (body.trigger as string) || "manual";
    const startedAt = Date.now();

    const staleCutoff = new Date(Date.now() - stale_hours * 3600_000).toISOString();
    const candidateWindow = Math.min(150, limit * 3);

    const cq = admin
      .from("podcasts")
      .select("id, title, slug, rss_url, publisher_feed_url, feed_reconciliation, rss_status, image_url, podiverzum_rank, last_fetched_at, full_backfill_completed_at, crawl_state, refresh_interval_minutes, last_etag, last_modified, consecutive_failure_count, next_fetch_at")
      .in("crawl_state", ["full_backfilled", "incremental_refresh"])
      .or("language_decision.is.null,language_decision.neq.reject_foreign")
      .is("next_fetch_at", null)
      .not("last_fetched_at", "is", null)
      .lte("last_fetched_at", staleCutoff)
      .order("last_fetched_at", { ascending: true, nullsFirst: true })
      .limit(candidateWindow);

    const { data: prelim, error: cErr } = await cq;
    if (cErr) throw cErr;

    // Failed feeds whose backoff has passed. Before 2026-10-26 nothing ever retried them: a single
    // timeout set next_fetch_at and this runner only read rows where it is NULL, so ~400 feeds froze.
    // Bounded share per run so healthy feeds keep priority; dead/quarantined feeds are excluded.
    const retryLimit = Math.max(0, Math.min(15, Number(body.retry_limit ?? 10)));
    const { data: retryRows } = retryLimit ? await admin
      .from("podcasts")
      .select("id, title, slug, rss_url, publisher_feed_url, feed_reconciliation, rss_status, image_url, podiverzum_rank, last_fetched_at, full_backfill_completed_at, crawl_state, refresh_interval_minutes, last_etag, last_modified, consecutive_failure_count, next_fetch_at")
      // `not_checked` rows with a passed backoff and shows still waiting for a deep backfill were
      // never picked by either lane (2026-11-14: 6 active shows frozen since October).
      .in("crawl_state", ["full_backfilled", "incremental_refresh", "full_backfill_pending"])
      .or("language_decision.is.null,language_decision.neq.reject_foreign")
      .in("rss_status", ["failed", "not_checked"])
      .lte("next_fetch_at", new Date().toISOString())
      .order("next_fetch_at", { ascending: true })
      .limit(retryLimit) : { data: [] as any[] };
    const retries = (retryRows || []).filter((p: any) => !!p.rss_url);
    const candidates = [...retries, ...(prelim || []).filter((p: any) => !!p.rss_url).slice(0, Math.max(1, limit - retries.length))];

    let scanned = 0, refreshed = 0, failed = 0, newEpisodes = 0, throttled = false, notModified = 0;
    const results: any[] = [];

    const work = async (p: any) => {
      if (Date.now() - startedAt > TIME_BUDGET_MS) return;
      scanned++;
      try {
        const r = await fetchOne(admin, p, {
          episodeCap,
          fetchTimeoutMs: Math.min(8_000, PER_FEED_BUDGET_MS),
          upsertDuplicates: false,
        });
        const lower = (r?.error || "").toLowerCase();
        if (lower.includes("worker_resource_limit") || lower.includes(" 546") || lower.includes("timeout")) throttled = true;
        if (!r.ok) {
          failed++;
          results.push({ id: p.id, slug: p.slug, ok: false, error: r.error });
          return;
        }
        refreshed++;
        newEpisodes += r.new || 0;
        if ((r as any).not_modified) notModified++;
        results.push({ id: p.id, slug: p.slug, new: r.new, duplicates: r.duplicates, items: r.items, not_modified: !!(r as any).not_modified, feed_reconciliation: r.feed_reconciliation });
      } catch (e: any) {
        failed++;
        results.push({ id: p.id, slug: p.slug, ok: false, error: e?.message });
      }
    };

    await processPool(candidates || [], concurrency, work);

    // Count podcasts actually due for refresh (stale beyond threshold) for adaptive cadence.
    let due_count = 0;
    try {
      const { count } = await admin
        .from("podcasts")
        .select("id", { count: "exact", head: true })
        .in("crawl_state", ["full_backfilled", "incremental_refresh"])
      .or("language_decision.is.null,language_decision.neq.reject_foreign")
        .is("next_fetch_at", null)
        .not("last_fetched_at", "is", null)
        .lte("last_fetched_at", staleCutoff);
      due_count = count || 0;
    } catch { /* noop */ }

    // Ordinary dead feeds must not slow the schedule for every healthy feed; only platform
    // throttling or a majority of failures does.
    const errorish = throttled || (scanned >= 10 && failed / scanned > 0.5);
    let recommended: string;
    if (errorish) recommended = "0 * * * *";
    else if (due_count > 500) recommended = "*/5 * * * *";
    else if (due_count >= 100) recommended = "*/10 * * * *";
    else if (due_count >= 1) recommended = "*/30 * * * *";
    else recommended = "0 * * * *";

    let applied: string | null = null;
    try {
      const { error: rpcErr } = await admin.rpc("set_incremental_refresh_schedule", { _schedule: recommended });
      if (rpcErr) {
        console.warn("set_incremental_refresh_schedule rpc error:", rpcErr.message);
      } else {
        applied = recommended;
      }
    } catch (e) {
      console.warn("set_incremental_refresh_schedule failed:", (e as any)?.message);
    }

    const summary = {
      started_at: new Date(startedAt).toISOString(),
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      trigger, concurrency, limit, stale_hours, episode_cap: episodeCap,
      scanned, refreshed, failed, throttled, new_episodes: newEpisodes, not_modified: notModified,
      candidates_considered: (candidates || []).length, retried_failed: retries.length,
      due_count, recommended_schedule: recommended, applied_schedule: applied,
    };
    await admin.from("app_settings").upsert({
      key: "incremental_refresh",
      value: { last_run: summary } as any,
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" });

    return json({ ok: true, ...summary, per_podcast_results: results });
  } catch (e: any) {
    return json({ error: e?.message || "error" }, 500);
  }
});
