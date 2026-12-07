import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// youtube-channel-scout: finds the YouTube channel of each Hungarian podcast.
//
// Two bounded lanes per run, both writing only through
// apply_youtube_channel_evidence_v1 (row-locked, never overwrites manual or
// confirmed rows, confirms only while the podcast has no channel):
//  1) search: search.list (separate Google bucket, ~100 calls/day) for shows
//     never scouted or past the re-scout window, any tier incl. unranked.
//  2) first_party: explicit channel / handle / playlist links in the
//     publisher's own RSS feed or own website, no search quota. Own progress
//     and backoff in podcast_youtube_first_party_state.
// A channel is confirmed only when show evidence (channel title, or a
// first-party link) agrees with precise episode-title matches on the channel.
// Everything else stays a review candidate. No AI.
//
// ?lane=search|first_party limits a run to one lane; ?pilot=N caps podcasts;
// ?dry=1 writes nothing.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkBackgroundJobsAllowed } from "../_shared/incident-guard.ts";
import { titleSim } from "../_shared/title-similarity.ts";
import { safePublicFetch } from "../_shared/safe-public-fetch.ts";
import {
  channelEvidenceDecision, extractYoutubeChannelRefs, isAggregatorHost, isYoutubeHost, pacificDay,
  preciseEpisodeMatches, uploadsPlaylistId, type ChannelRef, type ShowEvidence,
} from "../_shared/youtube-channel-evidence.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: any, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const YT_KEY = Deno.env.get("YOUTUBE_API_KEY");

type Usage = { units: number; searches: number };
class QuotaStop extends Error {
  quota: boolean;
  constructor(reason: string) { super(`yt_quota_or_forbidden:${reason}`); this.quota = /quota|ratelimit|dailylimit/i.test(reason); }
}

async function yt(path: string, params: Record<string, string>, usage: Usage): Promise<any> {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: YT_KEY! })}`);
  if (path === "search") { usage.units += 100; usage.searches++; } else usage.units += 1;
  if (r.status === 403 || r.status === 429) {
    const t = await r.text().catch(() => "");
    throw new QuotaStop((t.match(/"reason":\s*"([^"]+)"/) || [])[1] || (r.status === 429 ? "rateLimit" : "forbidden"));
  }
  if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Error(`yt_${path}_${r.status}`); }
  return await r.json();
}

async function listUploads(channelId: string, usage: Usage, pages = 2): Promise<Array<{ title: string; publishedAt: string | null }>> {
  const out: Array<{ title: string; publishedAt: string | null }> = [];
  let pageToken = "";
  for (let i = 0; i < pages; i++) {
    let j: any;
    try {
      j = await yt("playlistItems", { part: "snippet,contentDetails", playlistId: uploadsPlaylistId(channelId), maxResults: "50", ...(pageToken ? { pageToken } : {}) }, usage);
    } catch (e) {
      if (e instanceof QuotaStop) throw e;
      break; // channel without public uploads
    }
    for (const it of j.items || []) out.push({ title: it.snippet?.title || "", publishedAt: it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || null });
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

async function resolveRef(ref: ChannelRef, usage: Usage): Promise<any | null> {
  const part = "snippet,statistics";
  if (ref.kind === "id") return (await yt("channels", { part, id: ref.value }, usage)).items?.[0] || null;
  if (ref.kind === "handle") return (await yt("channels", { part, forHandle: `@${ref.value}` }, usage)).items?.[0] || null;
  if (ref.kind === "user") return (await yt("channels", { part, forUsername: ref.value }, usage)).items?.[0] || null;
  const pl = (await yt("playlists", { part: "snippet", id: ref.value }, usage)).items?.[0];
  const cid = pl?.snippet?.channelId;
  return cid ? (await yt("channels", { part, id: cid }, usage)).items?.[0] || null : null;
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "youtube-channel-scout"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const startedAt = Date.now();
  try {
    if (!YT_KEY) return json({ error: "missing_YOUTUBE_API_KEY" }, 500);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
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
    const quotaCap = Number(ctrl.daily_api_quota_units || 9000);
    const autoThr = Math.max(0.85, Number(ctrl.min_channel_score_auto || 0.85));
    const firstPartyBatch = ctrl.first_party_enabled === true ? Math.max(1, Math.min(12, Number(ctrl.first_party_batch || 6))) : 0;
    const timeBudgetMs = Math.max(20000, Math.min(100000, Number(ctrl.time_budget_ms || 50000)));

    // Usage is counted per Pacific day, the day Google resets quota on.
    const dayKey = pacificDay();
    const usageKey = `youtube_api_usage_${dayKey}`;
    const { data: usageRow } = await admin.from("app_settings").select("value").eq("key", usageKey).maybeSingle();
    const usage: Usage = { units: Number((usageRow?.value as any)?.units || 0), searches: Number((usageRow?.value as any)?.searches || 0) };
    let blockedReason: string = String((usageRow?.value as any)?.blocked_reason || "");
    const stats = {
      search: { processed: 0, confirmed: 0, candidates_only: 0, no_results: 0, errors: 0, skipped: "" },
      first_party: { processed: 0, confirmed: 0, candidates_only: 0, no_link: 0, errors: 0, skipped: "" },
      protected_rows: 0,
    };
    const results: any[] = [];
    let quotaError = "";
    const outOfTime = () => Date.now() - startedAt > timeBudgetMs;
    const noteQuota = (e: unknown) => {
      quotaError = String((e as any)?.message || e);
      if ((e as QuotaStop).quota) blockedReason = quotaError; // stop for the rest of the Pacific day
    };
    const apply = async (podId: string, lane: "search" | "first_party", cands: any[], winner: string | null, evidence: any, markScouted: boolean) => {
      if (dry) return { outcome: winner ? "dry_would_confirm" : "dry_recorded" };
      const { data, error } = await admin.rpc("apply_youtube_channel_evidence_v1", {
        p_podcast_id: podId, p_lane: lane, p_candidates: cands, p_winner_channel_id: winner, p_evidence: evidence || {}, p_mark_scouted: markScouted,
      });
      if (error) throw new Error(`apply_youtube_channel_evidence_v1: ${error.message}`);
      stats.protected_rows += Number((data as any)?.protected || 0);
      return data as any;
    };

    // ---------------- Lane 1: search ----------------
    if (laneParam && laneParam !== "search") stats.search.skipped = "lane_param";
    else if (blockedReason) stats.search.skipped = "quota_blocked_today";
    else if (usage.searches >= maxSearchesPerDay) stats.search.skipped = "daily_search_cap_reached";
    else if (usage.units + 110 > quotaCap) stats.search.skipped = "daily_unit_cap_reached";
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
      if (pErr) throw pErr;
      if (!pods?.length) stats.search.skipped = "nothing_due";
      for (const pod of pods || []) {
        if (outOfTime() || usage.searches >= maxSearchesPerDay || usage.units + 110 > quotaCap) break;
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
          const channels = (await yt("channels", { part: "snippet,statistics", id: ids.join(",") }, usage)).items || [];
          const scored = channels.map((c: any) => ({ ch: c, score: scoreChannel(pod, c) })).sort((a: any, b: any) => b.score - a.score);
          const top = scored[0];
          let winner: string | null = null;
          let evidence: any = null;
          if (top && top.score >= autoThr) {
            const [videos, eps] = await Promise.all([listUploads(top.ch.id, usage), loadEpisodes(admin, pod.id)]);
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
    }

    // ---------------- Lane 2: first-party links ----------------
    if (laneParam && laneParam !== "first_party") stats.first_party.skipped = "lane_param";
    else if (!firstPartyBatch) stats.first_party.skipped = "disabled";
    else if (quotaError || blockedReason) stats.first_party.skipped = "quota_stop";
    else if (usage.units + 40 > quotaCap) stats.first_party.skipped = "daily_unit_cap_reached";
    else if (dry) stats.first_party.skipped = "dry_run_has_no_claims";
    else {
      const { data: claimed, error: cErr } = await admin.rpc("claim_youtube_first_party_podcasts", { p_limit: pilot || firstPartyBatch, p_lease_minutes: 30 });
      if (cErr) throw new Error(`claim_youtube_first_party_podcasts: ${cErr.message}`);
      if (!claimed?.length) stats.first_party.skipped = "nothing_due";
      const finish = (id: string, outcome: string, days: number | null, detail: any, attempts: number) =>
        admin.from("podcast_youtube_first_party_state").update({
          claimed_until: null, last_checked_at: new Date().toISOString(), outcome, detail, attempts,
          next_check_at: days === null ? null : new Date(Date.now() + days * 86400_000).toISOString(),
        }).eq("podcast_id", id);
      const release = (ids: string[]) => ids.length
        ? admin.from("podcast_youtube_first_party_state").update({ claimed_until: null }).in("podcast_id", ids) : Promise.resolve();

      const list = (claimed || []) as any[];
      for (let pi = 0; pi < list.length; pi++) {
        const pod = list[pi];
        if (outOfTime() || usage.units + 40 > quotaCap) { await release(list.slice(pi).map((p) => p.id)); break; }
        const attempts = Number(pod.attempts || 0) + 1;
        try {
          const refs = new Map<string, { ref: ChannelRef; source: ShowEvidence }>();
          const addRefs = (text: string, source: ShowEvidence) => {
            for (const r of extractYoutubeChannelRefs(text, 3)) { const k = `${r.kind}:${r.value.toLowerCase()}`; if (!refs.has(k)) refs.set(k, { ref: r, source }); }
          };
          let fetchErrors = 0;
          try { addRefs(await fetchPrefix(pod.rss_url), "rss_feed_link"); } catch { fetchErrors++; }
          if (pod.website_url && isYoutubeHost(pod.website_url)) addRefs(String(pod.website_url), "publisher_site_link");
          else if (pod.website_url && !isAggregatorHost(pod.website_url)) {
            try { addRefs(await fetchPrefix(pod.website_url), "publisher_site_link"); } catch { fetchErrors++; }
          }
          stats.first_party.processed++;
          const picked = [...refs.values()].slice(0, 3);
          if (!picked.length) {
            stats.first_party.no_link++;
            await finish(pod.id, fetchErrors ? "fetch_failed" : "no_link", fetchErrors ? 7 : 30, { fetch_errors: fetchErrors }, attempts);
            results.push({ lane: "first_party", podcast_id: pod.id, title: pod.title, decision: fetchErrors ? "fetch_failed" : "no_link" });
            continue;
          }
          const eps = await loadEpisodes(admin, pod.id);
          const evaluated: any[] = [];
          const seenChannels = new Set<string>();
          for (const { ref, source } of picked) {
            const ch = await resolveRef(ref, usage);
            if (!ch?.id || seenChannels.has(ch.id)) continue;
            seenChannels.add(ch.id);
            const videos = await listUploads(ch.id, usage);
            const m = preciseEpisodeMatches(eps, videos);
            const d = channelEvidenceDecision({ showEvidence: source, episodeMatches: m.matches });
            evaluated.push({ ch, source, m, d, videos: videos.length, title_score: titleSim(pod.title || "", ch.snippet?.title || "") });
          }
          const qualifying = evaluated.filter((e) => e.d.confirm);
          const win = qualifying.length === 1 ? qualifying[0] : null; // two qualifying channels = ambiguous, review only
          const evidence = win ? { show_evidence: win.source, episode_matches: win.m.matches, examples: win.m.examples, videos_checked: win.videos, episodes_checked: eps.length, title_score: Number(win.title_score.toFixed(4)) } : null;
          const out = await apply(pod.id, "first_party",
            evaluated.map((e) => candidateRow(e.ch, e.title_score, { lane: "first_party", link_source: e.source, episode_matches: e.m.matches, decision: e.d.reason })),
            win?.ch.id || null, evidence, false);
          const confirmed = out.outcome === "confirmed";
          if (confirmed) stats.first_party.confirmed++; else stats.first_party.candidates_only++;
          await finish(pod.id, confirmed ? "confirmed" : (evaluated.length ? `candidate_only:${out.outcome}` : "link_unresolved"), confirmed ? null : 21,
            { channels: evaluated.map((e) => ({ id: e.ch.id, source: e.source, episode_matches: e.m.matches })) }, attempts);
          results.push({ lane: "first_party", podcast_id: pod.id, title: pod.title, decision: out.outcome,
            channels: evaluated.map((e) => ({ title: e.ch.snippet?.title, source: e.source, episode_matches: e.m.matches })) });
        } catch (e: any) {
          stats.first_party.errors++;
          results.push({ lane: "first_party", podcast_id: pod.id, title: pod.title, error: e?.message || String(e) });
          if (e instanceof QuotaStop) { noteQuota(e); await release(list.slice(pi).map((p) => p.id)); break; }
          await finish(pod.id, "error", 3, { error: String(e?.message || e).slice(0, 200) }, attempts);
        }
      }
    }

    if (!dry) {
      const now = new Date().toISOString();
      await admin.from("app_settings").upsert({
        key: usageKey,
        value: { units: usage.units, searches: usage.searches, updated_at: now, quota_day: "pacific", ...(blockedReason ? { blocked_reason: blockedReason } : {}) },
        updated_at: now,
      });
      await admin.from("app_settings").upsert({
        key: "youtube_scout_progress",
        value: { last_run_at: now, ...stats, quota_error: quotaError || null, searches_today: usage.searches, units_today: usage.units,
          quota_day: dayKey, elapsed_ms: Date.now() - startedAt },
        updated_at: now,
      });
    }

    return json({
      ok: true, pilot: !!pilot, dry, ...stats, quota_error: quotaError || null,
      searches_today: usage.searches, units_used_today: usage.units, quota_cap: quotaCap, quota_day: dayKey,
      elapsed_ms: Date.now() - startedAt, results,
    });
  } catch (e: any) {
    console.error("youtube-channel-scout error", e);
    return json({ error: e?.message || "error" }, 500);
  }
});
