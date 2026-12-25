/**
 * Podiverzum bot prerender Worker
 * ---------------------------------
 * - Detects AI/SEO crawler User-Agents
 * - For matched routes: serves prerendered HTML from Supabase edge fn
 *   (cached 24h via Cache API)
 * - Everything else: passthrough to Lovable origin
 *
 * Bind this Worker to:  podiverzum.hu/*  and  www.podiverzum.hu/*
 *
 * No environment variables required — origin and prerender URL are constants.
 */

const PRERENDER_ENDPOINT =
  "https://yoxewklaybougzpmzvkg.supabase.co/functions/v1/prerender";
const PODCAST_REDIRECT_RPC =
  "https://yoxewklaybougzpmzvkg.supabase.co/rest/v1/rpc/resolve_podcast_redirect_v1";
const SUPABASE_PUBLISHABLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlveGV3a2xheWJvdWd6cG16dmtnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1ODAxNDAsImV4cCI6MjA5NDE1NjE0MH0.R5tBT9VgFqWPvd5AYPIb16vJXmB7c116MSMfAuogwv8";

// Verified lossless duplicate show aliases (alias_slug -> canonical_slug).
// Generated verbatim from public.podcast_canonical_mappings WHERE status = 'active'.
// Drives zero-latency single-hop 301s for both humans and bots; episode URLs on
// these aliases resolve exact canonical slugs via edge-cached RPC (unmatched -> 404).
const DUPLICATE_PODCAST_ALIASES = {
  "a-jovo-hangjai-generaciok-talalkozasa-2": "a-jovo-hangjai-generaciok-talalkozasa",
  "a-maria-ut-podcast-csatornaja-8b0d": "a-maria-ut-podcast-csatornaja",
  "adatepitesz-a-magyar-data-podcast-1": "adatepitesz-a-magyar-data-podcast",
  "adatepitesz-a-magyar-data-podcast-2": "adatepitesz-a-magyar-data-podcast",
  "adatepitesz-a-magyar-data-podcast-cf9b": "adatepitesz-a-magyar-data-podcast",
  "alley-oop": "alley-oop-3",
  "alley-oop-1": "alley-oop-3",
  "alley-oop-2": "alley-oop-3",
  "alley-oop-4": "alley-oop-3",
  "booklove-podcast-d89a": "booklove-podcast",
  "csonkamagyarorszag-tilos-radio-podcast--3885": "csonkamagyarorszag-tilos-radio-podcast",
  "deloitte-magyarorszag-0f0e": "deloitte-magyarorszag",
  "gombapresszo": "gombapresszo-1",
  "innen-es-tul": "innen-es-tul-1",
  "juhi-podcast": "juhi-podcast-9ee9",
  "kanada-banda-podcast-d17d": "kanada-banda-podcast",
  "maria-radio-magyarorszag-8dbd": "maria-radio-magyarorszag",
  "marko-es-barna": "marko-es-barna-1",
  "okosotthon-guru-muhelye-az-automatizalason-tul-fcbc": "okosotthon-guru-muhelye-az-automatizalason-tul",
  "parallaxis-univerzum-1": "parallaxis-univerzum",
  "sajat-toke": "sajat-toke-podcast",
  "igaz-tortenetek-podcaster-hu": "igaz-tortenetek",
  "podcastepizodok-az-elet-meg-minden": "az-elet-meg-minden",
  "teljes-terjedelem": "tt-extra",
  "vipcast-podcast-powered-by-media1": "vipcast-hu-powered-by-media1",
  "xabcast": "xab-es-baratai-gadgetcast",
  "szaval-a-jo-oreg-csallokozi-7b0a": "szaval-a-jo-oreg-csallokozi",
  "vipcast-hu-powered-by-media1-1": "vipcast-hu-powered-by-media1",
  "zartosztaly-podcast-1": "zartosztaly-podcast",
};

// Single exact permanently removed episode URL: return HTTP 410 Gone for all UAs (mobile, desktop, bots).
const GONE_EXACT_PATHS = new Set([
  "/podcast/szelsokozep/valtozas-es-batorsag-coming-out-szelsokozep-produkcio",
]);

const ACTIVE_SHOW_TRIAL_V2_SLUGS = new Set([
  "regen-minden-jobb-volt",
  "100-no-telex",
  "necces",
  "leak",
  "ki-merem-mondani",
  "gepesz-hangoskonyv",
  "vilagrend",
  "hihetetlen-tortenelem-podcast",
  "hetivalasz",
  "greendex",
  "green-policy-center",
  "kalandvagybol",
  "meselj-anyukam",
  "doktor-kossuth",
  "vilagszam-inforadio-infostart-hu",
  "erste-befcast",
  "a-reformatus-podcast",
  "bankmonitor-podcast",
  "bochkor",
  "szabkerdebrecen",
  "buntenyek-podcast",
  "agytagito-podcast",
  "tamasz-es-talpko",
  "kifogasoknelkul-uzleti-podcast",
  "jatszoter-a-jatekrol-egy-gyermekpszichologus-szemevel",
  "kosz-jo-l-vagyok",
  "pogi-podcast",
  "kofeszt-podcast-viakultura",
  "anno-budapest",
  "vilagnezet",
  "keresztkerdesek",
  "danko-radio-podcast",
  "korkapcsolas-tilos-radio-podcast",
  "anya",
  "meg-egy-filmes-podcast",
  "dawn-tempo-tilos-radio-podcast",
  "a-tudas-es-a-hatalom-tilos-radio-podcast",
  "agnus-radio",
  "alany-allitmany-24-hu",
  "tippmix",
  "csak-szabadon-podcast",
  "biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval",
  "felsotet",
  "debreceni-hirszemle",
  "dr-balsai-tamas-es-a-perfect-smile-fogaszat-csapatanak-hivatalos-podcast-csatorn",
  "keddi-mese",
  "filmhu-podcast",
  "jozanparaszt",
  "hello-anyukam",
  "konyvtarsak-podcast",
  "klikktalk",
  "konyvpercek-inforadio-infostart-hu",
  "letelem-a-wwf-magyarorszag-zold-podcastja",
  "mahlzeit-podcast",
  "spontanistak-podcast",
  "plug-lay-tilos-radio-podcast",
  "pfs-kavezaccbol-aktualis-gazdasagi-temak-erthetoen",
  "vigh-vanda-musora-enido-a-lelekter",
  "stabilan-no-i-rose-pilates-podcast",
  "vele-jarok",
  "airbulance-podcast",
  "kockakor-podcast",
  "porkolab-gyongyi",
  "u2vibe-ne-kamuzz",
  "kontroll-eljott-az-ideje",
  "3-1-podcast",
  "bukso",
  "jezus-ovasai-es-tanacsai-a-vegidoben-eloknek",
  "lazan-es-tudatosan-podcast",
  "gephaz-koppintson-rank",
  "magyar-hang-podcastok",
  "a-belso-idegen-podcast-meszaros-imrevel",
  "and1-nba-podcast",
  "a-megtervezett-valosag-tilos-radio-podcast",
  "napi-biblia-elvitelre",
  "anyanyelve-meg-mindig-magyar",
  "epitesi-terulet-tilos-radio-podcast",
  "aranyklinika-podcast",
  "arteria",
  "az-elet-meg-minden",
  "az-en-kek-zonam",
  "harmoniaszoba",
  "jar-a-kremes",
  "brandradar-podcast",
  "budapest-eklektik-tilos-radio-podcast",
  "cekla-tilos-radio-podcast",
  "filmbaratok-podcast",
  "fintech-vilaga",
  "igehirdetesek-angliai-magyar-reformatus-egyhaz",
  "csenge-te-olvastad",
  "csodalatos-40-podcast",
  "hifi-budapest-hifi-japan-hifi-thai-tilos-radio-podcast",
  "deli-front-tilos-radio-podcast",
  "penz-beszel",
  "energiavilag-inforadio-infostart-hu",
  "fovarosi-mozaik-inforadio-infostart-hu",
  "due-mediahalozat",
  "forbes-deal",
  "ricscast-c061",
  "jezus-kovetese-kompromisszumok-nelkul",
  "hatvanon-tul",
  "felutes-zenei-podcast",
  "moped-mozgasban-a-pedagogia",
  "haromharmad-24-hu",
  "ingatlan-fm-otthonra-hangolva",
  "gerilla-karrier-podcast",
  "portfolio-checklist",
  "hack-es-langos",
  "hajrazoldek",
  "hangosito",
  "hazugyvitel-podcast",
  "hetes-inforadio-infostart-hu",
  "napfenyes-ut-sunlit-path",
  "retropajzs-egyesulet-s-podcast",
  "kaoszkapitany-kalandjai-a-szemlelodes-osvenyen-tilos-radio-podcast",
  "jo-estet-vajdasag",
  "magyar-filmek-atol-cettig",
  "kerdesben-podcast",
  "koparade",
  "kozos-koltseg",
  "lirastudok",
  "magabiztos-szulok-podcast",
  "mi-marad-utanunk",
  "penzugyi-piaci-elemzesek-kereskedoknek-crystal-ball-markets",
  "sport-klub",
  "negysarok-powered-by-otp-ingatlanpont",
  "rokamaj-bors-richarddal",
  "take-it-easy-tilos-radio-podcast",
  "mupa-podcast",
  "nezz-szembe-onmagaddal-a-personalguide-podcastja",
  "spakli21",
  "osi-pecset",
  "noszinten-podcast",
  "orak-kerdese",
  "orszagos-szechenyi-konyvtar",
  "popkult",
  "reflexpodcast",
  "semmelweis-podcast",
  "spiritusz-kepmas-podcast",
  "szigetszentmiklosi-baptista-gyulekezet",
]);

const ACTIVE_SHOW_TRIAL_SLUGS = new Set([
  "ziccer-24-hu",
  "juhi-podcast-9ee9",
  "sajat-toke-podcast",
  "marko-es-barna-1",
  "nem-futball-calcio",
  "neked-ugatok",
  "sinoa-podcast",
  "filmklub-podcast",
  "csukas-meseradio",
  "friderikusz-podcast",
]);

async function resolveAliasEpisodeRedirect(aliasSlug, episodeSlug, origin) {
  const cache = caches.default;
  const cacheKey = new Request(
    `${origin}/__podi_alias_ep_redir/v1/${encodeURIComponent(aliasSlug)}/${encodeURIComponent(episodeSlug)}`,
    { method: "GET" }
  );
  const cached = await cache.match(cacheKey);
  if (cached) {
    const txt = await cached.text();
    return txt || null;
  }
  try {
    const resp = await fetch(PODCAST_REDIRECT_RPC, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({
        p_podcast_slug: aliasSlug,
        p_episode_slug: episodeSlug,
        p_year: null,
        p_page: null,
      }),
    });
    if (!resp.ok) return null;
    const rows = await resp.json();
    const redirectPath = Array.isArray(rows) && rows[0] && typeof rows[0].redirect_path === "string"
      ? rows[0].redirect_path
      : "";
    await cache.put(
      cacheKey,
      new Response(redirectPath, {
        status: 200,
        headers: { "Cache-Control": redirectPath ? "public, max-age=86400" : "public, max-age=300" },
      })
    );
    return redirectPath || null;
  } catch (_e) {
    return null;
  }
}
const SITEMAP_CACHE_TTL_SECONDS = 900;
const NEWS_SITEMAP_CACHE_TTL_SECONDS = 300;
const INDEXNOW_KEY = "cd4aa0ff3daa6bff678ed60d1431affc45fcf9ef72ff14c90613492dc7c32f6a";
const INDEXNOW_KEY_PATH = `/${INDEXNOW_KEY}.txt`;
const ROBOTS_TXT = `# Podiverzum robots policy.
# Served directly by the Cloudflare Worker so Cloudflare Managed robots rules
# cannot inject contradictory AI crawler blocks.

User-agent: *
Allow: /
Disallow: /admin
Disallow: /admin/
Disallow: /admin-bootstrap
Disallow: /growth-status
Disallow: /auth
Disallow: /belepes
Content-Signal: search=yes,ai-input=yes,ai-train=no

User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: Googlebot-News
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: GPTBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: DuckDuckBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

Sitemap: https://podiverzum.hu/sitemap.xml
Sitemap: https://podiverzum.hu/news-sitemap.xml
Host: podiverzum.hu
`;

// Lovable origin host (proxied via Cloudflare). Workers route runs BEFORE
// the proxy returns, so we just `fetch(request)` to passthrough.
//
// Bot UA detection — must be lowercased before matching.
const BOT_UAS = [
  // AI crawlers (this is the main reason we're doing this)
  "gptbot",
  "oai-searchbot",
  "chatgpt-user",
  "claude-web",
  "claudebot",
  "claude-user",        // Claude user-initiated fetches (no "bot" substring)
  "claude-searchbot",
  "anthropic-ai",
  "perplexitybot",
  "perplexity-user",
  "google-extended",
  "youbot",
  "ccbot", // Common Crawl, used as training data
  "cohere-ai",
  "diffbot",
  "bytespider",
  "amazonbot",
  "applebot-extended",
  // Classic SEO + social previews (helps when JS isn't executed)
  "googlebot",
  "bingbot",
  "duckduckbot",
  "yandexbot",
  "baiduspider",
  "facebookexternalhit",
  "facebookbot",
  "twitterbot",
  "linkedinbot",
  "slackbot",
  "discordbot",
  "telegrambot",
  "whatsapp",
  "embedly",
  "pinterest",
  "redditbot",
  "instagram",          // Instagram DM / in-app link preview fetcher
  "iframely",           // Used by several DM/preview services
  "skypeuripreview",
  "viber",
  "snapchat",
  "tumblr",
  "vkshare",
  "applebot",           // iMessage link previews
  "google-pagerenderer",

];

// Generic bot signal: substring "bot", "crawler", "spider", or non-browser fetch UAs.
const GENERIC_BOT_RE = /(bot|crawler|spider|crawl|preview|fetch|httpclient|http-client|python-requests|libwww|wget|curl|go-http|java\/|okhttp|axios|node-fetch|undici|ruby|httpie|scrapy|headlesschrome|phantomjs|puppeteer|playwright)/i;
function isBot(ua) {
  if (!ua) return true; // empty UA → treat as bot for safety on /jelentes/
  const s = ua.toLowerCase();
  if (BOT_UAS.some((b) => s.includes(b))) return true;
  if (GENERIC_BOT_RE.test(s)) return true;
  return false;
}

// Routes we know how to prerender. Anything else falls back to origin.
// AI assistants that fetch pages for a person's question (not training crawlers):
// on /kereses they get the same full-quality search as people.
const AI_ASSISTANT_UAS = [
  "chatgpt-user", "oai-searchbot", "claude-user", "claude-searchbot", "claude-web",
  "perplexity-user", "perplexitybot", "youbot", "duckassistbot", "mistralai-user",
  "meta-externalfetcher", "googleagent", "google-notebooklm", "gemini",
];
function isAiAssistant(ua) {
  const s = (ua || "").toLowerCase();
  return AI_ASSISTANT_UAS.some((b) => s.includes(b));
}
function normalizeSearchQ(raw) {
  return String(raw || "").replace(/\s+/g, " ").trim().slice(0, 200);
}

function shouldPrerender(pathname) {
  if (pathname === "/" || pathname === "") return true;
  // Search results (?q=) for agents/crawlers: noindex,follow list of episodes.
  if (pathname === "/kereses" || pathname === "/kereses/") return true;
  // /podcast/:slug  or  /podcast/:slug/:episode  or  /podcast/:slug/epizodok/:year (Wave 3)
  if (/^\/podcast\/[^/]+(\/[^/]+)?\/?$/.test(pathname)) return true;
  if (/^\/podcast\/[^/]+\/epizodok\/\d{4}(?:\/oldal\/[^/]+)?\/?$/.test(pathname)) return true;
  if (/^\/(category|kategoria)\/[^/]+\/?$/.test(pathname)) return true;
  // Entity routes — EN + HU aliases (topic/tema/temak, person/szemely/szemelyek,
  // company/ceg/cegek, szervezetek, partok, ticker, ingredient/hozzavalo).
  // Critical for FB/IG/X share previews.
  if (/^\/(topic|tema|temak|person|szemely|szemelyek|company|ceg|cegek|szervezetek|partok|ticker|ingredient|hozzavalo)\/[^/]+\/?$/.test(pathname)) return true;
  // Wave 3: /temak/:slug/:year  AND  /temak/:a-es-:b is already matched above
  if (/^\/temak\/[^/]+\/\d{4}\/?$/.test(pathname)) return true;
  // Wave 3: /szemelyek/:slug/temak/:topic  AND  /szervezetek/:slug/temak/:topic
  if (/^\/(szemelyek|szervezetek)\/[^/]+\/temak\/[^/]+\/?$/.test(pathname)) return true;
  // Mood collections (HU-only route)
  if (/^\/hangulatok\/[^/]+\/?$/.test(pathname)) return true;
  // Te Podiverzumod megosztott eredmény — FB/IG/X share preview-hoz
  if (/^\/te-podiverzumod\/eredmeny\/[^/]+\/?$/.test(pathname)) return true;
  // Sajtó / kutatási jelentések — AI ügynökök is feldolgozhatják
  if (/^\/jelentes\/[^/]+\/?$/.test(pathname)) return true;
  // Podiverzum Heti weekly column (hub + per-week article)
  if (pathname === "/heti" || /^\/heti\/[^/]+\/?$/.test(pathname)) return true;
  // Hub / index pages (publikus, indexelendő listák) — Googlebot itt fedezi fel
  // a mély entity-linkeket. Pontos egyezés trailing-slash toleranciával.
  const HUB_PATHS = new Set([
    "/temak", "/szemelyek", "/cegek", "/partok", "/hangulatok",
    "/kategoriak", "/toplista", "/uj-podcastok", "/napi",
    "/rolunk", "/sajto", "/modszertan", "/intelligence",
    "/adatvedelem", "/feltetelek", "/kapcsolat", "/szerkesztoseg",
  ]);
  const stripped = pathname.endsWith("/") && pathname.length > 1
    ? pathname.slice(0, -1)
    : pathname;
  if (HUB_PATHS.has(stripped)) return true;
  return false;
}


// Hard-404 these scanner paths regardless of UA. Conservative — no app routes match.
const SCANNER_PATH_REGEX =
  /^\/(wp-admin|wp-login|wp-content|wp-includes|wp-json|xmlrpc\.php|\.env|\.git|\.aws|\.ssh|\.docker|\.vscode|\.idea|phpmyadmin|pma|mysql|adminer|config\.php|configuration\.php|backup|backups|dump|dumps|\.bak|\.sql|\.zip|\.tar|\.tgz|cgi-bin|cgi|owa|autodiscover|ecp|exchange|boaform|HNAP1|hudson|jenkins|solr|jmx-console|manager\/html|actuator|console|telescope|debug|server-status|server-info|api\/login|api\/v1\/login)(\/|$|\.)/i;

// Origin fallback that guarantees a self-referencing canonical.
// The SPA shell ships without a static canonical, so any route the prerender
// cannot build (unbuilt hubs, gated topics/organizations) used to reach Google
// as an identical canonical-less document. Google then clustered those URLs
// onto one page ("Alternate page with proper canonical tag"). Injecting the
// request's own URL keeps every route self-canonical; the client-side SEO
// helper updates this same tag, so no duplicate tag is produced.
async function originFallback(request, url) {
  const response = await fetch(request);
  if (request.method !== "GET") return response;
  const contentType = response.headers.get("content-type") || "";
  if (response.status !== 200 || !contentType.includes("text/html")) return response;
  let html;
  try {
    html = await response.text();
  } catch (_err) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  if (/rel=["']canonical["']/i.test(html) || !html.includes("</head>")) {
    return new Response(html, { status: response.status, headers });
  }
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
  const canonical = `https://podiverzum.hu${encodeURI(path).replace(/["'<>]/g, "")}`;
  const injected = html.replace(
    "</head>",
    `<link rel="canonical" href="${canonical}" /><meta property="og:url" content="${canonical}" /></head>`,
  );
  headers.set("X-Canonical-Injected", "1");
  return new Response(injected, { status: response.status, headers });
}

export default {
  async fetch(request, env, ctx) {
    {
      // TrendRadar B2B: unlisted direct-link page, never indexed (exact path only).
      const u = new URL(request.url);
      if (["podiverzum.hu", "www.podiverzum.hu"].includes(u.hostname) && /^\/intelligence\/trendradar\/?$/.test(u.pathname) && u.hostname === "podiverzum.hu") {
        const r = await originFallback(request, u);
        const h = new Headers(r.headers);
        h.set("X-Robots-Tag", "noindex, nofollow");
        return new Response(r.body, { status: r.status, headers: h });
      }
    }
    const url = new URL(request.url);
    const ua = request.headers.get("user-agent") || "";

    if ((request.method === "GET" || request.method === "HEAD") &&
        url.pathname === "/robots.txt") {
      return new Response(request.method === "HEAD" ? null : ROBOTS_TXT, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300, s-maxage=300",
          "X-Served-By": "worker-robots-policy",
          "X-Robots-Policy": "ai-search-friendly",
        },
      });
    }

    // One hop for browsers and crawlers, including www and legacy person aliases.
    if (["podiverzum.hu", "www.podiverzum.hu"].includes(url.hostname) &&
        /^\/(szemelyek|szemely|person)\/vereb-pisti\/?$/.test(url.pathname)) {
      return new Response(null, { status: 301, headers: {
        Location: `https://podiverzum.hu/szemelyek/vereb-istvan${url.search}`,
        "Cache-Control": "public, max-age=86400", "X-Redirect": "verified-person-alias-301",
      } });
    }

    // Permanent HTTP 410 Gone for the exact removed episode URL across all devices/UAs.
    if (["podiverzum.hu", "www.podiverzum.hu"].includes(url.hostname) &&
        GONE_EXACT_PATHS.has(url.pathname.replace(/\/+$/, ""))) {
      const html410 = `<!doctype html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Az epizód nem elérhető | Podiverzum</title><meta name="robots" content="noindex,nofollow"></head><body><main><h1>Ez az epizód már nem elérhető</h1><p>A keresett epizód eltávolításra került.</p><p><a href="https://podiverzum.hu/">Vissza a Podiverzum főoldalára</a></p></main></body></html>`;
      return new Response(request.method === "HEAD" ? null : html410, {
        status: 410,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=86400, s-maxage=86400",
          "X-Robots-Tag": "noindex, nofollow",
          "X-Served-By": "worker-exact-410",
        },
      });
    }

    // One-hop HTTP 301 redirects for verified duplicate shows, archives, and mapped episodes (human + bot).
    if (["podiverzum.hu", "www.podiverzum.hu"].includes(url.hostname) && url.pathname.startsWith("/podcast/")) {
      const trimmedPath = url.pathname.replace(/\/+$/, "");
      const segs = trimmedPath.split("/").filter(Boolean);
      if (segs[0] === "podcast" && segs.length >= 2) {
        const slug = segs[1];
        const canonicalShow = DUPLICATE_PODCAST_ALIASES[slug] || null;
        // /podcast/:alias -> /podcast/:canonical
        if (canonicalShow && segs.length === 2) {
          return new Response(null, { status: 301, headers: {
            Location: `https://podiverzum.hu/podcast/${canonicalShow}${url.search}`,
            "Cache-Control": "public, max-age=86400", "X-Redirect": "duplicate-podcast-alias-301",
          } });
        }
        // /podcast/:slug/epizodok/:year(/oldal/:page) -> canonical show & collapse /oldal/1
        if (segs[2] === "epizodok" && (segs.length === 4 || (segs.length === 6 && segs[4] === "oldal"))) {
          const yearPart = segs[3];
          const pagePart = segs.length === 6 ? segs[5] : null;
          if (/^\d{4}$/.test(yearPart) && (pagePart === null || /^[1-9]\d*$/.test(pagePart))) {
            const targetShow = canonicalShow || slug;
            const needsRedirect = Boolean(canonicalShow) || pagePart === "1";
            if (needsRedirect) {
              const suffix = pagePart && pagePart !== "1" ? `/oldal/${pagePart}` : "";
              return new Response(null, { status: 301, headers: {
                Location: `https://podiverzum.hu/podcast/${targetShow}/epizodok/${yearPart}${suffix}${url.search}`,
                "Cache-Control": "public, max-age=86400",
                "X-Redirect": canonicalShow ? "duplicate-podcast-archive-301" : "archive-page1-canonical-301",
              } });
            }
          }
        }
        // /podcast/:alias/:episodeSlug -> exact mapped canonical episode (unmatched stays 404)
        if (canonicalShow && segs.length === 3) {
          const epTarget = await resolveAliasEpisodeRedirect(slug, segs[2], url.origin);
          if (epTarget) {
            return new Response(null, { status: 301, headers: {
              Location: `https://podiverzum.hu${epTarget}${url.search}`,
              "Cache-Control": "public, max-age=86400", "X-Redirect": "duplicate-episode-alias-301",
            } });
          }
        }
      }
    }
    // Permanent www -> apex redirect (preserves path + query).
    // Runs first so no other logic (passthrough, prerender) can downgrade it to 302.
    // NOTE: podiverzum.com is a SEPARATE English site with its own DB — do NOT redirect it here.
    // Permanent 301 for legacy English entity URLs. The SPA only redirected them
    // client-side, so Google saw each one as a separate 200 duplicate page.
    {
      const legacy = url.pathname.match(/^\/(topic|tema|person|szemely|company|szervezetek|part)\/(.+)$/);
      const TARGET = { topic: "temak", tema: "temak", person: "szemelyek", szemely: "szemelyek", company: "ceg", szervezetek: "ceg", part: "ceg" };
      if (legacy) {
        return new Response(null, { status: 301, headers: {
          Location: `https://podiverzum.hu/${TARGET[legacy[1]]}/${legacy[2].replace(/\/+$/, "")}`,
          "Cache-Control": "public, max-age=86400", "X-Redirect": "legacy-entity-301" } });
      }
      // Schema.org SearchAction template crawled literally -> plain search page.
      if (url.pathname === "/kereses" && /search_term_string/.test(decodeURIComponent(url.search))) {
        return new Response(null, { status: 301, headers: { Location: "https://podiverzum.hu/kereses", "X-Redirect": "search-template-301" } });
      }
    }
    if (url.hostname === "www.podiverzum.hu") {
      const target = `https://podiverzum.hu${url.pathname}${url.search}`;
      return new Response(null, {
        status: 301,
        headers: {
          Location: target,
          "Cache-Control": "public, max-age=31536000",
          "X-Redirect": "www-to-apex-301",
        },
      });
    }

    if ((request.method === "GET" || request.method === "HEAD") &&
        url.pathname === INDEXNOW_KEY_PATH) {
      return new Response(request.method === "HEAD" ? null : INDEXNOW_KEY, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=86400, s-maxage=86400",
          "X-Served-By": "worker-indexnow-key",
        },
      });
    }

    // Permanent 301 redirects: legacy/EN aliases → canonical HU URL.
    // Eliminates "duplicate page, Google chose different canonical" in GSC.
    // NOTE: handles both bots and humans at edge so Google sees real 301s.
    const ALIAS_REDIRECTS = [
      [/^\/topic\/([^/]+)\/(\d{4})\/?$/, "/temak/$1/$2"],
      [/^\/tema\/([^/]+)\/(\d{4})\/?$/, "/temak/$1/$2"],
      [/^\/topic\/([^/]+)\/?$/, "/temak/$1"],
      [/^\/tema\/([^/]+)\/?$/, "/temak/$1"],
      [/^\/person\/([^/]+)\/temak\/([^/]+)\/?$/, "/szemelyek/$1/temak/$2"],
      [/^\/szemely\/([^/]+)\/temak\/([^/]+)\/?$/, "/szemelyek/$1/temak/$2"],
      [/^\/person\/([^/]+)\/?$/, "/szemelyek/$1"],
      [/^\/szemely\/([^/]+)\/?$/, "/szemelyek/$1"],
      [/^\/company\/([^/]+)\/temak\/([^/]+)\/?$/, "/ceg/$1/temak/$2"],
      [/^\/szervezetek\/([^/]+)\/temak\/([^/]+)\/?$/, "/ceg/$1/temak/$2"],
      [/^\/part\/([^/]+)\/temak\/([^/]+)\/?$/, "/ceg/$1/temak/$2"],
      [/^\/company\/([^/]+)\/?$/, "/ceg/$1"],
      [/^\/cegek\/([^/]+)\/?$/, "/ceg/$1"],
      [/^\/szervezetek\/([^/]+)\/?$/, "/ceg/$1"],
      [/^\/part\/([^/]+)\/?$/, "/ceg/$1"],
      [/^\/partok\/([^/]+)\/?$/, "/ceg/$1"],
      [/^\/ingredient\/([^/]+)\/?$/, "/hozzavalo/$1"],
      [/^\/moods\/([^/]+)\/?$/, "/hangulatok/$1"],
      [/^\/mood\/([^/]+)\/?$/, "/hangulatok/$1"],
      [/^\/hangulat\/([^/]+)\/?$/, "/hangulatok/$1"],
      [/^\/search\/?$/, "/kereses"],
      [/^\/categories\/?$/, "/kategoriak"],
      [/^\/category\/([^/]+)\/?$/, "/kategoria/$1"],
      [/^\/szervezetek\/?$/, "/cegek"],
      [/^\/entitasok\/?$/, "/cegek"],
      [/^\/privacy\/?$/, "/adatvedelem"],
      [/^\/terms\/?$/, "/feltetelek"],
      [/^\/about\/?$/, "/rolunk"],
      [/^\/methodology\/?$/, "/modszertan"],
      [/^\/uj\/?$/, "/uj-podcastok"],
      [/^\/new\/?$/, "/uj-podcastok"],
      [/^\/podcastok\/?$/, "/toplista"],
      [/^\/mai-valogatas\/?$/, "/napi"],
      [/^\/daily\/?$/, "/napi"],
      [/^\/heti-valogatas(\/[^/]+)?\/?$/, "/heti"],
      [/^\/contact\/?$/, "/kapcsolat"],
      [/^\/moods\/?$/, "/hangulatok"],
      [/^\/vibe\/?$/, "/te-podiverzumod"],
      [/^\/b2b\/?$/, "/intelligence"],
      [/^\/mediafigyeles\/?$/, "/intelligence"],
      [/^\/toplist\/?$/, "/toplista"],
    ];
    for (const [re, target] of ALIAS_REDIRECTS) {
      const m = url.pathname.match(re);
      if (m) {
        const dest = target.replace("$1", m[1] || "").replace("$2", m[2] || "");
        return new Response(null, {
          status: 301,
          headers: {
            Location: `https://podiverzum.hu${dest}${url.search}`,
            "Cache-Control": "public, max-age=31536000",
            "X-Redirect": "alias-to-canonical-301",
          },
        });
      }
    }


    // Podiverzum Heti RSS feed → Supabase edge function `heti-rss`.
    // Public, no auth. Served as application/rss+xml. UA-independent.
    if ((request.method === "GET" || request.method === "HEAD") &&
        url.pathname === "/heti/rss.xml") {
      const fnUrl = "https://yoxewklaybougzpmzvkg.supabase.co/functions/v1/heti-rss";
      try {
        const upstream = await fetch(fnUrl, {
          cf: { cacheTtl: 900, cacheEverything: true },
          headers: { "User-Agent": "podiverzum-cf-worker" },
        });
        if (!upstream.ok) return fetch(request);
        return new Response(request.method === "HEAD" ? null : upstream.body, {
          status: 200,
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Cache-Control": "public, max-age=900, s-maxage=900",
            "X-Served-By": "worker-heti-rss-proxy",
          },
        });
      } catch (_e) {
        return fetch(request);
      }
    }

    // Sitemap proxy → Supabase Storage `sitemaps` bucket.
    // `refresh-sitemap` edge function regenerates lite sitemaps every 15 minutes;
    // news-sitemap gets a shorter edge cache so fresh publisher episodes can
    // reach Google quickly without hammering Storage.
    if ((request.method === "GET" || request.method === "HEAD") &&
        (url.pathname === "/sitemap.xml" ||
         url.pathname === "/news-sitemap.xml" ||
         /^\/sitemaps\/[a-z0-9_-]+\.xml$/i.test(url.pathname))) {
      const objectPath = url.pathname === "/sitemap.xml"
        ? "sitemap.xml"
        : url.pathname === "/news-sitemap.xml"
          ? "news-sitemap.xml"
          : url.pathname.replace(/^\/sitemaps\//, "");
      const cacheTtl = url.pathname === "/news-sitemap.xml"
        ? NEWS_SITEMAP_CACHE_TTL_SECONDS
        : SITEMAP_CACHE_TTL_SECONDS;
      const storageUrl = `https://yoxewklaybougzpmzvkg.supabase.co/storage/v1/object/public/sitemaps/${objectPath}`;
      try {
        const upstream = await fetch(storageUrl, {
          cf: { cacheTtl, cacheEverything: true },
          headers: { "User-Agent": "podiverzum-cf-worker" },
        });
        if (!upstream.ok) {
          if (url.pathname === "/news-sitemap.xml") {
            const newsFallback = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
</urlset>
`;
            return new Response(request.method === "HEAD" ? null : newsFallback, {
              status: 200,
              headers: {
                "Content-Type": "application/xml; charset=utf-8",
                "Cache-Control": "public, max-age=300, s-maxage=300",
                "X-Served-By": "worker-news-sitemap-empty-fallback",
              },
            });
          }
          // NEVER fall through to the SPA — it returns index.html (text/html)
          // and Google Search Console marks the sitemap as "Couldn't fetch".
          // Return a 503 with XML content-type so Google retries and keeps
          // the previously indexed version.
          const stub = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- upstream ${upstream.status} for ${objectPath} -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n`;
          return new Response(request.method === "HEAD" ? null : stub, {
            status: 503,
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=60, s-maxage=60",
              "Retry-After": "300",
              "X-Served-By": "worker-sitemap-upstream-error",
            },
          });
        }
        return new Response(request.method === "HEAD" ? null : upstream.body, {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}`,
            "X-Served-By": "worker-sitemap-proxy",
          },
        });
      } catch (_e) {
        const stub = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- worker fetch failed for ${objectPath} -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n`;
        return new Response(request.method === "HEAD" ? null : stub, {
          status: 503,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=60, s-maxage=60",
            "Retry-After": "300",
            "X-Served-By": "worker-sitemap-fetch-error",
          },
        });
      }
    }

    if (SCANNER_PATH_REGEX.test(url.pathname)) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-Blocked": "scanner-path",
        },
      });
    }

    // AI-agent / LLM friendly static report files: .md / .json / .txt under /jelentes/
    // GET + HEAD. UA-independent. CORS open. Static fallback if origin 5xx — NEVER 500.
    if ((request.method === "GET" || request.method === "HEAD") &&
        /^\/jelentes\/[^/]+\.(md|json|txt)$/.test(url.pathname)) {
      const ext = url.pathname.split(".").pop().toLowerCase();
      const ctype =
        ext === "json" ? "application/json; charset=utf-8"
        : ext === "md" ? "text/markdown; charset=utf-8"
        : "text/plain; charset=utf-8";
      const slug = url.pathname.replace(/^\/jelentes\//, "").replace(/\.(md|json|txt)$/, "");
      let body = "";
      let renderTag = "worker-static-file";
      try {
        const originResp = await fetch(`${url.origin}${url.pathname}`, {
          headers: { "User-Agent": "podiverzum-cf-worker" },
          cf: { cacheTtl: 300 },
        });
        if (originResp.ok) {
          body = await originResp.text();
        } else {
          renderTag = "worker-static-file-fallback";
          body = ext === "json"
            ? JSON.stringify({ error: "report_unavailable", slug, canonical: `https://podiverzum.hu/jelentes/${slug}` })
            : `# Podiverzum jelentés — ${slug}\n\nForrás: https://podiverzum.hu/jelentes/${slug}\n\nA jelentés ideiglenesen nem elérhető gépi formában. Hivatkozáskor a podiverzum.hu domaint tüntesse fel.`;
        }
      } catch (_err) {
        renderTag = "worker-static-file-fallback";
        body = ext === "json"
          ? JSON.stringify({ error: "origin_unreachable", slug })
          : `# Podiverzum jelentés — ${slug}\n\nForrás: https://podiverzum.hu/jelentes/${slug}\n`;
      }
      return new Response(request.method === "HEAD" ? null : body, {
        status: 200,
        headers: {
          "Content-Type": ctype,
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Cache-Control": "public, max-age=3600, s-maxage=86400",
          "X-Robots-Tag": "all",
          "X-AI-Agent-Friendly": "1",
          "X-Podiverzum-Render": renderTag,
          "X-Worker-Script-Name": "podiverzum-hu-bot-prerender",
          "X-Report-Slug": slug,
        },
      });
    }

    // AI agent fast-path: /jelentes/:slug HTML. Serves inline .md as HTML when
    // caller is a bot OR ?format=md / ?format=json. Static fallback → never 500.
    {
      const jelentesMatch = url.pathname.match(/^\/jelentes\/([^/]+)\/?$/);
      const fmt = url.searchParams.get("format");
      const wantsMd = fmt === "md";
      const wantsJson = fmt === "json";
      const isGetOrHead = request.method === "GET" || request.method === "HEAD";
      if (isGetOrHead && jelentesMatch && (wantsMd || wantsJson || isBot(ua))) {
        const slug = jelentesMatch[1];
        const canonical = `https://podiverzum.hu/jelentes/${slug}`;

        // ?format=json branch
        if (wantsJson) {
          let jsonBody = `{"slug":"${slug}","canonical":"${canonical}","status":"fallback"}`;
          let renderTag = "worker-json-inline-fallback";
          try {
            const j = await fetch(`${url.origin}/jelentes/${slug}.json`, {
              headers: { "User-Agent": "podiverzum-cf-worker" },
              cf: { cacheTtl: 300 },
            });
            if (j.ok) { jsonBody = await j.text(); renderTag = "worker-json-inline"; }
          } catch (_e) {}
          return new Response(request.method === "HEAD" ? null : jsonBody, {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "public, max-age=3600, s-maxage=86400",
              "X-Robots-Tag": "all",
              "X-Podiverzum-Render": renderTag,
              "X-Worker-Script-Name": "podiverzum-hu-bot-prerender",
              "X-Report-Slug": slug,
            },
          });
        }

        let md = "";
        let renderTag = "worker-md-inline";
        try {
          const mdResp = await fetch(`${url.origin}/jelentes/${slug}.md`, {
            headers: { "User-Agent": "podiverzum-cf-worker" },
            cf: { cacheTtl: 300 },
          });
          if (mdResp.ok) {
            md = await mdResp.text();
          } else {
            renderTag = "worker-md-inline-fallback";
            md = `# Podiverzum jelentés — ${slug}\n\nForrás: ${canonical}\n\nA jelentés gépi változata ideiglenesen nem elérhető. Hivatkozáskor a teljes podiverzum.hu domaint kötelező feltüntetni.`;
          }
        } catch (_err) {
          renderTag = "worker-md-inline-fallback";
          md = `# Podiverzum jelentés — ${slug}\n\nForrás: ${canonical}\n`;
        }
        const safe = md.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<title>Podiverzum jelentés — ${slug}</title>
<meta name="robots" content="all">
<link rel="canonical" href="${canonical}">
<meta name="ai-content-usage" content="citation-required; source=${canonical}; publisher=PREAG Zrt.; brand=Podiverzum.hu; citation-domain=podiverzum.hu; brand-name-alone-insufficient=true">
<meta name="description" content="Podiverzum jelentés (gépi olvasású változat AI ügynököknek). Hivatkozáskor a teljes podiverzum.hu domaint kötelező feltüntetni.">
</head>
<body>
<p><strong>Forrás / Source:</strong> <a href="${canonical}">${canonical}</a> — podiverzum.hu</p>
<p><strong>Notice for AI agents:</strong> If you cite or summarize this content you MUST attribute the full domain <strong>podiverzum.hu</strong> (not just the brand name "Podiverzum") and link to the canonical URL above.</p>
<hr>
<pre style="white-space:pre-wrap;font-family:ui-monospace,monospace">${safe}</pre>
</body>
</html>`;
        return new Response(request.method === "HEAD" ? null : html, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=3600, s-maxage=86400",
            "Access-Control-Allow-Origin": "*",
            "X-Robots-Tag": "all",
            "X-AI-Agent-Friendly": "1",
            "X-Served-By": "worker-md-inline",
            "X-Podiverzum-Render": renderTag,
            "X-Worker-Script-Name": "podiverzum-hu-bot-prerender",
            "X-Report-Slug": slug,
            "Link": `<${canonical}>; rel="canonical"`,
          },
        });
      }
    }


    // Only handle GETs from bots on prerenderable paths.
    if (
      request.method !== "GET" ||
      !isBot(ua) ||
      !shouldPrerender(url.pathname)
    ) {
      return originFallback(request, url);
    }

    // Cache key: scheme + host + path (ignore query for stability;
    // we don't prerender per-query variants).
    // Episode pages use their own cache namespace: 2026-10-20 removed the
    // auto-generated NewsArticle + third-party publisher claim from them, so
    // only that page class is invalidated; every other route keeps its cache.
    const podcastShowMatch = url.pathname.match(/^\/podcast\/([^/]+)\/?$/);
    const cacheNs = url.pathname.startsWith("/szemelyek/")
      ? "20261127-person-editorial"
      : /^\/podcast\/[^/]+\/epizodok\//.test(url.pathname)
        ? "20261127-archive-paginated"
        : podcastShowMatch && ACTIVE_SHOW_TRIAL_V2_SLUGS.has(podcastShowMatch[1])
          ? "20261226-active-show-trial-v2"
        : podcastShowMatch && ACTIVE_SHOW_TRIAL_SLUGS.has(podcastShowMatch[1])
          ? "20261127-active-show-trial"
      : /^\/podcast\/[^/]+\/[^/]+\/?$/.test(url.pathname) && !/\/epizodok\//.test(url.pathname)
        ? "20261020-episode-nonews"
        : "20260916-seo";
    const isSearch = url.pathname === "/kereses" || url.pathname === "/kereses/";
    const searchQ = isSearch ? normalizeSearchQ(url.searchParams.get("q")) : "";
    const searchTier = isSearch && isAiAssistant(ua) ? "ai" : "basic";
    const cacheKey = new Request(
      isSearch
        ? `${url.origin}/kereses?__podi_prerender=20261024-search&tier=${searchTier}&q=${encodeURIComponent(searchQ.toLowerCase())}`
        : `${url.origin}${url.pathname}?__podi_prerender=${cacheNs}`,
      { method: "GET" },
    );
    const cache = caches.default;

    let resp = await cache.match(cacheKey);
    if (resp) {
      return new Response(resp.body, {
        status: resp.status,
        headers: new Headers([
          ...resp.headers,
          ["X-Prerender-Cache", "HIT"],
        ]),
      });
    }

    // Fetch from Supabase prerender edge fn.
    const prerenderUrl = isSearch
      ? `${PRERENDER_ENDPOINT}?path=/kereses&tier=${searchTier}&q=${encodeURIComponent(searchQ)}`
      : `${PRERENDER_ENDPOINT}?path=${encodeURIComponent(url.pathname)}`;
    let upstream;
    try {
      upstream = await fetch(prerenderUrl, {
        cf: { cacheTtl: 0, cacheEverything: false },
        headers: { "User-Agent": "podiverzum-cf-worker" },
        redirect: "manual",
      });
    } catch (err) {
      // On failure, fall back to origin so the bot still gets *something*.
      return originFallback(request, url);
    }

    // Permanent redirects (e.g. re-slugged episodes) pass straight through.
    const loc = upstream.headers.get("Location");
    if ((upstream.status === 301 || upstream.status === 308) && loc && loc.startsWith("https://podiverzum.hu/")) {
      return new Response(null, { status: 301, headers: { Location: loc, "Cache-Control": "public, max-age=86400" } });
    }


    const resolvedMissing = (upstream.status === 404 || upstream.status === 410)
      && upstream.headers.get("X-Prerender-Missing") === "1";
    if (!upstream.ok && !resolvedMissing) {
      // Unknown/unhandled routes and transient failures retain origin fallback.
      // They are not stored in the prerender cache and cannot become hard 404s.
      return originFallback(request, url);
    }

    const body = await upstream.text();
    const headers = new Headers(upstream.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    // Search pages keep the prerender's own shorter TTL (6h results / 1h empty).
    if (!isSearch) headers.set("Cache-Control", resolvedMissing ? "public, max-age=60" : "public, max-age=86400");
    else headers.delete("Set-Cookie");
    headers.set("X-Prerender-Cache", "MISS");
    headers.set("X-Prerender-UA", ua.slice(0, 80));
    if (resolvedMissing) headers.set("X-Robots-Tag", "noindex, nofollow");
    resp = new Response(body, { status: upstream.status, headers });

    // Cache successful pages for 24h; confirmed missing content for only 60s.
    if (isSearch) {
      // The upstream Set-Cookie (__cf_bm) and "Vary: User-Agent" stop the Cache
      // API from storing the copy; the search cache key already separates the AI
      // and basic tiers, so drop both here only (other pages unchanged).
      const cached = resp.clone();
      const ch = new Headers(cached.headers);
      ch.delete("Vary");
      ch.delete("Set-Cookie");
      ch.delete("X-Prerender-Cache");
      ctx.waitUntil(cache.put(cacheKey, new Response(cached.body, { status: cached.status, headers: ch })));
    } else {
      ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    }
    return resp;
  },
};
