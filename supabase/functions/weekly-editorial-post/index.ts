import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// Weekly Editorial Post generator — HVG "Fülszöveg"-style curator's note.
// Picks 4-5 of the strongest Hungarian episodes from the last 7 days,
// asks a capped non-Pro model to write a magazine-style intro + per-episode mini-blocks
// with one strong quote each, and saves it as a draft in `editorial_posts`.
//
// POST body:
//   { dry_run?: boolean, force?: boolean, trigger?: string,
//     days?: number, limit?: number, post_id?: string (regenerate),
//     item_index?: number (regenerate single item) }
//
// Always returns the editorial JSON for admin review.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { hetiEpisodeEligible, HETI_QUOTE_LABEL, repairHetiDraft, validateHetiDraft, verifyQuoteStrict, type HetiEvidence } from "../_shared/heti-editorial-validate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SITE_URL = "https://podiverzum.hu";
const LOVABLE_AI = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "openai/gpt-5.5";
const FALLBACK_MODEL = "google/gemini-2.5-pro";
const DEFAULT_MIN_TEXT_CHARS = 180;
const SOURCE_TEXT_CHARS = 3500;
const INDEXNOW_KEY = "cd4aa0ff3daa6bff678ed60d1431affc45fcf9ef72ff14c90613492dc7c32f6a";
const INDEXNOW_HOST = "podiverzum.hu";
const INDEXNOW_WINDOW_SECONDS = 60 * 60;

// Tiltott klisék / tükörfordítások / publicisztikai keretek — post-validáció szűri, 1 javító kört kérünk a modelltől.
const BANNED_PHRASES: { pattern: RegExp; reason: string }[] = [
  { pattern: /\bmintha\b/i, reason: `"Mintha…" üres meta-keret` },
  { pattern: /\bezen a héten\b/i, reason: `"Ezen a héten" klisé` },
  { pattern: /\ba hét adásai\b/i, reason: `"A hét adásai" klisé` },
  { pattern: /\bjelenleg mi foglalkoztatja\b/i, reason: `"jelenleg mi foglalkoztatja" klisé` },
  { pattern: /\bjól jellemzi\b/i, reason: `"jól jellemzi" műfaj-összefoglaló` },
  { pattern: /\bközös szál\b/i, reason: `"közös szál" klisé — erőltetett közös nevező` },
  { pattern: /\bközös nevező\b/i, reason: `"közös nevező" — erőltetett átkötés` },
  { pattern: /\bugyanabba a leckébe\b/i, reason: `"ugyanabba a leckébe fut bele" — túl nagy átkötés` },
  { pattern: /\ba rendszer lebuk/i, reason: `"a rendszer lebukik" — publicisztikai vezércikk-hang` },
  { pattern: /\bhatalmi repedés/i, reason: `"hatalmi repedés" — publicisztikai metafora` },
  { pattern: /\bnem díszlet\b/i, reason: `"nem díszlet" — publicisztikai keret` },
  { pattern: /\b(a )?rendszer(ek)? ára\b/i, reason: `"a rendszerek ára" — költői metafora` },
  { pattern: /\brendszerszint/i, reason: `"rendszerszintű" — publicisztikai általánosítás` },
  { pattern: /\bizgalmas\b/i, reason: `"izgalmas" üres jelző` },
  { pattern: /\blebilincsel/i, reason: `"lebilincselő" üres jelző` },
  { pattern: /\bmagával ragad/i, reason: `"magával ragadó" üres jelző` },
  { pattern: /\bkiderül,?\s+hogyan\b/i, reason: `"kiderül, hogyan" üres bevezető` },
  { pattern: /\baz egyszeri magyar (hallgató|ember)\b/i, reason: `"az egyszeri magyar hallgató" klisé` },
  { pattern: /\bmindannyiunk\b/i, reason: `"mindannyiunk" patetikus` },
  { pattern: /\bmagunkhoz köt\b/i, reason: `"magunkhoz köt" magyartalan` },
  { pattern: /\b(bemutatjuk|megnézzük|kérdeztük|megkérdeztük|körüljárjuk|beszélgetünk|beszélgettünk)\b/i, reason: `többes szám első személy — az adásokat nem a Podiverzum készíti, írd harmadik személyben` },
  { pattern: /\bmust[-\s]?listen\b/i, reason: `angol "must-listen" tükörfordítás` },
  { pattern: /[\u{1F1E6}-\u{1F1FF}]{2}/u, reason: `országzászló-emoji` },
  { pattern: /\b\d{1,2}:\d{2}(?::\d{2})?\b/, reason: `epizód-timestamp (pl. "1:09:46") — soha ne tedd a szövegbe` },
];

// JÓ PÉLDA — nyugodt, szerkesztett heti ajánló. Konkrét témák egymás mellett, nincs közös tézis.
const GOOD_INTRO_EXAMPLE = `A heti válogatásban most egymástól távoli témák találkoznak: no-till gazdálkodás, kultúrpolitikai viták, egészségügy, futball és Estée Lauder története. Öt epizód, öt világ — a magyar podcastok ezen a héten innen voltak érdekesek.`;

// ROSSZ PÉLDA — publicisztikai vezércikk-hang, nagy metafora, erőltetett közös nevező.
const BAD_INTRO_EXAMPLE = `A hét során a nagy rendszerek ára látszik: vízumdíjban, klímaszorongásban, kiégésben, önbizalomhiányban. Az adások ugyanabba a leckébe futnak bele — a rendszer lebukik, mi pedig kapkodva próbáljuk megérteni, hova tartunk.`;

type Controls = {
  enabled?: boolean;
  min_text_chars?: number;
  max_candidates?: number;
  allow_reuse_existing_week?: boolean;
  auto_publish?: boolean;
  model?: string;
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function tierWeight(label: string | null | undefined): number {
  // HU_v1 toplista alapján — D/E gyakorlatilag senki nem hallgatja, így nem
  // engedjük be őket a heti editorialba (lásd a pickEpisodes hard-filterét).
  switch (label) {
    case "S": return 140;
    case "A": return 95;
    case "B": return 55;
    case "C": return 20;
    default: return 0;
  }
}

const ALLOWED_TIERS = new Set(["S", "A", "B", "C"]);

function freshnessBoost(publishedAt: string | null | undefined): number {
  if (!publishedAt) return 0;
  const ageH = (Date.now() - new Date(publishedAt).getTime()) / 3_600_000;
  if (ageH < 48) return 40;
  if (ageH < 96) return 25;
  if (ageH < 24 * 7) return 10;
  return 0;
}

// Heuristic "claim density" score — counts numbers, named entities, questions, strong verbs.
function claimDensity(text: string): number {
  if (!text) return 0;
  let s = 0;
  // numbers / percentages
  s += Math.min(15, (text.match(/\d+([.,]\d+)?%?/g) || []).length * 3);
  // proper-noun-ish tokens (capitalized mid-sentence)
  s += Math.min(10, (text.match(/(?<=[.!?]\s|^)[A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]+/g) || []).length);
  // questions
  s += Math.min(12, (text.match(/\?/g) || []).length * 4);
  // controversy / strong claim markers (HU)
  const markers = /(\bvitatja|\bállítja|\bmiért|\bhogyan|\bvajon|\bszerintem|\bnem igaz|\btévedés|\bvád|\bbotrány|\bválság|\brekord|\bváltozt|\bfordulat|\bvégre|\bmilliárd|\bmillió)/gi;
  s += Math.min(20, (text.match(markers) || []).length * 4);
  return s;
}

function entityBonus(ep: any): number {
  let s = 0;
  s += Math.min(15, ((ep.people || []).length) * 3);
  s += Math.min(10, ((ep.parties || []).length) * 4);
  s += Math.min(8, ((ep.companies || []).length) * 2);
  s += Math.min(8, ((ep.topics || []).length) * 1.5);
  return s;
}

const BOILERPLATE_HINTS = [
  "iratkozz fel", "kövess minket", "facebook", "instagram", "tiktok", "youtube",
  "spotify", "apple podcast", "támogasd", "patreon", "webshop", "kupon",
];
const NEWS_HINTS = [
  "hírek", "hírösszefoglaló", "hír összefoglaló", "reggeli hír", "esti hír",
  "krónika", "hírpercek", "hírműsor",
];
const CATEGORY_CAPS: Record<string, number> = {
  "Religion & Spirituality": 1,
  "News": 2,
};

function textQuality(text: string, minTextChars = DEFAULT_MIN_TEXT_CHARS): number {
  const t = (text || "").trim();
  if (t.length < minTextChars) return -120;
  let s = Math.min(30, Math.floor(t.length / 140));
  const lower = t.toLowerCase();
  const boilerHits = BOILERPLATE_HINTS.filter((h) => lower.includes(h)).length;
  s -= Math.min(35, boilerHits * 7);
  const urlHits = (lower.match(/https?:\/\/|www\.|\.hu\b|\.com\b/g) || []).length;
  s -= Math.min(25, urlHits * 5);
  return s;
}

function isBulletinLike(ep: any): boolean {
  const rawTitle = String(ep?.display_title || ep?.title || "").trim();
  if (!rawTitle) return false;
  const t = rawTitle.toLowerCase();
  if (NEWS_HINTS.some((h) => t.includes(h))) return true;
  if (/^\s*\d{1,2}\s*[-–—]\s+\S/.test(rawTitle)) return true;
  if (/^\s*(20\d{6}|20\d{2}[\s._-]?\d{2}[\s._-]?\d{2})\s*[-–—\s]/.test(rawTitle)) return true;
  if (/^\s*\d{1,2}\s+(óra|perc)\b/.test(t)) return true;
  return false;
}

function categoryKey(ep: any): string {
  return ep?.podcasts?.category || ep?.podcast?.category || "_";
}

function podcastDiversityKey(podcast: any): string {
  return String(podcast?.display_title || podcast?.title || podcast?.slug || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(podcast|podcastok|radio|radio|musor)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

type Cand = {
  id: string;
  title: string;
  display_title: string | null;
  slug: string;
  published_at: string;
  ai_summary: string | null;
  description: string | null;
  summary: string | null;
  people: string[];
  parties: string[];
  companies: string[];
  topics: string[];
  podcast: {
    id: string;
    title: string;
    display_title: string | null;
    slug: string;
    rank_label: string | null;
    podiverzum_rank: number | null;
    category?: string | null;
    featured?: boolean | null;
    shadow_rank_components?: Record<string, unknown> | null;
  };
  _score: number;
  _source_text: string;
  _source_type: string;
  _text_quality: number;
  _verified_people?: string[];
};

async function fetchControls(admin: any): Promise<Controls> {
  const { data } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "weekly_editorial_controls")
    .maybeSingle();
  return (data?.value || {}) as Controls;
}

async function existingPostForWeek(admin: any, weekStart: string) {
  const { data, error } = await admin
    .from("editorial_posts")
    .select("*")
    .eq("week_start", weekStart)
    .in("status", ["draft", "approved", "published"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`existing editorial lookup: ${error.message}`);
  return data || null;
}

// Episodes already featured in the most recent published articles are not repeated.
async function recentlyFeaturedEpisodeIds(admin: any): Promise<Set<string>> {
  const { data } = await admin.from("editorial_posts").select("items").eq("status", "published")
    .order("published_at", { ascending: false }).limit(4);
  const out = new Set<string>();
  for (const row of data || []) for (const it of (Array.isArray(row?.items) ? row.items : [])) if (it?.episode_id) out.add(String(it.episode_id));
  return out;
}

async function pickEpisodes(admin: any, days: number, limit: number, controls: Controls, exclude: Set<string> = new Set()): Promise<Cand[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const maxCandidates = Math.max(100, Math.min(1000, Number(controls.max_candidates || 500)));
  const minTextChars = Math.max(80, Math.min(800, Number(controls.min_text_chars || DEFAULT_MIN_TEXT_CHARS)));
  const { data, error } = await admin
    .from("episodes")
    .select(`
      id, title, display_title, slug, published_at, ai_summary, description, summary,
      people, parties, companies, topics, is_prefetch_placeholder, ai_summary_source,
      podcasts!inner(id, title, display_title, slug, language, language_decision, rss_status, category, rank_label, podiverzum_rank, featured, shadow_rank_components)
    `)
    .gte("published_at", since)
    // A pre-created placeholder is not a released episode: never a candidate.
    .not("is_prefetch_placeholder", "is", true)
    .eq("podcasts.language_decision", "accept_hungarian")
    // Toplista-szűrő: csak S/A/B/C tier-ből válogatunk, hogy ne ajánljunk
    // olyan csatornát, amit gyakorlatilag senki nem hallgat. Featured podcast
    // bármelyik tier-ből beengedett (alább, a fallback ágon).
    .or("rank_label.in.(S,A,B,C),featured.eq.true", { foreignTable: "podcasts" })
    .order("published_at", { ascending: false })
    .limit(maxCandidates);

  if (error) throw new Error(`episode query: ${error.message}`);

  const ids = (data || []).map((e: any) => e.id);
  const cleanById = new Map<string, string>();
  if (ids.length > 0) {
    const { data: cleanRows, error: cleanErr } = await admin
      .from("episode_clean_text")
      .select("episode_id, cleaned_text, cleaner_method, source_type")
      .in("episode_id", ids)
      .limit(ids.length);
    if (cleanErr && !String(cleanErr.message || "").includes("episode_clean_text")) {
      console.warn("weekly editorial clean text lookup failed:", cleanErr.message);
    }
    for (const row of cleanRows || []) {
      // Only the publisher's own feed text is evidence for a public article (and its quotes).
      if (row?.episode_id && row?.cleaned_text && row.source_type === "rss") cleanById.set(row.episode_id, row.cleaned_text);
    }
  }

  // Generated pre-publication text (reading-plan placeholders) is never a factual or quotation source,
  // even after the placeholder flag was cleared.
  const scored: Cand[] = (data || []).filter((e: any) => !exclude.has(e.id) && hetiEpisodeEligible(e)).map((e: any) => {
    const cleanText = cleanById.get(e.id) || "";
    // Evidence is publisher text only; the AI summary is never evidence (a "quote" from it would be invented).
    const rssText = String(e.description || e.summary || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const sourceText = (cleanText || rssText).slice(0, 5000);
    const sourceType = cleanText ? "publisher_rss_clean_text" : "publisher_rss_description";
    const tq = textQuality(sourceText, minTextChars);
    const featuredBonus = e.podcasts?.featured ? 20 : 0;
    const qualityState = (e.podcasts?.shadow_rank_components || {})?.health_state;
    const rssState = String(e.podcasts?.rss_status || "");
    const healthPenalty =
      ["failed", "inactive", "deleted"].includes(rssState) ||
      ["quarantined_spam", "confirmed_dead", "needs_manual_rss_review"].includes(String(qualityState || ""))
        ? 200
        : 0;
    const bulletinPenalty = isBulletinLike(e) ? 45 : 0;
    const score =
      tierWeight(e.podcasts?.rank_label) +
      featuredBonus +
      freshnessBoost(e.published_at) +
      claimDensity(sourceText) +
      entityBonus(e) +
      tq +
      Math.min(20, Number(e.podcasts?.podiverzum_rank ?? 0) * 2) -
      bulletinPenalty -
      healthPenalty;
    return { ...e, podcast: e.podcasts, _score: score, _source_text: sourceText, _source_type: sourceType, _text_quality: tq };
  }).filter((e: Cand) => e._score > -40 && e._source_text.trim().length >= minTextChars);

  scored.sort((a, b) => b._score - a._score);

  // Diversity: max 1 episode per podcast, and cap categories that can flood a week.
  const seenPodcasts = new Set<string>();
  const seenPodcastKeys = new Set<string>();
  const categoryCounts = new Map<string, number>();
  const picked: Cand[] = [];
  for (const c of scored) {
    if (seenPodcasts.has(c.podcast.id)) continue;
    const key = podcastDiversityKey(c.podcast);
    if (key && seenPodcastKeys.has(key)) continue;
    const cat = categoryKey(c);
    const cap = CATEGORY_CAPS[cat] || 2;
    if ((categoryCounts.get(cat) || 0) >= cap && picked.length < limit) continue;
    seenPodcasts.add(c.podcast.id);
    if (key) seenPodcastKeys.add(key);
    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
    picked.push(c);
    if (picked.length >= limit) break;
  }

  if (picked.length < limit) {
    for (const c of scored) {
      if (picked.some((p) => p.id === c.id)) continue;
      if (seenPodcasts.has(c.podcast.id)) continue;
      const key = podcastDiversityKey(c.podcast);
      if (key && seenPodcastKeys.has(key)) continue;
      seenPodcasts.add(c.podcast.id);
      if (key) seenPodcastKeys.add(key);
      picked.push(c);
      if (picked.length >= limit) break;
    }
  }
  return picked;
}

function episodeUrl(ep: Cand): string {
  return `${SITE_URL}/podcast/${ep.podcast.slug}/${ep.slug}`;
}

function buildPrompt(eps: Cand[], weekLabel: string, retryHint?: string): { system: string; user: string } {
  const bannedList = BANNED_PHRASES.map((b) => `  • ${b.reason}`).join("\n");

  const system = `Magyar szerkesztő vagy a Podiverzum.hu-nál. A „Podiverzum Heti" webes cikkét írod: szerkesztett válogatás a hét magyar podcastepizódjaiból. NEM közösségimédia-poszt és NEM vezércikk.

FORRÁSFEGYELEM (a legfontosabb szabály)
- Kizárólag az epizódoknál megadott FORRÁS (cím, műsor, szövegforrás, ellenőrzött személyek) alapján írj. Amit a forrás nem mond ki, azt te sem állítod.
- NE találj ki tényt, számot, nevet, szerepet, idézetet, hallgatottságot vagy előzményt. Minden név és szám, amit leírsz, szerepeljen az adott epizód forrásában.
- Szerepet (vendég, műsorvezető, szakértő, szerző) csak akkor adj valakinek, ha a szövegforrás kifejezetten így nevezi meg. Az „ELLENŐRZÖTT SZEMÉLYEK" lista csak azt igazolja, hogy a személy kapcsolódik az epizódhoz — szerepet nem.
- A műsorok és készítőik harmadik felek: a Podiverzum ajánl, nem ő készíti az adásokat. Vitás állítást ne a Podiverzum hangján közölj, hanem attribúcióval („az adásban elhangzik", „az epizód leírása szerint").

CÍM (headline)
- Tényszerű, témavezérelt cím: nevezd meg a válogatás 2–3 legkonkrétabb témáját, szereplőjét vagy intézményét, ahogy a forrásokban szerepelnek.
- Minősítő szót (válság, botrány, káosz, fordulat, dráma) csak akkor használj, ha maga a forrás is így nevezi.
- 40–95 karakter. Nincs benne dátum vagy hétmegjelölés (az külön jelenik meg), nincs „A hét a Podiverzumon", nincs kattintásvadász fordulat, nincs kérdő-felkiáltó hatásvadászat.
- Ha az epizódok témái nem függnek össze, a cím őszinte többtémás felsorolás legyen. NE találj ki közös tézist.

BEVEZETŐ (intro)
- Rövid szerkesztői lead: mit talál az olvasó a válogatásban, konkrét témákkal és nevekkel a forrásokból. Annyi mondat, amennyit a tartalom indokol (jellemzően 2–4).
- Közös szálat, összevetést vagy ellentétet CSAK akkor írj, ha azt több epizód forrása ténylegesen alátámasztja. Ha nem, mondd ki egyszerűen, hogy egymástól független témákról van szó.

EPIZÓDOK (items, a megadott sorrendben)
- title: pontosan az epizód címe (ne módosítsd).
- teaser: 2–4 mondat. Előbb: miről szól az epizód (téma, megnevezett szereplők a forrás szerint). Utána: mit ad hozzá, miért érdemes meghallgatni — milyen kérdést jár körül, milyen nézőpontot vagy összefüggést kínál —, kizárólag abból, amit a forrás tartalmaz. Ha a forrás ehhez kevés, maradj a tárgyszerű leírásnál.
- quote: OPCIONÁLIS. Csak a SZÖVEGFORRÁSBÓL SZÓ SZERINT kimásolt, önmagában érthető mondat (max 140 karakter, idézőjel nélkül). Ha nincs ilyen, legyen üres string (""). Parafrázis, összefoglalás vagy kitalált idézet tilos. A teaserben se használj idézőjelet, kivéve szó szerinti forrásszöveghez.

STÍLUS
- Nyugodt, tárgyszerű, szerkesztett magyar próza. Rövid, természetes mondatok. Nincs hashtag, emoji, időbélyeg, költői kép.
- TILOS fordulatok:
${bannedList}${retryHint ? `\n\nJAVÍTANDÓ AZ ELŐZŐ VÁLTOZATHOZ KÉPEST: ${retryHint}. Csak a forrásban szereplő neveket, számokat és állításokat használd.` : ""}`;

  const epsBlock = eps.map((e, i) => {
    const podcast = e.podcast.display_title || e.podcast.title;
    const title = e.display_title || e.title;
    const summary = (e._source_text || "").slice(0, SOURCE_TEXT_CHARS);
    const verified = (e._verified_people || []).slice(0, 6).join(", ");
    const topics = (e.topics || []).slice(0, 6).join(", ");
    return `[${i + 1}] MŰSOR: ${podcast}\nKATEGÓRIA: ${e.podcast.category || "—"}\nEPIZÓD: ${title}\nELLENŐRZÖTT SZEMÉLYEK (szerep nélkül): ${verified || "—"}\nTÉMACÍMKÉK (tájékoztató, nem bizonyíték): ${topics || "—"}\nSZÖVEGFORRÁS: ${summary}`;
  }).join("\n\n");

  const user = `Hét (csak tájékoztatásul, a címbe ne írd bele): ${weekLabel}\n\nEpizódok (sorrendben):\n\n${epsBlock}\n\nÍrd meg a cikket a megadott JSON sémába. Az items sorrendje és darabszáma egyezzen a fentiekkel.`;

  return { system, user };
}

type AiEditorial = { headline: string; intro: string; items: { title: string; teaser: string; quote: string }[] };

function evidenceFor(eps: Cand[]): HetiEvidence[] {
  return eps.map((e) => ({
    title: e.display_title || e.title,
    podcast: e.podcast.display_title || e.podcast.title,
    source: e._source_text || "",
    verifiedPeople: e._verified_people || [],
  }));
}

// Identity-verified people only (never raw people[] names); no role is implied.
async function attachVerifiedPeople(admin: any, eps: Cand[]): Promise<void> {
  await Promise.all(eps.map(async (e) => {
    e._verified_people = [];
    try {
      const { data: links } = await admin.rpc("get_episode_person_links_v1", { p_episode_id: e.id });
      const ids = ((links || []) as any[]).filter((r) => r?.verified === true && r.person_id).map((r) => r.person_id).slice(0, 8);
      if (!ids.length) return;
      const { data: people } = await admin.from("people").select("name").in("id", ids);
      e._verified_people = ((people || []) as any[]).map((p) => String(p.name || "").trim()).filter(Boolean);
    } catch (err) {
      console.warn("weekly editorial verified people lookup failed:", (err as Error)?.message);
    }
  }));
}

async function callAI(system: string, user: string, itemCount: number, model = MODEL): Promise<AiEditorial> {
  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) throw new Error("LOVABLE_API_KEY missing");

  const body = {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    tools: [{
      type: "function",
      function: {
        name: "emit_editorial",
        description: "Emit weekly editorial copy",
        parameters: {
          type: "object",
          properties: {
            headline: { type: "string", description: "Factual, topic-led Hungarian web headline naming concrete topics from the episodes; no date" },
            intro: { type: "string", description: "Source-bounded Hungarian editorial lead" },
            items: {
              type: "array",
              minItems: itemCount,
              maxItems: itemCount,
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  teaser: { type: "string" },
                  quote: { type: "string", maxLength: 160 },
                },
                required: ["title", "teaser", "quote"],
                additionalProperties: false,
              },
            },
          },
          required: ["headline", "intro", "items"],
          additionalProperties: false,
        },
      },
    }],
    tool_choice: { type: "function", function: { name: "emit_editorial" } },
  };

  const res = await fetch(LOVABLE_AI, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (res.status === 429) throw new Error("rate_limited");
  if (res.status === 402) throw new Error("payment_required");
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`AI error ${res.status}: ${t.slice(0, 300)}`);
  }

  const data = await res.json();
  const call = data.choices?.[0]?.message?.tool_calls?.[0];
  if (!call?.function?.arguments) throw new Error("no tool call in AI response");
  return JSON.parse(call.function.arguments);
}

function weekRange(): { start: Date; end: Date; label: string } {
  const end = new Date();
  const start = new Date(end.getTime() - 7 * 86_400_000);
  const fmt = (d: Date) => `${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
  const months = ["jan", "feb", "márc", "ápr", "máj", "jún", "júl", "aug", "szept", "okt", "nov", "dec"];
  const label = `${months[start.getUTCMonth()]}. ${start.getUTCDate()}. – ${end.getUTCDate()}.`;
  return { start, end, label };
}

const HU_MAP: Record<string, string> = {
  á: "a", é: "e", í: "i", ó: "o", ö: "o", ő: "o",
  ú: "u", ü: "u", ű: "u",
  Á: "a", É: "e", Í: "i", Ó: "o", Ö: "o", Ő: "o",
  Ú: "u", Ü: "u", Ű: "u",
};

function slugifyHu(input: string): string {
  const ascii = String(input || "")
    .split("")
    .map((c) => HU_MAP[c] ?? c)
    .join("")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  return ascii
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "podiverzum-heti";
}

function isoWeek(dateStr: string): { year: number; week: number } {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((+target - +yearStart) / 86400000 + 1) / 7);
  return { year: target.getUTCFullYear(), week };
}

function hetiSlug(post: { week_start: string; title?: string | null }): string {
  const { year, week } = isoWeek(post.week_start);
  return `${year}-${String(week).padStart(2, "0")}-${slugifyHu(post.title || "podiverzum-heti")}`;
}

async function submitIndexNowForPublishedHeti(admin: any, post: any): Promise<Record<string, unknown>> {
  if (!post || post.status !== "published" || !post.week_start) {
    return { skipped: "not_published_heti_article" };
  }

  const url = `${SITE_URL}/heti/${hetiSlug(post)}`;
  const now = new Date();
  const requestBody = {
    host: INDEXNOW_HOST,
    key: INDEXNOW_KEY,
    urlList: [url],
  };

  const { data } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "indexnow_controls")
    .maybeSingle();
  const current = (data?.value || {}) as Record<string, any>;
  const lastSuccessfulPings = (current.last_successful_pings || current.last_pings || {}) as Record<string, string>;
  const lastAttempts = (current.last_attempts || {}) as Record<string, string>;
  const lastAt = lastSuccessfulPings[url] ? new Date(lastSuccessfulPings[url]).getTime() : 0;
  if (lastAt && now.getTime() - lastAt < INDEXNOW_WINDOW_SECONDS * 1000) {
    return {
      skipped: "duplicate_window",
      url,
      key_file_url: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
      request_body: requestBody,
      last_ping_at: lastSuccessfulPings[url],
      duplicate_window_seconds: INDEXNOW_WINDOW_SECONDS,
    };
  }

  let responseStatus: number | null = null;
  let responseText = "";
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });
    responseStatus = res.status;
    responseText = (await res.text()).slice(0, 500);
  } catch (e) {
    responseText = e instanceof Error ? e.message : String(e);
  }

  const ok = responseStatus != null && responseStatus >= 200 && responseStatus < 300;
  const nextAttempts = { ...lastAttempts, [url]: now.toISOString() };
  const nextSuccessfulPings = ok
    ? { ...lastSuccessfulPings, [url]: now.toISOString() }
    : lastSuccessfulPings;
  const nextValue = {
    ...current,
    enabled: true,
    host: INDEXNOW_HOST,
    key: INDEXNOW_KEY,
    key_file_url: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
    trigger: "weekly-editorial-post",
    url_policy: "published_heti_articles_only",
    duplicate_window_seconds: INDEXNOW_WINDOW_SECONDS,
    last_request_body: requestBody,
    last_response_status: responseStatus,
    last_response_text: responseText,
    last_response_at: now.toISOString(),
    last_attempts: nextAttempts,
    last_successful_pings: nextSuccessfulPings,
    last_pings: nextSuccessfulPings,
  };
  await admin.from("app_settings").upsert({
    key: "indexnow_controls",
    value: nextValue,
    updated_at: now.toISOString(),
  });

  return {
    ok,
    url,
    key_file_url: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
    request_body: requestBody,
    response_status: responseStatus,
    response_text: responseText,
    duplicate_window_source: "last_successful_pings",
    duplicate_window_seconds: INDEXNOW_WINDOW_SECONDS,
  };
}

// Idézet csak akkor marad, ha a teljes normalizált szövege megtalálható a forrásban (nincs töredék-egyezés).
const verifyQuote = verifyQuoteStrict;

function buildCaptions(intro: string, items: { title: string; podcast_name: string; url: string; quote: string }[]): { ig: string; fb: string } {
  const fbLines = [
    `📰 A hét a Podiverzumon`,
    "",
    intro,
    "",
    ...items.map((it) => `▸ ${it.title} — ${it.podcast_name}${it.quote ? `\n  ${it.quote}` : ""}\n  ${it.url}`),
    "",
    `Több: ${SITE_URL}`,
  ];
  const igLines = [
    `📰 A hét a Podiverzumon`,
    "",
    intro,
    "",
    ...items.map((it) => `▸ ${it.title} — ${it.podcast_name}`),
    "",
    `Linkek a bio-ban → ${SITE_URL}`,
    "",
    "#podcast #magyarpodcast #podiverzum",
  ];
  return { ig: igLines.join("\n"), fb: fbLines.join("\n") };
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "weekly-editorial-post"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method === "GET") return json({ ok: true, function: "weekly-editorial-post" });

  let body: any = {};
  try { body = await req.json(); } catch { /* */ }

  const dryRun = body?.dry_run === true;
  const force = body?.force === true;
  const days = Math.max(1, Math.min(30, Number(body?.days ?? 7)));
  const limit = Math.max(3, Math.min(7, Number(body?.limit ?? 5)));

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const { checkBackgroundJobsAllowed } = await import("../_shared/incident-guard.ts");
    const guard = await checkBackgroundJobsAllowed(admin, "weekly-editorial-post");
    if (guard.blocked) return json({ ok: false, blocked: true, reason: guard.reason }, 503);

    const controls = await fetchControls(admin);
    if (controls.enabled === false) {
      return json({ ok: false, error: "weekly_editorial disabled" }, 503);
    }
    // publish:false always forces a draft, even when auto-publish is on.
    const publishNow = body?.publish !== false && (body?.publish === true || controls.auto_publish === true);

    const { start, end, label } = weekRange();
    const weekStart = start.toISOString().slice(0, 10);
    const existing = !dryRun && !force && controls.allow_reuse_existing_week !== false
      ? await existingPostForWeek(admin, weekStart)
      : null;
    if (existing) {
      if (publishNow && existing.status !== "published") {
        const { data: published, error: pubErr } = await admin
          .from("editorial_posts")
          .update({
            status: "published",
            approved_at: existing.approved_at || new Date().toISOString(),
            published_at: existing.published_at || new Date().toISOString(),
          })
          .eq("id", existing.id)
          .select()
          .single();
        if (pubErr) throw new Error(`publish existing editorial: ${pubErr.message}`);
        const indexnow = await submitIndexNowForPublishedHeti(admin, published);
        return json({
          ok: true,
          reused_existing: true,
          published_existing: true,
          indexnow,
          post_id: published.id,
          status: published.status,
          week_start: published.week_start,
          week_end: published.week_end,
          title: published.title,
        });
      }
      return json({
        ok: true,
        reused_existing: true,
        post_id: existing.id,
        status: existing.status,
        week_start: existing.week_start,
        week_end: existing.week_end,
        title: existing.title,
      });
    }

    const picked = await pickEpisodes(admin, days, limit, controls, await recentlyFeaturedEpisodeIds(admin));
    if (picked.length < 3) {
      return json({ ok: false, error: `not enough strong episodes (got ${picked.length})` }, 200);
    }

    await attachVerifiedPeople(admin, picked);
    const evidence = evidenceFor(picked);

    const primaryModel = controls.model || MODEL;
    let modelUsed = primaryModel;
    let validationNote: string | null = null;
    let ai: AiEditorial | null = null;
    let lastReason: string | null = null;
    const attempts: string[] = [];
    const MAX_ATTEMPTS = 4;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !ai; attempt++) {
      const { system, user } = buildPrompt(picked, label, lastReason || undefined);
      let candidate: AiEditorial;
      try {
        candidate = await callAI(system, user, picked.length, modelUsed);
      } catch (e: any) {
        const msg = String(e?.message || "");
        const shouldFallback =
          msg === "rate_limited" || msg === "payment_required" ||
          msg === "no tool call in AI response" || msg.startsWith("AI error 5");
        if (shouldFallback && modelUsed !== FALLBACK_MODEL) {
          console.warn(`weekly-editorial model ${modelUsed} failed (${msg}), falling back to ${FALLBACK_MODEL}`);
          modelUsed = FALLBACK_MODEL;
          candidate = await callAI(system, user, picked.length, FALLBACK_MODEL);
        } else {
          throw e;
        }
      }
      const check = validateHetiDraft(candidate, evidence, BANNED_PHRASES);
      if (check.ok) {
        ai = candidate;
        validationNote = attempts.length ? `passed_on_attempt_${attempt}_after: ${attempts.join(" | ")}` : null;
      } else {
        // Removal-only repair: drop unsupported sentences, then the full check must pass.
        const repaired = repairHetiDraft(candidate, evidence);
        const recheck = repaired.removed ? validateHetiDraft(repaired.draft, evidence, BANNED_PHRASES) : check;
        if (recheck.ok) {
          ai = { ...candidate, intro: repaired.draft.intro, items: candidate.items.map((it, i) => ({ ...it, teaser: repaired.draft.items[i].teaser })) };
          validationNote = `passed_on_attempt_${attempt}_after_removing_${repaired.removed}_unsupported_sentences: ${check.reason}`;
          break;
        }
        lastReason = check.reason;
        attempts.push(check.reason);
        console.warn(`weekly-editorial validation failed (attempt ${attempt}): ${check.reason}`);
      }
    }

    // A draft that still fails the evidence checks is never saved or published.
    if (!ai) {
      return json({ ok: false, blocked: "validation_failed", published: false, attempts, model: modelUsed,
        picked: picked.map((p) => ({ episode_id: p.id, title: p.display_title || p.title })) }, 200);
    }
    const model = modelUsed;

    const items = picked.map((ep, i) => {
      const aiItem = ai.items[i] || { title: ep.display_title || ep.title, teaser: "", quote: "" };
      const verifiedQuote = verifyQuote(aiItem.quote || "", ep._source_text || "");
      return {
        episode_id: ep.id,
        title: ep.display_title || ep.title,
        podcast_name: ep.podcast.display_title || ep.podcast.title,
        podcast_slug: ep.podcast.slug,
        episode_slug: ep.slug,
        url: episodeUrl(ep),
        teaser: aiItem.teaser,
        quote: verifiedQuote,
        // An excerpt of the publisher's episode description, not a verified spoken quote.
        quote_label: verifiedQuote ? HETI_QUOTE_LABEL : null,
        cover_card_url: null as string | null,
        score: ep._score,
        source_quality: ep._text_quality,
        source_text_chars: ep._source_text.length,
      };
    });

    // Per-item provenance: which publisher text the copy was checked against (type + fingerprint).
    const sha256 = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))))
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    const itemSources = await Promise.all(picked.map(async (ep) => ({
      episode_id: ep.id, source_type: ep._source_type, source_sha256: await sha256(ep._source_text || ""),
      source_chars: (ep._source_text || "").length, quote_kind: "publisher_description_excerpt",
    })));

    const captions = buildCaptions(ai.intro, items);
    // Factual, evidence-checked web headline; the week range stays in week_start/week_end.
    const title = ai.headline.replace(/\s+/g, " ").trim();

    const payload = {
      week_start: weekStart,
      week_end: end.toISOString().slice(0, 10),
      status: publishNow ? "published" : "draft",
      title,
      intro: ai.intro,
      items,
      ig_caption: captions.ig,
      fb_caption: captions.fb,
      ai_model: model,
      generation_meta: {
        picked: picked.length,
        days,
        scores: picked.map((p) => p._score),
        source_quality: picked.map((p) => p._text_quality),
        policy: "weekly_editorial_v4_web_factual",
        week_label: label,
        verified_people: picked.map((p) => p._verified_people || []),
        item_sources: itemSources,
        validation_attempts: attempts.length + 1,
        auto_published: publishNow,
        primary_model: primaryModel,
        model_used: modelUsed,
        validation_note: validationNote,
      },
      trigger: body?.trigger || (dryRun ? "manual_preview" : "cron"),
      approved_at: publishNow ? new Date().toISOString() : null,
      published_at: publishNow ? new Date().toISOString() : null,
    };

    if (dryRun && !body?.persist) {
      return json({ ok: true, dry_run: true, ...payload });
    }

    const { data: saved, error: insErr } = await admin
      .from("editorial_posts")
      .insert(payload)
      .select()
      .single();
    if (insErr) throw new Error(`save draft: ${insErr.message}`);

    const indexnow = saved.status === "published"
      ? await submitIndexNowForPublishedHeti(admin, saved)
      : { skipped: "draft_not_published" };

    return json({ ok: true, post_id: saved.id, indexnow, ...payload });
  } catch (e: any) {
    console.error("weekly-editorial-post error:", e?.message);
    return json({ ok: false, error: e?.message || "unknown" }, 500);
  }
});
