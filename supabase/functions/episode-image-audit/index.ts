// Measures the real size of episode images for a small, bounded set of episodes
// and stores the result in episode_image_audit (read by prerender and the site
// to pick one consistent share image). Never runs in a visitor request.
//
// POST { limit?: number (≤30), episode_ids?: string[] }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
import { safePublicFetch } from "../_shared/safe-public-fetch.ts";
import { readImageDimensions } from "../_shared/image-dimensions.ts";
import { classifyImageWidth, cleanImageUrl, selectEpisodeEditorialImage, type ImageCheck, type ImageSource } from "../_shared/episode-editorial-image.ts";

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 8_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function measure(url: string, source: ImageSource): Promise<ImageCheck> {
  try {
    const res = await safePublicFetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "PodiverzumImageAudit/1.0 (+https://podiverzum.hu)", Accept: "image/*" },
    });
    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() || null;
    if (!res.ok || !res.body) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      return { url, source, status: "failed", content_type: contentType, error: `http_${res.status}` };
    }
    const reader = res.body.getReader();
    let buf = new Uint8Array(0);
    let dims = null as ReturnType<typeof readImageDimensions>;
    while (buf.length < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      const next = new Uint8Array(buf.length + value.length);
      next.set(buf); next.set(value, buf.length);
      buf = next;
      dims = readImageDimensions(buf);
      if (dims) break;
    }
    try { await reader.cancel(); } catch { /* ignore */ }
    if (!dims) return { url, source, status: "failed", content_type: contentType, bytes: buf.length, error: "undecodable" };
    return { url, source, status: classifyImageWidth(dims.width), width: dims.width, height: dims.height, content_type: contentType || `image/${dims.type}`, bytes: buf.length };
  } catch (e) {
    return { url, source, status: "failed", error: String((e as Error)?.message || e).slice(0, 120) };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  { const denied = await denyUntrustedCaller(req, "episode-image-audit"); if (denied) return denied; }
  let body: any = {};
  try { body = await req.json(); } catch { /* empty body */ }
  const limit = Math.max(1, Math.min(30, Number(body?.limit) || 24));
  const ids = Array.isArray(body?.episode_ids) ? body.episode_ids.filter((v: unknown) => typeof v === "string" && UUID.test(v)).slice(0, 30) : [];
  if (Array.isArray(body?.episode_ids) && ids.length !== body.episode_ids.length) return json({ error: { episode_ids: ["invalid id"] } }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const sel = "id, slug, image_url, published_at, podcasts!inner(slug, image_url, language_decision)";
  let rows: any[] = [];
  if (ids.length) {
    const { data, error } = await admin.from("episodes").select(sel).in("id", ids);
    if (error) return json({ error: error.message }, 500);
    rows = data || [];
  } else {
    const base = () => admin.from("episodes").select(sel).eq("podcasts.language_decision", "accept_hungarian")
      .lte("published_at", new Date().toISOString()).order("published_at", { ascending: false, nullsFirst: false });
    const half = Math.ceil(limit / 2);
    const [own, showOnly] = await Promise.all([
      base().not("image_url", "is", null).limit(half * 4),
      base().is("image_url", null).limit(half * 4),
    ]);
    if (own.error || showOnly.error) return json({ error: (own.error || showOnly.error)!.message }, 500);
    // One episode per show so the sample is not a single feed.
    const pick = (list: any[], n: number) => {
      const seen = new Set<string>(); const out: any[] = [];
      for (const r of list) { const k = r.podcasts?.slug; if (seen.has(k)) continue; seen.add(k); out.push(r); if (out.length >= n) break; }
      return out;
    };
    rows = [...pick(own.data || [], half), ...pick(showOnly.data || [], limit - half)];
  }

  const { data: links } = rows.length
    ? await admin.from("episode_youtube_links").select("episode_id, youtube_video_id").eq("status", "confirmed").in("episode_id", rows.map((r) => r.id))
    : { data: [] as any[] };
  const ytByEpisode = new Map<string, string>();
  for (const l of links || []) if (/^[\w-]{11}$/.test(String(l.youtube_video_id || ""))) ytByEpisode.set(l.episode_id, l.youtube_video_id);

  const cache = new Map<string, Promise<ImageCheck>>();
  const once = (url: string, source: ImageSource) => {
    const k = `${source}|${url}`;
    if (!cache.has(k)) cache.set(k, measure(url, source));
    return cache.get(k)!;
  };

  const results: any[] = [];
  for (let i = 0; i < rows.length; i += 6) {
    await Promise.all(rows.slice(i, i + 6).map(async (r) => {
      const ep = cleanImageUrl(r.image_url);
      const pod = cleanImageUrl(r.podcasts?.image_url);
      const yt = ytByEpisode.get(r.id);
      const jobs: Promise<ImageCheck>[] = [];
      if (ep) jobs.push(once(ep, "episode"));
      if (pod && pod !== ep) jobs.push(once(pod, "podcast"));
      // The video image counts only after it is really fetched and measured ≥1200px.
      if (yt) jobs.push(once(`https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`, "youtube_confirmed"));
      const checks = await Promise.all(jobs);
      const { error } = await admin.from("episode_image_audit").upsert({ episode_id: r.id, checks, checked_at: new Date().toISOString() });
      const selected = selectEpisodeEditorialImage({ episodeImage: r.image_url, podcastImage: r.podcasts?.image_url, checks });
      results.push({
        episode_id: r.id, path: `/podcast/${r.podcasts?.slug}/${r.slug}`, has_own_image: !!ep, saved: !error,
        selected, checks: checks.map((c) => ({ source: c.source, status: c.status, width: c.width ?? null, height: c.height ?? null, content_type: c.content_type ?? null, error: c.error ?? null })),
      });
    }));
  }
  const count = (f: (r: any) => boolean) => results.filter(f).length;
  return json({
    ok: true, audited: results.length,
    selected_large: count((r) => Number(r.selected.width) >= 1200),
    selected_small: count((r) => r.selected.width && Number(r.selected.width) < 1200),
    selected_unknown: count((r) => r.selected.url && !r.selected.width),
    no_image: count((r) => !r.selected.url),
    by_source: { episode: count((r) => r.selected.source === "episode"), youtube_confirmed: count((r) => r.selected.source === "youtube_confirmed"), podcast: count((r) => r.selected.source === "podcast") },
    results,
  });
});
