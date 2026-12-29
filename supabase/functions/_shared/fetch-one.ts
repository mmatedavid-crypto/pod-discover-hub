// Shared: fetch one podcast feed and upsert episodes.
// Crawler features: ETag/Last-Modified caching, 301 + <itunes:new-feed-url> following,
// repeated-failure → quarantine/dead, crawl_state transitions.
import { parseFeed } from "./rss.ts";
import { filterGondolaNewsCandidates } from "./rss-recovery-media-evidence.ts";
import { isInfostartNewsFeed, isInfostartNewsSource, parseInfostartNewsMediaFeed, type InfostartMediaItem } from "./infostart-news-media-admission.ts";
import { slugify as slugifyShared } from "./slug.ts";
import { countLinks, linkIdentifiesItem } from "./feed-item-policy.ts";
import { parseChannelMeta, parseChannelText } from "./podcast-channel-meta.ts";
import { applyLanguageReevaluation, normalizeRssLanguage, REEVAL_EPISODE_SAMPLE } from "./hu-language-reeval.ts";
import { normalizeFeedUrlConservative } from "./rss-url-normalize.ts";
import { releasedFeedItems, titlePublishedKey, feedReconciliationStatus, verifiedNativePlaylistFeed } from "./feed-reconciliation.ts";

function slugify(s: string) {
  return slugifyShared(s, "episode");
}

const DEAD_THRESHOLD = 3;        // consecutive 404/410 → dead
const QUARANTINE_THRESHOLD = 5;  // consecutive other failures → quarantined 7d
const QUARANTINE_DAYS = 7;

async function recordRssUrlChange(supabase: any, podcastId: string, oldUrl: string | null, newUrl: string, reason: string) {
  const cleanNew = normalizeFeedUrlConservative(newUrl);
  const cleanOld = normalizeFeedUrlConservative(oldUrl);
  if (!cleanNew || cleanOld === cleanNew) return;
  try {
    await supabase.from("rss_url_history").insert({
      podcast_id: podcastId, old_url: oldUrl, new_url: cleanNew, reason,
    });
    await supabase.from("podcasts").update({ rss_url: cleanNew }).eq("id", podcastId);
  } catch { /* noop */ }
}

async function markFailure(supabase: any, podcast: any, msg: string, isDeadCode = false) {
  const next = (podcast.consecutive_failure_count || 0) + 1;
  // Exponential backoff: 30m * 2^min(n,8), capped at 7 days
  const backoffMin = Math.min(10080, Math.round(30 * Math.pow(2, Math.min(next, 8))));
  const upd: any = {
    rss_status: "failed",
    last_fetched_at: new Date().toISOString(),
    last_fetch_error: msg,
    consecutive_failure_count: next,
    feed_reconciliation: { ...podcast.feed_reconciliation, status: "unavailable", attempted_at: new Date().toISOString() },
    next_fetch_at: new Date(Date.now() + backoffMin * 60_000).toISOString(),
  };
  if (isDeadCode && next >= DEAD_THRESHOLD) {
    upd.crawl_state = "dead";
  } else if (next >= QUARANTINE_THRESHOLD) {
    upd.crawl_state = "quarantined";
    upd.quarantined_until = new Date(Date.now() + QUARANTINE_DAYS * 86400_000).toISOString();
  }
  await supabase.from("podcasts").update(upd).eq("id", podcast.id);
}

/** Language sample: the latest released, non-excluded episodes (ingestion's own ordering policy). */
export function languageEpisodeSample<T extends { title: string; description?: string | null; published?: string | null }>(
  items: T[], exclusions: Parameters<typeof releasedFeedItems>[1], podcastId: string, now = Date.now(),
): { episode_titles: string[]; episode_descriptions: string[] } {
  const sample = releasedFeedItems(items as any[], exclusions, podcastId, now).slice(0, REEVAL_EPISODE_SAMPLE) as T[];
  return {
    episode_titles: sample.map((it) => it.title),
    episode_descriptions: sample.map((it) => String(it.description || "").replace(/<[^>]+>/g, " ").slice(0, 600)),
  };
}

export async function fetchOne(supabase: any, podcast: any, opts: { episodeCap?: number; fetchTimeoutMs?: number; upsertDuplicates?: boolean } = {}) {
  // Read authoritative current show state even when a caller selected a legacy column subset.
  const gate = await supabase.from("podcasts").select("language_decision,rss_url,publisher_feed_url").eq("id", podcast.id).maybeSingle();
  if (gate.error || !gate.data || gate.data.language_decision === "reject_foreign") {
    return { ok: false, error: gate.data?.language_decision === "reject_foreign" ? "foreign_show" : "language_state_unavailable", new: 0, duplicates: 0, items: 0 };
  }
  const infostartNews = isInfostartNewsSource(podcast.id, podcast.rss_url, gate.data.rss_url);
  if (infostartNews && (!isInfostartNewsFeed(podcast.rss_url) || !isInfostartNewsFeed(gate.data.rss_url))) {
    return {ok:false,error:"infostart_news_source_changed",new:0,duplicates:0,items:0};
  }
  const episodeCap = Math.max(1, Math.min(500, opts.episodeCap ?? 30));
  const fetchTimeoutMs = Math.max(3_000, Math.min(20_000, opts.fetchTimeoutMs ?? 20_000));
  const upsertDuplicates = opts.upsertDuplicates !== false;
  if (!podcast.rss_url) {
    await supabase.from("podcasts").update({
      rss_status: "failed",
      last_fetched_at: new Date().toISOString(),
      last_fetch_error: "no rss_url configured",
    }).eq("id", podcast.id);
    return { ok: false, error: "no rss_url", new: 0, duplicates: 0, items: 0 };
  }

  // Suppress reingestion of duplicate show aliases without affecting canonical refreshes.
  if (podcast.rss_status === "inactive") {
    return { ok: true, skipped_alias: true, new: 0, duplicates: 0, items: 0 };
  }
  const { data: aliasMapping } = await supabase
    .from("podcast_canonical_mappings")
    .select("canonical_podcast_id")
    .eq("alias_podcast_id", podcast.id)
    .eq("status", "active")
    .maybeSingle();
  if (aliasMapping?.canonical_podcast_id) {
    return { ok: true, skipped_alias: true, canonical_podcast_id: aliasMapping.canonical_podcast_id, new: 0, duplicates: 0, items: 0 };
  }

  const normalizedFetchUrl = normalizeFeedUrlConservative(podcast.rss_url as string);
  if (normalizedFetchUrl && normalizedFetchUrl !== podcast.rss_url) {
    await recordRssUrlChange(supabase, podcast.id, podcast.rss_url, normalizedFetchUrl, "normalize_trailing_whitespace");
    podcast.rss_url = normalizedFetchUrl;
  }

  let xml = "";
  let respEtag: string | null = null;
  let respLastModified: string | null = null;
  let finalUrl = podcast.rss_url as string;

  try {
    const headers: Record<string, string> = { "User-Agent": "PodiverzumBot/1.0 (+https://podiverzum.hu)" };
    // A conditional success is not proof of publisher coverage. Verify a full
    // registered feed at least daily, within the existing poller (no new cron).
    const lastFullCheck = Date.parse(podcast.feed_reconciliation?.last_full_check_at || "");
    const requireFullCheck = Boolean(podcast.publisher_feed_url) || !Number.isFinite(lastFullCheck) || Date.now() - lastFullCheck >= 86400_000;
    if (!requireFullCheck && podcast.last_etag) headers["If-None-Match"] = podcast.last_etag;
    if (!requireFullCheck && podcast.last_modified) headers["If-Modified-Since"] = podcast.last_modified;

    const res = await fetch(finalUrl, {
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(fetchTimeoutMs),
    });

    finalUrl = normalizeFeedUrlConservative(res.url || finalUrl) || finalUrl;
    // A redirect into or out of this reviewed mixed-news feed must not silently
    // replace another podcast identity or acquire an unreviewed content policy.
    if (infostartNews !== isInfostartNewsFeed(finalUrl)) {
      return {ok:false,error:"infostart_news_redirect_requires_review",new:0,duplicates:0,items:0};
    }
    if (finalUrl !== podcast.rss_url) {
      await recordRssUrlChange(supabase, podcast.id, podcast.rss_url, finalUrl, "http_redirect");
      podcast.rss_url = finalUrl;
    }

    if (res.status === 304) {
      // Not modified — cheap success.
      await supabase.from("podcasts").update({
        rss_status: "active",
        last_fetched_at: new Date().toISOString(),
        last_fetch_error: null,
        last_fetch_new_count: 0,
        last_fetch_duplicate_count: 0,
        consecutive_failure_count: 0,
        next_fetch_at: null,
      }).eq("id", podcast.id);
      return { ok: true, new: 0, duplicates: 0, items: 0, not_modified: true };
    }

    if (res.status === 404 || res.status === 410) {
      await markFailure(supabase, podcast, `HTTP ${res.status}`, true);
      return { ok: false, error: `HTTP ${res.status}`, new: 0, duplicates: 0, items: 0 };
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    respEtag = res.headers.get("etag");
    respLastModified = res.headers.get("last-modified");
    xml = await res.text();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "fetch error";
    await markFailure(supabase, podcast, msg, false);
    return { ok: false, error: msg, new: 0, duplicates: 0, items: 0 };
  }

  // Extract channel image + new-feed-url + language from feed head
  let channelImage = "";
  let newFeedUrl = "";
  let channelLanguage = "";
  try {
    const head = xml.split(/<item\b|<entry\b/i)[0] || "";
    const itunesM = head.match(/<itunes:image\b[^>]*href\s*=\s*["']([^"']+)["']/i);
    const urlM = head.match(/<image\b[\s\S]*?<url>([\s\S]*?)<\/url>/i);
    channelImage = (itunesM?.[1] || urlM?.[1] || "").trim();
    const nfu = head.match(/<itunes:new-feed-url>([\s\S]*?)<\/itunes:new-feed-url>/i);
    if (nfu?.[1]) newFeedUrl = nfu[1].trim();
    const langM = head.match(/<language>([\s\S]*?)<\/language>/i);
    if (langM?.[1]) channelLanguage = normalizeRssLanguage(langM[1]);
  } catch { /* noop */ }

  if (newFeedUrl && newFeedUrl !== podcast.rss_url && !infostartNews && !isInfostartNewsFeed(newFeedUrl)) {
    await recordRssUrlChange(supabase, podcast.id, podcast.rss_url, newFeedUrl, "itunes_new_feed_url");
  }

  // Publisher fields (author / owner / copyright / link) feed refresh_podcast_publishers_v1.
  try {
    const meta = parseChannelMeta(xml);
    if (meta.author || meta.owner_name || meta.copyright || meta.channel_link || meta.owner_email_domain) {
      await supabase.from("podcast_channel_meta").upsert(
        { podcast_id: podcast.id, ...meta, updated_at: new Date().toISOString() },
        { onConflict: "podcast_id" },
      );
    }
  } catch { /* telemetry-grade: never blocks ingestion */ }

  let items: (ReturnType<typeof parseFeed>[number] & Partial<Pick<InfostartMediaItem,"publisherMediaAdmission"|"sourceYoutubeId">>)[] = [];
  let unprovedMediaItems=0;
  try {
    if (infostartNews) {
      const admitted=parseInfostartNewsMediaFeed(xml,podcast.image_url || channelImage || undefined);
      items=admitted.items;
      unprovedMediaItems=admitted.unproved;
    } else items = parseFeed(xml, podcast.image_url || channelImage || undefined);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "parse error";
    await markFailure(supabase, podcast, `parse: ${msg}`, false);
    return { ok: false, error: msg, new: 0, duplicates: 0, items: 0 };
  }

  // Language follows the feed that was actually read: its real <language> (English
  // included) plus channel text and a bounded sample of raw primary-feed episodes.
  // Only reached on a full successful parse; 304s and failures never get here, so
  // they cannot change a stored decision. Human corrections are left untouched.
  // Removed-item rules are read once here; ingestion below uses the same rows.
  const { data: exclusions, error: exclusionError } = await supabase.from("episode_ingest_exclusions")
    .select("podcast_id,guid,asset_id,old_slug").eq("podcast_id", podcast.id);
  if (exclusionError) return { ok: false, error: "exclusion lookup failed", new: 0, duplicates: 0, items: 0 };
  const channelText = parseChannelText(xml);
  const languageReeval = await applyLanguageReevaluation(supabase, podcast.id, {
    rss_language: channelLanguage,
    channel_title: channelText.title,
    channel_description: channelText.description,
    // Same released / newest-first policy as ingestion, on the primary feed only: an
    // oldest-first feed or a scheduled, not yet released item must not decide the language.
    ...languageEpisodeSample(items, exclusions || [], podcast.id),
  });
  if (languageReeval.decision === "reject_foreign" || ["state_unavailable", "write_failed", "decision_changed_concurrently", "error"].includes(languageReeval.reason)) {
    return { ok: false, error: "language_gate_not_eligible", new: 0, duplicates: 0, items: 0 };
  }
  if (languageReeval.language) podcast.language = languageReeval.language;

  // An owner-registered native full-episode playlist supplements (never replaces)
  // the primary audio feed. No visitor URL, platform audio extraction or paid call.
  const videoOnlyGuids = new Set<string>();
  // A news feed registered as supplemental is never an episode playlist.
  // Check both the caller's selected value and the authoritative current value;
  // do not reject the legitimate primary show or interpret this as a failed feed.
  const authoritativeSupplemental=gate.data.publisher_feed_url !== undefined ? gate.data.publisher_feed_url : podcast.publisher_feed_url;
  const normalizedSupplemental=verifiedNativePlaylistFeed(authoritativeSupplemental);
  const ignoredNewsSupplemental=[podcast.publisher_feed_url,gate.data.publisher_feed_url,normalizedSupplemental].some(isInfostartNewsFeed);
  const supplementalFeed=ignoredNewsSupplemental ? null : normalizedSupplemental;
  let supplementalStatus: string | null = ignoredNewsSupplemental ? "ignored_mixed_news" : null;
  if (authoritativeSupplemental && !ignoredNewsSupplemental) {
    supplementalStatus = "unavailable";
    if (supplementalFeed && !infostartNews) {
      try {
        const response = await fetch(supplementalFeed, { redirect: "error", signal: AbortSignal.timeout(fetchTimeoutMs) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (isInfostartNewsFeed(response.url)) {
          supplementalStatus = "ignored_mixed_news";
          throw new Error("mixed news supplemental redirect");
        }
        const publisherItems = parseFeed(await response.text(), podcast.image_url || undefined);
        for (const item of publisherItems.slice(0, 60)) {
          if (!/^yt:video:[A-Za-z0-9_-]{11}$/.test(item.guid) || item.audio_url) continue;
          const videoId = item.guid.slice("yt:video:".length);
          if (item.link !== `https://www.youtube.com/watch?v=${videoId}`) continue;
          videoOnlyGuids.add(item.guid);
          items.push(item);
        }
        supplementalStatus = "available";
      } catch { /* Primary-feed availability must not disguise supplemental failure. */ }
    }
  }

  // Newest first, so a feed ordered oldest-first still yields its new episodes within the cap.
  // Filter before the cap and before side effects (AI/indexing/email). DB trigger also
  // protects other writers/backfills and a rule added during this fetch.
  // Ordinary polls inspect a bounded wider window, then insert only their
  // existing new-item cap: older missing items cannot be trapped behind known ones.
  const beforeGondolaFilterCount = items.length;
  items = filterGondolaNewsCandidates(podcast.id, items);
  const excludedGondolaNewsItems = beforeGondolaFilterCount - items.length;
  const sliced = releasedFeedItems(items, exclusions || [], podcast.id)
    .slice(0, upsertDuplicates ? episodeCap : Math.max(60, episodeCap));
  const linkCounts = countLinks(items);

  const candidates = sliced.map((it) => {
    const slugBase = slugify(it.title);
    const slugSuffix = it.guid
      ? it.guid.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase() || "x"
      : (it.published ? new Date(it.published).getTime().toString(36) : Math.random().toString(36).slice(2, 8));
    const slug = `${slugBase}-${slugSuffix}`;
    return { it, slug };
  });

  const guids = Array.from(new Set(candidates.map((c) => c.it.guid).filter(Boolean) as string[]));
  const links = Array.from(new Set(candidates.filter((c) => linkIdentifiesItem(c.it, linkCounts)).map((c) => c.it.link) as string[]));
  const pubDates = infostartNews ? [] : Array.from(new Set(candidates.map((c) => c.it.published).filter(Boolean) as string[]));

  const dedupQueries: Promise<any>[] = [];
  if (guids.length) dedupQueries.push(supabase.from("episodes").select("guid, slug").eq("podcast_id", podcast.id).in("guid", guids));
  if (links.length) dedupQueries.push(supabase.from("episodes").select("episode_url, slug").eq("podcast_id", podcast.id).in("episode_url", links));
  if (pubDates.length) dedupQueries.push(supabase.from("episodes").select("title, published_at, slug").eq("podcast_id", podcast.id).in("published_at", pubDates));

  const dedupResults = await Promise.all(dedupQueries);
  if (dedupResults.some(result => result.error)) {
    await supabase.from("podcasts").update({ feed_reconciliation: {
      ...podcast.feed_reconciliation, status: "unverified", attempted_at: new Date().toISOString(),
    } }).eq("id", podcast.id);
    return { ok: false, error: "feed identity lookup failed", new: 0, duplicates: 0, items: items.length };
  }
  const existingGuids = new Set<string>();
  const existingLinks = new Set<string>();
  const existingTitlePub = new Set<string>();
  const existingSlugByGuid = new Map<string, string>();
  const existingSlugByLink = new Map<string, string>();
  const existingSlugByTitlePub = new Map<string, string>();
  let qi = 0;
  if (guids.length) {
    (dedupResults[qi++]?.data || []).forEach((r: any) => {
      const g = typeof r.guid === "string" ? r.guid.trim() : "";
      if (!g) return;
      existingGuids.add(g);
      if (r.slug && !existingSlugByGuid.has(g)) existingSlugByGuid.set(g, r.slug);
    });
  }
  if (links.length) {
    (dedupResults[qi++]?.data || []).forEach((r: any) => {
      if (!r.episode_url) return;
      existingLinks.add(r.episode_url);
      if (r.slug && !existingSlugByLink.has(r.episode_url)) existingSlugByLink.set(r.episode_url, r.slug);
    });
  }
  if (pubDates.length) {
    (dedupResults[qi++]?.data || []).forEach((r: any) => {
      const key = titlePublishedKey(r.title, r.published_at);
      existingTitlePub.add(key);
      if (r.slug && !existingSlugByTitlePub.has(key)) existingSlugByTitlePub.set(key, r.slug);
    });
  }

  // Prefetch placeholder merge: for podcasts where a `bible-prefetch`-style edge
  // pre-creates "{N}-nap" rows a few hours before the RSS drops, we merge the
  // real audio into that placeholder row (keeping its id + slug) so the URL Google
  // just indexed stays stable. Match by day-number prefix in the incoming title.
  const dayRe = /^\s*(\d{1,3})\.\s*nap\b/i;
  const { data: placeholderRows } = await supabase
    .from("episodes")
    .select("id, slug, guid")
    .eq("podcast_id", podcast.id)
    .eq("is_prefetch_placeholder", true)
    .is("audio_url", null);
  const placeholderByDay = new Map<number, { id: string; slug: string }>();
  for (const r of (placeholderRows || []) as any[]) {
    const m = String(r.slug || "").match(/^(\d{1,3})-nap/);
    if (m) placeholderByDay.set(parseInt(m[1], 10), { id: r.id, slug: r.slug });
  }
  const consumedPlaceholderIds = new Set<string>();

  // Day-numbered series ("217. nap") must never end up with two URLs for the same
  // day: an already-merged placeholder plus a fresh RSS insert cannibalised each
  // other in Google. Index every existing day number so a second pass updates the
  // canonical row instead of inserting a twin.
  const { data: dayRows } = await supabase
    .from("episodes")
    .select("id, slug, title")
    .eq("podcast_id", podcast.id)
    .like("slug", "%-nap%");
  const existingByDay = new Map<number, { id: string; slug: string }>();
  for (const r of (dayRows || []) as any[]) {
    const m = String(r.slug || "").match(/^(\d{1,3})-nap/);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    const prev = existingByDay.get(n);
    // Prefer the shortest slug ("217-nap") — that is the URL Google already indexed.
    if (!prev || String(r.slug).length < prev.slug.length) existingByDay.set(n, { id: r.id, slug: r.slug });
  }
  const dayUpdateIds = new Set<string>();


  let newCount = 0, duplicates = 0;
  const rowsToUpsert: any[] = [];
  const placeholderUpdates: Array<{ id: string; patch: any }> = [];
  const expectedSlugs = new Set<string>();
  for (const { it, slug } of candidates) {
    const trimmedGuid = typeof it.guid === "string" ? it.guid.trim() : "";
    const matchedSlug =
      (trimmedGuid && existingSlugByGuid.get(trimmedGuid)) ||
      (linkIdentifiesItem(it, linkCounts) && it.link && existingSlugByLink.get(it.link)) ||
      (!infostartNews && it.published && existingSlugByTitlePub.get(titlePublishedKey(it.title, it.published))) ||
      null;
    const isDup =
      (trimmedGuid && existingGuids.has(trimmedGuid)) ||
      (linkIdentifiesItem(it, linkCounts) && existingLinks.has(it.link)) ||
      (!infostartNews && it.published && existingTitlePub.has(titlePublishedKey(it.title, it.published)));
    expectedSlugs.add(matchedSlug || slug);
    if (!isDup && newCount >= episodeCap) continue;

    // Check placeholder match by day number BEFORE dedupe (placeholder guid intentionally
    // differs from the real RSS guid, so the guid-based dedupe would miss it).
    const dayMatch = infostartNews ? null : it.title.match(dayRe);
    const dayNum = dayMatch ? parseInt(dayMatch[1], 10) : null;
    const ph = dayNum != null ? placeholderByDay.get(dayNum) : undefined;
    if (ph && !consumedPlaceholderIds.has(ph.id)) {
      consumedPlaceholderIds.add(ph.id);
      newCount++;
      const patch: any = {
        title: it.title,
        description: (it.description || "").slice(0, 12000),
        published_at: it.published,
        audio_url: it.audio_url || null,
        episode_url: it.link || null,
        image_url: it.image || null,
        guid: it.guid || null,
        is_prefetch_placeholder: false,
        display_title: null, // clear the "ma este 01:00-kor" preview title
      };
      if (it.duration_seconds && it.duration_seconds > 0) patch.duration_seconds = it.duration_seconds;
      placeholderUpdates.push({ id: ph.id, patch });
      continue; // do NOT insert a duplicate row for this episode
    }

    // Same day number already exists (e.g. an earlier merged placeholder): refresh that
    // row instead of creating a duplicate URL for the same reading day.
    if (dayNum != null) {
      const twin = existingByDay.get(dayNum);
      if (twin && !dayUpdateIds.has(twin.id)) {
        dayUpdateIds.add(twin.id);
        duplicates++;
        const patch: any = {
          title: it.title,
          description: (it.description || "").slice(0, 12000),
          published_at: it.published,
          episode_url: it.link || null,
          guid: it.guid || null,
          is_prefetch_placeholder: false,
        };
        if (it.audio_url) patch.audio_url = it.audio_url;
        if (it.image) patch.image_url = it.image;
        if (it.duration_seconds && it.duration_seconds > 0) patch.duration_seconds = it.duration_seconds;
        placeholderUpdates.push({ id: twin.id, patch });
        continue;
      }
    }

    if (isDup) duplicates++; else newCount++;
    if (isDup && (infostartNews || !upsertDuplicates || videoOnlyGuids.has(trimmedGuid))) continue;

    // Preserve the existing canonical/reassigned slug when reconciling an already-known item
    // (e.g. a reassigned unique episode later re-emitted by the canonical feed) so upserting
    // on (podcast_id, slug) updates in place instead of creating a twin row.
    const row: any = {
      podcast_id: podcast.id,
      title: it.title,
      slug: matchedSlug || slug,
      description: (it.description || "").slice(0, 12000),
      published_at: it.published,
      audio_url: it.audio_url || null,
      episode_url: it.link || null,
      image_url: it.image || null,
      guid: it.guid || null,
    };
    if (videoOnlyGuids.has(trimmedGuid)) row.youtube_url = it.link;
    if (infostartNews && it.publisherMediaAdmission) {
      row.publisher_media_admission_v1=it.publisherMediaAdmission;
      if (it.sourceYoutubeId) {
        row.youtube_url=it.publisherMediaAdmission.media_url;
        row.youtube_video_id=it.sourceYoutubeId;
      }
    }
    // Only write duration when the feed actually provides itunes:duration —
    // otherwise an upsert would wipe out values we already backfilled from
    // Spotify / YouTube / transcript sources.
    if (it.duration_seconds && it.duration_seconds > 0) {
      row.duration_seconds = it.duration_seconds;
    }
    rowsToUpsert.push(row);
  }

  // Apply placeholder merges (small N, one UPDATE per row is fine).
  const mergedSlugs: string[] = [];
  for (const { id, patch } of placeholderUpdates) {
    const { error: upErr } = await supabase.from("episodes").update(patch).eq("id", id);
    if (upErr) {
      console.warn(`[fetch-one] placeholder merge failed for ${id}: ${upErr.message}`);
    } else {
      const ph = [...placeholderByDay.values()].find((v) => v.id === id);
      if (ph?.slug) mergedSlugs.push(ph.slug);
    }
  }

  // When a prefetch placeholder just received its real audio, immediately ping
  // Google Indexing + IndexNow so the now-substantive URL gets re-crawled fast.
  if (mergedSlugs.length && podcast.slug) {
    const site = "https://podiverzum.hu";
    const urls = mergedSlugs.map((s) => `${site}/podcast/${podcast.slug}/${s}`);
    try {
      await Promise.allSettled([
        supabase.functions.invoke("google-indexing-submit", { body: { urls } }),
        supabase.functions.invoke("indexnow-submit", { body: { urls } }),
      ]);
      console.log(`[fetch-one] indexing pinged for merged placeholders: ${urls.join(", ")}`);
    } catch (e) {
      console.warn(`[fetch-one] indexing ping failed: ${(e as Error).message}`);
    }
  }


  if (rowsToUpsert.length) {
    // Dedupe within this batch by (podcast_id, slug) — feeds occasionally
    // emit duplicate slugs which trigger Postgres "ON CONFLICT cannot affect row a second time".
    const seenSlugs = new Set<string>();
    const deduped: any[] = [];
    for (const r of rowsToUpsert) {
      if (seenSlugs.has(r.slug)) continue;
      seenSlugs.add(r.slug);
      deduped.push(r);
    }
    // Chunk upserts to avoid statement_timeout on large feeds (1000+ episodes).
    const CHUNK = 200;
    for (let i = 0; i < deduped.length; i += CHUNK) {
      const slice = deduped.slice(i, i + CHUNK);
      const { data: written, error: upErr } = await supabase.from("episodes").upsert(slice, { onConflict: "podcast_id,slug" }).select("slug");
      if (upErr) {
        await markFailure(supabase, podcast, `upsert: ${upErr.message}`, false);
        return { ok: false, error: upErr.message, new: 0, duplicates: 0, items: items.length };
      }
      if ((written || []).length !== slice.length) return { ok:false,error:"episode_ingest_skipped",new:0,duplicates:0,items:items.length };
    }

    const currentGate=await supabase.from("podcasts").select("language_decision").eq("id",podcast.id).maybeSingle();
    if (currentGate.error || !currentGate.data || currentGate.data.language_decision==="reject_foreign") {
      return {ok:false,error:"language_gate_changed",new:0,duplicates:0,items:items.length};
    }

    // Fire per-subscriber email notifications for newly-added episodes.
    // Only runs when the podcast has opt-in flag `notify_new_episodes = true`
    // and only for slugs that were NOT previously in the DB (true new episodes).
    if (currentGate.data.language_decision === 'accept_hungarian' && podcast?.notify_new_episodes && newCount > 0) {
      try {
        const newSlugs = candidates
          .filter(({ it, slug }) => {
            const dup =
              (it.guid && existingGuids.has(it.guid)) ||
              (it.link && existingLinks.has(it.link)) ||
              (!infostartNews && it.published && existingTitlePub.has(titlePublishedKey(it.title, it.published)));
            return !dup;
          })
          .map((c) => c.slug);
        if (newSlugs.length > 0) {
          await notifyPodcastSubscribers(supabase, podcast, newSlugs);
          // Fire-and-forget instant Google discovery pipeline for whitelisted
          // podcasts (Fábry Kornél etc.): the goal is to rank #1 on
          // "<host> <N>. nap"-style queries within minutes of the drop, not
          // wait for the daily indexing cron. Sends the episode URLs to
          // Google Indexing API + IndexNow (Bing/Yandex) and refreshes the
          // episodes sitemap so news-sitemap.xml picks them up too.
          try {
            await instantIndexEpisodes(podcast, newSlugs);
          } catch (e) {
            console.error("instantIndexEpisodes failed", (e as Error)?.message);
          }
        }
      } catch (e) {
        console.error("notifyPodcastSubscribers failed", (e as Error)?.message);
      }
    }
  }

  // Read back the bounded candidate identities; an insert attempt is not coverage.
  const { data: coveredRows, error: coverageError } = expectedSlugs.size
    ? await supabase.from("episodes").select("slug").eq("podcast_id", podcast.id).in("slug", [...expectedSlugs])
    : { data: [], error: null };
  const coveredSlugs = new Set((coveredRows || []).map((row: any) => row.slug));
  const missingItems = [...expectedSlugs].filter(slug => !coveredSlugs.has(slug)).length;
  const feedReconciliation = {
    status: feedReconciliationStatus(missingItems, Boolean(coverageError) || supplementalStatus === "unavailable"),
    supplemental_status: supplementalStatus,
    scope: "bounded_registered_feed_items", checked_items: candidates.length, missing_items: missingItems,
    publisher_latest_title: sliced[0]?.title || null, publisher_latest_at: sliced[0]?.published || null,
    last_full_check_at: new Date().toISOString(),
    ...(infostartNews ? {media_admission:"positive_publisher_media_only",unproved_media_items:unprovedMediaItems} : {}),
    ...(excludedGondolaNewsItems > 0 ? {excluded_gondola_news_items: excludedGondolaNewsItems} : {}),
  };
  const update: any = {
    rss_status: "active",
    last_fetched_at: new Date().toISOString(),
    last_fetch_error: null,
    last_fetch_new_count: newCount,
    last_fetch_duplicate_count: duplicates,
    feed_reconciliation: feedReconciliation,
    consecutive_failure_count: 0,
    quarantined_until: null,
    next_fetch_at: null,
  };
  if (respEtag) update.last_etag = respEtag;
  if (respLastModified) update.last_modified = respLastModified;
  if (!podcast.image_url && channelImage) update.image_url = channelImage;

  // crawl_state lifecycle: only transition forward from staged → light_indexed.
  // full_backfilled / incremental_refresh transitions are handled by deep-hydrate-runner.
  if (podcast.crawl_state === "staged" || podcast.crawl_state === "quarantined" || podcast.crawl_state === "dead") {
    update.crawl_state = "light_indexed";
  }

  await supabase.from("podcasts").update(update).eq("id", podcast.id);

  return { ok: true, new: newCount, duplicates, items: items.length, feed_reconciliation: feedReconciliation, language_reeval: languageReeval };
}

// ---------------------------------------------------------------------------
// Notify email subscribers about newly-added episodes for a podcast.
// Invoked from the main fetch flow only when `podcast.notify_new_episodes = true`.
// Fires per-recipient sends via the shared send-transactional-email edge fn,
// which enqueues to pgmq for retry-safe delivery. Idempotent per (episode, email).
// ---------------------------------------------------------------------------
async function notifyPodcastSubscribers(supabase: any, podcast: any, newSlugs: string[]) {
  if (!newSlugs.length) return;

  // Fetch the newly-added episodes (id, slug, title, description, published_at)
  const { data: newEps } = await supabase
    .from("episodes")
    .select("id, slug, title, description, published_at")
    .eq("podcast_id", podcast.id)
    .in("slug", newSlugs);
  if (!newEps || newEps.length === 0) return;

  // Only notify about episodes published within the last 14 days — protects
  // against backfills / late-added archive items spamming subscribers.
  const cutoffMs = Date.now() - 14 * 86400_000;
  const freshEps = newEps.filter((e: any) => {
    if (!e.published_at) return true;
    const t = Date.parse(e.published_at);
    return Number.isFinite(t) && t >= cutoffMs;
  });
  if (freshEps.length === 0) return;

  // Load active subscribers
  const { data: subs } = await supabase
    .from("podcast_email_subscriptions")
    .select("email, unsubscribe_token")
    .eq("podcast_id", podcast.id)
    .is("unsubscribed_at", null);
  if (!subs || subs.length === 0) return;

  const podcastTitle = podcast.display_title || podcast.title || "";
  const podcastSlug = podcast.slug;
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  for (const ep of freshEps) {
    const episodeUrl = `https://podiverzum.hu/podcast/${podcastSlug}/${ep.slug}`;
    const publishedAt = ep.published_at ? String(ep.published_at).slice(0, 10) : "";

    for (const sub of subs) {
      const unsubscribeUrl = `https://podiverzum.hu/leiratkozas-podcast?token=${encodeURIComponent(sub.unsubscribe_token)}`;
      const idempotencyKey = `new-ep-${ep.id}-${sub.unsubscribe_token.slice(0, 12)}`;
      try {
        await fetch(`${supabaseUrl}/functions/v1/send-transactional-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceKey}`,
            apikey: serviceKey,
          },
          body: JSON.stringify({
            templateName: "new-episode-notification",
            recipientEmail: sub.email,
            idempotencyKey,
            templateData: {
              podcastTitle,
              episodeTitle: ep.title,
              episodeUrl,
              episodeDescription: ep.description || "",
              publishedAt,
              unsubscribeUrl,
            },
          }),
        });
      } catch (e) {
        console.error("send-transactional-email invoke failed", (e as Error)?.message);
      }
    }
  }

  // Update last_sent_at for observability
  try {
    await supabase
      .from("podcast_email_subscriptions")
      .update({ last_sent_at: new Date().toISOString() })
      .eq("podcast_id", podcast.id)
      .is("unsubscribed_at", null);
  } catch { /* noop */ }
}

// ---------------------------------------------------------------------------
// Instant indexing pipeline for whitelisted podcasts.
// Fires the moment new episodes are ingested from RSS — no waiting for the
// daily google-indexing cron. Used for daily-cadence series like the Fábry
// Kornél "Biblia egy év alatt" podcast where being #1 on Google within an
// hour of the drop is the whole win.
// ---------------------------------------------------------------------------
async function instantIndexEpisodes(podcast: any, newSlugs: string[]) {
  if (!newSlugs.length) return;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return;

  const urls = newSlugs.map(
    (slug) => `https://podiverzum.hu/podcast/${podcast.slug}/${slug}`,
  );
  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
  };

  // 1) Google Indexing API — direct URL_UPDATED ping. Requires the
  //    GOOGLE_INDEXING_SA_JSON secret; the function no-ops without it.
  //    Capped at 200/day per property (Google quota); we send ≤ 5 URLs per
  //    drop, so the daily budget is never a concern from this path.
  const googlePromise = fetch(`${supabaseUrl}/functions/v1/google-indexing-submit`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ urls: urls.slice(0, 10) }),
  }).catch((e) => console.error("google-indexing-submit failed", (e as Error)?.message));

  // 2) IndexNow — Bing / Yandex / DuckDuckGo. Free, unmetered.
  const indexnowPromise = fetch(`${supabaseUrl}/functions/v1/indexnow-submit`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ urls }),
  }).catch((e) => console.error("indexnow-submit failed", (e as Error)?.message));

  // 3) Refresh the episodes sitemap so news-sitemap.xml sees the new URLs
  //    on the next crawler visit (Google News favours sitemap-listed items).
  const sitemapPromise = fetch(
    `${supabaseUrl}/functions/v1/refresh-sitemap?type=episodes`,
    { method: "POST", headers: authHeaders },
  ).catch((e) => console.error("refresh-sitemap failed", (e as Error)?.message));

  await Promise.allSettled([googlePromise, indexnowPromise, sitemapPromise]);
  console.log(
    `instantIndexEpisodes: pinged ${urls.length} URL(s) for podcast=${podcast.slug}`,
  );
}
