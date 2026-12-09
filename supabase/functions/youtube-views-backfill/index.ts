import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// youtube-views-backfill — refreshes youtube_view_count on confirmed episode_youtube_links
// Batches ≤50 video IDs per videos.batchGetStats call (statistics-only quota, 1 unit/call).
// No videos.list fallback; a video the API omits keeps its stored count.
import { fetchVideoViewCounts } from "../_shared/youtube-batch-stats.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const YT_KEY = Deno.env.get("YOUTUBE_API_KEY");

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "youtube-views-backfill"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const limit = Math.min(Number(body.limit) || 2000, 5000);
    const mode: "missing" | "refresh" | "all" = body.mode || "missing";
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);

    // Pick rows to update
    let q = sb
      .from("episode_youtube_links")
      .select("id, youtube_video_id, youtube_view_count, metadata_refreshed_at")
      .eq("status", "confirmed")
      .not("youtube_video_id", "is", null);
    if (mode === "missing") q = q.is("youtube_view_count", null);
    else if (mode === "refresh") {
      const cutoff = new Date(Date.now() - 7 * 86400_000).toISOString();
      // View counts are observation-only metadata: they use metadata_refreshed_at,
      // never updated_at (that would look like a source change downstream).
      q = q.or(`youtube_view_count.is.null,metadata_refreshed_at.is.null,metadata_refreshed_at.lt.${cutoff}`);
    }
    const { data: rows, error } = await q.limit(limit);
    if (error) throw error;
    if (!rows?.length) {
      return json({ ok: true, processed: 0, updated: 0, mode });
    }

    // Dedupe by video_id
    const byVid = new Map<string, string>(); // videoId -> link id (last one wins)
    for (const r of rows) byVid.set(r.youtube_video_id!, r.id);
    const videoIds = [...byVid.keys()];

    let updated = 0;
    let notFound = 0;
    let invalid = 0;
    let apiCalls = 0;
    let lastError = "";

    for (let i = 0; i < videoIds.length; i += 50) {
      const chunk = videoIds.slice(i, i + 50);
      const res = await fetchVideoViewCounts(chunk, YT_KEY);
      apiCalls++;
      if (!res.ok) {
        lastError = res.error; // sanitized: status + reason only, never the key or URL
        console.error("yt batchGetStats failed", res.error);
        if (res.stop) {
          return json({ ok: false, error: "youtube_quota_or_auth", status: res.status, detail: res.error, processed: i, updated, api_calls: apiCalls, mode }, 500);
        }
        continue;
      }
      // Real counts only (0 is a real count). The link must still be the same confirmed pair.
      for (const [vid, views] of res.views) {
        const { error: upErr } = await sb
          .from("episode_youtube_links")
          .update({ youtube_view_count: views, metadata_refreshed_at: new Date().toISOString() })
          .eq("id", byVid.get(vid)!)
          .eq("status", "confirmed")
          .eq("youtube_video_id", vid);
        if (!upErr) updated++;
      }
      // Omitted (deleted/private) or unusable counts: nothing is written — no made-up
      // zero, the stored count stays, and the row is not marked as freshly measured.
      notFound += res.missing.length;
      invalid += res.invalid.length;
    }

    return json({ ok: true, processed: videoIds.length, updated, not_found: notFound, invalid, api_calls: apiCalls, last_error: lastError, mode });
  } catch (e: any) {
    console.error("youtube-views-backfill error", e);
    return json({ ok: false, error: String(e?.message || e) }, 500);
  }
});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
