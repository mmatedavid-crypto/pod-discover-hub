// trendradar-websub-callback — the one public endpoint of the TrendRadar discovery: the Google hub's
// verification calls and signed new-video notifications for watched YouTube channels.
// External webhook auth (per-subscription capability in the URL + HMAC of the body) replaces
// denyUntrustedCaller here only. It queues sightings and answers; it never calls an API or fetches a URL.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { handleWebsubRequest } from "../_shared/trendradar-websub.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  try {
    return await handleWebsubRequest(req, {
      lookup: async (c) => {
        const { data, error } = await sb.from("trendradar_channel_watch").select("callback_token,hub_secret,active").eq("youtube_channel_id", c).maybeSingle();
        if (error) throw new Error("lookup_failed");
        return data as any;
      },
      verify: async (c, mode, lease) => {
        const { data, error } = await sb.rpc("trendradar_websub_verify_v1", { p_channel: c, p_mode: mode, p_lease_seconds: lease });
        if (error) throw new Error("verify_failed");
        return data === true;
      },
      notify: async (c, items) => {
        const { error } = await sb.rpc("trendradar_websub_notify_v1", { p_channel: c, p_items: items });
        if (error) throw new Error("notify_failed");
      },
      badSignature: async (c) => { await sb.rpc("trendradar_websub_bad_signature_v1", { p_channel: c }); },
    });
  } catch (e) {
    console.error("trendradar-websub-callback", String((e as Error)?.message || e).slice(0, 80)); // no URL, token or body
    return new Response("temporarily unavailable", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
  }
});
