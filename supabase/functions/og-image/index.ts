import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { safePublicFetch } from "../_shared/safe-public-fetch.ts";
// OG image edge function: SVG card for podcast/episode/site sharing.
// Dynamic SVG response cached by CDN. No external deps.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FONT_STACK = "Inter, -apple-system, system-ui, sans-serif";

function escapeXml(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = (text || "").trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) { current = w; continue; }
    if (current.length + 1 + w.length > maxChars) {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    } else {
      current += " " + w;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[lines.length - 1] = lines[lines.length - 1].replace(/\s+\S*$/, "") + "…";
  }
  return lines;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const kind = (url.searchParams.get("kind") || "site").slice(0, 20);
  const title = (url.searchParams.get("title") || "Podiverzum — Find it. Hear it.").slice(0, 160);
  const subtitle = (url.searchParams.get("subtitle") || "").slice(0, 120);
  const requestedImage = (url.searchParams.get("image") || "").trim();
  const podcastSlug = (url.searchParams.get("podcast_slug") || "").trim().slice(0, 140);
  const episodeId = (url.searchParams.get("episode_id") || "").trim().slice(0, 64);

  const W = 1200;
  const H = 630;

  const titleLines = wrapText(title, kind === "site" ? 30 : 32, 3);
  const titleFontSize = titleLines.length >= 3 ? 56 : titleLines.length === 2 ? 64 : 72;

  // Resolve cover image strictly from catalog records stored in our database;
  // never issue outbound fetches to arbitrary caller-supplied URLs.
  let verifiedImageUrl = "";
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
  const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (SUPABASE_URL && ANON_KEY && (podcastSlug || episodeId || requestedImage)) {
    try {
      const sb = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
      if (episodeId && /^[0-9a-f-]{36}$/i.test(episodeId)) {
        const { data: ep } = await sb
          .from("episodes")
          .select("image_url, podcasts(image_url)")
          .eq("id", episodeId)
          .maybeSingle();
        const candidate = (ep as any)?.image_url || (ep as any)?.podcasts?.image_url || "";
        if (typeof candidate === "string" && /^https?:\/\//i.test(candidate)) verifiedImageUrl = candidate;
      } else if (podcastSlug) {
        const { data: pod } = await sb
          .from("podcasts")
          .select("image_url")
          .eq("slug", podcastSlug)
          .maybeSingle();
        if (pod?.image_url && /^https?:\/\//i.test(pod.image_url)) verifiedImageUrl = pod.image_url;
      } else if (requestedImage && /^https?:\/\//i.test(requestedImage)) {
        const { data: byImg } = await sb
          .from("podcasts")
          .select("image_url")
          .eq("image_url", requestedImage)
          .limit(1)
          .maybeSingle();
        if (byImg?.image_url) {
          verifiedImageUrl = byImg.image_url;
        } else {
          const { data: bySpot } = await sb
            .from("podcasts")
            .select("spotify_image_url")
            .eq("spotify_image_url", requestedImage)
            .limit(1)
            .maybeSingle();
          if (bySpot?.spotify_image_url) verifiedImageUrl = bySpot.spotify_image_url;
        }
      }
    } catch { /* ignore — render without cover */ }
  }

  // Fetch + base64 the verified catalog cover so it embeds (one network hop, cached at CDN)
  let coverDataUri = "";
  if (verifiedImageUrl && /^https?:\/\//.test(verifiedImageUrl)) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const r = await safePublicFetch(verifiedImageUrl, { signal: ctrl.signal });
      clearTimeout(t);
      const rawCt = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const ct = /^image\/(png|jpeg|jpg|webp|gif)$/.test(rawCt) ? rawCt : "";
      if (r.ok && ct) {
        const buf = new Uint8Array(await r.arrayBuffer());
        if (buf.byteLength < 800_000) {
          let bin = "";
          for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
          coverDataUri = `data:${ct};base64,${btoa(bin)}`;
        }
      }
    } catch { /* ignore — render without cover */ }
  }

  const coverSize = 360;
  const coverX = 80;
  const coverY = (H - coverSize) / 2;

  const textX = coverDataUri ? coverX + coverSize + 60 : 80;
  const textW = W - textX - 80;

  const titleSvg = titleLines
    .map((line, i) => `<text x="${textX}" y="${260 + i * (titleFontSize + 12)}" font-family="${FONT_STACK}" font-weight="800" font-size="${titleFontSize}" fill="#ffffff">${escapeXml(line)}</text>`)
    .join("");

  const subtitleSvg = subtitle
    ? `<text x="${textX}" y="220" font-family="${FONT_STACK}" font-weight="600" font-size="28" fill="#a3a3a3" letter-spacing="2">${escapeXml(subtitle.toUpperCase())}</text>`
    : "";

  const coverSvg = coverDataUri
    ? `<defs>
         <clipPath id="coverClip">
           <rect x="${coverX}" y="${coverY}" width="${coverSize}" height="${coverSize}" rx="20" />
         </clipPath>
       </defs>
       <image href="${coverDataUri}" x="${coverX}" y="${coverY}" width="${coverSize}" height="${coverSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#coverClip)" />
       <rect x="${coverX}" y="${coverY}" width="${coverSize}" height="${coverSize}" rx="20" fill="none" stroke="#ffffff22" stroke-width="2"/>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0a0a0a" />
        <stop offset="100%" stop-color="#1a0b1f" />
      </linearGradient>
      <radialGradient id="glow" cx="0.85" cy="0.15" r="0.7">
        <stop offset="0%" stop-color="#ff2e63" stop-opacity="0.35" />
        <stop offset="60%" stop-color="#ff2e63" stop-opacity="0.05" />
        <stop offset="100%" stop-color="#ff2e63" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect width="${W}" height="${H}" fill="url(#glow)"/>
    ${coverSvg}
    ${subtitleSvg}
    ${titleSvg}
    <g transform="translate(${textX}, ${H - 90})">
      <circle cx="14" cy="14" r="5" fill="#ff2e63"/>
      <text x="32" y="20" font-family="${FONT_STACK}" font-weight="700" font-size="26" fill="#ffffff" letter-spacing="0.5">PODIVERZUM</text>
      <text x="32" y="50" font-family="${FONT_STACK}" font-weight="500" font-size="18" fill="#9ca3af">Find it. Hear it.</text>
    </g>
  </svg>`;

  return new Response(svg, {
    headers: {
      ...corsHeaders,
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
});
