import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// youtube-channel-scout: finds the YouTube channel of each Hungarian podcast.
//
// One run at a time (acquire_youtube_scout_run_v1), three bounded lanes, all
// writing only through apply_youtube_channel_evidence_v1 (row-locked, never
// overwrites manual, confirmed or rejected rows, confirms only while the
// podcast has no channel):
//  1) search: search.list (Google's separate bucket, counted in calls) for
//     shows never scouted or past the re-scout window.
//  2) first_party: channel / handle / playlist links and episode video links
//     in the publisher's own RSS feed or site. No search quota.
//  3) candidate_recheck: shows that already have unconfirmed suggestions; the
//     same link check plus each suggested channel's uploads against episodes.
// A channel is confirmed only when show/publisher evidence agrees with precise
// episode-title matches, and only when exactly one channel qualifies. No AI.
//
// ?lane=search|first_party|candidate_recheck limits a run to one lane;
// ?pilot=N caps podcasts per lane; ?dry=1 writes nothing.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { safePublicFetch } from "../_shared/safe-public-fetch.ts";
import { normHu, titleSim } from "../_shared/title-similarity.ts";
import {
  channelEvidenceDecision, extractYoutubeChannelRefs, extractYoutubeVideoIds, feedPublisherName, isAggregatorHost,
  isYoutubeHost, pacificDay, preciseEpisodeMatches, splitYoutubeUsage, uploadsPlaylistId, type ChannelRef, type ShowEvidence,
} from "../_shared/youtube-channel-evidence.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: any, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const YT_KEY = Deno.env.get("YOUTUBE_API_KEY");

// search.list calls and all other calls are separate Google buckets.
type Usage = { searches: number; other: number };
type Vid = { id?: string; title: string; publishedAt: string | null };
class QuotaStop extends Error {
  quota: boolean;
  scope: "search" | "general";
  constructor(reason: string, scope: "search" | "general") {
    super(`yt_quota_or_forbidden:${reason}`);
    this.quota = /quota|ratelimit|dailylimit/i.test(reason);
    this.scope = scope;
  }
}

async function yt(path: string, params: Record<string, string>, usage: Usage): Promise<any> {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: YT_KEY! })}`, { signal: AbortSignal.timeout(10000) });
  if (path === "search") usage.searches++; else usage.other++;
  if (r.status === 403 || r.status === 429) {
    const t = await r.text().catch(() => "");
    throw new QuotaStop((t.match(/"reason":\s*"([^"]+)"/) || [])[1] || (r.status === 429 ? "rateLimit" : "forbidden"), path === "search" ? "search" : "general");
  }
  if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Error(`yt_${path}_${r.status}`); }
  return await r.json();
}

async function listPlaylist(playlistId: string, usage: Usage, pages = 2): Promise<Vid[]> {
  const out: Vid[] = [];
  let pageToken = "";
  for (let i = 0; i < pages; i++) {
    let j: any;
    try {
      j = await yt("playlistItems", { part: "snippet,contentDetails", playlistId, maxResults: "50", ...(pageToken ? { pageToken } : {}) }, usage);
    } catch (e) {
      if (e instanceof QuotaStop) throw e;
      break; // channel without public uploads, or a removed playlist
    }
    for (const it of j.items || []) out.push({ id: it.contentDetails?.videoId, title: it.snippet?.title || "", publishedAt: it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || null });
    pageToken = j.nextPageToken || "";
    if (!pageToken) break;
  }
  return out;
}

async function loadEpisodes(admin: any, podcastId: string) {
  const { data } = await admin.from("episodes").select("title, published_at")
    .eq("podcast_id", podcastId).lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false, nullsFirst: false }).limit(60);
  return (data || []) as Array<{ title: string | null; published_at: string | null }>;
}

async function fetchPrefix(url: string, maxBytes = 350_000): Promise<string> {
  const res = await safePublicFetch(url, {
    headers: { "User-Agent": "PodiverzumBot/1.0 (+https://podiverzum.hu)", Accept: "application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.5" },
    signal: AbortSignal.timeout(8000),
  });
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || !res.body || /^(audio|video|image)\//.test(ct)) { try { await res.body?.cancel(); } catch { /* ignore */ } return ""; }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value); size += value.length;
  }
  try { await reader.cancel(); } catch { /* ignore */ }
  const buf = new Uint8Array(Math.min(size, maxBytes));
  let o = 0;
  for (const c of chunks) { const part = c.subarray(0, Math.min(c.length, buf.length - o)); buf.set(part, o); o += part.length; if (o >= buf.length) break; }
  return new TextDecoder("utf-8", { fatal: false }).decode(buf);
}

function scoreChannel(podcast: any, ch: any): number {
  const chTitle = ch.snippet?.title || "";
  const titleScore = titleSim(podcast.title || "", chTitle);
  const subs = Number(ch.statistics?.subscriberCount || 0);
  const vids = Number(ch.statistics?.videoCount || 0);
  const sizePenalty = (subs < 200 && vids < 20) ? -0.05 : 0;
  return Math.max(0, Math.min(1, titleScore + sizePenalty));
}

function candidateRow(ch: any, score: number, reason: Record<string, unknown>) {
  return {
    youtube_channel_id: ch.id,
    channel_title: ch.snippet?.title || null,
    channel_description: (ch.snippet?.description || "").slice(0, 1000),
    channel_thumbnail_url: ch.snippet?.thumbnails?.default?.url || null,
    subscriber_count: Number(ch.statistics?.subscriberCount || 0) || null,
    video_count: Number(ch.statistics?.videoCount || 0) || null,
    match_score: Number(score.toFixed(4)),
    reason,
  };
}

async function resolveRef(ref: ChannelRef, usage: Usage): Promise<{ ch: any; playlistId?: string } | null> {
  const part = "snippet,statistics";
  const one = async (params: Record<string, string>) => (await yt("channels", { part, ...params }, usage)).items?.[0] || null;
  if (ref.kind === "playlist") {
    const pl = (await yt("playlists", { part: "snippet", id: ref.value }, usage)).items?.[0];
    const cid = pl?.snippet?.channelId;
    const ch = cid ? await one({ id: cid }) : null;
    return ch ? { ch, playlistId: ref.value } : null;
  }
  const ch = ref.kind === "id" ? await one({ id: ref.value })
    : ref.kind === "handle" ? await one({ forHandle: `@${ref.value}` }) : await one({ forUsername: ref.value });
  return ch ? { ch } : null;
}

type Lane = "search" | "first_party" | "candidate_recheck";

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "youtube-channel-scout"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const startedAt = Date.now();
  const runOwner = crypto.randomUUID();
  let admin: any = null;
  let leased = false;
  try {
    if (!YT_KEY) return json({ error: "missing_YOUTUBE_API_KEY" }, 500);
    admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const guard = await checkBackgroundJobsAllowed(admin, "youtube-channel-scout");
    if (guard.blocked) return json({ ok: true, skipped: true, reason: guard.reason });

    const url = new URL(req.url);
    const pilot = Math.max(0, Math.min(10, Number(url.searchParams.get("pilot") || 0)));
    const dry = url.searchParams.get("dry") === "1";
    const laneParam = url.searchParams.get("lane");

    const { data: ctrlRow } = await admin.from("app_settings").select("value").eq("key", "youtube_scout_controls").maybeSingle();
    const ctrl = (ctrlRow?.value || {}) as any;
    if (ctrl.enabled === false && !pilot) return json({ ok: true, paused: true });

    const tiers: string[] = ctrl.tiers || ["S", "A"];
    const includeUnranked = ctrl.include_unranked === true;
    const maxSearchesPerRun = Math.max(1, Math.min(10, Number(ctrl.max_searches_per_run ?? 4)));
    const maxSearchesPerDay = Math.max(1, Math.min(90, Number(ctrl.max_searches_per_day ?? 20)));
    const rescoutDays = Number(ctrl.rescout_after_days || 30);
    // This worker's share of the shared 10,000-unit pool (search.list is not in it).
    const otherCap = Math.max(100, Math.min(5000, Number(ctrl.max_other_units_per_day ?? 2500)));
    const autoThr = Math.max(0.85, Number(ctrl.min_channel_score_auto || 0.85));
    const firstPartyBatch = ctrl.first_party_enabled === true ? Math.max(1, Math.min(12, Number(ctrl.first_party_batch || 6))) : 0;
    const recheckBatch = ctrl.candidate_recheck_enabled === true ? Math.max(1, Math.min(12, Number(ctrl.candidate_recheck_batch || 6))) : 0;
    const timeBudgetMs = Math.max(20000, Math.min(100000, Number(ctrl.time_budget_ms || 50000)));

    // Only one scout run may write at a time; the lease outlives the time budget.
    if (!dry) {
      const { data: got, error: lErr } = await admin.rpc("acquire_youtube_scout_run_v1", { p_owner: runOwner, p_seconds: Math.ceil(timeBudgetMs / 1000) + 45 });
      if (lErr) throw new Error(`acquire_youtube_scout_run_v1: ${lErr.message}`);
      if (!got) return json({ ok: true, skipped: true, reason: "another_scout_run_active" });
      leased = true;
    }

    // Usage is counted per Pacific day, the day Google resets quota on.
    const dayKey = pacificDay();
    const usageKey = `youtube_api_usage_${dayKey}`;
    const { data: usageRow } = await admin.from("app_settings").select("value").eq("key", usageKey).maybeSingle();
    const u0 = splitYoutubeUsage(usageRow?.value);
    const usage: Usage = { searches: u0.searches, other: u0.other };
    let searchBlocked = u0.searchBlocked;   // search bucket spent: search lane stops for the Pacific day
    let generalBlocked = u0.generalBlocked; // shared pool spent: every lane stops for the Pacific day
    let fatal = "";                         // non-quota refusal (bad key, forbidden): stop this run only
    const stats = {
      search: { processed: 0, confirmed: 0, candidates_only: 0, no_results: 0, errors: 0, skipped: "" },
      first_party: { processed: 0, confirmed: 0, candidates_only: 0, no_link: 0, errors: 0, released: 0, skipped: "" },
      candidate_recheck: { processed: 0, confirmed: 0, candidates_only: 0, errors: 0, released: 0, skipped: "" },
      protected_rows: 0,
    };
    const results: any[] = [];
    // A lane whose claim failed waits (10, 20, 40, then 60 min) instead of re-running the failing SQL every run.
    const { data: prevProgRow } = await admin.from("app_settings").select("value").eq("key", "youtube_scout_progress").maybeSingle();
    const claimBackoff: Record<string, { failures: number; until: string; error: string }> = { ...((prevProgRow?.value as any)?.claim_backoff || {}) };
    const inBackoff = (lane: string) => !!claimBackoff[lane] && Date.parse(claimBackoff[lane].until) > Date.now();
    const noteClaimFailure = (lane: string, message: string) => {
      const failures = Number(claimBackoff[lane]?.failures || 0) + 1;
      const minutes = Math.min(60, 10 * 2 ** (failures - 1));
      claimBackoff[lane] = { failures, until: new Date(Date.now() + minutes * 60_000).toISOString(), error: message.slice(0, 300) };
    };
    const laneCount = 1 + (firstPartyBatch ? 1 : 0) + (recheckBatch ? 1 : 0);
    let laneIdx = 0;
    // Each lane gets its own slice of the time budget so none starves the next.
    const laneDeadline = () => startedAt + Math.round(timeBudgetMs * (++laneIdx / laneCount));
    const stopAll = () => !!generalBlocked || !!fatal;
    const otherLeft = (need: number) => usage.other + need <= otherCap;
    const noteQuota = (e: QuotaStop) => {
      if (!e.quota) fatal = e.message;
      else if (e.scope === "search") searchBlocked = e.message;
      else generalBlocked = e.message;
    };
    const saveUsage = async () => {
      if (dry) return;
      const now = new Date().toISOString();
      await admin.from("app_settings").upsert({
        key: usageKey,
        value: {
          searches: usage.searches, other_units: usage.other, units: usage.other + 100 * usage.searches, updated_at: now, quota_day: "pacific",
          ...(searchBlocked ? { search_blocked_reason: searchBlocked } : {}), ...(generalBlocked ? { general_blocked_reason: generalBlocked } : {}),
        },
        updated_at: now,
      });
    };
    const apply = async (podId: string, lane: Lane, cands: any[], winner: string | null, evidence: any, markScouted: boolean) => {
      if (dry) return { outcome: winner ? "dry_would_confirm" : "dry_recorded" };
      const { data, error } = await admin.rpc("apply_youtube_channel_evidence_v1", {
        p_podcast_id: podId, p_lane: lane, p_candidates: cands, p_winner_channel_id: winner, p_evidence: evidence || {}, p_mark_scouted: markScouted,
      });
      if (error) throw new Error(`apply_youtube_channel_evidence_v1: ${error.message}`);
      stats.protected_rows += Number((data as any)?.protected || 0);
      return data as any;
    };

    // Channel data and uploads are fetched once per run, however many podcasts share the channel.
    const channelCache = new Map<string, any>();
    const uploadsCache = new Map<string, Vid[]>();
    const getChannels = async (ids: string[]) => {
      const need = ids.filter((i) => !channelCache.has(i));
      for (let i = 0; i < need.length; i += 50) {
        const j = await yt("channels", { part: "snippet,statistics", id: need.slice(i, i + 50).join(",") }, usage);
        for (const c of j.items || []) channelCache.set(c.id, c);
      }
      return ids.map((i) => channelCache.get(i)).filter(Boolean);
    };
    const getUploads = async (cid: string) => {
      let v = uploadsCache.get(cid);
      if (!v) { v = await listPlaylist(uploadsPlaylistId(cid), usage, 2); uploadsCache.set(cid, v); }
      return v;
    };

    // Link check + episode check for one podcast; `existing` are its open suggestions.
    const evaluate = async (pod: any, lane: "first_party" | "candidate_recheck", existing: string[]) => {
      let fetchErrors = 0, feed = "", site = "";
      try { feed = await fetchPrefix(pod.rss_url); } catch { fetchErrors++; }
      const siteUrl = String(pod.website_url || "");
      if (siteUrl && !isYoutubeHost(siteUrl) && !isAggregatorHost(siteUrl)) { try { site = await fetchPrefix(siteUrl); } catch { fetchErrors++; } }
      const refs = new Map<string, { ref: ChannelRef; source: ShowEvidence }>();
      const addRefs = (text: string, source: ShowEvidence) => {
        for (const r of extractYoutubeChannelRefs(text, 3)) { const k = `${r.kind}:${r.value.toLowerCase()}`; if (!refs.has(k)) refs.set(k, { ref: r, source }); }
      };
      addRefs(feed, "rss_feed_link");
      if (siteUrl && isYoutubeHost(siteUrl)) addRefs(siteUrl, "publisher_site_link");
      addRefs(site, "publisher_site_link");

      type Slot = { sources: Set<ShowEvidence>; playlists: string[]; linked: Vid[] };
      const info = new Map<string, Slot>();
      const slot = (cid: string) => { let s = info.get(cid); if (!s) { s = { sources: new Set(), playlists: [], linked: [] }; info.set(cid, s); } return s; };
      for (const { ref, source } of [...refs.values()].slice(0, 3)) {
        const r = await resolveRef(ref, usage);
        if (!r?.ch?.id) continue;
        channelCache.set(r.ch.id, r.ch);
        const s = slot(r.ch.id); s.sources.add(source);
        if (r.playlistId) s.playlists.push(r.playlistId);
      }
      // Episode video links in the feed itself: only channels that own at least two of them count.
      const videoIds = extractYoutubeVideoIds(feed, 40);
      if (videoIds.length >= 2) {
        const j = await yt("videos", { part: "snippet", id: videoIds.join(",") }, usage);
        const by = new Map<string, Vid[]>();
        for (const v of j.items || []) {
          const cid = v.snippet?.channelId; if (!cid) continue;
          if (!by.has(cid)) by.set(cid, []);
          by.get(cid)!.push({ id: v.id, title: v.snippet?.title || "", publishedAt: v.snippet?.publishedAt || null });
        }
        for (const [cid, vids] of [...by.entries()].filter(([, v]) => v.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 2)) slot(cid).linked = vids;
      }
      const linkChannels = info.size;
      for (const cid of existing.slice(0, 4)) slot(cid);

      const ids = [...info.keys()].slice(0, 6);
      const chans = ids.length ? await getChannels(ids) : [];
      const eps = chans.length ? await loadEpisodes(admin, pod.id) : [];
      const publisherNames = [feedPublisherName(feed), String(pod.spotify_publisher || "")].filter((n) => normHu(n).length >= 4);
      const evaluated: any[] = [];
      for (const ch of chans) {
        const s = info.get(ch.id)!;
        const seen = new Set<string>();
        const videos: Vid[] = [];
        const add = (list: Vid[]) => { for (const v of list) { const k = v.id || `${v.title}|${v.publishedAt}`; if (!seen.has(k)) { seen.add(k); videos.push(v); } } };
        add(await getUploads(ch.id));
        if (s.playlists[0]) add(await listPlaylist(s.playlists[0], usage, 2)); // show playlist: a shared channel's newest uploads may miss the show
        add(s.linked);
        const m = preciseEpisodeMatches(eps, videos);
        const linkedMatches = s.linked.length >= 2 ? preciseEpisodeMatches(eps, s.linked).matches : 0;
        const chTitle = ch.snippet?.title || "";
        const titleScore = titleSim(pod.title || "", chTitle);
        const publisherScore = Math.max(0, ...publisherNames.map((n) => titleSim(n, chTitle)));
        const options: ShowEvidence[] = [];
        if (s.sources.has("rss_feed_link")) options.push("rss_feed_link");
        if (linkedMatches >= 2) options.push("rss_video_link");
        if (lane === "candidate_recheck" && titleScore >= autoThr) options.push("channel_title");
        if (s.sources.has("publisher_site_link")) options.push("publisher_site_link");
        if (lane === "candidate_recheck" && publisherScore >= 0.9) options.push("publisher_name");
        let chosen: ShowEvidence | null = null;
        let reason = options.length ? "" : "no_show_evidence";
        for (const o of options) {
          const d = channelEvidenceDecision({ showEvidence: o, titleScore, autoThreshold: autoThr, episodeMatches: m.matches, publisherScore, linkedVideoMatches: linkedMatches });
          if (d.confirm) { chosen = o; reason = d.reason; break; }
          reason = reason || d.reason;
        }
        evaluated.push({ ch, s, m, chosen, reason, options, videos: videos.length, titleScore, publisherScore, linkedMatches });
      }
      const qualifying = evaluated.filter((e) => e.chosen);
      const win = qualifying.length === 1 ? qualifying[0] : null; // two qualifying channels = ambiguous, review only
      const evidence = win ? {
        show_evidence: win.chosen, episode_matches: win.m.matches, examples: win.m.examples, videos_checked: win.videos, episodes_checked: eps.length,
        title_score: Number(win.titleScore.toFixed(4)), publisher_score: Number(win.publisherScore.toFixed(4)), linked_video_matches: win.linkedMatches,
      } : null;
      const rows = evaluated.map((e) => candidateRow(e.ch, e.titleScore, {
        lane, show_evidence_seen: e.options, episode_matches: e.m.matches, linked_video_matches: e.linkedMatches,
        publisher_score: Number(e.publisherScore.toFixed(4)), decision: e.reason, checked_at: new Date().toISOString(),
      }));
      return { evaluated, win, evidence, rows, fetchErrors, linkChannels, ambiguous: qualifying.length > 1 };
    };
    const summary = (ev: any[]) => ev.map((e) => ({ id: e.ch.id, title: e.ch.snippet?.title, episode_matches: e.m.matches, linked_video_matches: e.linkedMatches,
      title_score: Number(e.titleScore.toFixed(2)), publisher_score: Number(e.publisherScore.toFixed(2)), evidence: e.chosen, decision: e.reason }));
    const stateWrite = (table: string, id: string, outcome: string, days: number | null, detail: any, attempts: number) =>
      admin.from(table).upsert({
        podcast_id: id, claimed_until: null, last_checked_at: new Date().toISOString(), outcome, detail, attempts,
        next_check_at: days === null ? null : new Date(Date.now() + days * 86400_000).toISOString(),
      });
    const release = (table: string, ids: string[]) => ids.length
      ? admin.from(table).update({ claimed_until: null }).in("podcast_id", ids) : Promise.resolve();
    const FP = "podcast_youtube_first_party_state", RC = "podcast_youtube_candidate_recheck_state";

    // ---------------- Lane 1: search ----------------
    const searchDeadline = laneDeadline();
    try {
    if (laneParam && laneParam !== "search") stats.search.skipped = "lane_param";
    else if (searchBlocked || generalBlocked) stats.search.skipped = "quota_blocked_today";
    else if (usage.searches >= maxSearchesPerDay) stats.search.skipped = "daily_search_cap_reached";
    else if (!otherLeft(10)) stats.search.skipped = "daily_unit_cap_reached";
    else {
      const limit = Math.min(pilot || maxSearchesPerRun, maxSearchesPerRun, maxSearchesPerDay - usage.searches);
      const rescoutBefore = new Date(Date.now() - rescoutDays * 86400_000).toISOString();
      let q = admin.from("podcasts")
        .select("id, title, shadow_rank_tier, youtube_last_scouted_at")
        .eq("language_decision", "accept_hungarian")
        .is("youtube_channel_id", null)
        .or(`youtube_last_scouted_at.is.null,youtube_last_scouted_at.lt.${rescoutBefore}`);
      if (!includeUnranked) q = q.in("shadow_rank_tier", tiers);
      const { data: pods, error: pErr } = await q
        .order("youtube_last_scouted_at", { ascending: true, nullsFirst: true })
        .order("shadow_rank_tier", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })
        .limit(limit);
      if (pErr) throw new Error(`select search: ${pErr.message}`);
      if (!pods?.length) stats.search.skipped = "nothing_due";
      for (const pod of pods || []) {
        if (Date.now() > searchDeadline || usage.searches >= maxSearchesPerDay || !otherLeft(10)) break;
        try {
          const searchRes = await yt("search", { part: "snippet", type: "channel", maxResults: "3", q: `${pod.title} podcast`.trim() }, usage);
          const ids = (searchRes.items || []).map((it: any) => it.snippet?.channelId || it.id?.channelId).filter(Boolean).slice(0, 3);
          stats.search.processed++;
          if (!ids.length) {
            stats.search.no_results++;
            await apply(pod.id, "search", [], null, null, true);
            results.push({ lane: "search", podcast_id: pod.id, title: pod.title, decision: "no_results" });
            continue;
          }
          const channels = await getChannels(ids);
          const scored = channels.map((c: any) => ({ ch: c, score: scoreChannel(pod, c) })).sort((a: any, b: any) => b.score - a.score);
          const top = scored[0];
          let winner: string | null = null;
          let evidence: any = null;
          if (top && top.score >= autoThr) {
            const [videos, eps] = await Promise.all([getUploads(top.ch.id), loadEpisodes(admin, pod.id)]);
            const m = preciseEpisodeMatches(eps, videos);
            const d = channelEvidenceDecision({ showEvidence: "channel_title", titleScore: top.score, autoThreshold: autoThr, episodeMatches: m.matches });
            evidence = { show_evidence: "channel_title", title_score: Number(top.score.toFixed(4)), episode_matches: m.matches, examples: m.examples, videos_checked: videos.length, episodes_checked: eps.length, decision: d.reason };
            if (d.confirm) winner = top.ch.id;
          }
          const out = await apply(pod.id, "search",
            scored.map((s: any, idx: number) => candidateRow(s.ch, s.score, { rank: idx, lane: "search", ...(evidence && idx === 0 ? { episode_matches: evidence.episode_matches } : {}) })),
            winner, evidence, true);
          if (out.outcome === "confirmed") stats.search.confirmed++; else stats.search.candidates_only++;
          results.push({ lane: "search", podcast_id: pod.id, title: pod.title, decision: out.outcome, best_score: top?.score, best_title: top?.ch.snippet?.title, episode_matches: evidence?.episode_matches ?? null });
        } catch (e: any) {
          stats.search.errors++;
          results.push({ lane: "search", podcast_id: pod.id, title: pod.title, error: e?.message || String(e) });
          if (e instanceof QuotaStop) { noteQuota(e); break; }
        }
      }
      await saveUsage();
    }
    } catch (e: any) {
      // A failing search lane must not stop the link lanes or the end-of-run telemetry.
      stats.search.errors++; (stats.search as any).lane_error = String(e?.message || e).slice(0, 300);
      console.error("youtube-channel-scout search lane", e);
      try { await saveUsage(); } catch { /* usage is saved again at the end */ }
    }

    // ---------------- Lanes 2 and 3: publisher links, existing suggestions ----------------
    const runEvidenceLane = async (lane: "first_party" | "candidate_recheck", batch: number, deadline: number) => {
      const st = stats[lane] as any;
      const table = lane === "first_party" ? FP : RC;
      if (laneParam && laneParam !== lane) { st.skipped = "lane_param"; return; }
      if (!batch) { st.skipped = "disabled"; return; }
      if (stopAll()) { st.skipped = "quota_stop"; return; }
      if (!otherLeft(40)) { st.skipped = "daily_unit_cap_reached"; return; }
      if (dry) { st.skipped = "dry_run_has_no_claims"; return; }
      if (inBackoff(lane)) { st.skipped = "claim_backoff"; st.claim_error = claimBackoff[lane].error; return; }
      const limit = Math.min(pilot || batch, batch);
      // Shows with open suggestions are left to the re-check lane only while that lane can actually claim.
      const skipOpen = recheckBatch > 0 && !inBackoff("candidate_recheck") && (!laneParam || laneParam === "candidate_recheck");
      const { data: claimed, error: cErr } = lane === "first_party"
        ? await admin.rpc("claim_youtube_first_party_podcasts", { p_limit: limit, p_lease_minutes: 30, p_skip_open_candidates: skipOpen })
        : await admin.rpc("claim_youtube_candidate_recheck_podcasts", { p_limit: limit, p_lease_minutes: 30 });
      if (cErr) {
        // Recorded per lane; the other lanes and the telemetry write still run.
        st.errors++; st.claim_error = `claim ${lane}: ${cErr.message}`.slice(0, 300); st.skipped = "claim_failed";
        noteClaimFailure(lane, st.claim_error);
        console.error("youtube-channel-scout", st.claim_error);
        return;
      }
      delete claimBackoff[lane];
      const list = (claimed || []) as any[];
      if (!list.length) { st.skipped = "nothing_due"; return; }
      for (let pi = 0; pi < list.length; pi++) {
        const pod = list[pi];
        // Unreached shows go back as never-checked and are due again on the next run.
        if (Date.now() > deadline || stopAll() || !otherLeft(40)) {
          const rest = list.slice(pi).map((p) => p.id);
          await release(table, rest); st.released += rest.length; break;
        }
        const attempts = Number(pod.attempts || 0) + 1;
        try {
          const existing = lane === "candidate_recheck" ? ((pod.candidates || []) as any[]).map((c) => String(c.youtube_channel_id)) : [];
          const r = await evaluate(pod, lane, existing);
          st.processed++;
          if (!r.evaluated.length) {
            const outcome = r.fetchErrors ? "fetch_failed" : (lane === "first_party" ? "no_link" : "candidates_unavailable");
            if (lane === "first_party") st.no_link++; else st.candidates_only++;
            await stateWrite(table, pod.id, outcome, r.fetchErrors ? 7 : 30, { fetch_errors: r.fetchErrors }, attempts);
            results.push({ lane, podcast_id: pod.id, title: pod.title, decision: outcome });
            continue;
          }
          const out = await apply(pod.id, lane, r.rows, r.win?.ch.id || null, r.evidence, false);
          const confirmed = out.outcome === "confirmed";
          if (confirmed) st.confirmed++; else st.candidates_only++;
          const outcome = confirmed ? "confirmed" : (r.ambiguous ? "ambiguous_multiple_channels" : `candidate_only:${out.outcome}`);
          const detail = { fetch_errors: r.fetchErrors, link_channels: r.linkChannels, evidence: r.evidence?.show_evidence || null, channels: summary(r.evaluated).map(({ title: _t, ...x }) => x) };
          await stateWrite(table, pod.id, outcome, confirmed ? null : (lane === "first_party" ? 21 : 30), detail, attempts);
          // The re-check included the publisher-link check, so the link lane need not repeat it.
          if (lane === "candidate_recheck") await stateWrite(FP, pod.id, `via_candidate_recheck:${outcome}`, confirmed ? null : 30, { link_channels: r.linkChannels }, 1);
          results.push({ lane, podcast_id: pod.id, title: pod.title, decision: outcome, channels: summary(r.evaluated) });
        } catch (e: any) {
          st.errors++;
          results.push({ lane, podcast_id: pod.id, title: pod.title, error: e?.message || String(e) });
          if (e instanceof QuotaStop) {
            noteQuota(e);
            const rest = list.slice(pi).map((p) => p.id);
            await release(table, rest); st.released += rest.length; break;
          }
          await stateWrite(table, pod.id, "error", 3, { error: String(e?.message || e).slice(0, 200) }, attempts);
        }
      }
      await saveUsage();
    };
    const safeLane = async (lane: "first_party" | "candidate_recheck", batch: number) => {
      const st = stats[lane] as any;
      if (!batch) { st.skipped = "disabled"; return; }
      try { await runEvidenceLane(lane, batch, laneDeadline()); } catch (e: any) {
        st.errors++; st.lane_error = String(e?.message || e).slice(0, 300);
        console.error(`youtube-channel-scout ${lane} lane`, e);
        try { await saveUsage(); } catch { /* usage is saved again at the end */ }
      }
    };
    await safeLane("first_party", firstPartyBatch);
    await safeLane("candidate_recheck", recheckBatch);
    const laneErrors = (["search", "first_party", "candidate_recheck"] as const)
      .map((l) => { const st = stats[l] as any; const m = st.claim_error || st.lane_error; return m ? `${l}: ${m}` : ""; })
      .filter(Boolean);

    if (!dry) {
      const now = new Date().toISOString();
      await saveUsage();
      await admin.from("app_settings").upsert({
        key: "youtube_scout_progress",
        value: { last_run_at: now, ...stats, quota_error: generalBlocked || searchBlocked || fatal || null,
          search_blocked: searchBlocked || null, general_blocked: generalBlocked || null,
          searches_today: usage.searches, other_units_today: usage.other, other_units_cap: otherCap,
          quota_day: dayKey, elapsed_ms: Date.now() - startedAt,
          lane_errors: laneErrors, claim_backoff: claimBackoff, healthy: laneErrors.length === 0 },
        updated_at: now,
      });
    }

    return json({
      ok: laneErrors.length === 0, partial: laneErrors.length > 0, lane_errors: laneErrors, pilot: !!pilot, dry, ...stats, quota_error: generalBlocked || searchBlocked || fatal || null,
      searches_today: usage.searches, other_units_today: usage.other, other_units_cap: otherCap, quota_day: dayKey,
      elapsed_ms: Date.now() - startedAt, results,
    });
  } catch (e: any) {
    console.error("youtube-channel-scout error", e);
    // Even a run that fails outright leaves a dated trace, so a stale progress row never looks healthy.
    if (admin) {
      try {
        const { data: prev } = await admin.from("app_settings").select("value").eq("key", "youtube_scout_progress").maybeSingle();
        const now = new Date().toISOString();
        await admin.from("app_settings").upsert({ key: "youtube_scout_progress", updated_at: now,
          value: { ...((prev?.value as any) || {}), healthy: false, last_failed_run_at: now, last_fatal_error: String(e?.message || e).slice(0, 300) } });
      } catch { /* nothing more to record */ }
    }
    return json({ error: e?.message || "error" }, 500);
  } finally {
    if (leased && admin) { try { await admin.rpc("release_youtube_scout_run_v1", { p_owner: runOwner }); } catch { /* lease expires on its own */ } }
  }
});
