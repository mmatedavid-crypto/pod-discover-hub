// Private discovery of NEW Hungarian shows (not YouTube pairing of known shows).
// Lanes, each bounded and independently measured in podcast_discovery_runs:
//   podcast_index  – Podcast Index recent Hungarian feeds + newly added feeds (incremental cursor)
//   source_page    – one approved studio/network portfolio page per run (direct fetch, deterministic link parsing, no AI)
//   youtube_search – a few launch-term searches per day, counted in the scout's own daily counter and cap
//   announcement   – owner-supplied launch announcements, verified against the real pages / videos
//   ingest         – hands RSS leads to the existing staging pipeline and reads back its decision
// Discovery never accepts a language, never invents a feed and never inserts a show: RSS leads go to
// pi_feed_staging (the existing gates decide); shows without a feed stay private leads.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { runLog } from "../_shared/runner-run-log.ts";
import { assertPublicHttpUrl, safePublicFetch } from "../_shared/safe-public-fetch.ts";
import {
  DEFAULT_LAUNCH_TERMS, DISCOVERY_SOURCES, exactTitleFeeds, extractPageLeads, htmlToLinkList, hungarianEvidence, isHungarianTag, isWithinDays,
  laneBackoffMs, launchMarker, normTitle, parseIsoDuration, pickSeriesPlaylist, rssDecision, rssKey, seriesDecision, videoRejectReason,
  announcementKnownIdentity, withDurableDiscoveryProgress, type PlaylistRef,
} from "../_shared/podcast-discovery.ts";

const LANES = ["podcast_index", "source_page", "youtube_search", "announcement", "ingest"] as const;
type Lane = typeof LANES[number];

const Body = z.object({
  lanes: z.array(z.enum(LANES)).max(5).optional(),
  dry: z.boolean().optional(),
  source_id: z.string().max(40).optional(),
  leads: z.array(z.object({
    title: z.string().min(2).max(120),
    publisher: z.string().max(120).optional(),
    source_urls: z.array(z.string().url().max(500)).min(1).max(4),
    youtube_video_id: z.string().regex(/^[A-Za-z0-9_-]{11}$/).optional(),
    launch_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })).max(5).optional(),
}).strict();

class LaneSkip extends Error {}
class LaneStop extends Error {}

type Counters = {
  scanned: number; truly_new: number; duplicates: number; language_rejects: number; eligible_imports: number; leads_saved: number;
  errors: number; youtube_searches: number; youtube_other_units: number; pages_fetched: number; detail: Record<string, any>;
};
const newCounters = (): Counters => ({ scanned: 0, truly_new: 0, duplicates: 0, language_rejects: 0, eligible_imports: 0, leads_saved: 0, errors: 0, youtube_searches: 0, youtube_other_units: 0, pages_fetched: 0, detail: { http: {} } });
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const iso = (sec: unknown) => { const n = Number(sec); return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : null; };
const errText = (e: unknown) => String((e as any)?.message || e).replace(/https?:\/\/\S+/g, "[url]").slice(0, 300);

async function sha1Hex(input: string) {
  const hash = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function pi(path: string, params: Record<string, string>, http: Record<string, any>) {
  const apiKey = Deno.env.get("PODCAST_INDEX_API_KEY"); const apiSecret = Deno.env.get("PODCAST_INDEX_API_SECRET");
  if (!apiKey || !apiSecret) throw new LaneStop("podcast_index_not_configured");
  const date = Math.floor(Date.now() / 1000).toString();
  let res: Response;
  try {
    res = await fetch(`https://api.podcastindex.org/api/1.0${path}?${new URLSearchParams(params)}`, {
      headers: { "User-Agent": "Podiverzum/1.0", "X-Auth-Date": date, "X-Auth-Key": apiKey, Authorization: await sha1Hex(apiKey + apiSecret + date) },
      signal: AbortSignal.timeout(25000),
    });
  } catch { http[path] = "network_error"; throw new Error(`podcast_index_network_error:${path}`); }
  http[path] = res.status;
  if (res.status === 401 || res.status === 403 || res.status === 429) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new LaneStop(`podcast_index_http_${res.status}`); }
  if (!res.ok) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new Error(`podcast_index_http_${res.status}:${path}`); }
  return await res.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  { const denied = await denyUntrustedCaller(req, "podcast-discovery"); if (denied) return denied; }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const guard = await checkBackgroundJobsAllowed(admin, "podcast-discovery");
  if (guard.blocked) return json({ ok: true, skipped: true, reason: guard.reason });

  let raw: unknown = {};
  if (req.method === "POST") { try { raw = await req.json(); } catch { return json({ error: "invalid_json" }, 400); } }
  else if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const parsed = Body.safeParse(raw ?? {});
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;
  const dry = body.dry === true;

  const { data: ctrlRow } = await admin.from("app_settings").select("value").eq("key", "podcast_discovery_controls").maybeSingle();
  const ctrl = (ctrlRow?.value || {}) as any;
  if (ctrl.enabled === false) return json({ ok: true, paused: true });
  const newDays = clamp(ctrl.new_launch_days, 14, 365, 90);
  const startedAt = Date.now();
  const deadline = startedAt + 110_000;
  const owner = `discovery:${crypto.randomUUID()}`;

  const { data: got, error: leaseErr } = await admin.rpc("acquire_podcast_discovery_run_v1", { p_owner: owner, p_seconds: 200 });
  if (leaseErr) return json({ error: "lease_failed" }, 500);
  if (!got) return json({ ok: true, skipped: true, reason: "another_discovery_run_active" });
  const log = runLog(admin, "podcast-discovery");
  await log.start({ dry, lanes: body.lanes || null });

  const match = async (cands: any[]): Promise<Map<string, any>> => {
    const out = new Map<string, any>();
    for (let i = 0; i < cands.length; i += 150) {
      const { data, error } = await admin.rpc("podcast_discovery_match_known_v1", { p_candidates: cands.slice(i, i + 150) });
      if (error) throw new Error(`match_failed:${error.message}`);
      for (const r of (data || []) as any[]) out.set(String(r.k), r);
    }
    return out;
  };
  const saveLeads = async (leads: any[], c: Counters) => {
    if (!leads.length) return;
    if (dry) { c.detail.dry_leads = (c.detail.dry_leads || []).concat(leads.slice(0, 20).map((l) => ({ key: l.lead_key, title: l.title, decision: l.decision, reason: l.decision_reason }))); return; }
    for (let i = 0; i < leads.length; i += 150) {
      const { data, error } = await admin.rpc("podcast_discovery_upsert_leads_v1", { p_leads: leads.slice(i, i + 150) });
      if (error) throw new Error(`save_failed:${error.message}`);
      c.leads_saved += Number((data as any)?.inserted || 0);
      c.truly_new += Number((data as any)?.new_launch_inserted || 0);
    }
  };

  // ---------- shared YouTube access: the scout's lease, the scout's counter, the scout's caps ----------
  let scoutLeaseHeld = false;
  const takeScoutLease = async () => {
    if (scoutLeaseHeld) return;
    for (let i = 0; i < 4; i++) {
      const { data, error } = await admin.rpc("acquire_youtube_scout_run_v1", { p_owner: owner, p_seconds: 200 });
      if (error) throw new Error("scout_lease_failed");
      if (data) { scoutLeaseHeld = true; return; }
      await new Promise((r) => setTimeout(r, 6000));
    }
    throw new LaneSkip("scout_run_active");
  };
  const dropScoutLease = async () => {
    if (!scoutLeaseHeld) return;
    scoutLeaseHeld = false;
    try { await admin.rpc("release_youtube_scout_run_v1", { p_owner: owner }); } catch { /* expires on its own */ }
  };
  const yt = async (path: string, params: Record<string, string>, c: Counters): Promise<any> => {
    if (Date.now() > deadline - 5000) throw new LaneSkip("time_budget");
    const { data: liveCtrl, error: liveCtrlErr } = await admin.from("app_settings").select("value").eq("key", "podcast_discovery_controls").maybeSingle();
    if (liveCtrlErr) throw new LaneSkip("control_read_failed");
    if ((liveCtrl?.value as any)?.enabled === false || (path === "search" && (liveCtrl?.value as any)?.youtube_search?.enabled !== true)) throw new LaneSkip("discovery_paused");
    const key = Deno.env.get("YOUTUBE_API_KEY");
    if (!key) throw new LaneStop("youtube_not_configured");
    const isSearch = path === "search";
    const { data: resv, error } = await admin.rpc("reserve_youtube_discovery_units_v1", { p_owner: owner, p_searches: isSearch ? 1 : 0, p_other: isSearch ? 0 : 1 });
    if (error) throw new Error("youtube_reservation_failed");
    if (!(resv as any)?.ok) throw new LaneSkip(`youtube_budget:${(resv as any)?.reason || "refused"}`);
    if (isSearch) c.youtube_searches++; else c.youtube_other_units++;
    c.detail.youtube_usage = { quota_day: (resv as any).quota_day, searches_today: (resv as any).searches_today, search_cap: (resv as any).search_cap, other_units_today: (resv as any).other_units_today };
    let r: Response;
    try { r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`, { signal: AbortSignal.timeout(12000) }); }
    catch { c.detail.http[`youtube_${path}`] = "network_error"; throw new Error(`youtube_network_error:${path}`); }
    c.detail.http[`youtube_${path}`] = r.status;
    if (r.status === 403 || r.status === 429) {
      const t = await r.text().catch(() => "");
      const reason = ((t.match(/"reason":\s*"([A-Za-z0-9_.-]+)"/) || [])[1] || (r.status === 429 ? "rateLimit" : "forbidden")).slice(0, 60);
      if (isSearch && /quota|ratelimit|dailylimit/i.test(reason)) { try { await admin.rpc("note_youtube_discovery_search_block_v1", { p_owner: owner, p_reason: reason }); } catch { /* best effort */ } }
      throw new LaneStop(`youtube_http_${r.status}_${reason}`);
    }
    if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Error(`youtube_http_${r.status}:${path}`); }
    return await r.json();
  };
  const channelPlaylists = async (channelId: string, c: Counters): Promise<PlaylistRef[]> => {
    const j = await yt("playlists", { part: "snippet,contentDetails", channelId, maxResults: "50" }, c);
    return (j.items || []).map((p: any) => ({ id: String(p.id), title: String(p.snippet?.title || ""), itemCount: Number(p.contentDetails?.itemCount || 0), publishedAt: p.snippet?.publishedAt || null }));
  };
  type Vid = { id: string; title: string; description: string; channelId: string; channelTitle: string; publishedAt: string | null; durationSec: number | null; live: string | null; audioLang: string | null };
  const videoDetails = async (ids: string[], c: Counters): Promise<Vid[]> => {
    if (!ids.length) return [];
    const j = await yt("videos", { part: "snippet,contentDetails", id: ids.slice(0, 50).join(","), maxResults: "50" }, c);
    return (j.items || []).filter((v: any) => ids.includes(v?.id)).map((v: any) => ({
      id: String(v.id), title: String(v.snippet?.title || ""), description: String(v.snippet?.description || ""), channelId: String(v.snippet?.channelId || ""),
      channelTitle: String(v.snippet?.channelTitle || ""), publishedAt: v.snippet?.publishedAt || null, durationSec: parseIsoDuration(v.contentDetails?.duration),
      live: v.snippet?.liveBroadcastContent || null, audioLang: v.snippet?.defaultAudioLanguage || v.snippet?.defaultLanguage || null,
    }));
  };
  const seriesEvidence = new Map<string, { complete: boolean; videos: Vid[] }>();
  /** Read the actual playlist items, then verify their public episode metadata. Item count alone is not series proof. */
  const verifiedSeries = async (pl: PlaylistRef, channelId: string, c: Counters) => {
    if (seriesEvidence.has(pl.id)) return seriesEvidence.get(pl.id)!;
    const j = await yt("playlistItems", { part: "contentDetails", playlistId: pl.id, maxResults: "50" }, c);
    const ids = [...new Set<string>((j.items || []).map((it: any) => String(it.contentDetails?.videoId || "")).filter((id: string) => /^[A-Za-z0-9_-]{11}$/.test(id)))];
    const videos = (await videoDetails(ids, c)).filter((v) => v.channelId === channelId &&
      !videoRejectReason(v, clamp(ctrl.youtube_search?.min_duration_seconds, 180, 3600, 480)) &&
      !!v.publishedAt && Date.parse(v.publishedAt) <= Date.now() &&
      hungarianEvidence(`${v.title} ${v.description.slice(0, 800)}`, v.audioLang).verdict === "hungarian" &&
      (!v.audioLang || isHungarianTag(v.audioLang)) &&
      pickSeriesPlaylist(v.title, [pl])?.id === pl.id);
    const ev = { complete: !j.nextPageToken, videos };
    seriesEvidence.set(pl.id, ev);
    return ev;
  };
  /** A video that provably belongs to a recurring series (playlist) → a series lead, or null. */
  const seriesLeadFor = async (v: Vid, playlists: PlaylistRef[], lane: Lane, sources: any[], c: Counters): Promise<any | null> => {
    const pl = pickSeriesPlaylist(v.title, playlists);
    if (!pl) return null;
    const ev = await verifiedSeries(pl, v.channelId, c);
    if (!ev.videos.some((it) => it.id === v.id)) return null;
    const ids = ev.videos.map((it) => it.id);
    const m = (await match([{ k: "s", title: pl.title, youtube_channel_id: v.channelId, youtube_video_ids: ids }])).get("s");
    if (m?.podcast_id) { c.duplicates++; return { known: true, podcast_id: m.podcast_id, how: m.how, playlist: pl }; }
    const dates = ev.videos.map((it) => it.publishedAt!).sort();
    const first = ev.complete ? dates[0] : null;
    const latest = dates[dates.length - 1];
    // A newly made playlist can contain old episodes. Only actual episode dates establish a recent launch.
    const isNew = isWithinDays(first, newDays) && isWithinDays(pl.publishedAt, newDays);
    const d = seriesDecision({ itemCount: ev.videos.length, isNewLaunch: isNew, channelKnownShows: (m?.channel_podcast_ids || []).length });
    return {
      lead_key: `ytpl:${pl.id}`, lane, title: pl.title, publisher: v.channelTitle, youtube_channel_id: v.channelId, youtube_playlist_id: pl.id, youtube_video_ids: ids,
      website_url: `https://www.youtube.com/playlist?list=${pl.id}`,
      source_urls: [...sources, ...ids.map((id) => ({ url: `https://www.youtube.com/watch?v=${id}`, kind: "youtube_full_episode" })), { url: `https://www.youtube.com/playlist?list=${pl.id}`, kind: "youtube_series_playlist" }],
      language_evidence: { ...hungarianEvidence(`${v.title} ${v.description.slice(0, 800)}`, v.audioLang), playlist_items: pl.itemCount, verified_full_episodes: ev.videos.length,
        playlist_complete: ev.complete, episode_metadata: ev.videos.map((it) => ({ id: it.id, published_at: it.publishedAt, duration_seconds: it.durationSec })) },
      launch_at: first, first_episode_at: first, latest_episode_at: latest, episode_count: ev.videos.length, is_new_launch: isNew && d.decision === "new",
      decision: d.decision, decision_reason: d.reason,
    };
  };

  // ---------- lane: Podcast Index ----------
  const lanePodcastIndex = async (c: Counters, state: any) => {
    const pc = ctrl.podcast_index || {};
    const nowS = Math.floor(Date.now() / 1000);
    const lookback = clamp(pc.lookback_hours, 24, 720, 168) * 3600;
    const overlap = clamp(pc.overlap_hours, 1, 48, 12) * 3600;
    const since = state.since_ts ? Math.max(nowS - 30 * 86400, Number(state.since_ts) - overlap) : nowS - lookback;
    const recent = await pi("/recent/feeds", { max: "1000", since: String(since), lang: "hu" }, c.detail.http);
    const recentFeeds: any[] = Array.isArray(recent?.feeds) ? recent.feeds : [];
    let newFeeds: any[] = [];
    try { const nf = await pi("/recent/newfeeds", { max: "1000" }, c.detail.http); newFeeds = Array.isArray(nf?.feeds) ? nf.feeds : []; }
    catch (e) { if (e instanceof LaneStop) throw e; c.errors++; c.detail.newfeeds_error = errText(e); }
    c.scanned = recentFeeds.length + newFeeds.length;
    c.detail.since = new Date(since * 1000).toISOString();
    c.detail.recent_hu_feeds = recentFeeds.length; c.detail.recent_truncated = recentFeeds.length >= 1000;
    c.detail.newfeeds_total = newFeeds.length;

    const cands = new Map<string, any>();
    for (const f of recentFeeds) if (f?.url) cands.set(f.url, { ...f, _src: "recent_feeds" });
    let newHu = 0;
    for (const f of newFeeds) {
      if (!f?.url || f.dead === 1 || cands.has(f.url)) continue;
      const lang = String(f.language || "").trim();
      if (isHungarianTag(lang) || (!lang && hungarianEvidence(`${f.title || ""} ${f.description || ""}`).verdict === "hungarian")) { newHu++; cands.set(f.url, { ...f, _src: "newfeeds" }); }
    }
    c.detail.newfeeds_hungarian = newHu;
    const list = [...cands.values()];
    const m = await match(list.map((f) => ({ k: f.url, rss_url: f.url, title: null })));
    const leads: any[] = [];
    let known = 0, prev = 0, blocked = 0, olderUnknown = 0, sameName = 0;
    // The import pipeline also treats an identical show name as the same show, so unknown feeds are checked by name too.
    const unknown = list.filter((f) => { const r = m.get(f.url) || {}; return !r.blocked && !r.podcast_id && !r.staging_id && String(f.title || "").trim().length >= 4; });
    const byName = await match(unknown.map((f) => ({ k: f.url, title: f.title })));
    for (const f of list) {
      const r = m.get(f.url) || {};
      if (r.blocked) { blocked++; c.language_rejects++; continue; }
      if (r.podcast_id) { known++; c.duplicates++; continue; }
      if (r.staging_id) { prev++; c.duplicates++; continue; }
      if (byName.get(f.url)?.podcast_id) { sameName++; c.duplicates++; continue; }
      const ev = hungarianEvidence(`${f.title || ""} ${String(f.description || "").replace(/<[^>]+>/g, " ").slice(0, 1500)}`, f.language);
      const d = rssDecision(f.language, ev);
      const first = iso(f.oldestItemPublishTime); const latest = iso(f.newestItemPublishTime);
      const isNew = isWithinDays(first, newDays);
      if (d.decision === "rejected_language") c.language_rejects++;
      if (d.decision === "ready_for_existing_ingest") { c.eligible_imports++; if (!isNew && first) olderUnknown++; }
      leads.push({
        lead_key: rssKey(f.url), lane: "podcast_index", title: String(f.title || "").trim() || f.url, rss_url: f.url, pi_id: f.id ?? null,
        apple_id: f.itunesId ?? null, website_url: f.link || null,
        source_urls: [{ url: `https://podcastindex.org/podcast/${f.id}`, kind: `podcast_index_${f._src}` }, { url: f.url, kind: "rss_feed" }],
        language_evidence: ev, launch_at: first, first_episode_at: first, latest_episode_at: latest, episode_count: null,
        is_new_launch: isNew, decision: d.decision, decision_reason: d.reason,
      });
    }
    c.detail.known_in_catalogue = known; c.detail.same_name_as_catalogue_show = sameName; c.detail.previously_decided_by_import = prev; c.detail.blocklisted = blocked;
    c.detail.unknown_feeds = leads.length; c.detail.unknown_but_older_show = olderUnknown;
    await saveLeads(leads, c);
    return recentFeeds.length >= 1000 ? {} : { since_ts: nowS };
  };

  // ---------- lane: approved source page ----------
  const spotifyToken = async (): Promise<string | null> => {
    const id = Deno.env.get("SPOTIFY_CLIENT_ID"); const secret = Deno.env.get("SPOTIFY_CLIENT_SECRET");
    if (!id || !secret) return null;
    const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + btoa(`${id}:${secret}`) }, body: "grant_type=client_credentials", signal: AbortSignal.timeout(10000) });
    if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } return null; }
    return (await r.json()).access_token as string;
  };
  /** Finds the real feed of a named show (Spotify name / Apple feed / exact Podcast Index title). Never guesses. */
  const resolveLeads = async (c: Counters, max: number) => {
    const nowIso = new Date().toISOString();
    const { data: rows } = await admin.from("podcast_discovery_leads").select("*").eq("decision", "needs_review").eq("decision_reason", "rss_not_resolved").lt("attempts", 3)
      .or(`next_attempt_at.is.null,next_attempt_at.lte.${nowIso}`).order("created_at", { ascending: true }).limit(max);
    let token: string | null | undefined;
    const res = { tried: 0, known: 0, resolved_to_feed: 0, ambiguous: 0, not_found: 0 };
    for (const l of (rows || []) as any[]) {
      if (Date.now() > deadline - 15000) break;
      res.tried++;
      const upd = async (patch: Record<string, unknown>) => { if (!dry) await admin.from("podcast_discovery_leads").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", l.id); };
      try {
        let title: string = l.title; let publisher: string | null = l.publisher; let feedUrl: string | null = null; let piFeed: any = null; let named = !!l.title_norm && !/^(spotify|apple) show /i.test(l.title);
        if (l.spotify_id && !named) {
          if (token === undefined) token = await spotifyToken();
          if (token) {
            const r = await fetch(`https://api.spotify.com/v1/shows/${l.spotify_id}?market=HU`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
            c.detail.http.spotify_show = r.status;
            if (r.ok) { const s = await r.json(); title = String(s.name || "").trim(); publisher = s.publisher || publisher; named = title.length >= 2; }
            else { try { await r.body?.cancel(); } catch { /* ignore */ } }
          }
        }
        if (l.apple_id) {
          const r = await fetch(`https://itunes.apple.com/lookup?id=${Number(l.apple_id)}&entity=podcast`, { signal: AbortSignal.timeout(10000) });
          c.detail.http.itunes_lookup = r.status;
          if (r.ok) { const a = (await r.json())?.results?.[0]; if (a?.feedUrl) feedUrl = String(a.feedUrl); if (a?.collectionName && !named) { title = String(a.collectionName); publisher = a.artistName || publisher; named = true; } }
          else { try { await r.body?.cancel(); } catch { /* ignore */ } }
        }
        if (!named) { await upd({ attempts: l.attempts + 1, next_attempt_at: new Date(Date.now() + (l.attempts + 1) * 7 * 86400000).toISOString(), last_error: "name_not_available" }); res.not_found++; continue; }
        const byTitle = (await match([{ k: "t", title }])).get("t");
        if (byTitle?.podcast_id) { await upd({ title, publisher, decision: "known", decision_reason: `known_by_${byTitle.how}`, known_podcast_id: byTitle.podcast_id, decided_at: new Date().toISOString() }); res.known++; c.duplicates++; continue; }
        if (!feedUrl) {
          const s = await pi("/search/bytitle", { q: title, max: "15" }, c.detail.http);
          const hits = exactTitleFeeds(title, Array.isArray(s?.feeds) ? s.feeds : []);
          if (hits.length > 1) { await upd({ title, publisher, attempts: 3, decision_reason: "ambiguous_podcast_index_match", last_error: `${hits.length}_exact_title_feeds` }); res.ambiguous++; continue; }
          if (hits.length === 1) { piFeed = hits[0]; feedUrl = String(hits[0].url); }
        }
        if (!feedUrl) {
          const attempts = l.attempts + 1;
          await upd({ title, publisher, attempts, next_attempt_at: new Date(Date.now() + attempts * 7 * 86400000).toISOString(), ...(attempts >= 3 ? { decision_reason: "rss_not_found_after_3_attempts" } : {}) });
          res.not_found++; continue;
        }
        try { await assertPublicHttpUrl(feedUrl); } catch { await upd({ attempts: 3, decision_reason: "feed_url_not_public", last_error: "blocked_url" }); res.not_found++; continue; }
        const fm = (await match([{ k: "f", rss_url: feedUrl }])).get("f") || {};
        if (fm.podcast_id) { await upd({ title, publisher, rss_url: feedUrl, decision: "known", decision_reason: `known_by_${fm.how}`, known_podcast_id: fm.podcast_id, decided_at: new Date().toISOString() }); res.known++; c.duplicates++; continue; }
        if (fm.blocked) { await upd({ title, publisher, rss_url: feedUrl, decision: "rejected_language", decision_reason: "feed_on_foreign_blocklist", decided_at: new Date().toISOString() }); c.language_rejects++; continue; }
        if (fm.staging_id) { await upd({ title, publisher, rss_url: feedUrl, decision: "duplicate_lead", decision_reason: `previously_decided_by_import:${fm.staging_decision || "pending"}`, decided_at: new Date().toISOString() }); c.duplicates++; continue; }
        const ev = hungarianEvidence(`${title} ${String(piFeed?.description || "").slice(0, 1500)}`, piFeed?.language);
        const d = rssDecision(piFeed?.language, ev);
        const first = iso(piFeed?.oldestItemPubdate); const latest = iso(piFeed?.newestItemPubdate);
        const key = rssKey(feedUrl);
        await saveLeads([{
          lead_key: key, lane: l.lane, title, publisher, rss_url: feedUrl, pi_id: piFeed?.id ?? null, apple_id: l.apple_id, spotify_id: l.spotify_id, website_url: l.website_url,
          source_urls: [...(l.source_urls || []), ...(piFeed?.id ? [{ url: `https://podcastindex.org/podcast/${piFeed.id}`, kind: "podcast_index_exact_title" }] : []), { url: feedUrl, kind: "rss_feed" }],
          language_evidence: ev, launch_at: first, first_episode_at: first, latest_episode_at: latest, episode_count: piFeed?.episodeCount ?? null,
          is_new_launch: isWithinDays(first, newDays), decision: d.decision, decision_reason: d.reason,
        }], c);
        if (d.decision === "ready_for_existing_ingest") c.eligible_imports++;
        if (d.decision === "rejected_language") c.language_rejects++;
        await upd({ title, publisher, rss_url: feedUrl, decision: "duplicate_lead", decision_reason: `resolved_to:${key}`.slice(0, 300), decided_at: new Date().toISOString() });
        res.resolved_to_feed++;
      } catch (e) {
        if (e instanceof LaneStop) throw e;
        c.errors++;
        await upd({ attempts: l.attempts + 1, next_attempt_at: new Date(Date.now() + 6 * 3600000 * 2 ** l.attempts).toISOString(), last_error: errText(e) });
      }
    }
    c.detail.resolve = res;
  };
  const laneSourcePage = async (c: Counters, state: any) => {
    const sc = ctrl.source_pages || {};
    const idx = clamp(state.idx, 0, 1_000_000, 0);
    const src = body.source_id ? DISCOVERY_SOURCES.find((s) => s.id === body.source_id) : DISCOVERY_SOURCES[idx % DISCOVERY_SOURCES.length];
    if (!src) throw new Error("unapproved_source");
    // The approved pages are server-rendered: they are read directly (no paid scraper, no AI), only from the fixed list above.
    let r: Response;
    try {
      r = await safePublicFetch(src.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PodiverzumBot/1.0; +https://podiverzum.hu)", Accept: "text/html" }, signal: AbortSignal.timeout(25000) }, 3);
    } catch (e) { c.detail.http.page = "network_error"; throw new Error(`source_page_fetch_failed:${errText(e)}`); }
    c.detail.http.page = r.status; c.detail.source = src.id;
    if (r.status === 403 || r.status === 429) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new LaneStop(`source_page_http_${r.status}`); }
    if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Error(`source_page_http_${r.status}`); }
    const html = (await r.text()).slice(0, 1_500_000);
    c.pages_fetched = 1;
    const page = htmlToLinkList(html, src.url);
    const md = page.markdown;
    const ex = extractPageLeads(md, page.links, src);
    c.scanned = ex.shows.length + ex.spotifyIds.length + ex.appleIds.length;
    c.detail.page_bytes = html.length; c.detail.links_on_page = page.links.length; c.detail.shows_listed = ex.shows.length; c.detail.spotify_shows = ex.spotifyIds.length; c.detail.apple_shows = ex.appleIds.length;
    const host = new URL(src.url).hostname.replace(/^www\./, "");
    const cands = [
      ...ex.shows.map((s) => ({ k: `web:${host}:${s.slug}`, title: s.title, _lead: { title: s.title, website_url: s.url } })),
      ...ex.spotifyIds.map((id) => ({ k: `spotify:${id}`, spotify_id: id, _lead: { title: `Spotify show ${id}`, spotify_id: id, website_url: `https://open.spotify.com/show/${id}` } })),
      ...ex.appleIds.map((id) => ({ k: `apple:${id}`, apple_id: id, _lead: { title: `Apple show ${id}`, apple_id: Number(id), website_url: `https://podcasts.apple.com/hu/podcast/id${id}` } })),
    ];
    const m = await match(cands.map(({ _lead: _l, ...rest }) => rest));
    const leads: any[] = [];
    for (const cand of cands) {
      const r2 = m.get(cand.k) || {};
      if (r2.podcast_id) { c.duplicates++; continue; }
      leads.push({
        lead_key: cand.k, lane: "source_page", publisher: src.publisher, ...cand._lead,
        source_urls: [{ url: src.url, kind: "approved_portfolio_page" }, ...(cand._lead.website_url ? [{ url: cand._lead.website_url, kind: "show_page" }] : [])],
        language_evidence: { source: "approved_hungarian_studio_page", verdict: "uncertain" }, is_new_launch: false,
        decision: "needs_review", decision_reason: "rss_not_resolved",
      });
    }
    c.detail.not_in_catalogue_by_name = leads.length;
    await saveLeads(leads, c);
    await resolveLeads(c, clamp(sc.max_resolve_per_run, 0, 20, 8));
    return body.source_id ? {} : { idx: (idx + 1) % 1_000_000, last_source: src.id };
  };

  // ---------- lane: YouTube launch search ----------
  const laneYoutube = async (c: Counters, state: any) => {
    if (dry) throw new LaneSkip("dry_run_uses_no_quota");
    const yc = ctrl.youtube_search || {};
    const terms: string[] = (Array.isArray(yc.terms) && yc.terms.length ? yc.terms : DEFAULT_LAUNCH_TERMS).filter((t: unknown) => typeof t === "string" && t.length >= 3 && t.length <= 80).slice(0, 20);
    if (!terms.length) throw new LaneSkip("no_terms");
    const perRun = clamp(yc.max_searches_per_run, 1, 2, 1);
    const minSec = clamp(yc.min_duration_seconds, 180, 3600, 480);
    const maxChannels = clamp(yc.max_channels_per_run, 1, 8, 5);
    const after = new Date(Date.now() - clamp(yc.published_within_days, 1, 30, 7) * 86400000).toISOString();
    let idx = clamp(state.term_idx, 0, 1_000_000, 0);
    await takeScoutLease();
    const leads: any[] = [];
    const usedTerms: string[] = [];
    let patch: Record<string, unknown> = {};
    return await withDurableDiscoveryProgress(async () => {
    try {
      for (let i = 0; i < perRun; i++) {
        const term = terms[idx % terms.length];
        const s = await yt("search", { part: "snippet", type: "video", q: term, maxResults: "25", publishedAfter: after, relevanceLanguage: "hu", regionCode: "HU", safeSearch: "none" }, c);
        idx++; usedTerms.push(term); patch = { term_idx: idx % 1_000_000 };
        const ids: string[] = [...new Set<string>((s.items || []).map((it: any) => String(it?.id?.videoId || "")).filter((x: string) => /^[A-Za-z0-9_-]{11}$/.test(x)))];
        c.scanned += ids.length;
        const vids = await videoDetails(ids, c);
        const ok: Vid[] = [];
        for (const v of vids) {
          const rej = videoRejectReason(v, minSec);
          if (!v.publishedAt || Date.parse(v.publishedAt) > Date.now()) { c.detail.rejected_future_or_missing_date = (c.detail.rejected_future_or_missing_date || 0) + 1; continue; }
          if (rej) { c.detail[`rejected_${rej}`] = (c.detail[`rejected_${rej}`] || 0) + 1; continue; }
          const ev = hungarianEvidence(`${v.title} ${v.description.slice(0, 800)}`, v.audioLang);
          if (ev.verdict !== "hungarian" || (v.audioLang && !isHungarianTag(v.audioLang))) { c.language_rejects++; continue; }
          ok.push(v);
        }
        const m = await match(ok.map((v) => ({ k: v.id, youtube_video_ids: [v.id], youtube_channel_id: v.channelId })));
        const byChannel = new Map<string, Vid[]>();
        for (const v of ok) {
          if (m.get(v.id)?.podcast_id) { c.duplicates++; continue; }
          byChannel.set(v.channelId, [...(byChannel.get(v.channelId) || []), v]);
        }
        let channels = 0;
        for (const [channelId, list] of byChannel) {
          if (channels >= maxChannels || Date.now() > deadline - 20000) { c.detail.channels_deferred = (c.detail.channels_deferred || 0) + 1; continue; }
          channels++;
          const playlists = await channelPlaylists(channelId, c);
          for (const v of list.slice(0, 2)) {
            const lead = await seriesLeadFor(v, playlists, "youtube_search", [], c);
            if (lead?.known) continue;
            if (lead) { leads.push(lead); continue; }
            if (launchMarker(`${v.title} ${v.description.slice(0, 300)}`)) {
              leads.push({
                lead_key: `ytvideo:${v.id}`, lane: "youtube_search", title: v.title.slice(0, 200), publisher: v.channelTitle, youtube_channel_id: v.channelId, youtube_video_ids: [v.id],
                source_urls: [{ url: `https://www.youtube.com/watch?v=${v.id}`, kind: "youtube_full_episode" }],
                language_evidence: { ...hungarianEvidence(`${v.title} ${v.description.slice(0, 800)}`, v.audioLang), video_seconds: v.durationSec },
                first_episode_at: v.publishedAt, latest_episode_at: v.publishedAt, is_new_launch: false, decision: "needs_review", decision_reason: "launch_wording_no_series_proof",
              });
            } else c.detail.no_series_evidence = (c.detail.no_series_evidence || 0) + 1;
          }
        }
      }
    } finally {
      await dropScoutLease();
      c.detail.terms = usedTerms;
    }
    return patch;
    }, async () => {
      await saveLeads(leads, c);
      if (!dry && usedTerms.length) {
        const { error } = await admin.rpc("podcast_discovery_patch_state_v1", { p_lane: "youtube_search", p_patch: patch });
        if (error) throw new Error("search_cursor_save_failed");
      }
    });
  };

  // ---------- lane: owner-supplied launch announcements ----------
  const laneAnnouncement = async (c: Counters) => {
    const items = body.leads || [];
    if (!items.length) throw new LaneSkip("no_leads_given");
    const leads: any[] = [];
    const results: any[] = [];
    await withDurableDiscoveryProgress(async () => {
    try {
      for (const it of items) {
        c.scanned++;
        const want = ` ${normTitle(it.title)} `;
        const sources: any[] = [];
        for (const u of it.source_urls) {
          const s: any = { url: u, kind: "launch_announcement" };
          try {
            const r = await safePublicFetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PodiverzumBot/1.0; +https://podiverzum.hu)", Accept: "text/html" }, signal: AbortSignal.timeout(12000) });
            s.http = r.status;
            if (r.ok) { const t = (await r.text()).slice(0, 800_000); s.title_found = ` ${normTitle(t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " "))} `.includes(want); }
            else { try { await r.body?.cancel(); } catch { /* ignore */ } }
          } catch (e) { s.http = null; s.error = errText(e); }
          sources.push(s);
        }
        const verified = sources.some((s) => s.http === 200 && s.title_found === true);
        let v: Vid | null = null; let series: any = null;
        if (it.youtube_video_id && !dry) {
          await takeScoutLease();
          v = (await videoDetails([it.youtube_video_id], c))[0] || null;
          if (v && !videoRejectReason(v, 480)) series = await seriesLeadFor(v, await channelPlaylists(v.channelId, c), "announcement", sources, c);
        }
        const m = (await match([{ k: "a", title: it.title, check_umbrella: true, youtube_channel_id: v?.channelId || null, youtube_video_ids: v ? [v.id] : [] }])).get("a") || {};
        const launch = it.launch_date ? `${it.launch_date}T00:00:00Z` : v?.publishedAt || null;
        const host = new URL(it.source_urls[0]).hostname.replace(/^www\./, "");
        let lead: any;
        if (series && !series.known) {
          lead = { ...series, publisher: it.publisher || series.publisher, launch_at: launch || series.launch_at };
          const known = announcementKnownIdentity(m);
          if (known) { lead = { ...lead, decision: "known", decision_reason: known.reason, known_podcast_id: known.id, is_new_launch: false }; c.duplicates++; }
          if (!verified && lead.decision === "new") { lead.decision = "needs_review"; lead.decision_reason = "announcement_not_verified"; lead.is_new_launch = false; }
        } else {
          const base = {
            lead_key: `web:${host}:${normTitle(it.title).replace(/ /g, "-")}`.slice(0, 300), lane: "announcement", title: it.title, publisher: it.publisher || null,
            website_url: it.source_urls[0], source_urls: sources, youtube_channel_id: v?.channelId || null, youtube_video_ids: v ? [v.id] : [],
            language_evidence: { source: "owner_supplied_hungarian_announcement", verdict: "uncertain" }, launch_at: launch, is_new_launch: false,
          };
          const knownId = series?.known ? series.podcast_id : m.podcast_id;
          if (knownId) lead = { ...base, decision: "known", decision_reason: `known_by_${series?.known ? series.how : m.how}`, known_podcast_id: knownId };
          else if (m.umbrella_podcast_id) lead = { ...base, decision: "known", decision_reason: `series_inside_known_feed:${m.umbrella_episodes}_episodes`, known_podcast_id: m.umbrella_podcast_id };
          else lead = { ...base, decision: "needs_review", decision_reason: verified ? "rss_not_resolved" : "announcement_not_verified" };
          if (lead.decision === "known") c.duplicates++;
        }
        leads.push(lead);
        results.push({ title: it.title, decision: lead.decision, reason: lead.decision_reason, lead_key: lead.lead_key, sources: sources.map((s) => ({ http: s.http, title_found: s.title_found ?? null })), video_found: v ? true : it.youtube_video_id ? false : null });
      }
    } finally { await dropScoutLease(); }
    }, async () => {
      c.detail.results = results;
      await saveLeads(leads, c);
    });
    await resolveLeads(c, 5);
    return {};
  };

  // ---------- lane: hand RSS leads to the existing import pipeline, read back its decisions ----------
  const laneIngest = async (c: Counters) => {
    const maxStage = clamp((ctrl.podcast_index || {}).max_stage_per_run, 0, 30, 15);
    const nowIso = new Date().toISOString();
    const { data: ready } = await admin.from("podcast_discovery_leads").select("*").eq("decision", "ready_for_existing_ingest").not("rss_url", "is", null)
      .or(`next_attempt_at.is.null,next_attempt_at.lte.${nowIso}`).order("is_new_launch", { ascending: false }).order("first_episode_at", { ascending: false, nullsFirst: false }).limit(maxStage);
    const rows: any[] = []; const staged: any[] = [];
    for (const l of (ready || []) as any[]) {
      if (Date.now() > deadline - 12000) break;
      c.scanned++;
      const upd = async (patch: Record<string, unknown>) => { if (!dry) await admin.from("podcast_discovery_leads").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", l.id); };
      try {
        try { await assertPublicHttpUrl(l.rss_url); } catch { await upd({ decision: "rejected_not_show", decision_reason: "feed_url_not_public", decided_at: nowIso }); continue; }
        const d = await pi(l.pi_id ? "/podcasts/byfeedid" : "/podcasts/byfeedurl", l.pi_id ? { id: String(l.pi_id) } : { url: l.rss_url }, c.detail.http);
        const f = d?.feed && !Array.isArray(d.feed) ? d.feed : null;
        if (!f?.url) throw new Error("podcast_index_feed_not_found");
        if (f.dead === 1) { await upd({ decision: "rejected_not_show", decision_reason: "feed_dead_in_podcast_index", decided_at: nowIso }); continue; }
        const ev = hungarianEvidence(`${f.title || l.title} ${String(f.description || "").replace(/<[^>]+>/g, " ").slice(0, 1500)}`, f.language);
        const rd = rssDecision(f.language, ev);
        if (rd.decision === "rejected_language") { c.language_rejects++; await upd({ decision: "rejected_language", decision_reason: rd.reason, language_evidence: ev, decided_at: nowIso }); continue; }
        const m = (await match([{ k: "r", rss_url: l.rss_url }])).get("r") || {};
        if (m.podcast_id) { c.duplicates++; await upd({ decision: "known", decision_reason: `known_by_${m.how}`, known_podcast_id: m.podcast_id, decided_at: nowIso }); continue; }
        if (m.blocked) { c.language_rejects++; await upd({ decision: "rejected_language", decision_reason: "feed_on_foreign_blocklist", decided_at: nowIso }); continue; }
        const first = iso(f.oldestItemPubdate) || l.first_episode_at; const latest = iso(f.newestItemPubdate) || l.latest_episode_at;
        const info = { first_episode_at: first, latest_episode_at: latest, episode_count: f.episodeCount ?? l.episode_count, launch_at: l.launch_at || first, is_new_launch: isWithinDays(first, newDays) };
        if (m.staging_id) { await upd({ ...info, decision: "staged", decision_reason: "already_in_import_staging", staging_id: m.staging_id, decided_at: nowIso }); continue; }
        rows.push({
          pi_id: f.id ?? l.pi_id, rss_url: l.rss_url, title: f.title || l.title, website_url: f.link || l.website_url, image_url: f.artwork || f.image || null,
          description: f.description || null, language: f.language || null, author: f.author || f.ownerName || l.publisher || null, episode_count: f.episodeCount ?? null,
          newest_item_at: latest, last_http_status: f.lastHttpStatus ?? null, dead: false,
        });
        staged.push({ lead: l, info });
      } catch (e) {
        if (e instanceof LaneStop) throw e;
        c.errors++;
        const attempts = l.attempts + 1;
        await upd({ attempts, next_attempt_at: new Date(Date.now() + 6 * 3600000 * 2 ** Math.min(attempts, 5)).toISOString(), last_error: errText(e),
          ...(attempts >= 4 ? { decision: "needs_review", decision_reason: "feed_details_unavailable", decided_at: nowIso } : {}) });
      }
    }
    if (rows.length && !dry) {
      const { data: imp, error: impErr } = await admin.from("pi_dump_imports").insert({ source: "podcast_discovery", status: "processing", snapshot_date: nowIso.slice(0, 10), feeds_received: rows.length, notes: { origin: "podcast-discovery" } }).select("id").single();
      if (impErr) throw new Error(`import_row_failed:${impErr.message}`);
      const { error: sErr } = await admin.from("pi_feed_staging").upsert(rows.map((r) => ({ ...r, import_id: imp.id })), { onConflict: "rss_url", ignoreDuplicates: true });
      if (sErr) throw new Error(`staging_failed:${sErr.message}`);
      const { data: ids } = await admin.from("pi_feed_staging").select("id,rss_url").in("rss_url", rows.map((r) => r.rss_url));
      const byUrl = new Map<string, string>(((ids || []) as any[]).map((r) => [r.rss_url, r.id]));
      for (const s of staged) {
        const sid = byUrl.get(s.lead.rss_url);
        if (!sid) { c.errors++; continue; }
        await admin.from("podcast_discovery_leads").update({ ...s.info, decision: "staged", decision_reason: "handed_to_existing_import_pipeline", staging_id: sid, decided_at: nowIso, updated_at: nowIso }).eq("id", s.lead.id);
        c.eligible_imports++;
      }
      c.detail.import_id = imp.id;
    } else if (rows.length) c.detail.would_stage = rows.length;
    if (!dry) {
      const { data: sync, error: syncErr } = await admin.rpc("podcast_discovery_sync_staged_v1");
      if (syncErr) throw new Error(`sync_failed:${syncErr.message}`);
      c.detail.sync = sync;
    }
    return {};
  };

  const runners: Record<Lane, (c: Counters, state: any) => Promise<Record<string, unknown>>> = {
    podcast_index: lanePodcastIndex, source_page: laneSourcePage, youtube_search: laneYoutube, announcement: laneAnnouncement, ingest: laneIngest,
  };
  const enabled: Record<Lane, boolean> = {
    podcast_index: ctrl.podcast_index?.enabled !== false, source_page: ctrl.source_pages?.enabled !== false, youtube_search: ctrl.youtube_search?.enabled === true,
    announcement: true, ingest: true,
  };
  const wanted: Lane[] = body.lanes?.length ? body.lanes : body.leads?.length ? ["announcement", "ingest"] : ["podcast_index", "source_page", "youtube_search", "ingest"];
  const summary: Record<string, any> = {};
  let anyError = false;
  try {
    for (const lane of wanted) {
      // Shared state is re-read before every lane so an outside pause or cursor change is honoured.
      const { data: stRow } = await admin.from("app_settings").select("value").eq("key", "podcast_discovery_state").maybeSingle();
      const state = ((stRow?.value as any) || {})[lane] || {};
      const c = newCounters();
      let outcome: "ok" | "skipped" | "error" = "ok"; let error: string | null = null; let patch: Record<string, unknown> = {};
      const scheduled = !body.lanes?.length && !body.leads?.length;
      const { data: liveControls, error: controlsError } = await admin.from("app_settings").select("value").eq("key", "podcast_discovery_controls").maybeSingle();
      const live = (liveControls?.value || {}) as any;
      const liveEnabled = live.enabled !== false && (lane === "source_page" ? live.source_pages?.enabled !== false : lane === "youtube_search" ? live.youtube_search?.enabled === true : lane === "podcast_index" ? live.podcast_index?.enabled !== false : true);
      const liveGuard = await checkBackgroundJobsAllowed(admin, "podcast-discovery");
      if (controlsError || liveGuard.blocked) { outcome = "skipped"; error = "control_or_incident_guard"; }
      else if (!enabled[lane] || !liveEnabled) { outcome = "skipped"; error = "lane_disabled"; }
      else if (Date.now() > deadline - 15000) { outcome = "skipped"; error = "time_budget"; }
      else if (scheduled && state.backoff_until && Date.parse(state.backoff_until) > Date.now()) { outcome = "skipped"; error = `backoff_until:${state.backoff_until}`; }
      let runId: string | null = null;
      if (outcome === "ok" && !dry) {
        const { data: run } = await admin.from("podcast_discovery_runs").insert({ lane }).select("id").single();
        runId = run?.id ?? null;
      }
      if (outcome === "ok") {
        try { patch = await runners[lane](c, state); await log.beat(lane); if (c.errors > 0) { outcome = "error"; error = "partial_lane_errors"; anyError = true; } }
        catch (e) {
          if (e instanceof LaneSkip) { outcome = "skipped"; error = errText(e); }
          else { outcome = "error"; error = errText(e); c.errors++; anyError = true; if (e instanceof LaneStop) c.detail.stop_condition = true; }
          await dropScoutLease();
        }
      }
      const now = new Date().toISOString();
      if (!dry) {
        const row = { finished_at: now, outcome, scanned: c.scanned, truly_new: c.truly_new, duplicates: c.duplicates, language_rejects: c.language_rejects, eligible_imports: c.eligible_imports,
          leads_saved: c.leads_saved, errors: c.errors, youtube_searches: c.youtube_searches, youtube_other_units: c.youtube_other_units, pages_fetched: c.pages_fetched, detail: c.detail, error };
        if (runId) await admin.from("podcast_discovery_runs").update(row).eq("id", runId);
        else if (error !== "lane_disabled") await admin.from("podcast_discovery_runs").insert({ lane, ...row });
        const failures = outcome === "error" ? Number(state.failures || 0) + 1 : outcome === "ok" ? 0 : Number(state.failures || 0);
        const wait = outcome === "error" ? (c.detail.stop_condition ? 12 * 3_600_000 : laneBackoffMs(failures)) : 0;
        if (outcome === "error" && failures >= 2) {
          const runner = `podcast-discovery:${lane}`;
          const { data: alerts } = await admin.from("queue_health_events").select("id").eq("runner", runner).eq("action", "discovery_backoff")
            .gte("created_at", new Date(Date.now() - 86400000).toISOString()).limit(1);
          if (!alerts?.length) await admin.from("queue_health_events").insert({ runner, action: "discovery_backoff", reason: error,
            detail: { consecutive_failures: failures, retry_after: wait ? new Date(Date.now() + wait).toISOString() : null } });
        }
        await admin.rpc("podcast_discovery_patch_state_v1", { p_lane: lane, p_patch: {
          ...patch, last_run_at: now, last_outcome: outcome, failures,
          ...(outcome === "ok" ? { last_success_at: now, last_error: null, backoff_until: null } : {}),
          ...(outcome === "error" ? { last_error: error, backoff_until: wait ? new Date(Date.now() + wait).toISOString() : null } : {}),
          ...(outcome === "skipped" ? { last_skip_reason: error } : {}),
        } });
      }
      summary[lane] = { outcome, error, scanned: c.scanned, truly_new: c.truly_new, duplicates: c.duplicates, language_rejects: c.language_rejects, eligible_imports: c.eligible_imports,
        leads_saved: c.leads_saved, errors: c.errors, youtube_searches: c.youtube_searches, youtube_other_units: c.youtube_other_units, pages_fetched: c.pages_fetched, detail: c.detail };
    }
    await log.finish(anyError ? "error" : "ok", { dry, lanes: Object.fromEntries(Object.entries(summary).map(([k, v]) => [k, (v as any).outcome])) }, anyError ? "lane_error" : null);
    return json({ ok: !anyError, dry, elapsed_ms: Date.now() - startedAt, lanes: summary });
  } catch (e) {
    await log.finish("error", { dry }, errText(e));
    return json({ ok: false, error: errText(e), lanes: summary }, 500);
  } finally {
    await dropScoutLease();
    try { await admin.rpc("release_podcast_discovery_run_v1", { p_owner: owner }); } catch { /* lease expires on its own */ }
  }
});
