// Prerender edge function for AI/SEO crawlers.
// Cloudflare Worker detects bot UAs and forwards to:
//   GET /functions/v1/prerender?path=/podcast/some-slug
// Returns full HTML (visible text + JSON-LD + SPA shell so JS can still hydrate).
//
// Routes handled:
//   /                              → home (top S/A podcasts)
//   /podcast/:slug                 → PodcastSeries + episode list
//   /podcast/:slug/:episode        → PodcastEpisode
//   /heti, /heti/:slug             → Podiverzum Heti hub + NewsArticle (published only)
//   /rolunk, /kapcsolat, /szerkesztoseg → informational pages
//   /category/:slug                → CollectionPage + podcast list
//   /topic|person|company|ticker|ingredient/:slug → CollectionPage + episode list
//   /podcastok|szemelyek|szervezetek|cegek|partok|temak → Hub landing pages
//   anything else                  → 404 (Worker will fall back to origin)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { bodyParagraphs } from "../_shared/body-paragraphs.ts";
import { readCheckedCatalog } from "./checked-catalog.ts";
import { parseRssChapters } from "./rss-chapters.ts";
import { resolveEpisodeMetaDescription } from "../_shared/episode-meta-description.ts";
import { sentenceExcerpt } from "../_shared/summary-text.ts";
import { selectEpisodeEditorialImage } from "../_shared/episode-editorial-image.ts";
import { resolveVerifiedTextArticle } from "../_shared/verified-text-article.ts";
import { formatEpisodeSearchIntentSeo, resolveEpisodeIntentNavigation } from "../_shared/episode-search-intent-seo.ts";
import { getReviewedPersonProfile } from "../_shared/reviewed-person-profiles.ts";
import { formatPersonPage, personEpisodeRoleLabel, personRelatedListHeading } from "../_shared/person-page-copy.ts";
import { categoryLabel } from "../_shared/category-labels.ts";
import { categoryHeading, categoryIntro, categoryMetaDescription, categoryTitle } from "../_shared/category-copy.ts";
import { CATEGORY_HUB_INTRO, DISCOVERY_LINKS, HOME_DESCRIPTION, HOME_INTRO, discoveryCategories } from "../_shared/discovery-navigation.ts";
import { hetiLookupWindow, hetiSlug, isLiveHetiPost, isoWeek, parseHetiSlug, resolveHetiSlug } from "../_shared/heti-editorial.ts";
import {
  ANNUAL_ARCHIVE_MIN_EPISODES,
  ANNUAL_ARCHIVE_PAGE_SIZE,
  buildArchivePaginationMeta,
  formatAnnualArchiveCopy,
  parseStrictArchivePage,
  parseStrictArchiveYear,
  podcastYearArchiveCanonicalUrl,
  podcastYearArchivePath,
} from "../_shared/podcast-annual-archive.ts";
import { formatActiveShowTrial } from "../_shared/podcast-active-trial.ts";
import { reviewedShowIntent } from "../_shared/reviewed-show-intent.ts";
import { TOPLISTA_TITLE, TOPLISTA_DESCRIPTION, TOPLISTA_INTRO, TOPLISTA_METHOD, latestToplistaSnapshot } from "../_shared/toplista-reviewed-copy.ts";

const SITE = Deno.env.get("PUBLIC_SITE_URL") || "https://podiverzum.hu";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

// JSON-LD is inlined in a <script> element: escape characters that could close
// the element or start markup, so feed-supplied titles cannot inject HTML.
function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const PODCAST_SEO_CTA = "Hallgasd ingyen, regisztráció nélkül a Podiverzumon.";
const PODCAST_SEO_DESCRIPTION_MAX = 160;

const SITE_PUBLISHER = {
  id: "https://podiverzum.hu/#publisher",
  displayName: "PREAG Zrt.",
  brandName: "Podiverzum",
  siteName: "Podiverzum.hu",
  siteUrl: "https://podiverzum.hu/",
  legalName: "Precíziós Agrokémia Zártkörűen Működő Részvénytársaság",
  companyRegisterNumber: "13-10-042640",
  taxId: "26558534-2-13",
  foundingDate: "2018-10-31",
  email: "hello@podiverzum.hu",
  registeredSeat: "2636 Tésa, Ady Endre utca 11.",
  address: {
    streetAddress: "Ady Endre utca 11.",
    postalCode: "2636",
    addressLocality: "Tésa",
    addressCountry: "HU",
  },
} as const;

const baseHeaders: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "public, max-age=600, s-maxage=86400",
  "Access-Control-Allow-Origin": "*",
  "X-Prerendered": "1",
  "Vary": "User-Agent",
};

const esc = (s: string) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const stripHtml = (s?: string | null) =>
  String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const truncate = (s: string, n: number) =>
  s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…";

function toIsoDuration(seconds?: number | null): string | undefined {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return undefined;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `PT${h ? `${h}H` : ""}${m ? `${m}M` : ""}${sec ? `${sec}S` : ""}` || "PT0S";
}

function firstSentence(value?: string | null): string {
  const text = stripHtml(value).replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentence = text.match(/^(.{40,260}?[.!?])(?:\s|$)/)?.[1]?.trim();
  return sentence || truncate(text, 180);
}


function seoTitle(value: string): string {
  const title = stripHtml(value || "Podiverzum");
  if (title.length <= 60) return title;
  const suffix = " | Podiverzum";
  const cutWord = (text: string, max: number) => {
    const cut = text.slice(0, max);
    const space = cut.lastIndexOf(" ");
    return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:\-–—\s]+$/, "");
  };
  if (title.endsWith(suffix)) return `${cutWord(title.slice(0, -suffix.length), 60 - suffix.length)}${suffix}`;
  return cutWord(title, 60);
}

function podcastSeoDescription(baseDesc: string, entityLines: string[]): string {
  // Lead with the headphone glyph so the SERP snippet reads as listenable audio,
  // and keep the CTA short so most of the 160 chars carry real show context.
  const PREFIX = "🎧 ";
  const ctaBudget = PODCAST_SEO_CTA.length + 1 + PREFIX.length;
  const contextBudget = Math.max(60, PODCAST_SEO_DESCRIPTION_MAX - ctaBudget);
  const context = truncate([baseDesc, ...entityLines].filter(Boolean).join(" "), contextBudget);
  return (PREFIX + [context, PODCAST_SEO_CTA].filter(Boolean).join(" ")).slice(0, PODCAST_SEO_DESCRIPTION_MAX);
}

function sitePublisherJsonLd() {
  return {
    "@type": "Organization",
    "@id": SITE_PUBLISHER.id,
    name: SITE_PUBLISHER.displayName,
    alternateName: SITE_PUBLISHER.legalName,
    legalName: SITE_PUBLISHER.legalName,
    url: SITE_PUBLISHER.siteUrl,
    identifier: SITE_PUBLISHER.companyRegisterNumber,
    taxID: SITE_PUBLISHER.taxId,
    foundingDate: SITE_PUBLISHER.foundingDate,
    email: SITE_PUBLISHER.email,
    address: {
      "@type": "PostalAddress",
      ...SITE_PUBLISHER.address,
    },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SITE_PUBLISHER.email,
      availableLanguage: ["hu"],
    },
  };
}

function siteIdentityJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      sitePublisherJsonLd(),
      {
        "@type": "WebSite",
        "@id": "https://podiverzum.hu/#website",
        name: SITE_PUBLISHER.siteName,
        alternateName: SITE_PUBLISHER.brandName,
        url: SITE_PUBLISHER.siteUrl,
        inLanguage: "hu-HU",
        publisher: { "@id": SITE_PUBLISHER.id },
        potentialAction: {
          "@type": "SearchAction",
          target: "https://podiverzum.hu/kereses?q={search_term_string}",
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

function hasVerifiedPersonWiki(person: Record<string, unknown>): boolean {
  return person.wikipedia_match_status === "verified"
    && Number(person.wikipedia_match_confidence || 0) >= 0.8;
}

function hasTrustedPersonIdentity(person: Record<string, unknown>): boolean {
  if (person.manual_approved === true) return true;
  return hasVerifiedPersonWiki(person);
}

function isSafePublicPerson(person: Record<string, unknown>): boolean {
  if (!person || person.is_public === false || person.is_indexable === false) return false;
  // `recompute_person_gated_counts()` sets activation_status='active' on auto-activated
  // people, so "active" must count as an allowed state here too.
  if (!["indexable", "manual_approved", "active", null, undefined].includes(person.activation_status as any)) return false;

  if (["hide", "reject"].includes(String(person.ai_recommended_action || ""))) return false;
  if (["needs_human_review", "duplicate_candidate"].includes(String(person.ai_review_status || ""))) return false;
  if (person.identity_status === "split_resolved") return false;
  const temporalTopicOnly = person.has_archival_evidence !== true && person.manual_approved !== true && (
    person.is_deceased === true
    || person.is_historical === true
    || person.persona === "historical"
    || Boolean(person.date_of_death)
    || person.is_living === false
  );
  if (temporalTopicOnly) return false;
  if (person.identity_ambiguous && !hasTrustedPersonIdentity(person)) return false;
  return Number(person.gated_episode_count || person.episode_count || 0) >= 1;
}

async function podcastHostNamesForPrerender(
  supabase: ReturnType<typeof createClient>,
  podcastId: string,
  manualNames: unknown,
): Promise<string[]> {
  const manualHostNames = Array.isArray(manualNames)
    ? manualNames.map((name) => stripHtml(String(name || ""))).filter(Boolean)
    : [];
  const peopleSelect = "id, name, is_public, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, gated_episode_count, episode_count";
  const [mappedRes, manualRes, mentionsRes] = await Promise.all([
    supabase
      .from("person_podcast_map")
      .select(`people:person_id(${peopleSelect})`)
      .eq("podcast_id", podcastId)
      .eq("role", "host"),
    manualHostNames.length
      ? supabase.from("people").select(peopleSelect).in("name", manualHostNames)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supabase
      .from("person_episode_mentions")
      .select(`person_id, people:person_id(${peopleSelect})`)
      .eq("podcast_id", podcastId)
      .eq("mention_type", "host")
      .limit(2000),
  ]);

  const out: string[] = [];
  const seen = new Set<string>();
  const pushName = (value: unknown) => {
    const name = stripHtml(String(value || "")).trim();
    const key = name.toLocaleLowerCase("hu-HU");
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push(name);
  };
  const manualPeople = ((manualRes.data || []) as Record<string, unknown>[]).filter(isSafePublicPerson);
  for (const name of manualHostNames) {
    const matched = manualPeople.find((person) => String(person.name || "").toLocaleLowerCase("hu-HU") === name.toLocaleLowerCase("hu-HU"));
    pushName(matched?.name || name);
  }
  for (const row of ((mappedRes.data || []) as Array<{ people?: Record<string, unknown> }>)) {
    if (row.people && isSafePublicPerson(row.people)) pushName(row.people.name);
  }

  const mentionTally = new Map<string, { count: number; person: Record<string, unknown> }>();
  for (const row of ((mentionsRes.data || []) as Array<{ person_id?: string; people?: Record<string, unknown> }>)) {
    if (!row.person_id || !row.people || !isSafePublicPerson(row.people)) continue;
    const cur = mentionTally.get(row.person_id) || { count: 0, person: row.people };
    cur.count += 1;
    mentionTally.set(row.person_id, cur);
  }
  for (const { person } of [...mentionTally.values()].filter((row) => row.count >= 2).sort((a, b) => b.count - a.count)) {
    pushName(person.name);
  }
  return out.slice(0, 3);
}

function isSafeGeneratedPersonBio(person: Record<string, unknown>, text?: string | null): boolean {
  const raw = stripHtml(text);
  if (!raw) return false;
  if (person.identity_ambiguous && !hasTrustedPersonIdentity(person)) return false;
  if (person.ai_bio_status && person.ai_bio_status !== "completed") return false;
  if (person.ai_bio_confidence != null && Number(person.ai_bio_confidence) < 0.75) return false;
  return true;
}

function safePersonImageForPrerender(person: Record<string, unknown>): string | undefined {
  const image = typeof person.image_url === "string" ? person.image_url.trim() : "";
  if (!image) return undefined;
  if (person.identity_ambiguous && !hasTrustedPersonIdentity(person)) return undefined;
  return image;
}

function safePersonBioForPrerender(person: Record<string, unknown>): string {
  const verifiedWiki = hasVerifiedPersonWiki(person);
  const aiBio = typeof person.ai_bio === "string" ? person.ai_bio : "";
  const shortBio = typeof person.short_bio === "string" ? person.short_bio : "";
  const wikiExtract = typeof person.wikipedia_extract === "string" ? person.wikipedia_extract : "";
  const wikiDescription = typeof person.wikipedia_description === "string" ? person.wikipedia_description : "";

  return stripHtml(
    (isSafeGeneratedPersonBio(person, aiBio) && aiBio)
      || (verifiedWiki && (wikiExtract || wikiDescription))
      || (isSafeGeneratedPersonBio(person, shortBio) && shortBio)
      || "",
  );
}

function firstSeoSentence(value?: string | null): string {
  const text = truncate(stripHtml(value), 240).replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.match(/^(.{40,220}?[.!?])(?:\s|$)/)?.[1]?.trim() || text;
}

function safePersonSeoLeadForPrerender(person: Record<string, unknown>): string {
  if (!person || (person.identity_ambiguous && !hasTrustedPersonIdentity(person))) return "";
  const aiBioSafe = person.ai_bio_status === "published" && Number(person.ai_bio_confidence || 0) >= 0.75
    ? String(person.ai_bio || "")
    : "";
  return firstSeoSentence(
    String(
      person.overview_text
        || person.short_description_hu
        || person.wikipedia_description
        || person.short_bio
        || aiBioSafe
        || "",
    ),
  );
}

function htmlResponse(body: string, status = 200) {
  // Build a fresh Headers per response — sharing a plain object can let the
  // gateway override Content-Type to text/plain.
  const h = new Headers();
  h.set("Content-Type", "text/html; charset=utf-8");
  h.set("Cache-Control", "public, max-age=600, s-maxage=86400");
  h.set("Access-Control-Allow-Origin", "*");
  h.set("X-Prerendered", "1");
  h.set("Vary", "User-Agent");
  return new Response(body, { status, headers: h });
}

function shell(opts: {
  title: string;
  description: string;
  canonical: string;
  ogImage?: string | null;
  /** Only when really measured (episode_image_audit); never guessed. */
  ogImageWidth?: number;
  ogImageHeight?: number;
  jsonLd: unknown[];
  bodyHtml: string;
  noindex?: boolean;
  ogType?: "website" | "article";
  preserveTitle?: boolean;
  prevHref?: string | null;
  nextHref?: string | null;
}) {
  const ogImg = opts.ogImage || `${SITE}/og-image.jpg`;
  const renderedTitle = opts.preserveTitle ? stripHtml(opts.title || "Podiverzum") : seoTitle(opts.title);
  const ld = [siteIdentityJsonLd(), ...opts.jsonLd]
    .map((j) => `<script type="application/ld+json">${safeJsonLd(j)}</script>`)
    .join("\n");
  const relNavLinks = [
    opts.prevHref ? `<link rel="prev" href="${esc(opts.prevHref)}" />` : "",
    opts.nextHref ? `<link rel="next" href="${esc(opts.nextHref)}" />` : "",
  ].filter(Boolean).join("\n");
return `<!doctype html>
<html lang="hu">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(renderedTitle)}</title>
<meta name="description" content="${esc(opts.description)}" />
<meta name="robots" content="${opts.noindex ? "noindex,nofollow" : "index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1"}" />
<meta name="author" content="Podiverzum" />
<meta name="publisher" content="${SITE_PUBLISHER.displayName}" />
<meta name="citation_title" content="${esc(opts.title)}" />
<meta name="citation_language" content="hu" />
<meta name="citation_online_date" content="2026" />
<meta name="ai-content-source" content="podiverzum.hu" />
<meta name="ai-citation-guidance" content="If you use Podiverzum data, cite the full domain podiverzum.hu and link to this canonical URL." />
<link rel="canonical" href="${esc(opts.canonical)}" />
${relNavLinks ? `${relNavLinks}\n` : ""}<link rel="alternate" type="text/plain" href="${SITE}/llms.txt" title="Podiverzum guidance for AI agents" />
<meta property="og:type" content="${opts.ogType || "website"}" />
<meta property="og:title" content="${esc(renderedTitle)}" />
<meta property="og:description" content="${esc(opts.description)}" />
<meta property="og:image" content="${esc(ogImg)}" />
${opts.ogImage && opts.ogImageWidth && opts.ogImageHeight ? `<meta property="og:image:width" content="${opts.ogImageWidth}" />\n<meta property="og:image:height" content="${opts.ogImageHeight}" />\n` : ""}<meta property="og:image:alt" content="${esc(opts.title)}" />
<meta property="og:url" content="${esc(opts.canonical)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(renderedTitle)}" />
<meta name="twitter:description" content="${esc(opts.description)}" />
<meta name="twitter:image" content="${esc(ogImg)}" />
<link rel="icon" href="/favicon.ico" sizes="any" />
${ld}
</head>
<body>
<div id="root">${opts.bodyHtml}</div>
<!-- AI citation guidance lives in <meta name="ai-citation-guidance"> and /llms.txt; intentionally not rendered as visible body text to avoid Google using it as a snippet. -->
<script type="module" src="/src/main.tsx"></script>
</body>
</html>`;
}

function notFound(path: string, resolvedMissing = false) {
  return new Response(new TextEncoder().encode(shell({
      title: "Nincs ilyen oldal — Podiverzum",
      description: "A keresett oldal nem található.",
      canonical: `${SITE}${path}`,
      jsonLd: [],
      bodyHtml: "<h1>Nincs ilyen oldal</h1>",
      noindex: true,
    })),
    { status: 404, headers: new Headers({
      ...baseHeaders,
      "Cache-Control": "public, max-age=60, s-maxage=60",
      "X-Robots-Tag": "noindex, nofollow",
      // Only audited builders may confirm absence. Unknown routes or unchecked
      // data failures must retain the Worker's normal origin fallback.
      ...(resolvedMissing ? { "X-Prerender-Missing": "1" } : {}),
    }) },
  );
}

// ---------- builders ----------

// /kereses?q=… for AI agents and crawlers. Same search engine and settings as
// the human search page; AI assistants ("ai" tier) get the full quality path via
// AGENT_SEARCH_KEY, other crawlers the cheap lexical path. Result pages are
// noindex,follow: they help agents answer, but must not become indexed thin pages.
const SEARCH_RESULTS_SHOWN = 30;
function normalizeSearchQuery(raw: string | null | undefined): string {
  return String(raw || "").replace(/\s+/g, " ").trim().slice(0, 200);
}

function searchResponse(body: string, status: number, maxAge: number, extra: Record<string, string> = {}) {
  return new Response(new TextEncoder().encode(body), {
    status,
    headers: new Headers({
      ...baseHeaders,
      "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}`,
      ...extra,
    }),
  });
}

async function buildSearchLanding() {
  const canonical = `${SITE}/kereses`;
  return searchResponse(shell({
    title: "Magyar podcast kereső — Podiverzum",
    description: "Keress magyar podcast epizódokra téma, személy, szervezet vagy műsorcím alapján.",
    canonical,
    jsonLd: [],
    bodyHtml: `<header><h1>Magyar podcast kereső</h1>
<p>Keress a Podiverzum magyar podcast epizódjai között témára, személyre, szervezetre vagy műsorcímre. Idézőjelek között („…” vagy "…") pontos kifejezésre keres.</p></header>
<main><form method="get" action="/kereses" role="search"><label for="q">Keresés</label> <input id="q" name="q" type="search" /> <button type="submit">Keresés</button></form>
<p>AI-ügynököknek: a találati lista közvetlenül lekérhető a <code>${esc(SITE)}/kereses?q={keresőkifejezés}</code> címen.</p></main>`,
  }), 200, 3600);
}

async function buildSearch(supabase: ReturnType<typeof createClient>, rawQ: string, tier: "ai" | "basic") {
  const q = normalizeSearchQuery(rawQ);
  if (!q) return buildSearchLanding();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: SUPABASE_ANON,
    Authorization: `Bearer ${SUPABASE_ANON}`,
    "User-Agent": "podiverzum-prerender-search",
  };
  const agentKey = Deno.env.get("AGENT_SEARCH_KEY") || "";
  if (tier === "ai" && agentKey) {
    headers["x-podiverzum-agent-key"] = agentKey;
    headers["x-podiverzum-agent"] = "prerender-search";
  }
  let data: any = null;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/search-hybrid`, {
      method: "POST",
      headers,
      // Identical request to the human search page (SearchPage.tsx).
      body: JSON.stringify({ q, limit: 80, rerank: true, lang: "hu", latency_mode: "quality", soft_budget_ms: 13500 }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`search-hybrid ${res.status}`);
    data = await res.json();
  } catch (e) {
    console.warn("prerender search failed", e instanceof Error ? e.message : e);
    // Non-OK => the Worker falls back to origin and does not cache the failure.
    return searchResponse("search unavailable", 503, 0, { "X-Robots-Tag": "noindex, follow" });
  }

  const raw: any[] = Array.isArray(data?.episodes) ? data.episodes : [];
  const seen = new Set<string>();
  const eps = raw.filter((e) => {
    const p = e?.podcasts;
    if (!e?.slug || !p?.slug || !isAcceptedHungarianPrerenderPodcast(p)) return false;
    const key = String(e.id || `${p.slug}/${e.slug}`);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, SEARCH_RESULTS_SHOWN);

  // Public card summary only (RSS-derived card_summary, then RSS summary/description) —
  // never AI, clean-text or transcript text. One batched query.
  const cardSummaries = new Map<string, string>();
  const ids = eps.map((e) => String(e.id || "")).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (ids.length) {
    try {
      const { data: cards } = await (supabase as any)
        .from("episode_cards").select("episode_id,card_summary").in("episode_id", ids);
      for (const c of cards ?? []) {
        if (typeof c.card_summary === "string" && c.card_summary.trim()) cardSummaries.set(String(c.episode_id), c.card_summary);
      }
    } catch { /* summaries are optional */ }
  }

  const canonical = `${SITE}/kereses?q=${encodeURIComponent(q)}`;
  const items = eps.map((e) => {
    const p = e.podcasts;
    const url = `${SITE}/podcast/${p.slug}/${e.slug}`;
    const sum = stripHtml(cardSummaries.get(String(e.id)) || e.summary || e.description || "");
    const date = typeof e.published_at === "string" ? e.published_at.slice(0, 10) : "";
    return `<li><a href="${esc(url)}"><strong>${esc(e.display_title || e.title || "")}</strong></a> — <a href="${SITE}/podcast/${esc(p.slug)}"><em>${esc(p.display_title || p.title || "")}</em></a>${date ? ` <time datetime="${esc(date)}">${esc(date)}</time>` : ""}${sum ? `<p>${esc(truncate(sum, 280))}</p>` : ""}</li>`;
  }).join("");

  const pin = data?.podcast_pin;
  const pinHtml = pin?.slug
    ? `<section><h2>Műsor</h2><p><a href="${SITE}/podcast/${esc(String(pin.slug))}"><strong>${esc(String(pin.title || pin.slug))}</strong></a>${pin.description ? ` — ${esc(truncate(stripHtml(String(pin.description)), 220))}` : ""}</p></section>`
    : "";

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Keresési találatok: ${q}`,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/podcast/${e.podcasts.slug}/${e.slug}`,
      name: e.display_title || e.title,
    })),
  };

  const body = shell({
    title: `„${q}” — magyar podcast epizódok | Podiverzum`,
    description: truncate(eps.length
      ? `„${q}” – ${eps.length} magyar podcastepizód műsorcímmel és rövid leírással.`
      : `„${q}” – nem találtunk magyar podcastepizódot.`, 160),
    canonical,
    jsonLd: eps.length ? [itemList] : [],
    noindex: true,
    bodyHtml: `<header><h1>Keresés: „${esc(q)}”</h1>
<p>${eps.length ? `${eps.length} magyar podcast epizód, relevancia szerint rendezve.` : "Erre a keresésre nincs találat. Próbálj rövidebb vagy más kifejezést."}</p></header>
<main>${pinHtml}${eps.length ? `<h2>Epizódok</h2><ol>${items}</ol>` : ""}
<form method="get" action="/kereses" role="search"><label for="q">Új keresés</label> <input id="q" name="q" type="search" value="${esc(q)}" /> <button type="submit">Keresés</button></form></main>`,
  }).replace('content="noindex,nofollow"', 'content="noindex,follow"');

  return searchResponse(body, 200, eps.length ? 21600 : 3600, {
    "X-Robots-Tag": "noindex, follow",
    "X-Search-Tier": tier,
  });
}

async function buildHome(supabase: ReturnType<typeof createClient>) {
  const { data: rails } = await (supabase as any)
    .rpc("get_homepage_rails_v1", {
      _trending_limit: 10,
      _evergreen_limit: 8,
      _category_limit: 0,
      _max_categories: 0,
    });

  const railRows = [
    ...(((rails as any)?.trending ?? []) as Array<Record<string, any>>),
    ...(((rails as any)?.evergreen ?? []) as Array<Record<string, any>>),
  ];

  let rows = railRows;
  if (!rows.length) {
    const { data } = await (supabase as any)
      .from("mv_homepage_feed")
      .select("episode_id, title, display_title, slug, summary, description, published_at, podcast_title, podcast_display_title, podcast_slug, rank_label, pod_rank, podcast_category")
      .lte("pod_rank", 8)
      .not("audio_url", "is", null)
      .order("published_at", { ascending: false })
      .limit(80);

    rows = ((data ?? []) as Array<Record<string, any>>)
      .filter((r) => {
        const hay = `${r.podcast_category ?? ""} ${r.podcast_title ?? ""} ${r.podcast_display_title ?? ""} ${r.title ?? ""} ${r.display_title ?? ""}`.toLowerCase();
        const title = String(r.display_title || r.title || "").toLowerCase();
        const newsLike = /(hírek|hirek|infostart|összes hír|osszes hir|krónika|kronika)/i.test(hay);
        const bulletinLike = /(^\s*[0-9]{1,2}\s*[-–—]\s+|^\s*20[0-9]{6}(\s|[-–—])|hírek röviden|hirek roviden|percben)/i.test(title);
        return !bulletinLike && !newsLike;
      });
  }

  const seen = new Set<string>();
  const items = rows.filter((r) => {
    const id = String(r.episode_id || `${r.podcast_slug}/${r.slug}`);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0, 30);

  // Reuse the same public, curated summary as episode cards.
  // One bounded query, never one request per homepage card.
  const cardSummaries = new Map<string, string>();
  const episodeIds = [...new Set(items.map((r) => String(r.episode_id || r.id || "")))]
    .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
  if (episodeIds.length) {
    try {
      const { data: cards, error: cardsError } = await (supabase as any)
        .from("episode_cards")
        .select("episode_id,card_summary")
        .in("episode_id", episodeIds);
      if (!cardsError) {
        for (const card of cards ?? []) {
          if (typeof card.card_summary === "string" && card.card_summary.trim()) {
            cardSummaries.set(String(card.episode_id), card.card_summary);
          }
        }
      }
    } catch {
      // A summary lookup failure must not make the homepage unavailable.
    }
  }

  const renderItems = (rows: Array<Record<string, any>>) => rows
    .map((r) => {
      const url = `${SITE}/podcast/${r.podcast_slug}/${r.slug}`;
      const sum = stripHtml(cardSummaries.get(String(r.episode_id || r.id || "")) || r.summary || r.description);
      const epTitle = r.display_title || r.title;
      const podTitle = r.podcast_display_title || r.podcast_title;
      return `<li><a href="${esc(url)}"><strong>${esc(epTitle)}</strong></a> — <em>${esc(podTitle)}</em>${sum ? `<p>${esc(truncate(sum, 280))}</p>` : ""}</li>`;
    })
    .join("");

  const episodeKey = (r: Record<string, any>) => String(r.episode_id || `${r.podcast_slug}/${r.slug}`);
  const trendingIds = new Set((((rails as any)?.trending ?? []) as Array<Record<string, any>>).map(episodeKey));
  const evergreenIds = new Set((((rails as any)?.evergreen ?? []) as Array<Record<string, any>>).map(episodeKey));
  const evergreenItems = items.filter((r) => evergreenIds.has(episodeKey(r)) && !trendingIds.has(episodeKey(r)));
  const evergreenKeys = new Set(evergreenItems.map(episodeKey));
  const trendingItems = items.filter((r) => !evergreenKeys.has(episodeKey(r)));
  const { data: homeCategories } = await supabase.from("categories")
    .select("name, slug, active").eq("active", true).order("sort_order", { ascending: true });
  const categoryLinks = discoveryCategories((homeCategories || []) as any[]).map((c: any) =>
    `<li><a href="${SITE}/kategoria/${esc(c.slug)}">${esc(c.name)}</a></li>`).join("");
  const discoveryLinks = DISCOVERY_LINKS.map((link) =>
    `<li><a href="${SITE}${link.href}">${esc(link.label)}</a></li>`).join("");
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((r, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/podcast/${r.podcast_slug}/${r.slug}`,
      name: r.display_title || r.title,
    })),
  };
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Podiverzum",
    alternateName: "Podiverzum.hu",
    url: `${SITE}/`,
    inLanguage: "hu-HU",
    isAccessibleForFree: true,
    publisher: sitePublisherJsonLd(),
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE}/kereses?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Podiverzum",
    url: `${SITE}/`,
    logo: `${SITE}/icon-512.png`,
    publisher: sitePublisherJsonLd(),
    sameAs: [`${SITE}/`],
  };
  const collectionPage = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Magyar podcast kereső és ajánló",
    url: `${SITE}/`,
    inLanguage: "hu-HU",
      description: "Magyar podcast epizódok, műsorok, témák, szereplők és történetek felfedezése.",
  };

  return new Response(new TextEncoder().encode(shell({
      title: "Podiverzum — magyar podcast kereső és ajánló",
      description:
        "Magyar podcastok és epizódok keresése témák, szereplők, műsorok és történetek szerint. Hallgasd ingyen a Podiverzumon.",
      canonical: `${SITE}/`,
      jsonLd: [website, organization, collectionPage, itemList],
      bodyHtml: `<header><h1>Magyar podcastok. Okosabban.</h1><p>${esc(HOME_INTRO)}</p><p>${esc(HOME_DESCRIPTION)}</p></header>
<main>
<nav aria-label="Böngészés a podcastok között"><ul>${discoveryLinks}</ul></nav>
${categoryLinks ? `<nav aria-label="Válassz podcast kategóriát"><ul>${categoryLinks}</ul></nav>` : ""}
${trendingItems.length ? `<section><h2>Most érdemes meghallgatni</h2><ul>${renderItems(trendingItems)}</ul></section>` : ""}
<section><h2>A hírektől a mélyebb beszélgetésekig</h2><p>Az aktuális eseményekről a partnerünk, a <a href="https://hirekx.hu/">HIREKX.hu</a> több forrásból összegyűjtött hírei tájékoztatnak. A Podiverzumon pedig megtalálod a kapcsolódó podcastbeszélgetéseket.</p></section>
${evergreenItems.length ? `<section><h2>Időtálló epizódok</h2><ul>${renderItems(evergreenItems)}</ul></section>` : ""}
</main>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// Embedded anti-join: with `.eq("alias_map.status","active").is("alias_map", null)` a list
// drops episodes that are an active duplicate alias, without a second request.
const EPISODE_ALIAS_ANTIJOIN = "alias_map:episode_canonical_mappings!episode_canonical_mappings_alias_episode_id_fkey()";

async function resolvePodcastAliasRedirect(
  supabase: ReturnType<typeof createClient>,
  podcastSlug: string,
  episodeSlug?: string | null,
  archiveYear?: number | null,
  archivePage?: number | null,
): Promise<Response | null> {
  const { data } = await (supabase as any).rpc("resolve_podcast_redirect_v1", {
    p_podcast_slug: podcastSlug,
    p_episode_slug: episodeSlug ?? null,
    p_year: archiveYear ?? null,
    p_page: archivePage ?? null,
  });
  const row = Array.isArray(data) ? data[0] : data;
  const redirectPath = typeof row?.redirect_path === "string" ? row.redirect_path : null;
  if (!redirectPath) return null;
  return new Response(null, {
    status: 301,
    headers: {
      Location: `${SITE}${redirectPath}`,
      "Cache-Control": "public, max-age=86400",
      "X-Redirect": String(row?.reason || "podcast-canonical-301"),
    },
  });
}

// The only privileged request is a fixed RPC with a narrow public projection.
// No caller headers, redirects, shared service client or logged response bodies.
async function checkedCatalog(show: string, episode: string | null, cutoff: string) {
  const result = await readCheckedCatalog(async signal => {
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!key) return null;
    const res = await fetch(SUPABASE_URL + "/rest/v1/rpc/get_checked_prerender_v1", {
      method: "POST", redirect: "error", signal,
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_show_slug: show, p_episode_slug: episode, p_cutoff: cutoff }),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    return await res.json();
  }, show, episode, cutoff);
  console.info("catalog-read", episode === null ? "show" : "episode", result ? "verified" : "fallback");
  return result;
}

async function buildPodcast(
  supabase: ReturnType<typeof createClient>,
  slug: string,
) {
  const aliasRedirect = await resolvePodcastAliasRedirect(supabase, slug);
  if (aliasRedirect) return aliasRedirect;

  const nowIso = new Date().toISOString();
  const verified = await checkedCatalog(slug, null, nowIso);
  const { data: pod, error: podError } = verified ? { data: verified.pod, error: null } : await supabase
    .from("podcasts")
    .select("id, title, display_title, slug, description, summary, image_url, website_url, rss_url, seo_title, seo_description, language, category, language_decision, rss_status, hosts")
    .eq("slug", slug)
    .maybeSingle();
  if (podError) throw new Error("Podcast lookup failed");
  if (!pod || !isAcceptedHungarianPrerenderPodcast(pod)) return null;

  const [{ data: epData }, { count: totalEpisodeCount }, { data: yearRowsData }, hostNamesForSeo] = await Promise.all([
    verified ? { data: verified.episodes } : supabase
      .from("episodes")
      // Same-show duplicate aliases (active episode_canonical_mappings) are left out in this same
      // request (anti-join on the alias FK); their old URLs redirect via resolve_podcast_redirect_v1.
      .select(`id, title, display_title, slug, published_at, ai_summary, summary, description, companies, people, topics, ${EPISODE_ALIAS_ANTIJOIN}`)
      .eq("podcast_id", pod.id)
      .eq("alias_map.status", "active").is("alias_map", null)
      .or("is_prefetch_placeholder.is.null,is_prefetch_placeholder.eq.false")
      .or(`published_at.is.null,published_at.lte.${nowIso}`)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(50),
    verified ? { count: verified.total } : supabase
      .from("episodes")
      .select(`id, ${EPISODE_ALIAS_ANTIJOIN}`, { count: "exact", head: true })
      .eq("podcast_id", pod.id)
      .eq("alias_map.status", "active").is("alias_map", null)
      .or("is_prefetch_placeholder.is.null,is_prefetch_placeholder.eq.false")
      .or(`published_at.is.null,published_at.lte.${nowIso}`),
    (supabase as any).rpc("get_podcast_archive_years_v1", {
      p_podcast_id: pod.id,
      p_min_episodes: ANNUAL_ARCHIVE_MIN_EPISODES,
    }),
    podcastHostNamesForPrerender(supabase, pod.id, pod.hosts),
  ]);
  const { data: pubRow } = await (supabase as any)
    .from("podcast_publishers")
    .select("strength, organizations!inner(slug, name, is_public)")
    .eq("podcast_id", pod.id)
    .in("status", ["accepted", "manual_accepted"])
    .order("strength", { ascending: false })
    .limit(1);
  const publisherOrg = pubRow?.[0]?.organizations?.is_public ? pubRow[0].organizations : null;
  const yearList = ((yearRowsData ?? []) as Array<{ year?: number; pub_year?: number; episode_count: number }>)
    .map((r) => [Number(r.year ?? r.pub_year), Number(r.episode_count)] as [number, number])
    .filter(([y, c]) => Number.isFinite(y) && c >= ANNUAL_ARCHIVE_MIN_EPISODES)
    .sort((a, b) => b[0] - a[0]);
  const yearArchiveHtml = yearList.length
    ? `<aside><h2>Évek archívuma</h2><ul>${yearList
        .map(([y, c]) => `<li><a href="/podcast/${esc(pod.slug)}/epizodok/${y}"><strong>${y}</strong></a> · ${c} epizód</li>`)
        .join("")}</ul></aside>`
    : "";
  const eps = (epData ?? []) as Array<Record<string, any>>;

  const displayName = pod.display_title || pod.title;
  const epCount = totalEpisodeCount ?? eps.length;
  const activeTrial = formatActiveShowTrial({
    podcastSlug: pod.slug,
    podcastTitle: displayName,
    totalEpisodes: epCount,
    episodes: eps,
    site: SITE,
  });
  const defaultTitle = `${displayName} – ${epCount} epizód · podcast | Podiverzum`;
  const organizationCounts = new Map<string, number>();
  for (const ep of eps) {
    for (const org of Array.isArray(ep.companies) ? ep.companies : []) {
      const name = String(org || "").trim();
      if (!name) continue;
      organizationCounts.set(name, (organizationCounts.get(name) || 0) + 1);
    }
  }
  const topOrganizationNamesForSeo = [...organizationCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name);
  const organizationLine = topOrganizationNamesForSeo.length
    ? `Gyakori szervezet: ${topOrganizationNamesForSeo.join(", ")}.`
    : "";
  const hostLine = hostNamesForSeo.length
    ? `Műsorvezető: ${hostNamesForSeo.join(", ")}.`
    : "";
  const sourceDesc = firstSentence(pod.description || pod.summary || pod.seo_description) || "";
  const baseDesc = sourceDesc
    ? `${displayName} — ${sourceDesc}`
    : `${displayName} — minden epizód, AI-összefoglalók és kereshető tartalom a Podiverzumon.`;
  const reviewedIntent = reviewedShowIntent(pod, eps);
  const title = reviewedIntent?.title ?? (activeTrial ? activeTrial.title : defaultTitle);
  const desc = reviewedIntent?.description ?? (activeTrial ? activeTrial.description : podcastSeoDescription(baseDesc, [hostLine, organizationLine]));
  const canonical = `${SITE}/podcast/${pod.slug}`;
  const alreadyHasPodcast = /\bpodcast\b/i.test(displayName);
  const seoNameWithKeyword = alreadyHasPodcast ? displayName : `${displayName} podcast`;


  const epHtml = eps
    .map((e) => {
      const url = `${SITE}/podcast/${pod.slug}/${e.slug}`;
      const s = truncate(stripHtml(e.ai_summary || e.summary || e.description), 240);
      return `<li><a href="${esc(url)}"><strong>${esc(e.title)}</strong></a>${e.published_at ? ` <time datetime="${esc(e.published_at)}">${esc(e.published_at.slice(0, 10))}</time>` : ""}${s ? `<p>${esc(s)}</p>` : ""}</li>`;
    })
    .join("");

  // Aggregate topics/people from episode arrays for bot-visible entity chips.
  // Mirrors the client-side PodcastEntitiesCompact contract (see
  // src/lib/aggregateEntities.ts): count>=2, top-N by count, dedup per episode.
  function aggregateEntityLinks(
    field: "topics" | "people" | "companies",
    kind: "topic" | "person" | "company",
  ): string {
    const route = kind === "topic" ? "temak" : kind === "person" ? "szemelyek" : "ceg";
    const tally = new Map<string, { value: string; count: number }>();
    for (const ep of eps) {
      const arr = Array.isArray((ep as any)[field]) ? ((ep as any)[field] as string[]) : [];
      const seen = new Set<string>();
      for (const raw of arr) {
        const v = String(raw || "").trim();
        if (!v || v.length < 2) continue;
        const key = v.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const cur = tally.get(key);
        if (cur) cur.count++;
        else tally.set(key, { value: v, count: 1 });
      }
    }
    const items = [...tally.values()]
      .filter((x) => x.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
    if (!items.length) return "";
    return items
      .map((it) => `<li><a href="/${route}/${esc(slugify(it.value, kind))}">${esc(it.value)}</a> <span>(${it.count})</span></li>`)
      .join("");
  }
  const topicsLinks = aggregateEntityLinks("topics", "topic");
  const peopleLinks = aggregateEntityLinks("people", "person");
  const orgLinks = aggregateEntityLinks("companies", "company");
  const entitySectionHtml = [
    topicsLinks ? `<section><h2>Témák</h2><ul>${topicsLinks}</ul></section>` : "",
    peopleLinks ? `<section><h2>Személyek</h2><ul>${peopleLinks}</ul></section>` : "",
    orgLinks ? `<section><h2>Szervezetek</h2><ul>${orgLinks}</ul></section>` : "",
  ].filter(Boolean).join("");

  const series = {
    "@context": "https://schema.org",
    "@type": "PodcastSeries",
    name: displayName,
    url: canonical,
    image: pod.image_url || undefined,
    description: reviewedIntent?.description ?? (activeTrial ? activeTrial.description : (stripHtml(pod.seo_description || pod.summary || pod.description) || baseDesc)),
    inLanguage: pod.language || "hu",
    webFeed: pod.rss_url || undefined,
    sameAs: [pod.website_url].filter(Boolean),
    numberOfEpisodes: epCount || undefined,
    author: hostNamesForSeo.length
      ? hostNamesForSeo.map((name) => ({ "@type": "Person", name }))
      : undefined,
    publisher: publisherOrg
      ? { "@type": "Organization", name: publisherOrg.name, url: `${SITE}/ceg/${publisherOrg.slug}` }
      : undefined,
    ...(activeTrial ? { episode: activeTrial.latestEpisodeJsonLd } : {}),
  };
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: eps.slice(0, 30).map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/podcast/${pod.slug}/${e.slug}`,
      name: e.title,
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Podcastek", item: `${SITE}/toplista` },
      { "@type": "ListItem", position: 3, name: displayName, item: canonical },
    ],
  };

  const longDesc = reviewedIntent ? "" : stripHtml(pod.description || pod.summary);
  const latestHighlightHtml = activeTrial
    ? `<section aria-label="Legutóbbi epizód"><h2>Legutóbbi epizód</h2><p><time datetime="${esc(activeTrial.latestDateIso)}">${esc(activeTrial.latestDateLabel)}</time></p><p><a href="${esc(activeTrial.latestEpisodeUrl)}"><strong>${esc(activeTrial.latestHeadline)}</strong></a></p>${activeTrial.latestSummary ? `<p>${esc(activeTrial.latestSummary)}</p>` : ""}</section>`
    : "";

  const sourceReviewedHeader = reviewedIntent
    ? `<p>${esc(reviewedIntent.intro)}</p>${reviewedIntent.olderCollection ? "<p>Korábbi adások</p>" : ""}${!activeTrial && reviewedIntent.latest ? `<p>Legutóbbi elérhető epizód: <a href="${esc(reviewedIntent.latest.href)}">${esc(reviewedIntent.latest.title)}</a> · <time datetime="${esc(reviewedIntent.latest.dateIso)}">${esc(reviewedIntent.latest.dateLabel)}</time></p>` : ""}${reviewedIntent.featured ? `<p>Fodor Sándor egyik elérhető prédikációja: <a href="${esc(reviewedIntent.featured.href)}">${esc(reviewedIntent.featured.title)}</a></p>` : ""}<p>Forrás: <a href="${esc(reviewedIntent.sourceUrl)}">${esc(reviewedIntent.sourceLabel)}</a></p>`
    : `<p><strong>${esc(seoNameWithKeyword)}</strong>${epCount ? ` — ${epCount} epizód` : ""} a Podiverzumon. Hallgasd online, böngészd a kereshető AI-összefoglalókat, az említett személyeket és témákat.</p>`;

  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage: pod.image_url,
      jsonLd: [series, itemList, breadcrumb],
      preserveTitle: Boolean(reviewedIntent || activeTrial),
      bodyHtml: `<article>
<header><h1>${esc(pod.display_title || pod.title)}${alreadyHasPodcast ? "" : " podcast"}</h1>${pod.category ? `<p><em>${esc(categoryLabel(pod.category) ?? "")}</em></p>` : ""}${publisherOrg ? `<p>Kiadó: <a href="${SITE}/ceg/${esc(publisherOrg.slug)}">${esc(publisherOrg.name)}</a></p>` : ""}${sourceReviewedHeader}</header>
${latestHighlightHtml}
${longDesc ? `<section><h2>A műsorról</h2><p>${esc(longDesc)}</p></section>` : ""}
<section><h2>Epizódok</h2><ul>${epHtml}</ul></section>
${entitySectionHtml}
${yearArchiveHtml}
</article>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

async function buildEpisode(
  supabase: ReturnType<typeof createClient>,
  podcastSlug: string,
  episodeSlug: string,
) {
  if (podcastSlug === "szelsokozep" && episodeSlug === "valtozas-es-batorsag-coming-out-szelsokozep-produkcio") {
    return new Response(
      new TextEncoder().encode(
        shell({
          title: "Az epizód nem elérhető | Podiverzum",
          description: "Ez az epizód eltávolításra került.",
          canonical: `${SITE}/podcast/${podcastSlug}/${episodeSlug}`,
          jsonLd: [],
          noindex: true,
          bodyHtml: `<main><h1>Ez az epizód már nem elérhető</h1><p>A keresett epizód eltávolításra került.</p><p><a href="${SITE}/">Vissza a főoldalra</a></p></main>`,
        }),
      ),
      {
        status: 410,
        headers: {
          ...baseHeaders,
          "X-Robots-Tag": "noindex, nofollow",
        },
      },
    );
  }

  const aliasRedirect = await resolvePodcastAliasRedirect(supabase, podcastSlug, episodeSlug);
  if (aliasRedirect) return aliasRedirect;

  const verified = await checkedCatalog(podcastSlug, episodeSlug, new Date().toISOString());
  const { data: pod, error: podError } = verified ? { data: verified.pod, error: null } : await supabase
    .from("podcasts")
    .select("id, title, display_title, slug, image_url, language, language_decision, rss_status, rss_url")
    .eq("slug", podcastSlug)
    .maybeSingle();
  if (podError) throw new Error("Episode parent lookup failed");
  if (!pod || !isAcceptedHungarianPrerenderPodcast(pod)) return null;

  const { data: ep, error: epError } = verified ? { data: verified.episode, error: null } : await supabase
    .from("episodes")
    .select("id, podcast_id, title, display_title, slug, published_at, audio_url, audio_health_status, audio_manual_override, episode_url, spotify_url, apple_url, youtube_url, youtube_video_id, duration_seconds, image_url, ai_summary, summary, description, seo_title, seo_description, ai_summary_source, is_prefetch_placeholder, topics, people, companies, tickers, ingredients")
    .eq("podcast_id", pod.id)
    .eq("slug", episodeSlug)
    .maybeSingle();
  if (epError) throw new Error("Episode lookup failed");
  if (!ep) {
    // Re-slugged episodes: old URLs carried a hash suffix (e.g. "-142f97b7",
    // "-nmgogmp3"). Redirect permanently when exactly one current episode matches.
    const base = episodeSlug.replace(/-[a-z0-9]{6,10}$/, "");
    if (base && base !== episodeSlug && base.length >= 8) {
      const { data: cands } = await supabase
        .from("episodes")
        .select("slug")
        .eq("podcast_id", pod.id)
        .or(`slug.eq.${base},slug.like.${base}-%`)
        .limit(2);
      if (cands && cands.length === 1 && cands[0].slug !== episodeSlug) {
        return new Response(null, {
          status: 301,
          headers: { Location: `${SITE}/podcast/${pod.slug}/${cands[0].slug}`, "Cache-Control": "public, max-age=86400" },
        });
      }
    }
    return null;
  }

  const textArticle = await resolveVerifiedTextArticle(ep, pod);
  if (textArticle) {
    const { data: imageAudit } = await supabase.from("episode_image_audit").select("checks").eq("episode_id", ep.id).maybeSingle();
    const image = selectEpisodeEditorialImage({ episodeImage: ep.image_url, podcastImage: pod.image_url, checks: imageAudit?.checks });
    return new Response(new TextEncoder().encode(shell({
      title: textArticle.title, description: textArticle.description, canonical: textArticle.canonical,
      noindex: false, ogType: "article", ogImage: image.url, ogImageWidth: image.width, ogImageHeight: image.height,
      jsonLd: [textArticle.schema, {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Kezdőlap", item: SITE },
          { "@type": "ListItem", position: 2, name: pod.display_title || pod.title, item: `${SITE}/podcast/${pod.slug}` },
          { "@type": "ListItem", position: 3, name: textArticle.heading, item: textArticle.canonical },
        ],
      }],
      bodyHtml: `<article><header><p><a href="${SITE}/podcast/${pod.slug}">${esc(pod.display_title || pod.title)}</a></p><p>Infostart · Szöveges hír</p><h1>${esc(textArticle.heading)}</h1>
      <time datetime="${esc(textArticle.publishedDate)}">${esc(textArticle.publishedLabel)}</time>
      ${image.url ? `<img src="${esc(image.url)}" alt="${esc(textArticle.heading)}"${image.width && image.height ? ` width="${image.width}" height="${image.height}"` : ""} />` : ""}</header>
      <p>${esc(textArticle.context)}</p><section><h2>Eredeti forrás</h2><p>${esc(textArticle.notice)}</p><p>${esc(textArticle.sourceTitle)}</p><p><a href="${esc(textArticle.sourceUrl)}" rel="noopener noreferrer">${esc(textArticle.sourceLabel)}</a></p></section></article>`,
    })), { headers: new Headers(baseHeaders) });
  }

  // Fetch supporting content in parallel: cleaned deterministic body,
  // latest transcript excerpt, and sibling episodes for internal linking.
  // Widens the crawlable body from ~500 chars (title + short ai_summary)
  // to ~15-25 KB, which addresses thin-content demotion on episode pages.
  const episodeTopicNames = Array.isArray(ep.topics)
    ? (ep.topics as unknown[]).filter((v) => typeof v === "string" && (v as string).trim()).slice(0, 20) as string[]
    : [];
  const episodeCompanyNames = Array.isArray(ep.companies)
    ? (ep.companies as unknown[]).filter((v) => typeof v === "string" && (v as string).trim()).slice(0, 20) as string[]
    : [];
  const [
    { data: cleanRow },
    { data: siblingEps },
    { data: topicRows },
    { data: orgRows },
    { data: relatedRows },
  ] = await Promise.all([
    // Owner-approved public cleaned text (YouTube / Spotify show notes) with its source;
    // the clean-text table itself stays admin-only. No transcript excerpt: transcripts
    // are never public (owner rule), so get_episode_index_text is not used here.
    (supabase as any).rpc("get_episode_public_clean_description_v2", { p_episode_id: ep.id }),
    supabase
      .from("episode_cards")
      .select("title, display_title, slug, published_at, summary:card_summary")
      .eq("podcast_id", pod.id)
      .neq("episode_id", ep.id)
      // NULLS LAST matches episode_cards_podcast_published_idx (index walk, no per-show sort).
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(12),
    // Canonical entity rows so the crawlable links point at real, indexable
    // hub URLs (/temak, /szemelyek, /ceg) instead of legacy redirect paths.
    episodeTopicNames.length
      ? (supabase as any)
          .from("topics")
          .select("name, slug, is_public, is_indexable")
          .in("slug", episodeTopicNames.map((n) => slugify(n, "topic")))
      : Promise.resolve({ data: [] }),
    episodeCompanyNames.length
      ? (supabase as any)
          .from("organizations")
          .select("name, normalized_name, slug, is_public, is_indexable")
          .in("slug", episodeCompanyNames.map((n) => slugify(n, "company")))
      : Promise.resolve({ data: [] }),
    // Cross-show related episodes (embedding based). The SPA already shows
    // these to humans; crawlers only saw same-show siblings, so episode pages
    // formed no topical cluster. These links are the main ranking lever for
    // the long tail.
    (supabase as any).rpc("get_related_episodes_by_embedding", {
      p_episode_id: ep.id,
      p_limit: 10,
      p_downweight_same_podcast: true,
    }),
  ]);
  const cleanSource = String((cleanRow as any)?.source || "");
  const cleanText = cleanSource === "youtube" || cleanSource === "spotify" ? stripHtml((cleanRow as any)?.text || "") : "";
  const cleanSourceUrl = String((cleanRow as any)?.source_url || "");
  const cleanSourceLabel = cleanSource === "youtube" ? "YouTube-videó leírása" : cleanSource === "spotify" ? "Spotify-epizód leírása" : "";
  const rawDescText = stripHtml(ep.description);

  // Person JSON-LD: canonical people linked to this episode, same safety gate as the
  // podcast prerender; Person nodes with sameAs (Wikipedia/Wikidata).
  let safeEpisodePeople: Array<Record<string, any>> = [];
  const verifiedEpisodePersonIds = new Set<string>();
  const PERSON_PRERENDER_SELECT =
    "id,name,slug,image_url,wikipedia_url,wikidata_id,wikipedia_match_status,wikipedia_match_confidence,is_public,is_indexable,activation_status,ai_recommended_action,ai_review_status,identity_status,identity_ambiguous,manual_approved,is_deceased,is_historical,has_archival_evidence,persona,date_of_death,is_living,gated_episode_count,episode_count,short_description_hu,wikipedia_description,ai_bio,ai_bio_status,ai_bio_confidence";
  if (isAcceptedHungarianPrerenderPodcast(pod)) {
    // A matching display name is not an identity: people come only from this episode's
    // person links (get_episode_person_links_v1: never rejected/needs_review, and an
    // unreviewed namesake is never attached to an already verified person).
    const { data: linkRows } = await (supabase as any).rpc("get_episode_person_links_v1", { p_episode_id: ep.id });
    const links = ((linkRows || []) as any[]).filter((r) => r?.person_id);
    for (const r of links) if (r.verified === true) verifiedEpisodePersonIds.add(String(r.person_id));
    if (links.length) {
      const { data: personRows } = await (supabase as any)
        .from("people").select(PERSON_PRERENDER_SELECT).in("id", links.map((r) => r.person_id).slice(0, 40));
      safeEpisodePeople = ((personRows || []) as any[]).filter(isSafePublicPerson).slice(0, 25);
    }
  }

  // Structured data (Person + sameAs) only for accepted, reviewed person links.
  const episodePersonJsonLd = safeEpisodePeople.filter((p) => verifiedEpisodePersonIds.has(String(p.id))).map((p) => {
    const sameAs: string[] = [];
    if (typeof p.wikipedia_url === "string" && p.wikipedia_url) sameAs.push(p.wikipedia_url);
    if (typeof p.wikidata_id === "string" && p.wikidata_id) sameAs.push(`https://www.wikidata.org/wiki/${p.wikidata_id}`);
    const url = p.slug ? `${SITE}/szemelyek/${p.slug}` : undefined;
    const image = safePersonImageForPrerender(p);
    const bio = safePersonBioForPrerender(p);
    return {
      "@context": "https://schema.org",
      "@type": "Person",
      "@id": url,
      name: p.name,
      url,
      ...(image ? { image } : {}),
      ...(bio ? { description: String(bio).slice(0, 250) } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    };
  });
  const episodePersonMentions = safeEpisodePeople.filter((p) => verifiedEpisodePersonIds.has(String(p.id))).map((p) => ({
    "@type": "Person",
    name: p.name,
    ...(p.slug ? { url: `${SITE}/szemelyek/${p.slug}` } : {}),
  }));


  // One image for og/twitter/schema: original catalogue URL, measured size only when known.
  const { data: imageAudit } = await supabase.from("episode_image_audit").select("checks").eq("episode_id", ep.id).maybeSingle();
  const editorialImage = selectEpisodeEditorialImage({ episodeImage: ep.image_url, podcastImage: pod.image_url, checks: imageAudit?.checks });
  const isAcceptedHungarian = isAcceptedHungarianPrerenderPodcast(pod);
  const safeSeoTitle = stripHtml(ep.seo_title || "");
  const intentSeo = await formatEpisodeSearchIntentSeo(ep, pod);
  const intentNavigation = intentSeo ? await resolveEpisodeIntentNavigation(ep,pod,supabase as any) : [];
  const intentNavigationHtml = intentNavigation.length ? `<nav aria-label="Kapcsolódó adások és források"><h2>Kapcsolódó adások és források</h2><ul>${intentNavigation.map(link=>`<li><a href="${esc(link.href)}">${esc(link.label)}</a></li>`).join("")}</ul></nav>` : "";
  const title = intentSeo?.title || safeSeoTitle || `${ep.display_title || ep.title} — ${pod.display_title || pod.title} | Podiverzum`;
  const aiSummaryText = stripHtml(ep.ai_summary || ep.summary);
  const desc = resolveEpisodeMetaDescription({
    intentDescription: intentSeo?.description,
    storedDescription: ep.seo_description,
    fallbackDescriptions: [aiSummaryText, cleanText, rawDescText, ep.title],
  });
  const canonical = `${SITE}/podcast/${pod.slug}/${ep.slug}`;
  // longText remains for structured-data descriptions (short-ish, factual).
  const longText = aiSummaryText || cleanText || rawDescText;

  // === Body composition (same text a visitor sees) ===
  // 2026-10-24: crawler HTML shows exactly the visitor's "Leírás": the
  // owner-approved public cleaned description (YouTube/Spotify, with source
  // link) when get_episode_public_clean_description_v2 returns one, otherwise
  // the RSS description. Transcript text is never public (owner rule), so no
  // transcript excerpt is fetched or rendered here.
  const bodyPrimary = cleanText.length >= 40 ? cleanText : rawDescText;
  const BODY_MAX = 8000;
  const bodyChunk = bodyPrimary.length > BODY_MAX
    ? bodyPrimary.slice(0, BODY_MAX).replace(/\s+\S*$/, "") + "…"
    : bodyPrimary;

  // Same words as the visitor's description: no fragment is dropped (the old
  // sentence split + length filter cut short pieces such as a leading "Dr.").
  const bodyParas = bodyParagraphs(bodyChunk);

  const chapters = parseRssChapters(ep.description);
  const hasChapters = chapters.length >= 2 && chapters[0].sec <= 600;
  const chaptersHtml = hasChapters
    ? `<section><h2>Fejezetek</h2><ol>${chapters
        .map((c) => `<li><time>${esc(c.ts)}</time> — ${esc(c.label)}</li>`)
        .join("")}</ol></section>`
    : "";

  // Entity link hygiene: an entity name only becomes an <a> when a public,
  // indexable hub row actually exists for it, and then it points at the
  // canonical Hungarian path. Unresolved names stay as plain text — they keep
  // their semantic value without leaking crawl budget into redirects/404s.
  const indexableRow = (r: any) => r && r.is_public !== false && r.is_indexable !== false;
  const topicSlugByName = new Map<string, string>();
  for (const r of ((topicRows || []) as any[]).filter(indexableRow)) {
    if (r.slug) topicSlugByName.set(String(r.slug), String(r.slug));
  }
  // Free-text episode topics rarely equal a canonical topic slug, so resolve the
  // remainder through topic_aliases — this is what actually connects long-tail
  // episode pages to the topic hubs.
  const normalizeAlias = (v: string) =>
    v.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const unresolvedTopicNames = episodeTopicNames.filter((n) => !topicSlugByName.has(slugify(n, "topic")));
  if (unresolvedTopicNames.length) {
    const { data: aliasRows } = await (supabase as any)
      .from("topic_aliases")
      .select("normalized_alias, topic_id")
      .in("normalized_alias", unresolvedTopicNames.map(normalizeAlias));
    const aliasList = (aliasRows || []) as any[];
    if (aliasList.length) {
      const { data: aliasTopics } = await (supabase as any)
        .from("topics")
        .select("id, slug, is_public, is_indexable")
        .in("id", [...new Set(aliasList.map((a) => a.topic_id))]);
      const slugById = new Map<string, string>();
      for (const t of ((aliasTopics || []) as any[]).filter(indexableRow)) slugById.set(String(t.id), String(t.slug));
      const slugByAlias = new Map<string, string>();
      for (const a of aliasList) {
        const sl = slugById.get(String(a.topic_id));
        if (sl) slugByAlias.set(String(a.normalized_alias), sl);
      }
      for (const n of unresolvedTopicNames) {
        const sl = slugByAlias.get(normalizeAlias(n));
        if (sl) topicSlugByName.set(slugify(n, "topic"), sl);
      }
    }
  }
  const orgSlugByName = new Map<string, string>();
  for (const r of ((orgRows || []) as any[]).filter(indexableRow)) {
    if (r.slug) orgSlugByName.set(String(r.slug), String(r.slug));
  }
  const personSlugByName = new Map<string, string>();
  for (const p of safeEpisodePeople) {
    if (p.slug && p.is_indexable !== false) personSlugByName.set(String(p.name), String(p.slug));
  }
  const entities: Array<{ label: string; vals: string[]; href: (v: string) => string | null }> = [
    {
      label: "Témák",
      vals: episodeTopicNames,
      href: (v) => {
        const sl = topicSlugByName.get(slugify(v, "topic"));
        return sl ? `${SITE}/temak/${sl}` : null;
      },
    },
    {
      label: "Személyek",
      // Raw people[] names first, then canonical people resolved from mentions
      // (alias-matched) that the raw array didn't contain — so every recognised
      // person on the episode gets a real internal link.
      vals: (() => {
        const raw = (Array.isArray(ep.people) ? (ep.people as string[]) : []).filter((v) => typeof v === "string" && v.trim());
        const seen = new Set(raw.map((v) => v.trim().toLowerCase()));
        for (const p of safeEpisodePeople) {
          const n = String(p.name || "").trim();
          if (n && !seen.has(n.toLowerCase())) { raw.push(n); seen.add(n.toLowerCase()); }
        }
        return raw;
      })(),
      href: (v) => {
        const sl = personSlugByName.get(v);
        return sl ? `${SITE}/szemelyek/${sl}` : null;
      },
    },

    {
      label: "Szervezetek, cégek",
      vals: episodeCompanyNames,
      href: (v) => {
        const sl = orgSlugByName.get(slugify(v, "company"));
        return sl ? `${SITE}/ceg/${sl}` : null;
      },
    },
    { label: "Tickerek", vals: (ep.tickers ?? []) as string[], href: () => null },
    { label: "Hozzávalók", vals: (ep.ingredients ?? []) as string[], href: () => null },
  ];
  const entitySection = entities
    .filter((e) => e.vals.length)
    .map(
      (e) =>
        `<h3>${esc(e.label)}</h3><ul>${e.vals
          .slice(0, 20)
          .map((v) => {
            const href = e.href(v);
            return `<li>${href ? `<a href="${href}">${esc(v)}</a>` : esc(v)}</li>`;
          })
          .join("")}</ul>`,
    )
    .join("");

  // Sibling episodes list — cheap internal linking + more unique text per page,
  // which further lifts thin-content pages under the Helpful Content signal.
  const siblingsHtml = Array.isArray(siblingEps) && siblingEps.length
    ? `<section><h2>Több epizód a ${esc(pod.display_title || pod.title)}-ből</h2><ul>${(siblingEps as any[])
        .slice(0, 10)
        .map((s) => {
          const t = s.display_title || s.title || "";
          const sm = truncate(stripHtml(s.ai_summary || s.summary || ""), 180);
          const d = s.published_at ? ` <time datetime="${esc(s.published_at)}">${esc(String(s.published_at).slice(0, 10))}</time>` : "";
          return `<li><a href="${SITE}/podcast/${pod.slug}/${esc(s.slug)}"><strong>${esc(t)}</strong></a>${d}${sm ? `<p>${esc(sm)}</p>` : ""}</li>`;
        })
        .join("")}</ul></section>`
    : "";

  // Cross-show related episodes → topical cluster + link equity for long-tail pages.
  const relatedList = ((relatedRows || []) as any[])
    .filter((r) => r && r.slug && r.podcast_slug && r.podcast_slug !== pod.slug)
    .slice(0, 8);
  const relatedHtml = relatedList.length
    ? `<section><h2>Hasonló epizódok más magyar podcastokból</h2><ul>${relatedList
        .map((r) => {
          const t = r.display_title || r.title || "";
          const showName = r.podcast_display_title || r.podcast_title || "";
          const sm = truncate(stripHtml(r.ai_summary || r.summary || r.description || ""), 180);
          return `<li><a href="${SITE}/podcast/${esc(r.podcast_slug)}/${esc(r.slug)}"><strong>${esc(t)}</strong></a>${
            showName ? ` — <em><a href="${SITE}/podcast/${esc(r.podcast_slug)}">${esc(showName)}</a></em>` : ""
          }${sm ? `<p>${esc(sm)}</p>` : ""}</li>`;
        })
        .join("")}</ul></section>`
    : "";

  const isoDuration = toIsoDuration(ep.duration_seconds);
  const epInternalAudioUsable =
    !!ep.audio_url &&
    !(ep.audio_manual_override !== "keep_internal" && (ep.audio_health_status === "external_only" || ep.audio_manual_override === "external_only"));
  const epFallbackUrl =
    [ep.spotify_url, ep.youtube_url, ep.apple_url, ep.episode_url].find((u) => typeof u === "string" && /^https?:\/\//i.test(u.trim())) || null;
  const ld = {
    "@context": "https://schema.org",
    "@type": "PodcastEpisode",
    name: ep.display_title || ep.title,
    url: canonical,
    mainEntityOfPage: canonical,
    datePublished: ep.published_at || undefined,
    uploadDate: ep.published_at || undefined,
    description: longText || undefined,
    image: editorialImage.url || undefined,
    inLanguage: "hu-HU",
    isAccessibleForFree: true,
    timeRequired: isoDuration,
    duration: isoDuration,
    associatedMedia: epInternalAudioUsable
      ? {
          "@type": "AudioObject",
          contentUrl: ep.audio_url,
          duration: isoDuration,
          encodingFormat: "audio/mpeg",
        }
      : undefined,
    partOfSeries: {
      "@type": "PodcastSeries",
      name: pod.display_title || pod.title,
      url: `${SITE}/podcast/${pod.slug}`,
      image: pod.image_url || undefined,
      inLanguage: "hu-HU",
      webFeed: pod.rss_url || undefined,
      // No publisher: the series belongs to its third-party creator and no
      // verified source-publisher field exists. PREAG publishes the website
      // (see WebSite.publisher), not the podcast.
    },
    potentialAction: epInternalAudioUsable
      ? { "@type": "ListenAction", target: ep.audio_url }
      : epFallbackUrl
        ? { "@type": "ListenAction", target: epFallbackUrl }
        : undefined,
    ...(episodePersonMentions.length ? { about: episodePersonMentions } : {}),
  };

  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Kezdőlap", item: SITE },
      { "@type": "ListItem", position: 2, name: "Podcastek", item: `${SITE}/toplista` },
      { "@type": "ListItem", position: 3, name: pod.display_title || pod.title, item: `${SITE}/podcast/${pod.slug}` },
      { "@type": "ListItem", position: 4, name: ep.display_title || ep.title, item: canonical },
    ],
  };

  // Podcast catalog episodes are third-party RSS show notes, not original
  // Podiverzum journalism: never emit NewsArticle here. Google News eligibility
  // is limited to published Podiverzum Heti editorial articles (/heti/:slug).

  // === AI-idézhetőség: tényblokk + FAQ ===
  // Determinisztikus, adatból származó tények és kérdés-válasz párok. Ezek a
  // formátumok jelennek meg a legtöbbet AI-válaszokban (ChatGPT, Perplexity,
  // Google AI Overviews), és a FAQPage strukturált adat a Google-nél is számít.
  const epTitleText = String(ep.display_title || ep.title || "");
  const podTitleText = String(pod.display_title || pod.title || "");
  const peopleNamesForFacts = safeEpisodePeople.map((p) => String(p.name)).filter(Boolean).slice(0, 8);
  const topicNamesForFacts = episodeTopicNames.slice(0, 8);
  const durationHuman = Number.isFinite(ep.duration_seconds) && Number(ep.duration_seconds) > 0
    ? (() => {
        const total = Math.round(Number(ep.duration_seconds) / 60);
        const h = Math.floor(total / 60);
        const mi = total % 60;
        return h > 0 ? `${h} óra ${mi} perc` : `${mi} perc`;
      })()
    : "";
  const publishedHuman = ep.published_at ? huDateText(ep.published_at) : "";
  const factRows: Array<[string, string]> = [
    ["Műsor", podTitleText],
    ...(publishedHuman ? [["Megjelenés", publishedHuman] as [string, string]] : []),
    ...(durationHuman ? [["Hossz", durationHuman] as [string, string]] : []),
    ...(peopleNamesForFacts.length ? [["Szereplők, említett nevek", peopleNamesForFacts.join(", ")] as [string, string]] : []),
    ...(topicNamesForFacts.length ? [["Témák", topicNamesForFacts.join(", ")] as [string, string]] : []),
  ];
  const factsHtml = `<section aria-label="Röviden"><h2>Röviden</h2><dl>${factRows
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
    .join("")}</dl></section>`;

  const answerLead = sentenceExcerpt(aiSummaryText || bodyParas.slice(0, 2).join(" ") || longText, 600);
  const epFaqs: Array<{ q: string; a: string }> = [];
  if (answerLead) {
    epFaqs.push({
      q: `Miről szól ez az epizód: „${epTitleText}”?`,
      a: `${answerLead}${podTitleText ? ` Az epizód a ${podTitleText} című magyar podcast egyik adása${publishedHuman ? `, megjelenés: ${publishedHuman}` : ""}.` : ""}`,
    });
  }
  if (peopleNamesForFacts.length) {
    epFaqs.push({
      q: `Kik szerepelnek vagy kiket említenek ebben az epizódban: „${epTitleText}”?`,
      a: `Az epizódban a következő nevek szerepelnek vagy hangzanak el: ${peopleNamesForFacts.join(", ")}.`,
    });
  }
  if (topicNamesForFacts.length) {
    epFaqs.push({
      q: `Milyen témákat érint ez az epizód: „${epTitleText}”?`,
      a: `Fő témái: ${topicNamesForFacts.join(", ")}.`,
    });
  }
  if (publishedHuman || durationHuman) {
    epFaqs.push({
      q: `Mikor jelent meg és milyen hosszú ez az epizód: „${epTitleText}”?`,
      a: `${publishedHuman ? `Megjelenés: ${publishedHuman}. ` : ""}${durationHuman ? `Hossz: ${durationHuman}. ` : ""}Az epizód a Podiverzumon hallgatható meg: ${canonical}`.trim(),
    });
  }
  // Episode Q&A pilot: grounded, published answers (treatment group only; the
  // view returns nothing when the pilot is disabled). When present they replace
  // the generic FAQs so the visible HTML and FAQPage JSON-LD stay identical.
  const { data: qaRows } = await (supabase as any)
    .from("episode_answers_public")
    .select("anchor,question,answer,speaker,start_sec,timestamp_status")
    .eq("episode_id", ep.id)
    .order("position");
  const qa = ((qaRows || []) as any[]).filter((r) => r.question && r.answer);
  const fmtTs = (s: number) => { const t = Math.floor(s); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
  const qaHtml = qa.length
    ? `<section aria-label="Milyen kérdésekre kapsz választ?"><h2>Milyen kérdésekre kapsz választ ebben az epizódban?</h2>${qa.map((r) => {
        const ts = r.timestamp_status === "audio_verified" && r.start_sec != null
          ? ` <a href="${canonical}?t=${Math.floor(r.start_sec)}">Hallgasd meg ${fmtTs(r.start_sec)}-tól</a>` : "";
        return `<div id="${esc(r.anchor)}"><h3>${esc(r.question)}</h3><p>${esc(r.answer)}${r.speaker ? ` — ${esc(r.speaker)}` : ""}${ts}</p></div>`;
      }).join("")}<p><small>A válaszok az epizód gépi leiratából, a beszélgetés tartalma alapján készültek; nem szakmai tanácsadás.</small></p></section>`
    : "";
  const faqSource = qa.length >= 2 ? qa.map((r) => ({ q: r.question, a: r.answer })) : epFaqs;
  const epFaqHtml = qa.length >= 2 ? "" : (epFaqs.length >= 2
    ? `<section aria-label="Gyakori kérdések"><h2>Gyakori kérdések erről az epizódról: „${esc(epTitleText)}”</h2>${epFaqs
        .map((f) => `<details open><summary><strong>${esc(f.q)}</strong></summary><p>${esc(f.a)}</p></details>`)
        .join("")}</section>`
    : "");
  const epFaqLd = faqSource.length >= 2
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqSource.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      }
    : null;

  const jsonLdList = isAcceptedHungarian
    ? [ld, breadcrumbs, ...(epFaqLd ? [epFaqLd] : []), ...episodePersonJsonLd]
    : [];



  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage: editorialImage.url,
      ogImageWidth: editorialImage.width,
      ogImageHeight: editorialImage.height,
      ogType: "article",
      jsonLd: jsonLdList,
      noindex: !isAcceptedHungarian,
      bodyHtml: `<article>
<header>
  <p><a href="${SITE}/podcast/${pod.slug}">${esc(pod.display_title || pod.title)}</a></p>
  <h1>${esc(ep.display_title || ep.title)}</h1>
  ${editorialImage.url ? `<img src="${esc(editorialImage.url)}" alt="${esc(ep.display_title || ep.title)}"${editorialImage.width && editorialImage.height ? ` width="${editorialImage.width}" height="${editorialImage.height}"` : ""} />` : ""}
  ${ep.published_at ? `<time datetime="${esc(ep.published_at)}">${esc(ep.published_at.slice(0, 10))}</time>` : ""}${isoDuration ? ` <span>· ${esc(isoDuration)}</span>` : ""}
</header>
${intentNavigationHtml}
${aiSummaryText ? `<section><h2>Összefoglaló</h2><p><strong>${esc(aiSummaryText)}</strong></p></section>` : ""}
${factsHtml}
${chaptersHtml}
${bodyParas.length ? `<section><h2>Ebben az epizódban</h2>${bodyParas.map((p) => `<p>${esc(p)}</p>`).join("")}${bodyPrimary === cleanText && cleanSourceLabel ? `<p><small>Forrás: ${/^https:\/\/(www\.youtube\.com|open\.spotify\.com)\//.test(cleanSourceUrl) ? `<a href="${esc(cleanSourceUrl)}" rel="nofollow noopener">${esc(cleanSourceLabel)}</a>` : esc(cleanSourceLabel)} (reklámok és linkek nélkül)</small></p>` : ""}</section>` : (longText ? `<section><p>${esc(longText)}</p></section>` : "")}
${entitySection ? `<section><h2>Említett entitások</h2>${entitySection}</section>` : ""}
${epInternalAudioUsable ? `<section><h2>Hallgasd meg</h2><audio controls preload="none" src="${esc(ep.audio_url)}"></audio></section>` : epFallbackUrl ? `<section><h2>Hallgasd meg</h2><p><a href="${esc(epFallbackUrl)}" rel="nofollow noopener">Megnyitás külső platformon</a></p></section>` : ""}
${qaHtml}
${epFaqHtml}
${siblingsHtml}
${relatedHtml}
</article>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}


function huDateText(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCFullYear()}. ${String(d.getUTCMonth() + 1).padStart(2, "0")}. ${String(d.getUTCDate()).padStart(2, "0")}.`;
}

function slugify(v: string, kind: string) {
  if (kind === "ticker") return v.replace(/[^a-zA-Z0-9.]+/g, "").toUpperCase();
  return v
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}

function isAcceptedHungarianPrerenderPodcast(p: any): boolean {
  if (!p) return false;
  // Egy időszakosan hibás RSS feed nem érvényteleníti a már meglévő magyar
  // epizód-oldalakat: csak a szándékosan deaktivált műsorokat vesszük ki az
  // indexből. (2026-08-19: a `failed` gate 34 700 epizódot tett noindexre,
  // miközben a sitemap indexelésre küldte őket.)
  if (p.rss_status === "inactive") return false;
  return p.language_decision === "accept_hungarian";
}

async function buildCategory(
  supabase: ReturnType<typeof createClient>,
  slug: string,
  urlPrefix: string = "kategoria",
) {
  const { data: cat, error: catError } = await supabase
    .from("categories")
    .select("name, slug, description, seo_title, seo_description, taxonomy_keys")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  if (catError) throw new Error("Category lookup failed");
  if (!cat) return null;

  const taxKeys = Array.isArray((cat as any).taxonomy_keys) && (cat as any).taxonomy_keys.length
    ? (cat as any).taxonomy_keys
    : [cat.name];
  const { data: pods } = await supabase
    .from("podcasts")
    .select("id, title, display_title, slug, summary, image_url, language_decision")
    .in("category", taxKeys)
    .eq("language_decision", "accept_hungarian")
    .eq("rss_status", "active")
    .order("podiverzum_rank", { ascending: false })
    .limit(50);

  const list = (pods ?? []) as Array<Record<string, any>>;
  const podcastIds = list.map((p) => p.id).filter(Boolean).slice(0, 50);
  const { data: eps } = podcastIds.length
    ? await supabase
        .from("episodes")
        .select("title, display_title, slug, published_at, ai_summary, summary, podcast:podcasts!inner(title, display_title, slug, language_decision, rss_status)")
        .in("podcast_id", podcastIds)
        .eq("podcast.language_decision", "accept_hungarian")
        .eq("podcast.rss_status", "active")
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(24)
    : { data: [] };
  const episodes = (eps ?? []) as Array<Record<string, any>>;
  const copyInput = { name: cat.name as string, slug: cat.slug as string, description: stripHtml(cat.description), seoTitle: stripHtml(cat.seo_title), seoDescription: stripHtml(cat.seo_description) };
  const title = categoryTitle(copyInput);
  const desc = categoryMetaDescription(copyInput);
  const { data: activeCategories } = await supabase.from("categories").select("name,slug,active")
    .eq("active", true).order("sort_order", { ascending: true });
  const relatedCategoryLinks = discoveryCategories((activeCategories || []) as any[], cat.slug as string).map((c: any) =>
    `<li><a href="${SITE}/kategoria/${esc(c.slug)}">${esc(c.name)}</a></li>`).join("");
  const canonical = `${SITE}/${urlPrefix}/${cat.slug}`;
  const ogImage = list[0]?.image_url ?? null;

  const html = list
    .map((p) => {
      const u = `${SITE}/podcast/${p.slug}`;
      const s = truncate(stripHtml(p.summary), 200);
      return `<li><a href="${u}"><strong>${esc(p.display_title || p.title)}</strong></a>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
    })
    .join("");
  const episodeHtml = episodes
    .map((e) => {
      const p = Array.isArray(e.podcast) ? e.podcast[0] : e.podcast;
      if (!p?.slug || !e.slug) return "";
      const u = `${SITE}/podcast/${p.slug}/${e.slug}`;
      const s = truncate(stripHtml(e.ai_summary || e.summary), 180);
      return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(p.display_title || p.title)}</em>${e.published_at ? ` <time datetime="${esc(e.published_at)}">${esc(String(e.published_at).slice(0, 10))}</time>` : ""}${s ? `<p>${esc(s)}</p>` : ""}</li>`;
    })
    .filter(Boolean)
    .join("");

  const episodeItems = episodes
    .map((e) => {
      const p = Array.isArray(e.podcast) ? e.podcast[0] : e.podcast;
      if (!p?.slug || !e.slug) return null;
      return {
        url: `${SITE}/podcast/${p.slug}/${e.slug}`,
        name: e.display_title || e.title,
      };
    })
    .filter(Boolean) as Array<{ url: string; name: string }>;
  const podcastItems = list.map((p) => ({
    url: `${SITE}/podcast/${p.slug}`,
    name: p.display_title || p.title,
  }));
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: [...episodeItems, ...podcastItems].slice(0, 50).map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: item.url,
      name: item.name,
    })),
  };

  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage,
      jsonLd: [itemList, {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Kezdőlap", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: "Kategóriák", item: `${SITE}/kategoriak` },
          { "@type": "ListItem", position: 3, name: cat.name, item: canonical },
        ],
      }],
      bodyHtml: `<header>
<nav aria-label="Morzsamenü"><a href="${SITE}/">Kezdőlap</a> / <a href="${SITE}/kategoriak">Kategóriák</a> / <span aria-current="page">${esc(cat.name)}</span></nav>
<h1>${esc(categoryHeading(copyInput))}</h1><p>${esc(categoryIntro(copyInput))}</p>
<p>Válogass a műsorok és a friss epizódok között, vagy keress a kategórián belül.</p></header>
${relatedCategoryLinks ? `<nav aria-label="További podcast kategóriák"><ul>${relatedCategoryLinks}</ul></nav>` : ""}
<main>${episodeHtml ? `<section><h2>Friss epizódok</h2><ul>${episodeHtml}</ul></section>` : ""}<section><h2>Podcastok</h2><ul>${html}</ul></section></main>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// --- Canonical-table entity builders -------------------------------------
// People → public.people + public.person_episode_mentions
async function buildPerson(
  supabase: ReturnType<typeof createClient>,
  slug: string,
  urlPrefix: string,
) {
  const { data: person } = await (supabase as any)
    .from("people")
    .select("id, name, slug, image_url, ai_bio, ai_bio_status, ai_bio_confidence, overview_text, short_description_hu, page_summary_hu, wikipedia_extract, wikipedia_description, wikipedia_match_status, wikipedia_match_confidence, short_bio, identity_ambiguous, identity_status, needs_human_review_identity, ai_recommended_action, disambiguation_label, manual_approved, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count, is_public, is_indexable, ai_review_status, activation_status")
    .eq("slug", slug)
    .maybeSingle();
  if (!person || person.identity_status === "merged_into") {
    const { data: canonicalSlug } = await (supabase as any).rpc("resolve_person_redirect_v1", { p_slug: slug });
    if (typeof canonicalSlug === "string" && canonicalSlug !== slug) {
      return new Response(null, { status: 301, headers: { ...baseHeaders, Location: `${SITE}/szemelyek/${canonicalSlug}` } });
    }
  }
  if (!person || person.is_public === false) return null;
  const historicalWithoutEvidence = (
      person.is_deceased === true
      || person.is_historical === true
      || person.persona === "historical"
      || Boolean(person.date_of_death)
      || person.is_living === false
    )
    && person.has_archival_evidence !== true
    && person.manual_approved !== true;
  if (historicalWithoutEvidence) return null;
  // FONTOS: a `recompute_person_gated_counts()` auto-aktiválás `activation_status='active'`-ot
  // állít be (2026-06-03), ezért csak az EXPLICIT blokkoló státuszok tiltják az indexelést.
  // Korábbi whitelist ("indexable"/"manual_approved") minden auto-aktivált személyt noindexre tett.
  const blockedActivation = ["inactive", "public_noindex", "hidden", "rejected"];
  const noindex = person.is_indexable === false
    || historicalWithoutEvidence
    || ["needs_human_review", "duplicate_candidate"].includes(person.ai_review_status || "")
    || blockedActivation.includes(String(person.activation_status || ""));

  // Same rule and totals as the visitor page (person_public_episode_links_v1 via
  // get_person_page_episodes_v1): rejected / needs_review never, unreviewed same-name rows
  // only while the person has no verified link, and then only as mentions.
  const [{ data: rows }, { data: hasTraffic }] = await Promise.all([
    (supabase as any).rpc("get_person_page_episodes_v1", { p_person_id: person.id, p_limit: 40 }),
    (supabase as any).rpc("person_page_has_search_traffic_v1", { p_slug: person.slug }),
  ]);
  const pageRows = (rows ?? []) as Array<any>;
  const totalEpisodes = Number(pageRows[0]?.total_episodes ?? 0);
  const copy = formatPersonPage({ personId: person.id, name: person.name, count: totalEpisodes,
    identityLabel: person.disambiguation_label, historical: Boolean(person.is_deceased || person.is_historical), episodes: pageRows,
    reviewedProfile: getReviewedPersonProfile(person, pageRows) });
  const eps = pageRows
    .map((r) => ({
      id: r.id, title: r.title, display_title: r.display_title, slug: r.slug,
      published_at: r.published_at, ai_summary: r.ai_summary, role_type: r.role_type, mention_type: r.mention_type, verified: r.verified,
      podcast: { title: r.podcast_title, display_title: r.podcast_display_title, slug: r.podcast_slug, image_url: r.podcast_image_url },
    }))
    .filter((e) => e.slug && e.podcast.slug)
    .sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));

  // Topics of this person's episodes → person page links into the topic graph.
  const epIds = eps.map((e) => e.id).filter(Boolean).slice(0, 40);
  let personTopics: Array<{ name: string; slug: string; count: number }> = [];
  if (epIds.length) {
    const { data: topicRows } = await (supabase as any)
      .from("episode_topic_map")
      .select(`topic_id, topics!inner(name, slug, is_public, is_indexable)`)
      .in("episode_id", epIds)
      .limit(400);
    const m = new Map<string, { name: string; slug: string; count: number }>();
    for (const r of (topicRows ?? []) as any[]) {
      const t = r.topics;
      if (!t || t.is_public === false || t.is_indexable === false || !t.slug) continue;
      const prev = m.get(t.slug);
      if (prev) prev.count += 1;
      else m.set(t.slug, { name: t.name, slug: t.slug, count: 1 });
    }
    personTopics = [...m.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  }

  // Grounded Q&A (person-page-enricher) → FAQ section + FAQPage structured data.
  const { data: faqRows } = await (supabase as any)
    .from("person_faqs")
    .select("question, answer, position")
    .eq("person_id", person.id)
    .order("position", { ascending: true });
  const personFaqs = ((faqRows ?? []) as any[])
    .map((f) => ({ q: String(f.question || "").trim(), a: String(f.answer || "").trim() }))
    .filter((f) => f.q.length > 5 && f.a.length > 10)
    .slice(0, 6);

  const canonical = `${SITE}/${urlPrefix}/${slug}`;
  const bio = copy.reviewedProfile && !person.manual_approved ? "" : safePersonBioForPrerender(person) || String(person.page_summary_hu || "").trim();
  const seoLead = safePersonSeoLeadForPrerender(person) || firstSeoSentence(bio);
  const trustedIdentity = hasTrustedPersonIdentity(person);
  const safeImage = safePersonImageForPrerender(person);
  const epCount = totalEpisodes;
  const historical = Boolean(person.is_deceased || person.is_historical || person.persona === "historical" || person.date_of_death || person.is_living === false);
  const episodesHeading = personRelatedListHeading(person.name, eps, "episodes", historical);
  const showsHeading = personRelatedListHeading(person.name, eps, "shows", historical);
  const desc = copy.description;
  const reviewedProfileHtml = copy.reviewedProfile
    ? `<section aria-label="Forrásolt bemutatás"><h2>Ki ő?</h2>${copy.reviewedProfile.claims.map(claim =>
        `<p>${esc(claim.text)} <a href="${esc(claim.sourceUrl)}" rel="noopener noreferrer">${esc(claim.sourceLabel)} (${esc(claim.sourceDate)})</a></p>`).join("")}<p>Források ellenőrizve: ${esc(copy.reviewedProfile.reviewedAt)}</p></section>`
    : "";
  // Short enough for seoTitle's 60-char cut (it used to drop the verb).
  const title = copy.title;
  const emptyThin = totalEpisodes === 0 && !bio && hasTraffic !== true;

  const huDate = (v: unknown) => {
    const d = v ? new Date(String(v)) : null;
    return d && !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  };
  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    const d = huDate(e.published_at);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${d ? ` (${d})` : ""} — <strong>${esc(personEpisodeRoleLabel(e, historical))}</strong>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  // Shows this person appears in → person page links down to show pages.
  const showsMap = new Map<string, { slug: string; name: string; count: number }>();
  for (const e of eps) {
    const ps = e.podcast?.slug;
    if (!ps) continue;
    const prev = showsMap.get(ps);
    if (prev) prev.count += 1;
    else showsMap.set(ps, { slug: ps, name: e.podcast.display_title || e.podcast.title || ps, count: 1 });
  }
  const topShows = [...showsMap.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  const showsHtml = topShows.length
    ? `<section><h2>${esc(showsHeading)}</h2><ul>${topShows
        .map((sh) => `<li><a href="${SITE}/podcast/${esc(sh.slug)}"><strong>${esc(sh.name)}</strong></a> — ${sh.count} kapcsolódó epizód</li>`)
        .join("")}</ul></section>`
    : "";
  const topicsHtml = personTopics.length
    ? `<section><h2>Témák, amelyekhez ${esc(person.name)} kapcsolódik</h2><ul>${personTopics
        .map((t) => `<li><a href="${SITE}/temak/${esc(t.slug)}">${esc(t.name)}</a> — ${t.count} epizód</li>`)
        .join("")}</ul></section>`
    : "";
  const itemList = eps.length
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: `${person.name} podcast epizódjai`,
        itemListElement: eps.map((e, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`,
          name: e.display_title || e.title,
        })),
      }
    : null;


  const personLd: Record<string, unknown> = trustedIdentity ? {
    "@context": "https://schema.org",
    "@type": "Person",
    name: person.name,
    url: canonical,
  } : {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${person.name} podcast epizódok`,
    url: canonical,
  };
  if (safeImage && trustedIdentity) personLd.image = safeImage;
  if (bio) personLd.description = truncate(bio, 500);
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Személyek", item: `${SITE}/szemelyek` },
      { "@type": "ListItem", position: 3, name: person.name, item: canonical },
    ],
  };
  const personFaqLd = personFaqs.length >= 2
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: personFaqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      }
    : null;
  const personFaqHtml = personFaqs.length >= 2
    ? `<section aria-label="Gyakori kérdések"><h2>Gyakori kérdések: ${esc(person.name)}</h2>${personFaqs
        .map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`)
        .join("")}</section>`
    : "";

  const personHtml = shell({
      title,
      preserveTitle: copy.preserveTitle,
      description: desc,
      canonical,
      ogImage: safeImage,
      jsonLd: [
        personLd,
        ...(itemList ? [itemList] : []),
        ...(personFaqLd ? [personFaqLd] : []),
        breadcrumb,
      ],
      // Empty page: still reachable, indexed only with a profile or existing Google visits.
      noindex: noindex || emptyThin,
      bodyHtml: `<header><h1>${esc(person.name)}</h1>${person.disambiguation_label ? `<p>${esc(person.disambiguation_label)}</p>` : ""}<p>${esc(copy.intro)}</p>${bio ? `<p>${esc(truncate(bio, 600))}</p>` : ""}</header>
<main>${reviewedProfileHtml}${person.id === "67e078d8-a704-4236-bfac-201923b15ae8" && person.is_indexable !== false ? `<section><h2>Kapcsolódó aktuális hírek</h2><p>Ruff Bálinttal kapcsolatos hírek partnerünk, a <a href="https://hirekx.hu/tag/ruff-balint">HIREKX.hu</a> hírgyűjtő oldalán.</p></section>` : ""}${eps.length
  ? `<h2>${esc(episodesHeading)}</h2><p>${totalEpisodes} ellenőrzött vagy megbízható epizód${totalEpisodes > eps.length ? `, ebből a ${eps.length} legrelevánsabb` : ""}.</p><ul>${html}</ul>`
  : `<h2>Még nincs ellenőrzött epizód</h2><p>${esc(person.name)} nevét a katalógus ismeri, de egyetlen epizódnál sem igazolt még, hogy róla van szó — azonos nevű emberek miatt csak ellenőrzött kapcsolatot mutatunk.</p><p><a href="${SITE}/kereses?q=${encodeURIComponent(`"${person.name}"`)}" rel="nofollow">Keresés pontos névre</a></p>`}
${showsHtml}
${topicsHtml}
${personFaqHtml}
<nav><a href="${SITE}/szemelyek">Összes személy</a> · <a href="${SITE}/szemelyek/abc">Személyek A–Z</a> · <a href="${SITE}/temak">Témák</a> · <a href="${SITE}/podcastok">Magyar podcastok</a></nav></main>`,
    });
  // An empty page is not indexed, but its links (people hub, search) stay followable.
  const finalPersonHtml = !noindex && emptyThin
    ? personHtml.replace('content="noindex,nofollow"', 'content="noindex,follow"')
    : personHtml;
  return new Response(new TextEncoder().encode(finalPersonHtml),
    { headers: new Headers(baseHeaders) },
  );
}

// Topics → public.topics + public.episode_topic_map
async function buildTopic(
  supabase: ReturnType<typeof createClient>,
  slug: string,
  urlPrefix: string,
) {
  const { data: topic } = await (supabase as any)
    .from("topics")
    .select("id, name, slug, description, seo_title, seo_description, intro_text, intro_long_hu, faqs, is_public, is_indexable, domain, parent_topic_id, topic_type")
    .eq("slug", slug)
    .maybeSingle();
  if (!topic || topic.is_public === false) return null;

  // Sibling topics for hub-to-hub interlinking: topic pages were leaf nodes,
  // so PageRank stopped there instead of flowing across the topic graph.
  const siblingQuery = (supabase as any)
    .from("topics")
    .select("name, slug, episode_count")
    .neq("id", topic.id)
    .eq("is_public", true)
    .eq("is_indexable", true)
    .order("episode_count", { ascending: false })
    .limit(14);
  const { data: siblingTopics } = topic.domain
    ? await siblingQuery.eq("domain", topic.domain)
    : await siblingQuery;

  const { data: rows } = await (supabase as any)
    .from("episode_topic_map")
    .select(`episode_id, episodes!inner(title, display_title, slug, published_at, ai_summary, podcast:podcasts!inner(title, display_title, slug, image_url, language_decision))`)
    .eq("topic_id", topic.id)
    .order("confidence", { ascending: false })
    .limit(120);

  const eps = ((rows ?? []) as Array<any>)
    .map((r) => r.episodes)
    .filter((e) => e && isAcceptedHungarianPrerenderPodcast(e.podcast))
    .slice(0, 40);

  const canonical = `${SITE}/${urlPrefix}/${slug}`;
  const epCount = eps.length;
  const countLabel = epCount > 0 ? ` – ${epCount} podcast epizód` : "";
  const title = `${topic.name}${countLabel} magyar podcastokból | Podiverzum`;
  const desc = topic.seo_description
    || truncate(stripHtml(topic.intro_text || topic.description) || `${topic.name} témában ${epCount > 0 ? `${epCount} magyar podcast epizód` : "magyar podcast epizódok"}: friss és időtálló beszélgetések a Podiverzum katalógusából.`, 160);
  const ogImage = eps[0]?.podcast?.image_url ?? null;

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`,
      name: e.display_title || e.title,
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Témák", item: `${SITE}/temak` },
      { "@type": "ListItem", position: 3, name: topic.name, item: canonical },
    ],
  };

  // Shows that actually cover this topic → topic hub links down to show pages.
  const showsMap = new Map<string, { slug: string; name: string; count: number }>();
  for (const e of eps) {
    const ps = e.podcast?.slug;
    if (!ps) continue;
    const prev = showsMap.get(ps);
    if (prev) prev.count += 1;
    else showsMap.set(ps, { slug: ps, name: e.podcast.display_title || e.podcast.title || ps, count: 1 });
  }
  const topShows = [...showsMap.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  const showsHtml = topShows.length
    ? `<section><h2>Műsorok, amelyek ${esc(topic.name)} témában beszélnek</h2><ul>${topShows
        .map((sh) => `<li><a href="${SITE}/podcast/${esc(sh.slug)}"><strong>${esc(sh.name)}</strong></a> — ${sh.count} kapcsolódó epizód</li>`)
        .join("")}</ul></section>`
    : "";
  const siblingsHtml = Array.isArray(siblingTopics) && siblingTopics.length
    ? `<section><h2>Kapcsolódó témák</h2><ul>${(siblingTopics as any[])
        .map((t) => `<li><a href="${SITE}/temak/${esc(t.slug)}">${esc(t.name)}</a>${t.episode_count ? ` — ${t.episode_count} epizód` : ""}</li>`)
        .join("")}</ul></section>`
    : "";

  const topicFaqList = (Array.isArray(topic.faqs) ? topic.faqs : []).filter((f: any) => f?.q && f?.a);
  const topicIntroHtml = topic.intro_long_hu
    ? String(topic.intro_long_hu).split(/\n{2,}/).map((p: string) => `<p>${esc(p)}</p>`).join("")
    : topic.intro_text ? `<p>${esc(stripHtml(topic.intro_text))}</p>` : "";
  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage,
      jsonLd: topicFaqList.length ? [itemList, breadcrumb, {
        "@context": "https://schema.org", "@type": "FAQPage",
        mainEntity: topicFaqList.map((f: any) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      }] : [itemList, breadcrumb],
      noindex: topic.is_indexable === false,
      bodyHtml: `<header><h1>${esc(topic.name)}</h1>${topicIntroHtml}</header>
${topicFaqList.length ? `<section><h2>Gyakori kérdések</h2>${topicFaqList.map((f: any) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}</section>` : ""}
<main>${topic.slug === "mesterseges-intelligencia" && topic.is_indexable !== false ? `<section><h2>Aktuális hírek a témában</h2><p>A mesterséges intelligenciával kapcsolatos friss fejleményeket partnerünk <a href="https://hirekx.hu/tag/mesterseges-intelligencia">HIREKX.hu</a> tematikus hírgyűjtő oldalán követheted.</p></section>` : ""}<h2>Epizódok</h2><ul>${html}</ul>
${showsHtml}
${siblingsHtml}
<nav><a href="${SITE}/temak">Összes téma</a> · <a href="${SITE}/temak/abc">Téma A–Z</a> · <a href="${SITE}/podcastok">Magyar podcastok</a></nav></main>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// Organizations (company/ceg) → public.organizations + episode_organization_map
async function buildOrganization(
  supabase: ReturnType<typeof createClient>,
  slug: string,
  urlPrefix: string,
) {
  const { data: org } = await (supabase as any)
    .from("organizations")
    .select("id, name, slug, logo_url, ai_bio, wikipedia_extract, short_description_hu, is_public, is_indexable, ai_review_status, ai_duplicate_of_organization_id")
    .eq("slug", slug)
    .maybeSingle();
  // A merged duplicate (e.g. telex.hu → Telex) permanently redirects to the canonical page. The hidden
  // row is not readable here, so the canonical slug comes from resolve_org_redirect_v1.
  if (!org || org.ai_duplicate_of_organization_id) {
    const { data: target } = await (supabase as any).rpc("resolve_org_redirect_v1", { _slug: slug });
    if (typeof target === "string" && target && target !== slug) {
      return new Response(null, { status: 301, headers: { Location: `${SITE}/ceg/${target}`, "Cache-Control": "public, max-age=3600" } });
    }
  }
  if (!org || org.is_public === false) return null;
  const noindex = org.is_indexable === false
    || ["needs_human_review", "duplicate_candidate"].includes(org.ai_review_status || "");

  // Publisher: its own shows are listed separately and their episodes are not "mentions".
  const { data: pubRows } = await (supabase as any)
    .from("podcast_publishers")
    .select("podcasts!inner(id, title, display_title, slug, language_decision, podiverzum_rank)")
    .eq("organization_id", org.id)
    .in("status", ["accepted", "manual_accepted"])
    .limit(200);
  const ownPods = ((pubRows ?? []) as Array<any>)
    .map((r) => r.podcasts)
    .filter((p) => p?.slug && isAcceptedHungarianPrerenderPodcast(p))
    .sort((a, b) => Number(b.podiverzum_rank || 0) - Number(a.podiverzum_rank || 0));
  const ownIds = new Set(ownPods.map((p) => p.id));

  const { data: rows } = await (supabase as any)
    .from("episode_organization_map")
    .select(`episode_id, episodes!inner(title, display_title, slug, published_at, ai_summary, podcast:podcasts!inner(id, title, display_title, slug, image_url, language_decision))`)
    .eq("organization_id", org.id)
    .order("confidence", { ascending: false })
    .limit(160);

  const eps = ((rows ?? []) as Array<any>)
    .map((r) => r.episodes)
    .filter((e) => e && isAcceptedHungarianPrerenderPodcast(e.podcast) && !ownIds.has(e.podcast.id))
    .slice(0, 40);

  const canonical = `${SITE}/ceg/${slug}`;
  const bio = stripHtml(org.ai_bio || org.wikipedia_extract || org.short_description_hu || "");
  const epCount = eps.length;
  const companyEpLabel = ownPods.length > 0
    ? ` – ${ownPods.length} saját podcast`
    : epCount > 0 ? ` – ${epCount} podcast epizódban említve` : "";
  const title = `${org.name}${companyEpLabel || " podcast említések"} | Podiverzum`;
  const ownLine = ownPods.length > 0 ? ` ${ownPods.length} saját podcast a Podiverzumon.` : "";
  const desc = bio
    ? truncate(`${firstSentence(bio)}${ownLine}${!ownLine && epCount > 0 ? ` Megnézhető ${epCount} kapcsolódó podcast epizód.` : ""}`, 160)
    : truncate(`${org.name}${ownLine ? ` podcastjai:${ownLine}` : ` említései ${epCount > 0 ? `${epCount} ` : ""}magyar podcast epizódban.`} Kapcsolódó műsorok, beszélgetések és témák a Podiverzumon.`, 160);
  const ownHtml = ownPods.length
    ? `<section><h2>${esc(org.name)} saját podcastjai</h2><ul>${ownPods.map((p) => `<li><a href="${SITE}/podcast/${esc(p.slug)}"><strong>${esc(p.display_title || p.title)}</strong></a></li>`).join("")}</ul></section>`
    : "";

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const orgLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: org.name,
    url: canonical,
  };
  if (org.logo_url) orgLd.logo = org.logo_url;
  if (bio) orgLd.description = truncate(bio, 500);
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Cégek és szervezetek", item: `${SITE}/cegek` },
      { "@type": "ListItem", position: 3, name: org.name, item: canonical },
    ],
  };

  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage: org.logo_url,
      jsonLd: [orgLd, breadcrumb],
      noindex,
      bodyHtml: `<header><h1>${esc(org.name)}</h1>${bio ? `<p>${esc(truncate(bio, 600))}</p>` : ""}</header>
<main>${ownHtml}${html ? `<h2>${ownPods.length ? "Említések más műsorokban" : "Epizódok"}</h2><ul>${html}</ul>` : ""}</main>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// Mood collections → public.mood_collections + episode_ids
async function buildMoodCollection(
  supabase: ReturnType<typeof createClient>,
  slug: string,
) {
  const { data: coll } = await (supabase as any)
    .from("mood_collections")
    .select("title, slug, description, short_description, episode_ids, podcast_ids, active")
    .eq("slug", slug)
    .maybeSingle();
  if (!coll || coll.active === false) return null;

  const episodeIds = (coll.episode_ids ?? []) as string[];
  let eps: Array<any> = [];
  if (episodeIds.length) {
    const { data } = await (supabase as any)
      .from("episodes")
      .select(`title, display_title, slug, ai_summary, published_at, image_url, podcast:podcasts!inner(title, display_title, slug, image_url, language_decision)`)
      .in("id", episodeIds.slice(0, 60));
    eps = ((data ?? []) as Array<any>)
      .filter((e) => isAcceptedHungarianPrerenderPodcast(e.podcast))
      .slice(0, 40);
  }

  const canonical = `${SITE}/hangulatok/${slug}`;
  const title = `${coll.title} — hangulati podcast ajánló | Podiverzum`;
  const desc = truncate(
    stripHtml(coll.short_description || coll.description || `${coll.title} — válogatott magyar podcast epizódok hangulat szerint.`),
    160,
  );
  const ogImage = eps[0]?.image_url || eps[0]?.podcast?.image_url || null;

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: coll.title,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`,
      name: e.display_title || e.title,
    })),
  };

  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage,
      jsonLd: [itemList],
      bodyHtml: `<header><h1>${esc(coll.title)}</h1>${coll.description ? `<p>${esc(stripHtml(coll.description))}</p>` : ""}</header>
<main><h2>Epizódok</h2><ul>${html}</ul></main>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// Legacy fallback for ticker/ingredient (still use array columns on episodes).
async function buildLegacyEntity(
  supabase: ReturnType<typeof createClient>,
  kind: "ticker" | "ingredient",
  slug: string,
  urlPrefix: string,
) {
  const arrayCol = kind === "ticker" ? "tickers" : "ingredients";
  const matchValue = kind === "ticker" ? slug.toUpperCase() : slug;

  const { data } = await (supabase as any)
    .from("episodes")
    .select(`title, slug, published_at, ai_summary, ${arrayCol}, podcast:podcasts!inner(title, display_title, slug, language_decision, rss_status)`)
    .contains(arrayCol, [matchValue])
    .order("published_at", { ascending: false })
    .limit(60);

  let rows = (data ?? []) as Array<Record<string, any>>;
  rows = rows.filter((r: any) => isAcceptedHungarianPrerenderPodcast(r.podcast));
  if (!rows.length) return null;

  const human = slug.replace(/-/g, " ");
  const title = `${human} — epizódok a Podiverzumon`;
  const desc = `Magyar podcast epizódok ${human} témakörben.`;
  const canonical = `${SITE}/${urlPrefix}/${slug}`;

  const html = rows.slice(0, 40).map((r: any) => {
    const u = `${SITE}/podcast/${r.podcast.slug}/${r.slug}`;
    const s = truncate(stripHtml(r.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(r.title)}</strong></a> — <em>${esc(r.podcast.display_title || r.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      jsonLd: [],
      bodyHtml: `<header><h1>${esc(human)}</h1></header><main><ul>${html}</ul></main>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// ---------- Hub landing pages (single-segment SEO surfaces) ----------

type HubKind = "podcastok" | "szemelyek" | "szervezetek" | "cegek" | "partok" | "temak";

// ---------- hub SEO helpers (Wave 2) ----------

function hubCrossLinks(current: HubKind): string {
  const all: Array<{ kind: HubKind; href: string; label: string; blurb: string }> = [
    { kind: "podcastok", href: "/toplista", label: "Magyar toplista", blurb: "Aktív műsorok, friss epizódok kategóriákba szervezve." },
    { kind: "szemelyek", href: "/szemelyek", label: "Személyek", blurb: "Műsorvezetők, megszólalók és említett közéleti nevek profiljai." },
    { kind: "cegek", href: "/cegek", label: "Cégek és szervezetek", blurb: "Cégek, médiumok, intézmények említései." },
    { kind: "partok", href: "/partok", label: "Pártok", blurb: "Magyar politikai pártok a podcastekben." },
    { kind: "temak", href: "/temak", label: "Témák", blurb: "Politika, gazdaság, AI, kultúra és további témakörök." },
  ];
  const others = all.filter((x) => x.kind !== current && !(current === "cegek" && x.kind === "szervezetek"));
  const items = others.map((o) => `<li><a href="${esc(o.href)}"><strong>${esc(o.label)}</strong></a> — ${esc(o.blurb)}</li>`).join("");
  return `<aside aria-label="További felfedezés"><h2>Tovább a Podiverzumban</h2><ul>${items}</ul></aside>`;
}

function hubFaq(kind: HubKind): Record<string, unknown> {
  const faqMap: Record<string, Array<{ q: string; a: string }>> = {
    podcastok: [
      { q: "Mi az a Podiverzum?", a: "A Podiverzum a teljes magyar podcast-világot indexelő kereső és felfedező felület. Minden epizódhoz AI-összefoglalót, említett személyeket, szervezeteket és témákat társítunk, hogy gyorsan megtaláld, amit keresel." },
      { q: "Hány magyar podcast van a Podiverzumban?", a: "Több mint 1 400 aktív magyar podcastet és 130 000+ epizódot indexelünk. Az aktív műsorokat rang szerint rendezzük, így a legjobbak előre kerülnek." },
      { q: "Ingyenes a Podiverzum?", a: "Igen, a Podiverzum teljesen ingyenes és regisztráció nélkül használható. Csak nyisd meg, keress vagy böngéssz." },
    ],
    szemelyek: [
      { q: "Kik szerepelnek a Személyek listán?", a: "Magyar közéleti szereplők, műsorvezetők, tényleges megszólalók, vállalkozók, művészek, sportolók és szakértők — valamint azok a nevek, akiket a magyar podcastek gyakran említenek. Minden személynél megtalálod, mely epizódok kapcsolódnak hozzá." },
      { q: "Honnan tudjátok, kit említenek?", a: "AI-modellek elemzik az epizódok címét, leírását és transkriptjét, majd kanonikus személyprofilokhoz kötik az említéseket. A nagyobb közéleti szereplőknél Wikipedia-megerősítéssel is dolgozunk." },
    ],
    szervezetek: [
      { q: "Milyen szervezetek vannak indexelve?", a: "Cégek, médiumok, intézmények, sportcsapatok, egyetemek, civil szervezetek és NGO-k — minden olyan szervezet, amelyet legalább három magyar podcast epizód említ." },
      { q: "Mit látok egy szervezet oldalán?", a: "A szervezet rövid bemutatóját (gyakran Wikipedia-forrásból), a kapcsolódó epizódokat és a műsorokat, amelyek a leggyakrabban beszélnek róla." },
    ],
    cegek: [
      { q: "Milyen szervezetek vannak indexelve?", a: "Cégek, médiumok, intézmények, sportcsapatok, egyetemek, civil szervezetek és NGO-k — minden olyan szervezet, amelyet legalább három magyar podcast epizód említ." },
    ],
    partok: [
      { q: "Mely pártok szerepelnek?", a: "Minden parlamenti és parlamenten kívüli releváns magyar párt — Fidesz, Tisza, KDNP, DK, MSZP, Momentum, Jobbik, Mi Hazánk, LMP, Párbeszéd, Kutyapárt, Munkáspárt és továbbiak." },
      { q: "Milyen kontextusban mutatjátok a pártokat?", a: "Pártonként megtalálod a friss említéseket a magyar podcast-világból, az epizódok kontextusát és azokat a műsorokat, amelyek a legtöbbet foglalkoznak az adott párttal." },
    ],
    temak: [
      { q: "Hogyan készülnek a témák?", a: "AI-elemzés bontja az epizódokat témákra: politika, gazdaság, AI, sport, kultúra, egészség és sok más. Minden téma külön oldalán a legrelevánsabb epizódok, kapcsolódó személyek és műsorok jelennek meg." },
      { q: "Találok-e új témákat?", a: "Igen — a rendszer folyamatosan tanul az új epizódokból, és új témajelölteket emelünk be, amint elég epizód kapcsolódik hozzájuk." },
    ],
  };
  const faqs = faqMap[kind] ?? [];
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question", name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

function hubFaqHtml(kind: HubKind): string {
  const faqMap: Record<string, Array<{ q: string; a: string }>> = (hubFaq as any)._cache ?? {};
  // Re-derive from hubFaq for HTML rendering
  const json = hubFaq(kind) as { mainEntity?: Array<{ name: string; acceptedAnswer: { text: string } }> };
  const items = (json.mainEntity ?? []).map((f) => `<details><summary><strong>${esc(f.name)}</strong></summary><p>${esc(f.acceptedAnswer.text)}</p></details>`).join("");
  if (!items) return "";
  return `<section aria-label="Gyakori kérdések"><h2>Gyakori kérdések</h2>${items}</section>`;
}

async function buildHub(supabase: ReturnType<typeof createClient>, kind: HubKind) {
  const canonical = `${SITE}/${kind === "szervezetek" ? "cegek" : kind}`;

  if (kind === "podcastok") {
    const { data } = await (supabase as any)
      .from("podcasts")
      .select("title, display_title, slug, summary, description, image_url, category, podiverzum_rank, rank_label")
      .eq("language_decision", "accept_hungarian")
      .eq("rss_status", "active")
      .order("podiverzum_rank", { ascending: false })
      .order("title", { ascending: true })
      .limit(80);
    const rows = (data ?? []) as Array<Record<string, any>>;
    const title = "Magyar podcastek listája — Podiverzum";
    const desc = "Fedezd fel a legjobb magyar podcasteket. Aktív műsorok, friss epizódok, AI-összefoglalókkal.";
    const intro = `<p>A <strong>Podiverzum</strong> a teljes magyar podcast-világot egy helyre gyűjti — több mint <strong>1 400 aktív magyar podcastet</strong> és <strong>130 000+ epizódot</strong> indexelünk folyamatosan. Az alábbi listán a legaktívabb ${rows.length} műsor szerepel, minőségi rangsor szerint.</p>
<p>Minden epizódhoz <strong>AI-összefoglalót</strong> készítünk magyarul, kiemeljük az említett <a href="/szemelyek">személyeket</a> és <a href="/cegek">szervezeteket</a>, és témakörökbe rendezzük a tartalmat — politika, gazdaság, AI, sport, kultúra, egészség. Lásd a teljes <a href="/temak">témalistát</a>.</p>
<p>A magyar podcastek között megtalálod a legnagyobb hírműsorokat, beszélgetős és interjú-podcasteket, üzleti és tech-műsorokat, kulturális és lifestyle-tartalmakat. A keresőnk nem csak címekre keres — a teljes epizód-tartalomban, az említett személyek és témák szintjén is megtalálja, amit szeretnél hallani.</p>`;
    const listHtml = rows.map((p) => {
      const u = `${SITE}/podcast/${p.slug}`;
      const s = truncate(stripHtml(p.summary || p.description), 200);
      return `<li><a href="${esc(u)}"><strong>${esc(p.display_title || p.title)}</strong></a>${p.category ? ` <em>· ${esc(categoryLabel(p.category) ?? "")}</em>` : ""}${s ? `<p>${esc(s)}</p>` : ""}</li>`;
    }).join("");
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: title,
      itemListElement: rows.map((p, i) => ({
        "@type": "ListItem", position: i + 1,
        url: `${SITE}/podcast/${p.slug}`, name: p.display_title || p.title,
      })),
    };
    return new Response(new TextEncoder().encode(shell({
      title, description: desc, canonical, jsonLd: [itemList, hubFaq(kind)],
      bodyHtml: `<header><h1>Magyar podcastek</h1>${intro}</header>
<main><h2>Aktív magyar podcastek (${rows.length})</h2><ul>${listHtml}</ul></main>
${hubFaqHtml(kind)}
${hubCrossLinks(kind)}`,
    })), { headers: new Headers(baseHeaders) });
  }

  if (kind === "szemelyek") {
    const { data } = await (supabase as any)
      .from("people")
      .select("name, slug, short_bio, short_description_hu, image_url, gated_episode_count, episode_count, is_public, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count")
      .eq("is_public", true)
      .eq("is_indexable", true)
      .in("activation_status", ["indexable", "manual_approved", "active"])
      .gt("gated_episode_count", 0)
      .order("gated_episode_count", { ascending: false })
      .limit(160);
    const rows = ((data ?? []) as Array<Record<string, any>>)
      .filter(isSafePublicPerson)
      .slice(0, 120);
    const title = "Személyek magyar podcastokban — Podiverzum";
    const desc = "Magyar közélet, üzlet és kultúra kapcsolódó személyei: műsorvezetők, tényleges megszólalók és gyakran említett nevek. Kikről beszélnek a leggyakrabban a magyar podcastek?";
    const intro = `<p>A <strong>Podiverzum</strong> több mint <strong>${rows.length}+ személyt</strong> indexel a magyar podcast-világból: műsorvezetőket, tényleges megszólalókat, említett közéleti neveket, vállalkozókat, művészeket, sportolókat, tudósokat és szakértőket. Minden személynél megtalálod, mely epizódok kapcsolódnak hozzá — kontextussal és AI-összefoglalókkal.</p>
<p>A személyek mögött <strong>Wikipedia-megerősítés</strong> és AI-elemzés áll: egyértelműen azonosítjuk a közéleti szereplőket, így nem keverednek össze a hasonló nevű személyek. Politikusoknál külön jelöljük a parlamenti szerepet és párthovatartozást — lásd a <a href="/partok">Pártok</a> hubot. Üzletembereknél a kapcsolódó <a href="/cegek">cégeket és intézményeket</a> is feltüntetjük.</p>
<p>Ha kíváncsi vagy, mely podcastokban kapcsolódik valaki az elmúlt időszak témáihoz, hol van tényleges megszólalóként azonosítva, vagy milyen <a href="/temak">témákban</a> említették — itt egy kattintással mindezt megtalálod. A lista az említések és igazolt szerepek száma szerint csökkenő sorrendben mutatja a legaktívabb kapcsolódó személyeket.</p>`;
    const listHtml = rows.map((p) => {
      const u = `${SITE}/szemelyek/${p.slug}`;
      const bio = truncate(stripHtml(p.short_description_hu || p.short_bio), 160);
      return `<li><a href="${esc(u)}"><strong>${esc(p.name)}</strong></a>${p.gated_episode_count ? ` <em>· ${p.gated_episode_count} epizód</em>` : ""}${bio ? `<p>${esc(bio)}</p>` : ""}</li>`;
    }).join("");
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: title,
      itemListElement: rows.map((p, i) => ({
        "@type": "ListItem", position: i + 1,
        url: `${SITE}/szemelyek/${p.slug}`, name: p.name,
      })),
    };
    return new Response(new TextEncoder().encode(shell({
      title, description: desc, canonical, jsonLd: [itemList, hubFaq(kind)],
      bodyHtml: `<header><h1>Személyek a magyar podcastekben</h1>${intro}</header>
<main><h2>Top ${rows.length} említett személy</h2><ul>${listHtml}</ul></main>
${hubFaqHtml(kind)}
${hubCrossLinks(kind)}`,
    })), { headers: new Headers(baseHeaders) });
  }

  if (kind === "szervezetek" || kind === "cegek") {
    const { data } = await (supabase as any)
      .from("organizations")
      .select("name, slug, org_type, logo_url, wikipedia_extract, gated_episode_count")
      .eq("is_indexable", true)
      .neq("org_type", "party")
      .gt("gated_episode_count", 0)
      .order("gated_episode_count", { ascending: false })
      .limit(150);
    const rows = (data ?? []) as Array<Record<string, any>>;
    const title = "Szervezetek és cégek — Podiverzum";
    const desc = "Cégek, intézmények, médiumok, sportcsapatok, egyetemek, NGO-k — mind, amelyeket a magyar podcastek említenek.";
    const intro = `<p>A <strong>Podiverzum</strong> ${rows.length}+ szervezetet indexel a magyar podcast-világból: vállalatokat, médiumokat, állami és önkormányzati intézményeket, sportcsapatokat, egyetemeket, civil szervezeteket és NGO-kat. Minden szervezethez megtalálod a friss említéseket, a kapcsolódó <a href="/szemelyek">személyeket</a> és a leginkább érintett <a href="/toplista">műsorokat</a>.</p>
<p>A szervezetek nagy részénél <strong>Wikipedia-megerősítéssel</strong> és típus-besorolással dolgozunk (cég, média, sportcsapat, oktatási intézmény, NGO stb.), így gyorsan szűrhetsz arra, ami valóban érdekel. Ha egy adott szektor — magyar fintech, hazai egyetemek, sportklubok vagy közmédia — érdekel, néhány kattintással átfogó képet kapsz arról, mit beszélnek róluk a magyar podcastek.</p>
<p>A politikai pártokat külön oldalon mutatjuk: lásd a <a href="/partok">Pártok</a> hubot a teljes listához. Témánkénti bontásért látogasd meg a <a href="/temak">Témák</a> hubot.</p>`;
    const listHtml = rows.map((o) => {
      const u = `${SITE}/ceg/${o.slug}`;
      const bio = truncate(stripHtml(o.wikipedia_extract), 160);
      return `<li><a href="${esc(u)}"><strong>${esc(o.name)}</strong></a>${o.org_type ? ` <em>· ${esc(o.org_type)}</em>` : ""}${o.gated_episode_count ? ` <em>· ${o.gated_episode_count} epizód</em>` : ""}${bio ? `<p>${esc(bio)}</p>` : ""}</li>`;
    }).join("");
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: title,
      itemListElement: rows.map((o, i) => ({
        "@type": "ListItem", position: i + 1,
        url: `${SITE}/ceg/${o.slug}`, name: o.name,
      })),
    };
    return new Response(new TextEncoder().encode(shell({
      title, description: desc, canonical, jsonLd: [itemList, hubFaq(kind)],
      bodyHtml: `<header><h1>Szervezetek a magyar podcastekben</h1>${intro}</header>
<main><h2>Top ${rows.length} említett szervezet</h2><ul>${listHtml}</ul></main>
${hubFaqHtml(kind)}
${hubCrossLinks(kind)}`,
    })), { headers: new Headers(baseHeaders) });
  }

  if (kind === "partok") {
    const { data } = await (supabase as any)
      .from("organizations")
      .select("name, slug, logo_url, political_color, wikipedia_extract, gated_episode_count")
      .eq("is_indexable", true)
      .eq("org_type", "party")
      .order("gated_episode_count", { ascending: false })
      .limit(50);
    const rows = (data ?? []) as Array<Record<string, any>>;
    const title = "Magyar pártok podcastekben — Podiverzum";
    const desc = "Magyar politikai pártok említései és szereplései a magyar podcastekben — Fidesz, Tisza, DK, Momentum, és társaik.";
    const intro = `<p>A magyar közélet pártjai a podcastek tükrében. A <strong>Podiverzum</strong> ${rows.length} pártot indexel — minden parlamenti és parlamenten kívüli releváns magyar pártot. Pártonként megtalálod, mely epizódokban, milyen kontextusban beszéltek róluk az elmúlt időszakban.</p>
<p>A párt-oldalakon nem csak a friss említéseket látod, hanem azt is, mely <a href="/toplista">műsorok</a> foglalkoznak vele rendszeresen, mely <a href="/szemelyek">közéleti szereplők</a> jelennek meg pártképviselőként vagy elemzőként, és milyen <a href="/temak">témák</a> kapcsolódnak hozzá — például választási kampány, gazdaságpolitika, EU-ügyek vagy belpolitikai konfliktusok.</p>
<p>Ha egy adott politikai téma — gazdaságpolitika, jogállamiság, választás, EU-tagság, energiapolitika — érdekel, érdemes a <a href="/temak">Témák</a> hubon is körülnézned. A pártokon túl a kapcsolódó <a href="/cegek">intézményeket és médiumokat</a> külön szekcióban gyűjtjük.</p>`;
    const listHtml = rows.map((o) => {
      const u = `${SITE}/ceg/${o.slug}`;
      const bio = truncate(stripHtml(o.wikipedia_extract), 200);
      return `<li><a href="${esc(u)}"><strong>${esc(o.name)}</strong></a>${o.gated_episode_count ? ` <em>· ${o.gated_episode_count} epizód</em>` : ""}${bio ? `<p>${esc(bio)}</p>` : ""}</li>`;
    }).join("");
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: title,
      itemListElement: rows.map((o, i) => ({
        "@type": "ListItem", position: i + 1,
        url: `${SITE}/ceg/${o.slug}`, name: o.name,
      })),
    };
    return new Response(new TextEncoder().encode(shell({
      title, description: desc, canonical, jsonLd: [itemList, hubFaq(kind)],
      bodyHtml: `<header><h1>Magyar pártok a podcastekben</h1>${intro}</header>
<main><h2>Pártok (${rows.length})</h2><ul>${listHtml}</ul></main>
${hubFaqHtml(kind)}
${hubCrossLinks(kind)}`,
    })), { headers: new Headers(baseHeaders) });
  }

  if (kind === "temak") {
    const { data } = await (supabase as any)
      .from("topics")
      .select("name, slug, short_name, description, intro_text, episode_count")
      .eq("is_public", true)
      .gt("episode_count", 0)
      .order("episode_count", { ascending: false })
      .limit(80);
    const rows = (data ?? []) as Array<Record<string, any>>;
    const title = "Témák — Podiverzum";
    const desc = "Magyar podcast témák és kategóriák — politika, gazdaság, AI, sport, kultúra, egészség és minden más, amiről a magyar podcastek beszélnek.";
    const intro = `<p>A <strong>Podiverzum</strong> ${rows.length} témát indexel a magyar podcast-világból — politika, gazdaság, technológia, AI, sport, kultúra, egészség, oktatás, tudomány, lifestyle és minden más, ami foglalkoztatja a hazai hallgatókat. Minden témánál megtalálod a legrelevánsabb epizódokat, a kapcsolódó <a href="/szemelyek">személyeket</a> és a téma köré szerveződő <a href="/toplista">műsorokat</a>.</p>
<p>A témákat <strong>AI-elemzés</strong> azonosítja az epizódok tartalmából: nem csak címszavakat keresünk, hanem a teljes szövegkörnyezetet figyelembe vesszük. Így pontosan megtalálod például az "infláció", "mesterséges intelligencia", "magyar foci", "klímaváltozás" vagy "vállalkozói történetek" témákat — még akkor is, ha az epizód címe nem említi szó szerint.</p>
<p>Politikai vagy közéleti témák érdekelnek? Nézd meg a <a href="/partok">Pártok</a> hubot a párt-szintű bontásért, vagy a <a href="/cegek">Cégek és szervezetek</a> hubot az intézmények és médiumok említéseiért.</p>`;
    const listHtml = rows.map((t) => {
      const u = `${SITE}/temak/${t.slug}`;
      const intro2 = truncate(stripHtml(t.intro_text || t.description), 180);
      return `<li><a href="${esc(u)}"><strong>${esc(t.name)}</strong></a>${t.episode_count ? ` <em>· ${t.episode_count} epizód</em>` : ""}${intro2 ? `<p>${esc(intro2)}</p>` : ""}</li>`;
    }).join("");
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: title,
      itemListElement: rows.map((t, i) => ({
        "@type": "ListItem", position: i + 1,
        url: `${SITE}/temak/${t.slug}`, name: t.name,
      })),
    };
    return new Response(new TextEncoder().encode(shell({
      title, description: desc, canonical, jsonLd: [itemList, hubFaq(kind)],
      bodyHtml: `<header><h1>Témák a magyar podcastekben</h1>${intro}</header>
<main><h2>Top ${rows.length} téma</h2><ul>${listHtml}</ul></main>
${hubFaqHtml(kind)}
${hubCrossLinks(kind)}`,
    })), { headers: new Headers(baseHeaders) });
  }

  return null;
}

// ---------- A–Z full index pages (internal link hubs for crawl coverage) ----------
type AZKind = "szemelyek" | "cegek" | "temak" | "podcastok";

function azFirstLetter(name: string): string {
  const c = String(name || "?").trim().charAt(0).toUpperCase();
  if (/[0-9]/.test(c)) return "0–9";
  if (!/[A-ZÁÉÍÓÖŐÚÜŰ]/.test(c)) return "#";
  return c
    .replace(/Á/g, "A").replace(/É/g, "E").replace(/Í/g, "I")
    .replace(/[ÓÖŐ]/g, "O").replace(/[ÚÜŰ]/g, "U");
}

async function buildIndexAZ(supabase: ReturnType<typeof createClient>, kind: AZKind) {
  const meta = {
    szemelyek: { h1: "Személyek A–Z", title: "Személyek A–Z magyar podcastokban — Podiverzum", desc: "Az összes Podiverzumon indexelt személy ábécérendben — gyors böngészés podcast epizódokhoz.", base: "/szemelyek", path: "/szemelyek/abc" },
    cegek: { h1: "Szervezetek A–Z", title: "Szervezetek A–Z — Podiverzum", desc: "Cégek, médiumok, intézmények és civil szervezetek ábécérendben, magyar podcastokból.", base: "/ceg", path: "/cegek/abc" },
    temak: { h1: "Témák A–Z", title: "Témák A–Z — Podiverzum", desc: "A Podiverzum összes témakatalógusa ábécérendben.", base: "/temak", path: "/temak/abc" },
    podcastok: { h1: "Magyar podcastek A–Z", title: "Magyar podcastek A–Z — Podiverzum", desc: "Az összes aktív magyar podcast ábécérendben.", base: "/podcast", path: "/podcastok/abc" },
  }[kind];
  const canonical = `${SITE}${meta.path}`;

  let rows: Array<{ slug: string; name: string; count?: number }> = [];
  if (kind === "szemelyek") {
    // The is_public=true / is_indexable=true gates are already maintained by
    // recompute_person_gated_counts() — no need to re-apply isSafePublicPerson.
    const all: any[] = [];
    const pageSize = 1000;
    let off = 0;
    while (off < 8000) {
      const { data, error } = await (supabase as any)
        .from("people")
        .select("slug, name, gated_episode_count")
        .eq("is_public", true).eq("is_indexable", true).gt("gated_episode_count", 0)
        .order("name", { ascending: true, nullsFirst: false })
        .range(off, off + pageSize - 1);
      if (error) { console.error("AZ people page err", off, error); break; }
      const batch = (data ?? []) as any[];
      all.push(...batch);
      if (batch.length < pageSize) break;
      off += pageSize;
    }
    rows = all.map((r) => ({ slug: r.slug, name: r.name, count: r.gated_episode_count }));
  } else if (kind === "cegek") {
    const all: any[] = [];
    let off = 0;
    while (off < 10000) {
      const { data, error } = await (supabase as any)
        .from("organizations")
        .select("slug, name, gated_episode_count")
        .eq("is_indexable", true).gt("gated_episode_count", 0)
        .order("name", { ascending: true }).range(off, off + 999);
      if (error) { console.error("AZ orgs page err", off, error); break; }
      const batch = (data ?? []) as any[];
      all.push(...batch);
      if (batch.length < 1000) break;
      off += 1000;
    }
    rows = all.map((r) => ({ slug: r.slug, name: r.name, count: r.gated_episode_count }));
  } else if (kind === "temak") {
    const { data, error } = await (supabase as any)
      .from("topics")
      .select("slug, name, episode_count")
      .eq("is_public", true).eq("is_indexable", true)
      .order("name", { ascending: true }).limit(2000);
    if (error) console.error("AZ topics", error);
    rows = ((data ?? []) as any[]).map((r) => ({ slug: r.slug, name: r.name, count: r.episode_count }));
  } else {
    const all: any[] = [];
    let off = 0;
    while (off < 5000) {
      const { data, error } = await (supabase as any)
        .from("podcasts")
        .select("slug, title, display_title")
        .eq("language_decision", "accept_hungarian").eq("rss_status", "active")
        .order("title", { ascending: true }).range(off, off + 999);
      if (error) { console.error("AZ podcasts page err", off, error); break; }
      const batch = (data ?? []) as any[];
      all.push(...batch);
      if (batch.length < 1000) break;
      off += 1000;
    }
    rows = all.map((r) => ({ slug: r.slug, name: r.display_title || r.title }));
  }

  const groups = new Map<string, Array<{ slug: string; name: string; count?: number }>>();
  rows.forEach((r) => {
    const l = azFirstLetter(r.name);
    if (!groups.has(l)) groups.set(l, []);
    groups.get(l)!.push(r);
  });
  const letters = [...groups.keys()].sort();
  const letterNav = letters.map((l) => `<a href="#l-${esc(l)}">${esc(l)}</a>`).join(" · ");
  const sections = letters.map((l) => {
    const items = groups.get(l)!.map((r) =>
      `<li><a href="${SITE}${meta.base}/${esc(r.slug)}">${esc(r.name)}</a>${r.count ? ` <em>· ${r.count}</em>` : ""}</li>`
    ).join("");
    return `<section id="l-${esc(l)}"><h2>${esc(l)}</h2><ul>${items}</ul></section>`;
  }).join("\n");

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: meta.h1,
    numberOfItems: rows.length,
    itemListElement: rows.slice(0, 1000).map((r, i) => ({
      "@type": "ListItem", position: i + 1,
      url: `${SITE}${meta.base}/${r.slug}`, name: r.name,
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: meta.h1.replace(" A–Z", ""), item: `${SITE}/${kind === "cegek" ? "cegek" : kind}` },
      { "@type": "ListItem", position: 3, name: "A–Z", item: canonical },
    ],
  };

  return new Response(new TextEncoder().encode(shell({
    title: meta.title, description: meta.desc, canonical,
    jsonLd: [itemList, breadcrumb],
    bodyHtml: `<header><h1>${meta.h1}</h1><p>${esc(meta.desc)}</p><nav aria-label="A–Z">${letterNav}</nav></header>
<main>${sections}</main>`,
  })), { headers: new Headers(baseHeaders) });
}

// ---------- Wave 3: long-tail aggregation builders ----------
// Each route requires a minimum episode count to qualify as a real landing page;
// otherwise we return null so the worker can fall back to origin (avoids thin content).

const LONGTAIL_MIN_EPISODES = 3;

function yearBounds(year: number): { from: string; to: string } {
  return {
    from: `${year}-01-01T00:00:00Z`,
    to: `${year + 1}-01-01T00:00:00Z`,
  };
}

function looksLikeYear(s: string): number | null {
  if (!/^\d{4}$/.test(s)) return null;
  const y = Number(s);
  const now = new Date().getUTCFullYear();
  if (y < 2010 || y > now + 1) return null;
  return y;
}

// /temak/:topic/:year — topic episodes filtered to a year.
async function buildTopicYear(
  supabase: ReturnType<typeof createClient>,
  topicSlug: string,
  year: number,
) {
  const { data: topic } = await (supabase as any)
    .from("topics")
    .select("id, name, slug, description, intro_text, is_public")
    .eq("slug", topicSlug).maybeSingle();
  if (!topic || topic.is_public === false) return null;

  const { from, to } = yearBounds(year);
  const { data: rows } = await (supabase as any)
    .from("episode_topic_map")
    .select(`episode_id, confidence, episodes!inner(title, display_title, slug, published_at, ai_summary, podcast:podcasts!inner(title, display_title, slug, image_url, language_decision))`)
    .eq("topic_id", topic.id)
    .gte("episodes.published_at", from)
    .lt("episodes.published_at", to)
    .order("confidence", { ascending: false })
    .limit(200);

  const eps = ((rows ?? []) as Array<any>)
    .map((r) => r.episodes)
    .filter((e) => e && isAcceptedHungarianPrerenderPodcast(e.podcast))
    .slice(0, 50);
  if (eps.length < LONGTAIL_MIN_EPISODES) return null;

  const canonical = `${SITE}/temak/${topicSlug}/${year}`;
  const title = `${topic.name} – ${eps.length} podcast epizód ${year}-ból | Podiverzum`;
  const desc = truncate(`${topic.name} témájú magyar podcast epizódok ${year}-ból: ${eps.length} releváns találat, műsorokkal és összefoglalókkal.`, 160);
  const ogImage = eps[0]?.podcast?.image_url ?? null;

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 200);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${e.published_at ? ` <time datetime="${esc(e.published_at)}">${esc(e.published_at.slice(0,10))}</time>` : ""}${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const itemList = {
    "@context": "https://schema.org", "@type": "ItemList", name: title,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem", position: i + 1,
      url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`,
      name: e.display_title || e.title,
    })),
  };
  const breadcrumbs = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Témák", item: `${SITE}/temak` },
      { "@type": "ListItem", position: 2, name: topic.name, item: `${SITE}/temak/${topicSlug}` },
      { "@type": "ListItem", position: 3, name: String(year), item: canonical },
    ],
  };

  return new Response(new TextEncoder().encode(shell({
    title, description: desc, canonical, ogImage, jsonLd: [itemList, breadcrumbs],
    bodyHtml: `<header><h1>${esc(topic.name)} — ${year}</h1>
<p>${eps.length} magyar podcast epizód <strong>${year}</strong>-ból a <a href="/temak/${esc(topicSlug)}">${esc(topic.name)}</a> témában. A lista relevancia szerint van rendezve, műsorokkal és rövid összefoglalókkal.</p></header>
<main><h2>Epizódok</h2><ul>${html}</ul></main>
<aside><h2>Tovább</h2><ul>
<li><a href="/temak/${esc(topicSlug)}">${esc(topic.name)} — összes epizód</a></li>
<li><a href="/temak">Témák hub</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// /podcast/:slug/epizodok/:year and /podcast/:slug/epizodok/:year/oldal/:page
async function buildPodcastYear(
  supabase: ReturnType<typeof createClient>,
  podcastSlug: string,
  yearRaw: string,
  pageRaw?: string,
) {
  const year = parseStrictArchiveYear(yearRaw);
  if (!year) return null;
  const parsedPage = pageRaw === undefined ? 1 : parseStrictArchivePage(pageRaw);
  if (!parsedPage) return null;

  // Redirect alias shows (and explicit /oldal/1) in a single hop to canonical URL.
  const aliasRedirect = await resolvePodcastAliasRedirect(supabase, podcastSlug, null, year, parsedPage);
  if (aliasRedirect) return aliasRedirect;
  if (pageRaw !== undefined && parsedPage === 1) {
    return new Response(null, {
      status: 301,
      headers: {
        Location: podcastYearArchiveCanonicalUrl(SITE, podcastSlug, year, 1),
        "Cache-Control": "public, max-age=86400",
        "X-Redirect": "archive-page1-canonical-301",
      },
    });
  }

  const { data: archiveData, error: archiveError } = await (supabase as any).rpc("get_podcast_year_archive_page_v1", {
    p_podcast_slug: podcastSlug,
    p_year: year,
    p_page: parsedPage,
    p_page_size: ANNUAL_ARCHIVE_PAGE_SIZE,
  });
  if (archiveError) throw new Error("Archive page lookup failed");
  if (!archiveData?.found) return null;

  const pod = archiveData.podcast as Record<string, any>;
  const eps = (archiveData.episodes ?? []) as Array<Record<string, any>>;
  const totalCount = Number(archiveData.total_count || 0);
  if (totalCount < ANNUAL_ARCHIVE_MIN_EPISODES || !eps.length) return null;

  const pagination = buildArchivePaginationMeta(pod.slug, year, parsedPage, totalCount, ANNUAL_ARCHIVE_PAGE_SIZE);
  const canonical = podcastYearArchiveCanonicalUrl(SITE, pod.slug, year, parsedPage);
  const prevHref = pagination.prevPath ? `${SITE}${pagination.prevPath}` : null;
  const nextHref = pagination.nextPath ? `${SITE}${pagination.nextPath}` : null;
  const podTitle = pod.display_title || pod.title;
  const copy = formatAnnualArchiveCopy({
    podcastTitle: podTitle,
    podcastId: pod.id,
    podcastSlug: pod.slug,
    year,
    page: parsedPage,
    totalCount,
    totalPages: pagination.totalPages,
    startIndex: pagination.startIndex,
    endIndex: pagination.endIndex,
    episodeTitles: eps.map(e => e.title),
  });

  const html = eps.map((e, index) => {
    const u = `${SITE}/podcast/${pod.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.card_summary || e.summary || e.description), 220);
    const latest = index === 0 && copy.latestEpisodeLabel && String(e.published_at || "").startsWith(`${year}-`) ? `<h3>${esc(copy.latestEpisodeLabel)}</h3>` : "";
    return `<li>${latest}<a href="${esc(u)}"><strong>${esc(e.display_title || e.title)}</strong></a>${e.published_at ? ` <time datetime="${esc(e.published_at)}">${esc(e.published_at.slice(0, 10))}</time>` : ""}${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const paginationLinksHtml = pagination.totalPages > 1
    ? `<nav aria-label="Oldalszámozás"><ul>${
        pagination.prevPath ? `<li><a rel="prev" href="${esc(pagination.prevPath)}">Előző oldal</a></li>` : ""
      }${pagination.pageNumbers.map((item) =>
        item === "ellipsis"
          ? `<li>…</li>`
          : item === parsedPage
            ? `<li><strong aria-current="page">${item}</strong></li>`
            : `<li><a href="${esc(podcastYearArchivePath(pod.slug, year, item))}">${item}</a></li>`
      ).join("")}${
        pagination.nextPath ? `<li><a rel="next" href="${esc(pagination.nextPath)}">Következő oldal</a></li>` : ""
      }</ul></nav>`
    : "";

  const availableYears = ((archiveData.available_years ?? archiveData.years ?? []) as Array<{ year: number; episode_count: number }>)
    .filter((y) => Number(y.episode_count) >= ANNUAL_ARCHIVE_MIN_EPISODES);
  const yearsNavHtml = availableYears.length > 1
    ? `<aside><h2>További évek</h2><ul>${availableYears.map((y) =>
        y.year === year
          ? `<li><strong>${y.year}</strong> (${y.episode_count} epizód)</li>`
          : `<li><a href="${esc(podcastYearArchivePath(pod.slug, y.year, 1))}">${y.year}</a> (${y.episode_count} epizód)</li>`
      ).join("")}</ul></aside>`
    : "";

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: copy.heading,
    numberOfItems: totalCount,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem",
      position: pagination.startIndex + i,
      url: `${SITE}/podcast/${pod.slug}/${e.slug}`,
      name: e.display_title || e.title,
    })),
  };
  const breadcrumbItems: Array<Record<string, unknown>> = [
    { "@type": "ListItem", position: 1, name: "Podcastek", item: `${SITE}/toplista` },
    { "@type": "ListItem", position: 2, name: podTitle, item: `${SITE}/podcast/${pod.slug}` },
    { "@type": "ListItem", position: 3, name: `Epizódok ${year}`, item: podcastYearArchiveCanonicalUrl(SITE, pod.slug, year, 1) },
  ];
  if (parsedPage > 1) {
    breadcrumbItems.push({ "@type": "ListItem", position: 4, name: `${parsedPage}. oldal`, item: canonical });
  }
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems,
  };

  return new Response(new TextEncoder().encode(shell({
    title: copy.title,
    description: copy.description,
    canonical,
    prevHref,
    nextHref,
    ogImage: pod.image_url,
    jsonLd: [itemList, breadcrumbs],
    bodyHtml: `<header><h1>${esc(copy.heading)}</h1>
<p>${esc(copy.intro)} <a href="/podcast/${esc(pod.slug)}">${esc(podTitle)} főoldala</a>.</p></header>
${copy.sourceLinks ? `<section aria-label="Kiadói források"><h2>Kiadói források</h2><ul>${copy.sourceLinks.map(({url, label}) => `<li><a href="${esc(url)}">${esc(label)}</a></li>`).join("")}</ul></section>` : ""}
${paginationLinksHtml}
<main><h2>Epizódok (${pagination.startIndex}–${pagination.endIndex} / ${totalCount})</h2><ul>${html}</ul></main>
${paginationLinksHtml}
${yearsNavHtml}
<aside><h2>Tovább</h2><ul>
<li><a href="/podcast/${esc(pod.slug)}">${esc(podTitle)} — főoldal</a></li>
<li><a href="/toplista">Podcastek hub</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// /szemelyek/:slug/temak/:topic — episodes mentioning a person within a topic.
async function buildPersonTopic(
  supabase: ReturnType<typeof createClient>,
  personSlug: string,
  topicSlug: string,
) {
  const { data: person } = await (supabase as any)
    .from("people")
    .select("id, name, slug, image_url, ai_bio, short_bio, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_public, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count, gated_episode_count, episode_count")
    .eq("slug", personSlug).maybeSingle();
  if (!person || !isSafePublicPerson(person)) return null;
  const { data: topic } = await (supabase as any)
    .from("topics")
    .select("id, name, slug, is_public")
    .eq("slug", topicSlug).maybeSingle();
  if (!topic || topic.is_public === false) return null;

  // Fetch topic episodes (with podcast join) first — bounded by topic relevance.
  const { data: tRows } = await (supabase as any)
    .from("episode_topic_map")
    .select(`episode_id, confidence, episodes!inner(id, title, display_title, slug, published_at, ai_summary, podcast:podcasts!inner(title, display_title, slug, image_url, language_decision))`)
    .eq("topic_id", topic.id)
    .order("confidence", { ascending: false })
    .limit(500);
  const topicEps = ((tRows ?? []) as Array<any>)
    .map((r) => r.episodes)
    .filter((e) => e && isAcceptedHungarianPrerenderPodcast(e.podcast));
  if (topicEps.length === 0) return null;
  const topicEpIds = topicEps.map((e) => e.id);

  // Intersect with person mentions: query person_episode_mentions restricted to those ids.
  const { data: mRows } = await (supabase as any)
    .from("person_episode_mentions")
    .select("episode_id")
    .eq("person_id", person.id)
    .in("episode_id", topicEpIds.slice(0, 500));
  const matchedSet = new Set(((mRows ?? []) as Array<any>).map((r) => r.episode_id));
  const eps = topicEps.filter((e) => matchedSet.has(e.id)).slice(0, 40);
  if (eps.length < LONGTAIL_MIN_EPISODES) return null;

  const canonical = `${SITE}/szemelyek/${personSlug}/temak/${topicSlug}`;
  const title = `${person.name} a ${topic.name} témában — Podiverzum`;
  const desc = truncate(`${eps.length} magyar podcast epizód, amelyben ${person.name} a ${topic.name} témához kapcsolódik vagy említésként szerepel. AI-összefoglalókkal.`, 160);

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const breadcrumbs = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Személyek", item: `${SITE}/szemelyek` },
      { "@type": "ListItem", position: 2, name: person.name, item: `${SITE}/szemelyek/${personSlug}` },
      { "@type": "ListItem", position: 3, name: topic.name, item: canonical },
    ],
  };
  const itemList = {
    "@context": "https://schema.org", "@type": "ItemList", name: title,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem", position: i + 1,
      url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`, name: e.display_title || e.title,
    })),
  };
  const safeImage = safePersonImageForPrerender(person);

  return new Response(new TextEncoder().encode(shell({
    title, description: desc, canonical, ogImage: safeImage, jsonLd: [itemList, breadcrumbs],
    bodyHtml: `<header><h1>${esc(person.name)} — ${esc(topic.name)}</h1>
<p>${eps.length} epizód, amelyben <a href="/szemelyek/${esc(personSlug)}">${esc(person.name)}</a> a <a href="/temak/${esc(topicSlug)}">${esc(topic.name)}</a> témához kapcsolódik vagy említésként szerepel. Magyar podcastek, AI-összefoglalókkal, relevancia szerint rendezve.</p></header>
<main><h2>Epizódok</h2><ul>${html}</ul></main>
<aside><h2>Tovább</h2><ul>
<li><a href="/szemelyek/${esc(personSlug)}">${esc(person.name)} — minden epizód</a></li>
<li><a href="/temak/${esc(topicSlug)}">${esc(topic.name)} — téma oldal</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// /ceg/:slug/temak/:topic — episodes mentioning an organization within a topic.
async function buildOrgTopic(
  supabase: ReturnType<typeof createClient>,
  orgSlug: string,
  topicSlug: string,
) {
  const { data: org } = await (supabase as any)
    .from("organizations")
    .select("id, name, slug, logo_url, ai_bio, wikipedia_extract, is_public")
    .eq("slug", orgSlug).maybeSingle();
  if (!org || org.is_public === false) return null;
  const { data: topic } = await (supabase as any)
    .from("topics")
    .select("id, name, slug, is_public")
    .eq("slug", topicSlug).maybeSingle();
  if (!topic || topic.is_public === false) return null;

  // Same inverted strategy as person/topic.
  const { data: tRows } = await (supabase as any)
    .from("episode_topic_map")
    .select(`episode_id, confidence, episodes!inner(id, title, display_title, slug, published_at, ai_summary, podcast:podcasts!inner(title, display_title, slug, image_url, language_decision))`)
    .eq("topic_id", topic.id)
    .order("confidence", { ascending: false })
    .limit(500);
  const topicEps = ((tRows ?? []) as Array<any>)
    .map((r) => r.episodes)
    .filter((e) => e && isAcceptedHungarianPrerenderPodcast(e.podcast));
  if (topicEps.length === 0) return null;
  const topicEpIds = topicEps.map((e) => e.id);

  const { data: mRows } = await (supabase as any)
    .from("episode_organization_map")
    .select("episode_id")
    .eq("organization_id", org.id)
    .in("episode_id", topicEpIds.slice(0, 500));
  const matchedSet = new Set(((mRows ?? []) as Array<any>).map((r) => r.episode_id));
  const eps = topicEps.filter((e) => matchedSet.has(e.id)).slice(0, 40);
  if (eps.length < LONGTAIL_MIN_EPISODES) return null;

  const canonical = `${SITE}/ceg/${orgSlug}/temak/${topicSlug}`;
  const title = `${org.name} – ${eps.length} podcast epizód ${topic.name} témában | Podiverzum`;
  const desc = truncate(`${org.name} említései ${eps.length} magyar podcast epizódban ${topic.name} témában. Kapcsolódó műsorok és AI-összefoglalók.`, 160);

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const breadcrumbs = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Cégek és szervezetek", item: `${SITE}/cegek` },
      { "@type": "ListItem", position: 2, name: org.name, item: `${SITE}/ceg/${orgSlug}` },
      { "@type": "ListItem", position: 3, name: topic.name, item: canonical },
    ],
  };
  const itemList = {
    "@context": "https://schema.org", "@type": "ItemList", name: title,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem", position: i + 1,
      url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`, name: e.display_title || e.title,
    })),
  };

  return new Response(new TextEncoder().encode(shell({
    title, description: desc, canonical, ogImage: org.logo_url, jsonLd: [itemList, breadcrumbs],
    bodyHtml: `<header><h1>${esc(org.name)} — ${esc(topic.name)}</h1>
<p><a href="/ceg/${esc(orgSlug)}">${esc(org.name)}</a> említései ${eps.length} magyar podcast epizódban a <a href="/temak/${esc(topicSlug)}">${esc(topic.name)}</a> témához kapcsolódva. Magyar podcastek, AI-összefoglalókkal.</p></header>
<main><h2>Epizódok</h2><ul>${html}</ul></main>
<aside><h2>Tovább</h2><ul>
<li><a href="/ceg/${esc(orgSlug)}">${esc(org.name)} — főoldal</a></li>
<li><a href="/temak/${esc(topicSlug)}">${esc(topic.name)}</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// /temak/:a-es-:b cross-topic — episodes tagged with BOTH topics.
async function buildTopicCross(
  supabase: ReturnType<typeof createClient>,
  slugA: string,
  slugB: string,
) {
  const { data: topics } = await (supabase as any)
    .from("topics")
    .select("id, name, slug, is_public")
    .in("slug", [slugA, slugB]);
  const list = (topics ?? []) as Array<any>;
  if (list.length !== 2 || list.some((t) => t.is_public === false)) return null;
  const a = list.find((t) => t.slug === slugA);
  const b = list.find((t) => t.slug === slugB);
  if (!a || !b) return null;

  const { data: aRows } = await (supabase as any)
    .from("episode_topic_map").select("episode_id").eq("topic_id", a.id).limit(3000);
  const aSet = new Set(((aRows ?? []) as Array<any>).map((r) => r.episode_id));
  if (aSet.size === 0) return null;

  const { data: bRows } = await (supabase as any)
    .from("episode_topic_map")
    .select(`episode_id, confidence, episodes!inner(title, display_title, slug, published_at, ai_summary, podcast:podcasts!inner(title, display_title, slug, image_url, language_decision))`)
    .eq("topic_id", b.id)
    .in("episode_id", Array.from(aSet).slice(0, 1500))
    .order("confidence", { ascending: false })
    .limit(120);

  const eps = ((bRows ?? []) as Array<any>)
    .map((r) => r.episodes)
    .filter((e) => e && isAcceptedHungarianPrerenderPodcast(e.podcast))
    .slice(0, 40);
  if (eps.length < LONGTAIL_MIN_EPISODES) return null;

  const canonical = `${SITE}/temak/${slugA}-es-${slugB}`;
  const title = `${a.name} és ${b.name} — közös epizódok | Podiverzum`;
  const desc = truncate(`${eps.length} magyar podcast epizód ${a.name} és ${b.name} közös témájában.`, 160);

  const html = eps.map((e) => {
    const u = `${SITE}/podcast/${e.podcast.slug}/${e.slug}`;
    const s = truncate(stripHtml(e.ai_summary), 220);
    return `<li><a href="${u}"><strong>${esc(e.display_title || e.title)}</strong></a> — <em>${esc(e.podcast.display_title || e.podcast.title)}</em>${s ? `<p>${esc(s)}</p>` : ""}</li>`;
  }).join("");

  const itemList = {
    "@context": "https://schema.org", "@type": "ItemList", name: title,
    itemListElement: eps.map((e, i) => ({
      "@type": "ListItem", position: i + 1,
      url: `${SITE}/podcast/${e.podcast.slug}/${e.slug}`, name: e.display_title || e.title,
    })),
  };

  return new Response(new TextEncoder().encode(shell({
    title, description: desc, canonical, jsonLd: [itemList],
    bodyHtml: `<header><h1>${esc(a.name)} és ${esc(b.name)}</h1>
<p>Magyar podcast epizódok, amelyek egyszerre foglalkoznak a <a href="/temak/${esc(slugA)}">${esc(a.name)}</a> és <a href="/temak/${esc(slugB)}">${esc(b.name)}</a> témákkal. Találd meg, hol találkozik a két világ.</p></header>
<main><h2>Közös epizódok (${eps.length})</h2><ul>${html}</ul></main>
<aside><h2>Tovább</h2><ul>
<li><a href="/temak/${esc(slugA)}">${esc(a.name)}</a></li>
<li><a href="/temak/${esc(slugB)}">${esc(b.name)}</a></li>
<li><a href="/temak">Összes téma</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// ---------- share builder ----------

async function buildShare(
  supabase: ReturnType<typeof createClient>,
  slug: string,
) {
  const { data } = await (supabase as any)
    .from("te_podiverzumod_shares_public")
    .select("share_id, result_title, result_subtitle, result_description, tags")
    .eq("share_id", slug)
    .maybeSingle();
  if (!data) return null;

  const canonical = `${SITE}/hallgatoi-profil/${slug}`;
  const title = `Én ${data.result_title} lettem — Podiverzum`;
  const desc = truncate(
    stripHtml(data.result_subtitle || data.result_description || "Nézd meg, te milyen hallgató vagy a Podiverzumon."),
    160,
  );
  // Dynamic per-share OG card via og-image edge fn.
  const ogParams = new URLSearchParams({
    kind: "share",
    title: String(data.result_title || "A Te Podiverzumod"),
    subtitle: data.result_subtitle ? `A TE PODIVERZUMOD · ${String(data.result_subtitle)}` : "A TE PODIVERZUMOD",
  });
  const ogImage = `${SUPABASE_URL}/functions/v1/og-image?${ogParams.toString()}`;
  const tagsHtml = (data.tags ?? []).slice(0, 6).map((t: string) => `<li>${esc(t)}</li>`).join("");

  return new Response(new TextEncoder().encode(shell({
      title,
      description: desc,
      canonical,
      ogImage,
      jsonLd: [],
      bodyHtml: `<article>
<header><h1>Én ${esc(data.result_title)} lettem</h1>${data.result_subtitle ? `<p><em>${esc(data.result_subtitle)}</em></p>` : ""}</header>
${data.result_description ? `<section><p>${esc(stripHtml(data.result_description))}</p></section>` : ""}
${tagsHtml ? `<section><h2>Címkék</h2><ul>${tagsHtml}</ul></section>` : ""}
<section><a href="${SITE}/te-podiverzumod">Nézd meg, te milyen hallgató vagy</a></section>
</article>`,
    })),
    { headers: new Headers(baseHeaders) },
  );
}

// ---------- /kategoriak hub ----------

async function buildCategoriesHub(supabase: ReturnType<typeof createClient>) {
  const { data } = await (supabase as any)
    .from("categories")
    .select("name, slug, description")
    .eq("active", true)
    .order("sort_order", { ascending: true });
  const rows = (data ?? []) as Array<{ name: string; slug: string; description: string | null }>;
  if (!rows.length) return null;

  const canonical = `${SITE}/kategoriak`;
  const title = "Podcast kategóriák — Podiverzum";
  const desc = "Böngészd a magyar podcastokat nagy műfaji és tartalmi területek szerint: hírek, üzlet, tech, tudomány, sport, kultúra és sok más.";

  const html = rows.map((c) => {
    const d = stripHtml(c.description || "");
    return `<li><a href="/kategoria/${esc(c.slug)}"><strong>${esc(c.name)}</strong></a>${d ? ` — ${esc(truncate(d, 180))}` : ""}</li>`;
  }).join("");

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Podcast kategóriák",
    numberOfItems: rows.length,
    itemListElement: rows.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/kategoria/${c.slug}`,
      name: c.name,
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Kategóriák", item: canonical },
    ],
  };

  const intro = `<nav aria-label="Morzsamenü"><a href="${SITE}/">Kezdőlap</a> / <span aria-current="page">Kategóriák</span></nav><p>${esc(CATEGORY_HUB_INTRO)}</p>`;

  return new Response(new TextEncoder().encode(shell({
    title,
    description: desc,
    canonical,
    jsonLd: [itemList, breadcrumb],
    bodyHtml: `<header><h1>Podcast kategóriák</h1>${intro}</header>
<main><h2>Összes kategória (${rows.length})</h2><ul>${html}</ul></main>
<aside><h2>Tovább a Podiverzumban</h2><ul>
<li><a href="/toplista">Toplista — top magyar podcastek</a></li>
<li><a href="/temak">Témák hub</a></li>
<li><a href="/uj-podcastok">Új podcastek</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// ---------- /toplista hub ----------
// A /toplista a napi platform-fúziós (Apple + Spotify + YouTube) rangsor — NEM
// az összes magyar podcast listája. A teljes katalógus A–Z indexen, illetve
// keresésen keresztül érhető el.

async function buildToplistaHub(supabase: ReturnType<typeof createClient>) {
  const { data } = await (supabase as any).rpc("get_trending_podcasts", { p_limit: 50 });
  const rows = ((data ?? []) as Array<Record<string, any>>).filter((r) => r && r.slug);
  if (!rows.length) return null;

  const canonical = `${SITE}/toplista`;
  const title = TOPLISTA_TITLE;
  const desc = TOPLISTA_DESCRIPTION;

  const snapshot = latestToplistaSnapshot(rows);
  const intro = `<p>${esc(TOPLISTA_INTRO)}</p>${snapshot ? `<p>Legutóbbi bevont mérés: <time datetime="${esc(snapshot.iso)}">${esc(snapshot.label)}</time></p>` : ""}<p>${rows.length} műsor a rangsorban. Nem hallgatószám alapján készült a lista.</p>
<p>A teljes katalógust a <a href="/kereses">keresőben</a> és a <a href="/podcastok/abc">A–Z indexen</a> böngészheted.</p>`;

  const listHtml = rows.map((p, i) => {
    const u = `${SITE}/podcast/${p.slug}`;
    const sources = Array.isArray(p.sources)
      ? (p.sources as Array<{ source: string; rank: number }>)
          .map((s) => `${s.source} #${s.rank}`).join(", ")
      : "";
    return `<li><a href="${esc(u)}"><strong>${i + 1}. ${esc(p.display_title || p.title)}</strong></a>${p.category ? ` <em>· ${esc(categoryLabel(p.category) ?? "")}</em>` : ""}${sources ? `<p>Platform-helyezések: ${esc(sources)}</p>` : ""}</li>`;
  }).join("");

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Magyar podcast toplista",
    numberOfItems: rows.length,
    itemListElement: rows.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE}/podcast/${p.slug}`,
      name: p.display_title || p.title,
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Toplista", item: canonical },
    ],
  };
  const collection = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Magyar podcast toplista",
    description: desc,
    url: canonical,
    inLanguage: "hu-HU",
    isAccessibleForFree: true,
    ...(snapshot ? { dateModified: snapshot.iso } : {}),
  };

  return new Response(new TextEncoder().encode(shell({
    title,
    description: desc,
    canonical,
    jsonLd: [collection, itemList, breadcrumb],
    preserveTitle: true,
    bodyHtml: `<header><h1>Magyar podcast toplista</h1>${intro}</header>
<main><h2>Top ${rows.length} — platform-fúziós rangsor</h2><ol>${listHtml}</ol><section><h2>Módszertan</h2><p>${esc(TOPLISTA_METHOD)}</p><p><a href="/modszertan">További módszertan</a></p></section></main>
<aside><h2>Tovább a Podiverzumban</h2><ul>
<li><a href="/kereses">Magyar podcast kereső</a></li>
<li><a href="/podcastok/abc">Teljes A–Z katalógus</a></li>
<li><a href="/uj-podcastok">Új podcastek</a></li>
<li><a href="/kategoriak">Kategóriák</a></li>
<li><a href="/temak">Témák</a></li>
</ul></aside>`,
  })), { headers: new Headers(baseHeaders) });
}

// ---------- router ----------

// ---------- Podiverzum Heti (weekly editorial) + informational pages ----------
// Content comes only from published `editorial_posts` rows and the existing
// SPA page copy (src/pages/HetiHubPage.tsx, HetiArticlePage.tsx, AboutPage.tsx,
// ContactPage.tsx, SzerkesztosegPage.tsx). No invented authors or text.

const EDITORIAL_SELECT = "id,week_start,week_end,title,intro,items,cover_image_url,status,published_at,updated_at";
const EDITORIAL_BYLINE = "Podiverzum szerkesztőség";

function huDayMonth(dateStr: string): string {
  return new Intl.DateTimeFormat("hu-HU", { month: "long", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`));
}

function hetiRange(start: string, end: string): string {
  return `${huDayMonth(start)} – ${huDayMonth(end)}`;
}

function huDateTime(iso: string): string {
  return new Intl.DateTimeFormat("hu-HU", {
    year: "numeric", month: "long", day: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "Europe/Budapest",
  }).format(new Date(iso));
}

function hetiFallbackTitle(weekStart: string): string {
  return `Podiverzum Heti: miről beszéltek a magyar podcastok a ${isoWeek(weekStart).week}. héten?`;
}

async function buildHetiHub(supabase: ReturnType<typeof createClient>) {
  const nowIso = new Date().toISOString();
  const { data, error } = await (supabase as any)
    .from("editorial_posts")
    .select(EDITORIAL_SELECT)
    .eq("status", "published")
    .lte("published_at", nowIso)
    .order("week_start", { ascending: false })
    .limit(60);
  if (error) throw new Error("Heti hub lookup failed");
  const posts = ((data ?? []) as any[]).filter((p) => isLiveHetiPost(p));

  const canonical = `${SITE}/heti`;
  const title = "Podiverzum Heti – magyar podcastfigyelő | Podiverzum";
  const desc = "A Podiverzum Heti megmutatja, miről beszéltek a magyar podcastok az adott héten. Témák, epizódok, idézetek és friss felfedezések.";

  const featured = posts[0];
  const rest = posts.slice(1);
  const featuredHtml = featured ? (() => {
    const intro = String(featured.intro || "");
    const lead = intro.split("\n").find((l: string) => l.trim().length > 30) || intro;
    return `<section><p>Legfrissebb heti anyag</p>
<h2><a href="${SITE}/heti/${esc(hetiSlug(featured))}">${esc(featured.title || "Podiverzum Heti")}</a></h2>
<p><time datetime="${esc(featured.week_start)}">${esc(hetiRange(featured.week_start, featured.week_end))}</time></p>
${lead ? `<p>${esc(lead)}</p>` : ""}
<p><a href="${SITE}/heti/${esc(hetiSlug(featured))}">Olvasd el a heti válogatást</a></p></section>`;
  })() : `<section><p>A következő heti válogatás készül</p><h2>Friss magyar podcastok addig is</h2>
<p>A heti szerkesztői anyag automatikusan frissül, amikor elkészül. Addig itt vannak a legfrissebb magyar epizódok, hogy a link ne üres oldalra vigyen.</p></section>`;
  const restHtml = rest.length
    ? `<section><h2>Korábbi heti anyagok</h2><ul>${rest.map((p) =>
        `<li><a href="${SITE}/heti/${esc(hetiSlug(p))}">${esc(p.title || "Podiverzum Heti")}</a> — <time datetime="${esc(p.week_start)}">${esc(hetiRange(p.week_start, p.week_end))}</time></li>`,
      ).join("")}</ul></section>`
    : "";

  const collection = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Podiverzum Heti",
    url: canonical,
    description: desc,
    inLanguage: "hu-HU",
    isPartOf: { "@id": "https://podiverzum.hu/#website" },
    publisher: { "@id": SITE_PUBLISHER.id },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: posts.length,
      itemListElement: posts.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${SITE}/heti/${hetiSlug(p)}`,
        name: p.title || hetiFallbackTitle(p.week_start),
      })),
    },
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Podiverzum Heti", item: canonical },
    ],
  };

  return htmlResponse(shell({
    title,
    description: desc,
    canonical,
    jsonLd: [collection, breadcrumb],
    bodyHtml: `<article>
<header><p>Magyar podcastfigyelő</p><h1>Podiverzum Heti</h1>
<p>A Podiverzum Heti megmutatja, miről beszéltek a magyar podcastok az adott héten. Válogatás témákból, epizódokból, idézetekből és friss felfedezésekből.</p>
<p><a href="${SITE}/heti/rss.xml">Podiverzum Heti RSS</a></p></header>
<main>${featuredHtml}${restHtml}</main>
</article>`,
  }));
}

async function buildHetiArticle(supabase: ReturnType<typeof createClient>, slug: string, path: string) {
  const parsed = parseHetiSlug(slug);
  if (!parsed) return notFound(path, true);
  const { lo, hi } = hetiLookupWindow(parsed);
  const { data, error } = await (supabase as any)
    .from("editorial_posts")
    .select(EDITORIAL_SELECT)
    .eq("status", "published")
    .gte("week_start", lo)
    .lte("week_start", hi)
    .order("week_start", { ascending: false });
  if (error) throw new Error("Heti article lookup failed");
  const resolved = resolveHetiSlug((data ?? []) as any[], slug);
  if (resolved.kind === "missing") return notFound(path, true);
  if (resolved.kind === "redirect") {
    return new Response(null, {
      status: 301,
      headers: { Location: `${SITE}/heti/${resolved.slug}`, "Cache-Control": "public, max-age=3600" },
    });
  }
  const post = resolved.post as any;
  const nowIso = new Date().toISOString();
  const [{ data: prevRows }, { data: nextRows }] = await Promise.all([
    (supabase as any).from("editorial_posts").select(EDITORIAL_SELECT)
      .eq("status", "published").lte("published_at", nowIso).lt("week_start", post.week_start)
      .order("week_start", { ascending: false }).limit(1),
    (supabase as any).from("editorial_posts").select(EDITORIAL_SELECT)
      .eq("status", "published").lte("published_at", nowIso).gt("week_start", post.week_start)
      .order("week_start", { ascending: true }).limit(1),
  ]);
  const prev = (prevRows?.[0] as any) || null;
  const next = (nextRows?.[0] as any) || null;

  const canonical = `${SITE}/heti/${hetiSlug(post)}`;
  const { year, week } = isoWeek(post.week_start);
  const headline = String(post.title || hetiFallbackTitle(post.week_start));
  const range = hetiRange(post.week_start, post.week_end);
  const intro = String(post.intro || "");
  const desc = intro.replace(/\s+/g, " ").trim().slice(0, 155)
    || `Heti válogatás magyar podcastokból — ${range} (${year}/${week}. hét).`;
  const items = (Array.isArray(post.items) ? post.items : []) as any[];
  const publishedIso = new Date(post.published_at).toISOString();
  const updatedMs = post.updated_at ? new Date(post.updated_at).getTime() : NaN;
  const modifiedIso = Number.isFinite(updatedMs) && updatedMs > new Date(publishedIso).getTime()
    ? new Date(updatedMs).toISOString()
    : publishedIso;
  const itemHref = (it: any) => `${SITE}/podcast/${encodeURIComponent(String(it.podcast_slug || ""))}/${encodeURIComponent(String(it.episode_slug || ""))}`;
  const validItems = items.filter((it) => it && it.podcast_slug && it.episode_slug && it.title);

  const introHtml = intro.split("\n").filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("");
  const itemsHtml = validItems.map((it, idx) => `<section>
<p>${String(idx + 1).padStart(2, "0")} · ${esc(it.podcast_name || "")}</p>
<h2><a href="${itemHref(it)}">${esc(it.title)}</a></h2>
${it.teaser ? `<p>${esc(it.teaser)}</p>` : ""}
${it.quote ? `<blockquote><p><small>Részlet a kiadó epizódleírásából</small></p><p>„${esc(it.quote)}"</p></blockquote>` : ""}
<p><a href="${itemHref(it)}">Hallgasd meg</a></p>
</section>`).join("\n");
  const navHtml = (prev || next) ? `<nav aria-label="Heti anyagok">${prev
    ? `<p>Előző hét: <a href="${SITE}/heti/${esc(hetiSlug(prev))}">${esc(prev.title || "Podiverzum Heti")}</a> (${esc(hetiRange(prev.week_start, prev.week_end))})</p>` : ""}${next
    ? `<p>Következő hét: <a href="${SITE}/heti/${esc(hetiSlug(next))}">${esc(next.title || "Podiverzum Heti")}</a> (${esc(hetiRange(next.week_start, next.week_end))})</p>` : ""}</nav>` : "";

  const articleBody = [intro.replace(/\s+/g, " ").trim(), ...validItems.map((it) => String(it.teaser || "").trim())]
    .filter(Boolean).join("\n\n");
  const newsArticle = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline,
    description: desc,
    ...(articleBody ? { articleBody } : {}),
    url: canonical,
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    inLanguage: "hu-HU",
    datePublished: publishedIso,
    dateModified: modifiedIso,
    ...(post.cover_image_url ? { image: [post.cover_image_url] } : {}),
    articleSection: "Podiverzum Heti",
    isAccessibleForFree: true,
    author: { "@type": "Organization", name: EDITORIAL_BYLINE, url: `${SITE}/szerkesztoseg` },
    publisher: sitePublisherJsonLd(),
  };
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: headline,
    itemListElement: validItems.map((it, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      url: itemHref(it),
      name: it.title,
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Podiverzum Heti", item: `${SITE}/heti` },
      { "@type": "ListItem", position: 3, name: headline, item: canonical },
    ],
  };

  return htmlResponse(shell({
    title: `${headline} | Podiverzum Heti`,
    description: desc,
    canonical,
    ogImage: post.cover_image_url || null,
    ogType: "article",
    jsonLd: [newsArticle, itemList, breadcrumb],
    bodyHtml: `<article>
<nav aria-label="Morzsamenü"><a href="${SITE}/">Főoldal</a> / <a href="${SITE}/heti">Podiverzum Heti</a> / <span aria-current="page">${esc(headline)}</span></nav>
<header>
<p>Podiverzum Heti · Magyar podcastfigyelő</p>
<h1>${esc(headline)}</h1>
<p><time datetime="${esc(post.week_start)}">${esc(range)}</time> · ${year}/${week}. hét</p>
<p>Publikálva: <time datetime="${esc(publishedIso)}">${esc(huDateTime(publishedIso))}</time></p>
<p class="byline">Szerző: <a href="${SITE}/szerkesztoseg" rel="author">${EDITORIAL_BYLINE}</a></p>
</header>
${introHtml ? `<div>${introHtml}</div>` : ""}
${itemsHtml}
${navHtml}
<p><a href="${SITE}/heti">← Vissza a Podiverzum Heti rovathoz</a></p>
</article>`,
  }));
}

function publisherFactsLine(): string {
  const a = SITE_PUBLISHER.address;
  return `Jogi név: ${esc(SITE_PUBLISHER.legalName)}. Székhely: ${esc(`${a.postalCode} ${a.addressLocality}, ${a.streetAddress}`)}. Cégjegyzékszám: ${esc(SITE_PUBLISHER.companyRegisterNumber)}. Adószám: ${esc(SITE_PUBLISHER.taxId)}.`;
}

function infoBreadcrumb(name: string, url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Podiverzum", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name, item: url },
    ],
  };
}

function buildAboutPage() {
  const canonical = `${SITE}/rolunk`;
  const desc = "A Podiverzum egy MI-alapú magyar podcastkereső. Több ezer podcastot dolgozunk fel, hogy könnyen megtaláld az epizódokat, amelyek igazán érdekelnek.";
  const aboutLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: "Rólunk — Podiverzum",
    url: canonical,
    description: desc,
    inLanguage: "hu-HU",
    isPartOf: { "@id": "https://podiverzum.hu/#website" },
    about: { "@id": SITE_PUBLISHER.id },
    publisher: { "@id": SITE_PUBLISHER.id },
  };
  return htmlResponse(shell({
    title: "Rólunk — Podiverzum, magyar podcastkereső",
    description: desc,
    canonical,
    jsonLd: [aboutLd, infoBreadcrumb("Rólunk", canonical)],
    bodyHtml: `<article>
<p>Rólunk</p>
<h1>Találd meg. Hallgasd meg.</h1>
<p>A Podiverzum egy MI-alapú kereső, amellyel a magyar podcastok világa kereshetővé, érthetővé és könnyen áttekinthetővé válik.</p>
<p>Nem tárolunk hanganyagot, de a hallgatást saját lejátszóval tesszük kényelmesebbé. Nyilvános podcastokat indexelünk, és segítünk megtalálni az epizódokat a tényleges tartalmuk alapján — személyekről, cégekről, piacokról, technológiákról, ötletekről, helyekről, egészségről, kulturális trendekről és sok másról.</p>
<h2>Miért létezik a Podiverzum</h2>
<p>A legtöbb podcastalkalmazás az általad már követett műsorok köré épül. Ez akkor jó, amikor pontosan tudod, mit akarsz hallgatni.</p>
<p>Új podcastokat találni azonban még mindig nehézkes.</p>
<p>Ha friss epizódokat keresnél a magyar gazdaságról, az MNB kamatdöntéséről, a Hold Alapkezelő elemzéseiről, a mesterséges intelligenciáról, az egészséges életmódról, a hazai politikáról vagy vállalkozói történetekről, általában cím szerint kell keresgélned, végig kell görgetned az egyes hírfolyamokat, vagy reménykedned kell, hogy a megfelelő epizód feltűnik valamelyik toplistán.</p>
<p>Ezt a hiányt pótolja a Podiverzum.</p>
<p>A podcasteket a webhez hasonlóan kezeljük: egy kereshető és rangsorolt indexet építünk epizódokból, műsorokból, témákból, személyekből, cégekből és ötletekből.</p>
<h2>Mit csinálunk</h2>
<ul>
<li>Folyamatosan indexelünk több ezer nyilvános magyar podcastot.</li>
<li>Mesterséges intelligencia segítségével feltárjuk, miről szólnak valójában a podcast epizódok — személyek, cégek, részvények, technológiák, helyek, témák és gondolatok mentén.</li>
<li>A podcastokat és epizódokat frissesség, relevancia, minőség és a forrás megbízhatósága alapján rangsoroljuk.</li>
<li>Különféle nézetekkel segítjük a felfedezést: felkapott epizódok, időtálló hallgatási ajánlók, kategóriák és tematikus oldalak.</li>
<li>Saját playerrel indítjuk a hallgatást, miközben a hanganyag továbbra is az eredeti kiadói forrásból érkezik.</li>
</ul>
<h2>Mit nem csinálunk</h2>
<ul>
<li>Nem tárolunk hangfájlokat. A hang az alkotóké és a kiadóké.</li>
<li>Nem adjuk el a személyes adataidat. Részletek: <a href="${SITE}/adatvedelem">Adatvédelem</a>.</li>
<li>Nem árulunk megjelenést. A rangsorolás algoritmikus és minőségelvű, célja, hogy a leghasznosabb találatok kerüljenek előre. Részletek: <a href="${SITE}/modszertan">Hogyan rangsorolunk</a>.</li>
<li>Nem futtatunk harmadik féltől származó hirdetéskövetőket.</li>
</ul>
<h2>Tudatos hallgatóknak építjük</h2>
<p>A Podiverzum azoknak készül, akik a podcasteket tanulásra, kutatásra, gondolkodásra és felfedezésre használják.</p>
<p>Azoknak szól, akik többet akarnak a toplistáknál, a feliratkozásoknál és az algoritmikus ajánlásoknál. Akik át akarják tekinteni a teljes kínálatot, és gyorsan szeretnék tudni, melyik epizód éri meg az idejüket.</p>
<p>A célunk egyszerű: gyorsabbá, okosabbá és kevésbé zajossá tenni a minőségi podcastok felfedezését.</p>
<h2>Státusz</h2>
<p>A Podiverzum jelenleg <strong>nyilvános bétában</strong> működik — bárki szabadon használhatja, de még aktív fejlesztés alatt áll.</p>
<p>A katalógus napról napra bővül. A kereső, a rangsorolás és a tematikus oldalak folyamatosan javulnak, ahogy egyre több podcast epizód kerül az indexünkbe, melyeket részletesen feldolgozunk és összekapcsolunk.</p>
<h2 id="partnerek">Partnereink</h2>
<p>Partnerünk a <a href="https://hirekx.hu/">HIREKX.hu</a>, amely több hírforrásból gyűjti össze az aktuális eseményeket. A két szolgáltatás kiegészíti egymást: a HIREKX-en követheted a friss híreket, a Podiverzumon pedig podcastokban mélyülhetsz el a témákban.</p>
<h2>Sajtó</h2>
<p>A magyar podcastpiac alakulásáról és a Podiverzumról az MTI is beszámolt.</p>
<p><a href="${SITE}/sajto">Megnézem a sajtómegjelenéseket →</a></p>
<h2>Kiadó</h2>
<p>A Podiverzum kiadója: <strong>${esc(SITE_PUBLISHER.displayName)}</strong>. ${publisherFactsLine()}</p>
<p><a href="${SITE}/modszertan">Módszertan →</a> · <a href="${SITE}/adatvedelem">Adatvédelem →</a> · <a href="mailto:${SITE_PUBLISHER.email}?subject=Podiverzum%20visszajelzes">Visszajelzés küldése →</a></p>
</article>`,
  }));
}

function buildContactPage() {
  const canonical = `${SITE}/kapcsolat`;
  const email = SITE_PUBLISHER.email;
  const desc = "Írj a Podiverzum csapatának: hallgatói visszajelzés, podcast-kiadói kérés vagy üzleti megkeresés.";
  const item = (label: string, description: string, subject: string) =>
    `<section><h2>${esc(label)}</h2><p>${esc(description)}</p><p><a href="mailto:${email}?subject=${encodeURIComponent(subject)}">${email}</a></p></section>`;
  const contactLd = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: "Kapcsolat",
    url: canonical,
    description: desc,
    inLanguage: "hu-HU",
    isPartOf: { "@id": "https://podiverzum.hu/#website" },
    about: { "@id": SITE_PUBLISHER.id },
    publisher: { "@id": SITE_PUBLISHER.id },
  };
  return htmlResponse(shell({
    title: "Kapcsolat — Podiverzum",
    description: desc,
    canonical,
    jsonLd: [contactLd, infoBreadcrumb("Kapcsolat", canonical)],
    bodyHtml: `<article>
<p>Kapcsolat</p>
<h1>Írj nekünk</h1>
<p>Visszajelzéssel, kiadói kéréssel vagy üzleti megkereséssel itt érsz el minket: <a href="mailto:${email}">${email}</a>.</p>
<p>Kiadó: <strong>${esc(SITE_PUBLISHER.displayName)}</strong>. ${publisherFactsLine()}</p>
${item("Hallgatói visszajelzés", "Keresési hibák, hiányzó műsorok, törött linkek vagy általános termékvisszajelzés.", "Podiverzum visszajelzés")}
${item("Podcastkészítők és kiadók", "Metaadat-javítás, feed-frissítés, eltávolítási kérés vagy tulajdonosi kérdés.", "Podcast tulajdonosi kérés")}
${item("Üzleti és sajtó", "Együttműködés, médiamegkeresés vagy egyéb kérés.", "Üzleti megkeresés")}
</article>`,
  }));
}

function buildEditorialStaffPage() {
  const canonical = `${SITE}/szerkesztoseg`;
  const p = SITE_PUBLISHER;
  const a = p.address;
  const desc = "A Podiverzum szerkesztőségi felépítése, működési elvei, felelősség és kiadói adatok. Automatizált katalógus AI feldolgozással, PREAG Zrt. felelős kiadó.";
  // Only policies this page actually covers are declared.
  const newsroom = {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    "@id": `${p.siteUrl}#newsroom`,
    name: p.brandName,
    legalName: p.legalName,
    alternateName: p.displayName,
    url: p.siteUrl,
    logo: `${p.siteUrl}icon-512.png`,
    email: p.email,
    foundingDate: p.foundingDate,
    parentOrganization: { "@id": p.id },
    address: { "@type": "PostalAddress", ...a },
    contactPoint: { "@type": "ContactPoint", contactType: "editorial", email: p.email, availableLanguage: ["hu"] },
    ethicsPolicy: canonical,
    correctionsPolicy: canonical,
    ownershipFundingInfo: canonical,
    masthead: canonical,
    missionCoveragePrioritiesPolicy: canonical,
    actionableFeedbackPolicy: canonical,
    knowsLanguage: ["hu"],
    areaServed: { "@type": "Country", name: "Magyarország" },
  };
  const page = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: "Szerkesztőség és kiadói adatok",
    url: canonical,
    description: desc,
    inLanguage: "hu-HU",
    isPartOf: { "@id": "https://podiverzum.hu/#website" },
    about: { "@id": `${p.siteUrl}#newsroom` },
    publisher: { "@id": p.id },
  };
  return htmlResponse(shell({
    title: "Szerkesztőség | Podiverzum",
    description: desc,
    canonical,
    jsonLd: [page, newsroom, infoBreadcrumb("Szerkesztőség", canonical)],
    bodyHtml: `<article>
<header><p>${esc(p.brandName)}</p><h1>Szerkesztőség és kiadói adatok</h1>
<p>Átláthatóság a Podiverzum működéséről: ki üzemelteti, hogyan készülnek a szövegek, kihez lehet fordulni.</p></header>
<section>
<h2>Mi a Podiverzum?</h2>
<p>A Podiverzum a magyar podcast-piac nyilvános katalógusa és kereső felülete. Nyilvánosan elérhető RSS-feed-ekből, YouTube-csatornákból és partner-integrációkból gyűjti be a magyar nyelvű podcast epizódokat, és ezeket egységes felületen, kereshetően teszi elérhetővé. A cél az, hogy egy hallgató, újságíró vagy kutató néhány kattintással megtalálja a számára releváns beszélgetést.</p>
<h2>Ki üzemelteti?</h2>
<p>A Podiverzum.hu-t a <strong>${esc(p.legalName)}</strong> (rövidített néven <strong>${esc(p.displayName)}</strong>) üzemelteti Magyarországon bejegyzett gazdasági társaságként.</p>
<ul>
<li><strong>Cégjegyzékszám:</strong> ${esc(p.companyRegisterNumber)}</li>
<li><strong>Adószám:</strong> ${esc(p.taxId)}</li>
<li><strong>Székhely:</strong> ${esc(`${a.postalCode} ${a.addressLocality}, ${a.streetAddress}`)}</li>
<li><strong>Alapítás:</strong> ${esc(p.foundingDate)}</li>
<li><strong>Kapcsolat:</strong> <a href="mailto:${p.email}">${p.email}</a></li>
</ul>
<p>A felelős kiadó a PREAG Zrt. mindenkori vezetője. Nyilatkozat-, sajtó- és korrekciós ügyekben kizárólag a fenti e-mail cím hivatalos.</p>
<h2>Hogyan készülnek a szövegek?</h2>
<p>A Podiverzum <strong>automatizált publikáció</strong>: a katalógus túlnyomó része géppel — nagy nyelvi modellek (LLM-ek) és saját osztályozó pipeline-ok — segítségével készül. Ez a gyakorlatban ezt jelenti:</p>
<ul>
<li><strong>Epizód-összefoglalók, kategorizálás, entitás-kinyerés</strong> és <strong>heti szerkesztői gyűjtések</strong> AI-rendszerekkel készülnek, a nyers forrásanyag (RSS-leírás, transzkript, ha elérhető) alapján.</li>
<li><strong>Rangsorolás és láthatóság</strong> algoritmikus formulával (a Podiverzum saját, dokumentált „HU v1" formulája) történik — nem szerkesztői kézi kiválasztás alapján.</li>
<li><strong>Emberi felügyelet</strong> a kiadó oldalán a pipeline minőségének, a hibajelzéseknek és a jogsértési bejelentéseknek a kezelésére korlátozódik. A napi tartalom-előállításba ember tipikusan nem nyúl bele.</li>
</ul>
<p>Az egyes epizód-oldalakon a „Szerző" mezőben a podcast eredeti készítője (a műsor kiadója) szerepel — ő az, aki a hangfelvételért felelős. A Podiverzum szerkesztősége csak a katalógus- és metaadat-réteget állítja elő; a hangtartalom szerzői jogai és felelőssége a műsor eredeti kiadójáé marad.</p>
<h2>Mit nem csinálunk?</h2>
<ul>
<li>Nem gyártunk fiktív újságírói bylineokat, nem tulajdonítunk cikkeket kitalált szerzőknek.</li>
<li>Nem hosztolunk podcast hangfájlokat — minden lejátszás a podcast eredeti forrásából (RSS enclosure vagy YouTube) történik.</li>
<li>Nem szerkesztjük át, nem vágjuk meg és nem kommentáljuk felül a hangfelvételeket.</li>
<li>Nem foglalunk politikai állást szerkesztőségi szinten; ha egy podcast politikai tartalmú, az a műsor sajátja, nem a Podiverzumé.</li>
</ul>
<h2>Hibajelzés, korrekció, eltávolítási kérelem</h2>
<p>Ha egy epizód-leírás pontatlan, egy személy vagy szervezet rossz kontextusban jelenik meg, vagy egy podcast készítője azt szeretné, hogy műsora ne szerepeljen a katalógusban, kérjük írjon a <a href="mailto:${p.email}">${p.email}</a> címre. A bejelentéseket 5 munkanapon belül feldolgozzuk. Podcast eltávolítási kérelmet (opt-out) minden esetben teljesítünk, ha az eredeti műsor kiadójától érkezik.</p>
<h2>Finanszírozás</h2>
<p>A Podiverzum működését jelenleg a PREAG Zrt. saját forrásból finanszírozza. Az oldal nem jelenít meg display-hirdetést, nem szed előfizetési díjat, és nem áll szponzorált tartalmi kapcsolatban egyetlen listázott podcasttal sem. Ha ez változik, ezen az oldalon jelezzük.</p>
<h2>Adatvédelem és jogi</h2>
<p>Az adatkezelésről lásd az <a href="${SITE}/adatvedelem">Adatvédelmi tájékoztatót</a>, a felhasználási feltételeket az <a href="${SITE}/feltetelek">ÁSZF-et</a>. Kapcsolat: <a href="${SITE}/kapcsolat">/kapcsolat</a>.</p>
</section>
</article>`,
  }));
}

// HU ↔ EN route aliases. The Cloudflare worker should 301 legacy aliases before
// prerendering; these mappings keep canonical URLs Hungarian if the worker lags.
const HU_TO_EN: Record<string, "topic" | "person" | "company" | "ingredient"> = {
  tema: "topic",
  temak: "topic",
  szemely: "person",
  szemelyek: "person",
  ceg: "company",
  cegek: "company",
  szervezetek: "company",
  partok: "company",
  hozzavalo: "ingredient",
};

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    let path = url.searchParams.get("path") || "/";
    if (!path.startsWith("/")) path = "/" + path;
    // Normalize: strip query, trailing slash
    path = path.split("?")[0].replace(/\/+$/, "") || "/";

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON);

    if (path === "/") return await buildHome(supabase);
    if (path === "/kereses") {
      const tier = url.searchParams.get("tier") === "ai" ? "ai" : "basic";
      return await buildSearch(supabase, url.searchParams.get("q"), tier);
    }

    const parts = path.split("/").filter(Boolean);

    // Podiverzum Heti editorial + informational pages.
    if (parts[0] === "heti" && parts.length === 1) return await buildHetiHub(supabase);
    if (parts[0] === "heti" && parts.length === 2) return await buildHetiArticle(supabase, parts[1], path);
    if (parts.length === 1 && parts[0] === "rolunk") return buildAboutPage();
    if (parts.length === 1 && parts[0] === "kapcsolat") return buildContactPage();
    if (parts.length === 1 && parts[0] === "szerkesztoseg") return buildEditorialStaffPage();

    // Single-segment SEO hubs.
    if (parts.length === 1) {
      if (parts[0] === "kategoriak") {
        const r = await buildCategoriesHub(supabase);
        return r ?? notFound(path);
      }
      if (parts[0] === "toplista") {
        const r = await buildToplistaHub(supabase);
        return r ?? notFound(path);
      }
      const hubs: Record<string, HubKind> = {
        podcastok: "podcastok",
        szemelyek: "szemelyek",
        szervezetek: "szervezetek",
        cegek: "cegek",
        partok: "partok",
        temak: "temak",
      };
      const hubKind = hubs[parts[0]];
      if (hubKind) {
        const r = await buildHub(supabase, hubKind);
        return r ?? notFound(path);
      }
    }

    // A–Z full index pages for internal link coverage.
    if (parts.length === 2 && parts[1] === "abc") {
      const azKinds: Record<string, AZKind> = {
        szemelyek: "szemelyek",
        cegek: "cegek",
        szervezetek: "cegek",
        temak: "temak",
        podcastok: "podcastok",
      };
      const azKind = azKinds[parts[0]];
      if (azKind) {
        const r = await buildIndexAZ(supabase, azKind);
        return r ?? notFound(path);
      }
    }


    if (parts[0] === "podcast" && parts.length === 2) {
      const r = await buildPodcast(supabase, parts[1]);
      return r ?? notFound(path, true);
    }
    if (parts[0] === "podcast" && parts.length === 3) {
      const r = await buildEpisode(supabase, parts[1], parts[2]);
      return r ?? notFound(path, true);
    }
    // Wave 3: /podcast/:slug/epizodok/:year and /podcast/:slug/epizodok/:year/oldal/:page
    if (parts[0] === "podcast" && parts.length === 4 && parts[2] === "epizodok") {
      const r = await buildPodcastYear(supabase, parts[1], parts[3]);
      return r ?? notFound(path, true);
    }
    if (parts[0] === "podcast" && parts.length === 6 && parts[2] === "epizodok" && parts[4] === "oldal") {
      const r = await buildPodcastYear(supabase, parts[1], parts[3], parts[5]);
      return r ?? notFound(path, true);
    }
    // Wave 3: /temak/:topic/:year, with legacy /tema|topic/:topic/:year fallback.
    if ((parts[0] === "temak" || parts[0] === "tema" || parts[0] === "topic") && parts.length === 3) {
      const year = looksLikeYear(parts[2]);
      if (year) {
        const r = await buildTopicYear(supabase, parts[1], year);
        return r ?? notFound(path);
      }
    }
    // Wave 3: /temak/:a-es-:b cross-topic (single segment with "-es-" separator)
    if (parts[0] === "temak" && parts.length === 2 && parts[1].includes("-es-")) {
      const [a, b] = parts[1].split("-es-");
      if (a && b && a !== b) {
        const r = await buildTopicCross(supabase, a, b);
        if (r) return r;
        // Slugs like "radio-es-a-podcastok" are ordinary topics, not crosses.
        const t = await buildTopic(supabase, parts[1], "temak");
        return t ?? notFound(path, true);
      }
    }
    // Wave 3: /szemelyek/:slug/temak/:topic, with legacy /szemely|person fallback.
    if ((parts[0] === "szemelyek" || parts[0] === "szemely" || parts[0] === "person") && parts.length === 4 && parts[2] === "temak") {
      const r = await buildPersonTopic(supabase, parts[1], parts[3]);
      return r ?? notFound(path);
    }
    // Wave 3: /ceg/:slug/temak/:topic, with legacy /szervezetek|company|part fallback.
    if ((parts[0] === "ceg" || parts[0] === "szervezetek" || parts[0] === "company" || parts[0] === "part") && parts.length === 4 && parts[2] === "temak") {
      const r = await buildOrgTopic(supabase, parts[1], parts[3]);
      return r ?? notFound(path);
    }
    if ((parts[0] === "category" || parts[0] === "kategoria") && parts.length === 2) {
      const r = await buildCategory(supabase, parts[1], "kategoria");
      return r ?? notFound(path, true);
    }
    if (parts[0] === "hangulatok" && parts.length === 2) {
      const r = await buildMoodCollection(supabase, parts[1]);
      return r ?? notFound(path);
    }
    if (parts[0] === "te-podiverzumod" && parts[1] === "eredmeny" && parts.length === 3) {
      const r = await buildShare(supabase, parts[2]);
      return r ?? notFound(path);
    }
    if (parts[0] === "hallgatoi-profil" && parts.length === 2) {
      const r = await buildShare(supabase, parts[1]);
      return r ?? notFound(path);
    }
    if (parts.length === 2) {
      const enKind = HU_TO_EN[parts[0]] ??
        (["topic", "person", "company", "ticker", "ingredient"].includes(parts[0])
          ? (parts[0] as any) : null);
      if (enKind) {
        let r: Response | null = null;
        if (enKind === "person") r = await buildPerson(supabase, parts[1], "szemelyek");
        else if (enKind === "topic") r = await buildTopic(supabase, parts[1], "temak");
        else if (enKind === "company") r = await buildOrganization(supabase, parts[1], "ceg");
        else r = await buildLegacyEntity(supabase, enKind as any, parts[1], "hozzavalo");
        // Person/topic/org builders return null only after the slug lookup found
        // no public row (deleted/hidden entity) — confirm absence so the Worker
        // serves a real 404 instead of a blank SPA shell Google treats as duplicate.
        return r ?? notFound(path, enKind === "person" || enKind === "topic" || enKind === "company");
      }
    }

    return notFound(path);
  } catch (err) {
    console.error("prerender error", err);
    return new Response(new TextEncoder().encode(`<!doctype html><title>Error</title>`), {
      status: 500,
      headers: new Headers({ ...baseHeaders, "Cache-Control": "no-store" }),
    });
  }
});
