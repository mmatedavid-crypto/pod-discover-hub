import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import { Apple, Music, Youtube, Globe, Activity, AlertTriangle, Mic, Search, X, Play, Pause, Headphones, CalendarDays, Library, ArrowRight, ExternalLink, type LucideIcon } from "lucide-react";
import { PodcastCover } from "@/components/PodcastCover";
import PersonAvatar from "@/components/PersonAvatar";
import { setSeo, ogImageUrl, breadcrumbJsonLd } from "@/lib/seo";
import NotFoundState from "@/components/NotFoundState";
import { stripHtml, snippet } from "@/lib/text";
import { PodcastDetailSkeleton } from "@/components/Skeletons";
import { SimilarPodcasts } from "@/components/SimilarPodcasts";
import { SharePanel } from "@/components/SharePanel";
import { freshnessOf, relativeTime } from "@/lib/freshness";
import { PodcastEntitiesCompact } from "@/components/PodcastEntitiesCompact";
import { topEntitiesFrom } from "@/lib/aggregateEntities";
import { categoryHref, categoryLabel } from "@/lib/categoryLabels";
import { PodcastFollow } from "@/components/PodcastFollow";
import { PodcastNewEpisodeSubscribe } from "@/components/PodcastNewEpisodeSubscribe";
import { useSmartPlayer } from "@/components/smart-player/SmartPlayerProvider";
import { playableAudioUrl } from "@/lib/playerAudio";
import { playbackAlternative, playbackPageUrl } from "@/lib/playerFallback";
import { formatActiveShowTrial } from "../../supabase/functions/_shared/podcast-active-trial";
import { reviewedShowIntent } from "../../supabase/functions/_shared/reviewed-show-intent";
import { ANNUAL_ARCHIVE_MIN_EPISODES, podcastYearArchivePath } from "../../supabase/functions/_shared/podcast-annual-archive";
import { sanitizeHungarianPublicText } from "@/lib/publicTextLanguage";
import { pickEpisodeDescription } from "@/lib/episodeText";
import ListLoadError from "@/components/ListLoadError";
import { fetchPodcastPublisher, type PublisherRef } from "@/lib/podcastPublisher";

type HostRow = { id?: string; slug?: string; name: string; image_url?: string | null };

const PODCAST_SEO_CTA = "Hallgasd ingyen, regisztráció nélkül a Podiverzumon.";
const PODCAST_SEO_DESCRIPTION_MAX = 160;
const PODCAST_EPISODE_INITIAL_RENDER_COUNT = 20;
const PODCAST_EPISODE_RENDER_STEP = 20;

function firstSentence(value?: string | null): string {
  const text = stripHtml(sanitizeHungarianPublicText(value || ""))
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  const sentence = text.match(/^(.{40,260}?[.!?])(?:\s|$)/)?.[1]?.trim();
  return sentence || snippet(text, 180);
}

function podcastSeoDescription(baseDesc: string, entityLines: string[]): string {
  // Lead with the headphone glyph so the SERP snippet reads as listenable audio,
  // and keep the CTA short so most of the 160 chars carry real show context.
  const PREFIX = "🎧 ";
  const ctaBudget = PODCAST_SEO_CTA.length + 1 + PREFIX.length;
  const contextBudget = Math.max(60, PODCAST_SEO_DESCRIPTION_MAX - ctaBudget);
  const context = snippet([baseDesc, ...entityLines].filter(Boolean).join(" "), contextBudget);
  return (PREFIX + [context, PODCAST_SEO_CTA].filter(Boolean).join(" ")).slice(0, PODCAST_SEO_DESCRIPTION_MAX);
}

function isSafeHostPerson(p: any): boolean {
  if (!p || p.is_public !== true || p.is_indexable !== true) return false;
  if (!["indexable", "manual_approved", "active", null, undefined].includes(p.activation_status)) return false;
  if (["hide", "reject"].includes(p.ai_recommended_action || "")) return false;
  if (["needs_human_review", "duplicate_candidate"].includes(p.ai_review_status || "")) return false;
  if (p.identity_status === "split_resolved") return false;
  const trustedWiki = p.wikipedia_match_status === "verified" && Number(p.wikipedia_match_confidence || 0) >= 0.8;
  const temporalTopicOnly = p.has_archival_evidence !== true && p.manual_approved !== true && (
    p.is_deceased === true
    || p.is_historical === true
    || p.persona === "historical"
    || p.date_of_death
    || p.is_living === false
  );
  if (temporalTopicOnly) return false;
  if (p.identity_ambiguous && !p.manual_approved && !trustedWiki) return false;
  return true;
}

// Smaller pages + one retry per page: a single transient statement timeout used
// to abort the whole list, which rendered as "ennek a podcastnak nincs epizódja".
async function fetchAllEpisodes(podcastId: string): Promise<{ rows: any[]; failed: boolean }> {
  const PAGE = 300;
  const SELECT = "id,title,display_title,slug,published_at,is_prefetch_placeholder,ai_summary,summary,description,audio_url,audio_health_status,audio_manual_override,image_url,episode_url,spotify_url,apple_url,youtube_url,topics,people,companies,tickers,ingredients"
    // Same-show duplicate aliases come back flagged in the same request and are skipped below;
    // their old URLs redirect to the kept episode (resolve_podcast_redirect_v1).
    + ",alias_map:episode_canonical_mappings!episode_canonical_mappings_alias_episode_id_fkey(status)";
  let from = 0;
  const all: any[] = [];
  const nowMs = Date.now();
  for (let i = 0; i < 40; i++) {
    let data: any[] | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await supabase
        .from("episodes")
        .select(SELECT)
        .eq("podcast_id", podcastId)
        .order("published_at", { ascending: false, nullsFirst: false })
        .range(from, from + PAGE - 1);
      if (!res.error && res.data) { data = res.data as any[]; break; }
    }
    if (!data) return { rows: all, failed: all.length === 0 };
    for (const row of data) {
      if (row.is_prefetch_placeholder === true) continue;
      if (row.alias_map?.status === "active") continue;
      if (row.published_at) {
        const ts = Date.parse(row.published_at);
        if (Number.isFinite(ts) && ts > nowMs) continue;
      }
      all.push(row);
    }
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return { rows: all, failed: false };
}

async function fetchHosts(podcastId: string, manualNames: string[]): Promise<HostRow[]> {
  const [aiRes, manualRes, mentionsRes] = await Promise.all([
    supabase
      .from("person_podcast_map")
      .select("people:person_id(id, slug, name, image_url, is_public, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count)")
      .eq("podcast_id", podcastId)
      .eq("role", "host"),
    manualNames.length
      ? supabase.from("people").select("id, slug, name, image_url, is_public, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count").in("name", manualNames)
      : Promise.resolve({ data: [] as any[] }),
    // AI per-episode host mentions — aggregate to find recurring hosts
    supabase
      .from("person_episode_mentions")
      .select("person_id, people:person_id(id, slug, name, image_url, is_public, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count)")
      .eq("podcast_id", podcastId)
      .eq("mention_type", "host")
      .limit(2000),
  ]);
  const aiHosts = ((aiRes.data || []) as any[])
    .map((r) => r.people)
    .filter(isSafeHostPerson) as Array<{ id: string; slug: string; name: string; image_url: string | null }>;
  const manualPeople = ((manualRes.data || []) as any[]).filter(isSafeHostPerson) as Array<{ id: string; slug: string; name: string; image_url: string | null }>;

  // Aggregate mentions: only keep people with 2+ host-episodes → clearly the host
  const mentionTally = new Map<string, { count: number; person: any }>();
  for (const row of ((mentionsRes.data || []) as any[])) {
    if (!row.person_id || !isSafeHostPerson(row.people)) continue;
    const cur = mentionTally.get(row.person_id) || { count: 0, person: row.people };
    cur.count++;
    mentionTally.set(row.person_id, cur);
  }
  const mentionHosts = [...mentionTally.values()]
    .filter((v) => v.count >= 2)
    .sort((a, b) => b.count - a.count)
    .map((v) => v.person) as Array<{ id: string; slug: string; name: string; image_url: string | null }>;

  const result: HostRow[] = [];
  const seen = new Set<string>();
  const nameSeen = new Set<string>();
  const pushPerson = (h: { id?: string; slug?: string; name: string; image_url?: string | null }) => {
    if (h.id && seen.has(h.id)) return;
    const nameKey = h.name.toLowerCase();
    if (nameSeen.has(nameKey)) return;
    if (h.id) seen.add(h.id);
    nameSeen.add(nameKey);
    result.push(h as HostRow);
  };
  // Manual first (preserves admin-curated order)
  for (const name of manualNames) {
    const match = manualPeople.find((m) => m.name.toLowerCase() === name.toLowerCase());
    if (match) pushPerson(match);
    else pushPerson({ name });
  }
  // AI host (person_podcast_map)
  for (const h of aiHosts) pushPerson(h);
  // AI per-episode mentions (recurring host)
  for (const h of mentionHosts) pushPerson(h);
  return result;
}

export default function PodcastDetail() {
  const { podcastSlug } = useParams();
  return <PodcastChannel key={podcastSlug} podcastSlug={podcastSlug} />;
}

function PodcastChannel({ podcastSlug }: { podcastSlug?: string }) {
  const [loadFailed, setLoadFailed] = useState(false);
  const [aliasRedirectTo, setAliasRedirectTo] = useState<string | null>(null);
  const [p, setP] = useState<any>(null);
  const [eps, setEps] = useState<any[]>([]);
  const [archiveYears, setArchiveYears] = useState<Array<{ year: number; count: number }>>([]);
  const [hosts, setHosts] = useState<HostRow[]>([]);
  const [publisher, setPublisher] = useState<PublisherRef | null>(null);
  const [loading, setLoading] = useState(true);
  // Distinguish "no episodes" from "loading failed" (DB timeout under load).
  const [epsError, setEpsError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Channel-scoped episode search, shown right under the podcast header.
  const [episodeQuery, setEpisodeQuery] = useState("");
  const { play, toggle, currentEpisode, isPlaying } = useSmartPlayer();

  useEffect(() => {
    if (!podcastSlug) return;
    let cancelled = false;
    setLoadFailed(false);
    (async () => {
      setLoading(true);
      setAliasRedirectTo(null);
      const { data: redirRows } = await (supabase as any).rpc("resolve_podcast_redirect_v1", {
        p_podcast_slug: podcastSlug,
        p_episode_slug: null,
        p_year: null,
        p_page: null,
      });
      if (cancelled) return;
      const redir = Array.isArray(redirRows) ? redirRows[0] : redirRows;
      if (typeof redir?.redirect_path === "string" && redir.redirect_path && redir.redirect_path !== `/podcast/${podcastSlug}`) {
        setAliasRedirectTo(redir.redirect_path);
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.from("podcasts").select("*").eq("slug", podcastSlug).maybeSingle();
      if (cancelled) return;
      if (error) throw error;
      const isForeignRejected = (podcast: any) => ["reject_foreign", "confirmed_foreign", "reject_non_hungarian"].includes(String(podcast?.language_decision || ""));
      if (!data || isForeignRejected(data)) {
        setP(null);
        setEps([]);
        setArchiveYears([]);
        setHosts([]);
        setLoading(false);
        return;
      }
      if (data) {
        const manualHostNames = (data.hosts || []) as string[];
        const [resolvedHosts, episodeResult, pub, archiveYearsRes] = await Promise.all([
          fetchHosts(data.id, manualHostNames),
          fetchAllEpisodes(data.id),
          fetchPodcastPublisher(data.id).catch(() => null),
          (supabase as any).rpc("get_podcast_archive_years_v1", {
            p_podcast_id: data.id,
            p_min_episodes: ANNUAL_ARCHIVE_MIN_EPISODES,
          }),
        ]);
        if (cancelled) return;
        // Publish a single snapshot, never an active show with a provisional zero count.
        setP(data);
        const allEps = episodeResult.rows;
        setHosts(resolvedHosts);
        setPublisher(pub);
        setEps(allEps);
        setEpsError(episodeResult.failed);
        const dbYears = ((archiveYearsRes?.data || []) as Array<{ year?: number; pub_year?: number; episode_count: number }>)
          .map((r) => ({ year: Number(r.year ?? r.pub_year), count: Number(r.episode_count) }))
          .filter((r) => Number.isFinite(r.year) && r.count >= ANNUAL_ARCHIVE_MIN_EPISODES)
          .sort((a, b) => b.year - a.year);
        setArchiveYears(dbYears);

        const cleanSummary = sanitizeHungarianPublicText(data.summary);
        const cleanDesc = sanitizeHungarianPublicText(data.description);
        const canonical = typeof window !== "undefined" ? `https://podiverzum.hu/podcast/${data.slug}` : undefined;
        const displayName = data.display_title || data.title;
        const hostNamesForSeo = resolvedHosts.map((h) => h.name);
        const hostLine = hostNamesForSeo.length
          ? `Műsorvezető: ${hostNamesForSeo.slice(0, 3).join(", ")}${hostNamesForSeo.length > 3 ? "…" : ""}.`
          : "";
        const topOrganizationNamesForSeo = topEntitiesFrom(allEps, "companies", "company", 3)
          .filter((entity) => entity.count >= 2)
          .map((entity) => entity.value);
        const organizationLine = topOrganizationNamesForSeo.length
          ? `Gyakori szervezet: ${topOrganizationNamesForSeo.slice(0, 2).join(", ")}.`
          : "";
        const safeSeoDescription = sanitizeHungarianPublicText(data.seo_description);
        const baseDesc = firstSentence(cleanDesc || cleanSummary || safeSeoDescription)
          || `${displayName} podcast epizódjai a Podiverzumon.`;
        const seoCategory = categoryLabel(data.category) || data.category;
        const isAcceptedHungarian = data.language_decision === "accept_hungarian";
        // Csak a szándékosan deaktivált műsor kerül ki az indexből; egy hibás
        // RSS feed nem érvényteleníti a meglévő magyar műsor-oldalt (2026-08-19).
        const noindex = !isAcceptedHungarian || data.rss_status === "inactive";
        const epCount = allEps.length;
        const epCountLabel = `${epCount} epizód`;
        const safeSeoTitle = sanitizeHungarianPublicText(data.seo_title);
        const activeTrial = formatActiveShowTrial({
          podcastSlug: data.slug,
          podcastTitle: displayName,
          totalEpisodes: epCount,
          episodes: allEps,
          site: "https://podiverzum.hu",
        });
        const reviewedIntent = reviewedShowIntent(data, allEps);
        const seoTitle = reviewedIntent?.title ?? (activeTrial
          ? activeTrial.title
          : `${displayName} – ${epCountLabel} · podcast | Podiverzum`);
        const alternateSeoName = safeSeoTitle
          ? safeSeoTitle.replace(/\s*\|\s*Podiverzum\s*$/i, "").trim()
          : undefined;
        const seoDescription = reviewedIntent?.description ?? (activeTrial
          ? activeTrial.description
          : podcastSeoDescription(baseDesc, [hostLine, organizationLine]));
        setSeo({
          title: seoTitle,
          description: seoDescription,
          canonical,
          noindex,
          preserveTitle: Boolean(reviewedIntent || activeTrial),
          image: ogImageUrl({ kind: "podcast", title: displayName, subtitle: seoCategory || "Podcast", image: data.image_url, podcastSlug: data.slug }),
          jsonLd: noindex ? undefined : [
            {
              "@context": "https://schema.org",
              "@type": "PodcastSeries",
              name: data.title,
              alternateName: alternateSeoName && alternateSeoName !== data.title ? alternateSeoName : undefined,
              description: reviewedIntent?.description ?? (activeTrial ? activeTrial.description : (safeSeoDescription || cleanSummary || cleanDesc || baseDesc)),
              image: data.image_url || undefined,
              url: typeof window !== "undefined" ? window.location.href : undefined,
              webFeed: data.rss_url || undefined,
              numberOfEpisodes: allEps.length || undefined,
              author: hostNamesForSeo.length
                ? hostNamesForSeo.map((n) => ({ "@type": "Person", name: n }))
                : undefined,
              publisher: pub
                ? { "@type": "Organization", name: pub.name, url: `https://podiverzum.hu/ceg/${pub.slug}` }
                : undefined,
              ...(activeTrial ? { episode: activeTrial.latestEpisodeJsonLd } : {}),
            },
            breadcrumbJsonLd([
              { name: "Kezdőlap", url: typeof window !== "undefined" ? window.location.origin + "/" : "/" },
              ...(data.category ? [{ name: seoCategory || data.category, url: typeof window !== "undefined" ? `${window.location.origin}${categoryHref(data.category)}` : categoryHref(data.category) }] : []),
              { name: data.display_title || data.title, url: typeof window !== "undefined" ? window.location.href : "" },
            ]),
          ],
        });
      }
    })().catch(() => {
      if (!cancelled) setLoadFailed(true);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [podcastSlug, reloadKey]);


  if (aliasRedirectTo) return <Navigate to={aliasRedirectTo} replace />;
  if (loading) return <Layout><PodcastDetailSkeleton /></Layout>;
  if (loadFailed) return <Layout><ListLoadError message="A műsort most nem sikerült betölteni." onRetry={() => setReloadKey((k) => k + 1)} /></Layout>;
  if (!p) return <NotFoundState title="Nincs ilyen podcast" message="A keresett podcast nem létezik, vagy már nem elérhető." />;

  const healthState = (p.shadow_rank_components as any)?.health_state;
  const isHealthy = !healthState || healthState === "healthy" || healthState === "recovered_rss_url";
  const lastFresh = p.last_fetched_at ? relativeTime(p.last_fetched_at) : null;
  const displayCategory = categoryLabel(p.category);
  const latestEpisode = eps[0] || null;
  const latestAudio = latestEpisode ? playableAudioUrl(latestEpisode) : null;
  const latestAlt = latestEpisode && !latestAudio ? playbackAlternative(latestEpisode, latestEpisode.audio_url) : null;
  const latestPublished = latestEpisode?.published_at ? relativeTime(latestEpisode.published_at) : null;
  const activeTrial = formatActiveShowTrial({
    podcastSlug: p.slug,
    podcastTitle: p.display_title || p.title,
    totalEpisodes: eps.length,
    episodes: eps,
    site: "https://podiverzum.hu",
  });
  const trialEpisode = activeTrial ? (activeTrial.episode as any) : null;
  const trialAudio = trialEpisode ? playableAudioUrl(trialEpisode) : null;
  const trialAlt = trialEpisode && !trialAudio ? playbackAlternative(trialEpisode, trialEpisode.audio_url) : null;
  const isTrialCurrent = Boolean(trialEpisode && currentEpisode?.id === trialEpisode.id);
  const playTrialEpisode = () => {
    if (!trialEpisode || !trialAudio) return;
    if (isTrialCurrent) {
      toggle();
      return;
    }
    play({
      id: trialEpisode.id,
      title: trialEpisode.display_title || trialEpisode.title,
      podcastId: p.id,
      podcastTitle: p.display_title || p.title,
      podcastSlug: p.slug,
      episodeSlug: trialEpisode.slug || null,
      imageUrl: trialEpisode.image_url || p.image_url || null,
      audioUrl: trialAudio,
      externalUrl: playbackPageUrl(trialEpisode, trialAudio),
    });
  };
  const reviewedIntent = reviewedShowIntent(p, eps);
  const description = reviewedIntent?.intro ?? (sanitizeHungarianPublicText(p.summary) || sanitizeHungarianPublicText(p.description));
  const externalLinks = [
    p.apple_url ? { href: p.apple_url, label: "Apple", Icon: Apple } : null,
    p.spotify_url ? { href: p.spotify_url, label: "Spotify", Icon: Music } : null,
    p.youtube_url ? { href: p.youtube_url, label: "YouTube", Icon: Youtube } : null,
    p.website_url ? { href: p.website_url, label: "Weboldal", Icon: Globe } : null,
  ].filter(Boolean) as Array<{ href: string; label: string; Icon: LucideIcon }>;
  const playLatest = () => {
    if (!latestEpisode || !latestAudio) return;
    play({
      id: latestEpisode.id,
      title: latestEpisode.display_title || latestEpisode.title,
      podcastId: p.id,
      podcastTitle: p.display_title || p.title,
      podcastSlug: p.slug || null,
      episodeSlug: latestEpisode.slug || null,
      imageUrl: latestEpisode.image_url || p.image_url || null,
      audioUrl: latestAudio,
      externalUrl: playbackPageUrl(latestEpisode, latestAudio),
    }, { resume: true });
  };

  return (
    <Layout>
      <div className="container mx-auto py-6 sm:py-10">
        <section className="relative overflow-hidden border-b border-border pb-8">
          <div className="grid gap-6 sm:grid-cols-[180px_1fr] lg:grid-cols-[210px_1fr] lg:items-start">
            <div className="mx-auto w-36 sm:mx-0 sm:w-44 lg:w-52">
              <PodcastCover
                title={p.display_title || p.title}
                src={p.image_url}
                size="lg"
                loading="eager"
                fetchPriority="high"
              />
            </div>

            <div className="min-w-0 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                {displayCategory && (
                  <Link
                    to={categoryHref(p.category)}
                    className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary"
                  >
                    {displayCategory}
                  </Link>
                )}
                {epsError ? null : reviewedIntent?.olderCollection ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-3 py-1 text-[11px] font-medium text-muted-foreground">Korábbi adások</span>
                ) : isHealthy ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-green-500/25 bg-green-500/10 px-2.5 py-1 text-[11px] font-medium text-green-500">
                    <Activity className="h-3 w-3" /> Frissül
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-500">
                    <AlertTriangle className="h-3 w-3" /> Frissítési hiba
                  </span>
                )}
              </div>

              <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
                {p.display_title || p.title}
              </h1>

              {publisher && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Kiadó:{" "}
                  <Link to={`/ceg/${publisher.slug}`} className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">
                    {publisher.name}
                  </Link>
                </p>
              )}

              {description && (
                <p className="mx-auto mt-4 max-w-3xl text-base leading-relaxed text-foreground/85 sm:mx-0 sm:text-lg">
                  {snippet(description, 420)}
                </p>
              )}

              {reviewedIntent && (
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {!activeTrial && reviewedIntent.latest && (
                    <p className="leading-relaxed">Legutóbbi elérhető epizód:{" "}
                      <Link className="font-medium text-foreground underline-offset-4 hover:underline" to={reviewedIntent.latest.href}>{reviewedIntent.latest.title}</Link>
                      {" · "}<time dateTime={reviewedIntent.latest.dateIso}>{reviewedIntent.latest.dateLabel}</time>
                    </p>
                  )}
                  {reviewedIntent.featured && (
                    <p>Fodor Sándor egyik elérhető prédikációja:{" "}
                      <Link className="font-medium text-foreground underline-offset-4 hover:underline" to={reviewedIntent.featured.href}>{reviewedIntent.featured.title}</Link>
                    </p>
                  )}
                  <p>Forrás: <a className="underline underline-offset-4" href={reviewedIntent.sourceUrl} target="_blank" rel="noopener noreferrer">{reviewedIntent.sourceLabel}</a></p>
                </div>
              )}

              {!epsError && <div className="mt-5 grid grid-cols-3 gap-2 text-left sm:max-w-xl">
                <PodcastStat icon={<Library className="h-4 w-4" />} label="epizód" value={eps.length.toLocaleString("hu-HU")} />
                <PodcastStat icon={<CalendarDays className="h-4 w-4" />} label="legfrissebb" value={latestPublished || "nincs adat"} />
                <PodcastStat icon={<Headphones className="h-4 w-4" />} label="állapot" value={reviewedIntent?.olderCollection ? "archívum" : isHealthy ? "aktív" : "ellenőrzés"} />
              </div>}

              {hosts.length > 0 && (
                <div className="mt-5 max-w-2xl">
                  <div className="mb-2 inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    <Mic className="h-3 w-3" /> {hosts.length === 1 ? "Házigazda" : "Házigazdák"}
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
                    {hosts.map((h, i) => {
                      const content = (
                        <>
                          <PersonAvatar name={h.name} imageUrl={h.image_url ?? null} size="sm" className="h-6 w-6" />
                          <span className="font-medium">{h.name}</span>
                        </>
                      );
                      return h.slug ? (
                        <Link
                          key={i}
                          to={`/szemelyek/${h.slug}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-1.5 py-1 pr-3 text-sm transition-colors hover:border-primary/40 hover:text-primary"
                        >
                          {content}
                        </Link>
                      ) : (
                        <span key={i} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-1.5 py-1 pr-3 text-sm">
                          {content}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                {latestEpisode && latestAudio && (
                  <button
                    type="button"
                    onClick={playLatest}
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <Play className="h-4 w-4 fill-current" /> Legfrissebb epizód
                  </button>
                )}
                {latestEpisode && !latestAudio && latestAlt && (
                  <a
                    href={latestAlt.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <ExternalLink className="h-4 w-4" /> {latestAlt.label}
                  </a>
                )}
                <PodcastFollow podcastId={p.id} />
                <SharePanel title={p.display_title || p.title} />
                {externalLinks.length > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-md border border-border bg-card/70 p-1" aria-label="Külső platformok">
                    {externalLinks.map(({ href, label, Icon }) => (
                      <a
                        key={label}
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${label} megnyitása`}
                        title={label}
                        className="inline-flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        <Icon className="h-4 w-4" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          {lastFresh && (
            <p className="mt-4 text-center text-xs text-muted-foreground sm:pl-[204px] sm:text-left lg:pl-[234px]" title={new Date(p.last_fetched_at).toLocaleString()}>
              A forrás legutóbbi ellenőrzése: {lastFresh}
            </p>
          )}
        </section>

        {activeTrial && trialEpisode && (
          <section
            aria-label="Legutóbbi epizód"
            className="mt-6 rounded-xl border border-primary/25 bg-card p-4 sm:p-5"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-[0.14em] text-primary">Legutóbbi epizód</span>
                  <time dateTime={activeTrial.latestDateIso}>{activeTrial.latestDateLabel}</time>
                </div>
                <h2 className="mt-1.5 text-lg font-semibold leading-snug text-foreground">
                  <Link
                    to={`/podcast/${p.slug}/${trialEpisode.slug}`}
                    className="transition-colors hover:text-primary"
                  >
                    {activeTrial.latestHeadline}
                  </Link>
                </h2>
                {activeTrial.latestSummary && (
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {activeTrial.latestSummary}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {trialAudio ? (
                  <button
                    type="button"
                    onClick={playTrialEpisode}
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    {isTrialCurrent && isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                    {isTrialCurrent && isPlaying ? "Szünet" : "Lejátszás most"}
                  </button>
                ) : trialAlt ? (
                  <a
                    href={trialAlt.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <ExternalLink className="h-4 w-4" /> {trialAlt.label}
                  </a>
                ) : null}
                <Link
                  to={`/podcast/${p.slug}/${trialEpisode.slug}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                >
                  Részletek <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </section>
        )}

        <form
          role="search"
          onSubmit={(e) => e.preventDefault()}
          className="mt-6"
        >
          <label htmlFor="podcast-episode-search" className="mb-1.5 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Keresés ebben a csatornában
          </label>
          <div className="relative focus-brand rounded-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <input
              id="podcast-episode-search"
              type="text"
              enterKeyHint="search"
              value={episodeQuery}
              onChange={(e) => setEpisodeQuery(e.target.value)}
              placeholder={eps.length > 0 ? `Keresés ${eps.length} epizód között…` : "Cím, vendég, téma…"}
              aria-label={`Keresés csak ebben a csatornában: ${p.display_title || p.title}`}
              autoComplete="off"
              className="w-full rounded-xl border border-border bg-card py-3 pl-11 pr-10 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary/50"
            />
            {episodeQuery && (
              <button
                type="button"
                onClick={() => setEpisodeQuery("")}
                aria-label="Keresés törlése"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        {!episodeQuery.trim() && p.notify_new_episodes && (
          <section className="mt-6 rounded-xl border border-border bg-card/60 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Ne maradj le egy epizódról sem
                </h2>
                <p className="text-sm text-muted-foreground">
                  Küldünk egy emailt, amint új {p.display_title || p.title} epizód jelenik meg.
                </p>
              </div>
              <PodcastNewEpisodeSubscribe
                podcastId={p.id}
                podcastTitle={p.display_title || p.title}
              />
            </div>
          </section>
        )}


        {!episodeQuery.trim() && (() => {
          const epsLite = (eps as any[]).map((e) => ({ ...e, podcasts: { hosts: p.hosts || [] } }));
          const people = topEntitiesFrom(epsLite, "people", "person", 24, { excludeHosts: true, blocklist: ["Csukás István"] });
          const companies = topEntitiesFrom(epsLite, "companies", "company", 24);
          const topics: ReturnType<typeof topEntitiesFrom> = []; // 2026-06-13: nyers topics kivéve, lecserélés topic_clusters-re folyamatban.
          return <PodcastEntitiesCompact people={people} companies={companies} topics={topics} />;
        })()}


        {epsError && eps.length === 0
          ? <ListLoadError onRetry={() => setReloadKey((k) => k + 1)} />
          : <EpisodeListWithSearch eps={eps} podcast={p} q={episodeQuery} archiveYears={archiveYears} />}


        <SimilarPodcasts podcastId={p.id} />
      </div>
    </Layout>
  );
}

function PodcastStat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/70 p-3">
      <div className="flex items-center gap-1.5 text-primary">
        {icon}
        <span className="text-sm font-semibold leading-none">{value}</span>
      </div>
      <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
    </div>
  );
}

function entityNames(v: unknown): string {
  if (!Array.isArray(v)) return "";
  return v
    .map((x: any) => (typeof x === "string" ? x : x?.name || x?.label || ""))
    .filter(Boolean)
    .join(" ");
}

function EpisodeListWithSearch({ eps, podcast, q, archiveYears }: { eps: any[]; podcast: any; q: string; archiveYears: Array<{ year: number; count: number }> }) {
  const [visibleCount, setVisibleCount] = useState(PODCAST_EPISODE_INITIAL_RENDER_COUNT);
  const { play, toggle, currentEpisode, isPlaying } = useSmartPlayer();
  const podcastSlug = podcast.slug;
  const podcastTitle = podcast.display_title || podcast.title;
  const norm = (s: string) =>
    (s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const needle = norm(q.trim());
  const filtered = useMemo(() => {
    if (!needle) return eps;
    const terms = needle.split(/\s+/).filter(Boolean);
    return eps.filter((e) => {
      const hay = norm(
        `${e.display_title || ""} ${e.title || ""} ${pickEpisodeDescription(e, 500)} ${entityNames(e.people)} ${entityNames(e.companies)} ${entityNames(e.topics)}`
      );
      return terms.every((t) => hay.includes(t));
    });
  }, [eps, needle]);
  useEffect(() => {
    setVisibleCount(PODCAST_EPISODE_INITIAL_RENDER_COUNT);
  }, [needle, podcast.id]);
  const visibleEpisodes = filtered.slice(0, visibleCount);
  const hasMore = visibleEpisodes.length < filtered.length;

  return (
    <>
      <section className="mt-8">
      <div className="mb-4">
        <h2 className="text-2xl font-semibold tracking-tight">
          {needle ? "Találatok a csatornában" : "Epizódok"}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {needle
            ? <>Csak a „{podcastTitle}” epizódjai között keres.</>
            : "Böngészd a műsor friss és régebbi adásait, vagy keress kifejezetten ebben a csatornában."}
        </p>
      </div>


      {eps.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">Ennek a podcastnak még nincsenek epizódjai.</div>
      ) : filtered.length === 0 ? (
        <div className="text-muted-foreground text-sm border border-dashed border-border rounded-lg p-6 text-center">
          Nincs találat a „{q}” keresésre ebben a műsorban.
        </div>
      ) : (
        <>
          {needle && (
            <div className="text-xs text-muted-foreground mb-2">{filtered.length} találat {eps.length} epizódból</div>
          )}
          <ul className="grid gap-3">
            {visibleEpisodes.map((e, i) => {
              const fr = freshnessOf(e.published_at);
              const playerAudioUrl = playableAudioUrl(e);
              const epAlt = !playerAudioUrl ? playbackAlternative(e, e.audio_url) : null;
              const thumb = e.image_url || podcast.image_url || null;
              const isCurrent = currentEpisode?.id === e.id;
              const isThisPlaying = isCurrent && isPlaying;
              const publicDescription = pickEpisodeDescription(e, 220);
              const handlePlay = () => {
                if (!playerAudioUrl) return;
                if (isCurrent) {
                  toggle();
                  return;
                }
                play({
                  id: e.id,
                  title: e.display_title || e.title,
                  podcastId: podcast.id,
                  podcastTitle: podcast.display_title || podcast.title,
                  podcastSlug: podcast.slug || null,
                  episodeSlug: e.slug || null,
                  imageUrl: e.image_url || podcast.image_url || null,
                  audioUrl: playerAudioUrl,
                  externalUrl: playbackPageUrl(e, playerAudioUrl),
                }, { resume: true });
              };
              return (
                <li key={e.id} className="rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/30 hover:bg-card/80 sm:p-4">
                  <div className="flex gap-3">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-border bg-muted sm:h-20 sm:w-20">
                      <PodcastCover
                        title={e.display_title || e.title || podcast.display_title || podcast.title}
                        src={thumb}
                        size="sm"
                        imageSize={96}
                        imageWidths={[64, 96, 160]}
                        sizes="(max-width: 640px) 64px, 80px"
                        loading={i === 0 ? "eager" : "lazy"}
                        fetchPriority={i === 0 ? "high" : "low"}
                        className="h-full rounded-none border-0"
                      />
                      <button
                        type="button"
                        onClick={handlePlay}
                        disabled={!playerAudioUrl}
                        className="absolute inset-0 flex items-center justify-center bg-black/25 text-white transition-colors hover:bg-black/35 disabled:pointer-events-none disabled:opacity-0"
                        aria-label={isThisPlaying ? "Szünet" : "Hallgatás"}
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 backdrop-blur">
                          {isThisPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                        </span>
                      </button>
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link to={`/podcast/${podcastSlug}/${e.slug}`} className="group block">
                        <div className="font-medium leading-snug group-hover:text-primary flex items-center gap-2 flex-wrap">
                          {e.display_title || e.title}
                          {fr === "new" && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-primary/40 bg-primary/15 text-[10px] font-semibold text-primary">
                              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" /> ÚJ
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1 flex flex-wrap gap-2 items-center">
                          {e.published_at && <span title={new Date(e.published_at).toLocaleString()}>{relativeTime(e.published_at)}</span>}
                        </div>
                        {publicDescription && (
                          <p className="text-sm text-muted-foreground mt-1.5 line-clamp-2">{publicDescription}</p>
                        )}
                      </Link>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {playerAudioUrl && (
                          <button
                            type="button"
                            onClick={handlePlay}
                            className="inline-flex items-center gap-1 rounded-md bg-secondary px-2.5 py-1 text-xs text-foreground hover:bg-secondary/80"
                            aria-label={isThisPlaying ? "Szünet" : "Hallgatás"}
                          >
                            {isThisPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                            <span>{isThisPlaying ? "Szünet" : isCurrent ? "Folytatás" : "Hallgatás"}</span>
                          </button>
                        )}
                        {!playerAudioUrl && epAlt && (
                          <a
                            href={epAlt.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md bg-secondary px-2.5 py-1 text-xs text-foreground hover:bg-secondary/80"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>{epAlt.label}</span>
                          </a>
                        )}
                        <Link
                          to={`/podcast/${podcastSlug}/${e.slug}`}
                          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                        >
                          Részletek <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {hasMore && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + PODCAST_EPISODE_RENDER_STEP)}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
              >
                További epizódok
                <span className="text-xs text-muted-foreground">
                  {visibleEpisodes.length.toLocaleString("hu-HU")} / {filtered.length.toLocaleString("hu-HU")}
                </span>
              </button>
            </div>
          )}
          {(() => {
            // Year archive nav — uses indexed DB counts (so >1,000-episode shows list every year accurately).
            let years: Array<[number, number]> = archiveYears.map((r) => [r.year, r.count]);
            if (!years.length) {
              const yearTally = new Map<number, number>();
              for (const e of eps) {
                const pub = e?.published_at as string | null | undefined;
                if (!pub) continue;
                const y = Number(pub.slice(0, 4));
                if (!Number.isFinite(y) || y < 2000 || y > 2100) continue;
                yearTally.set(y, (yearTally.get(y) || 0) + 1);
              }
              years = [...yearTally.entries()]
                .filter(([, count]) => count >= ANNUAL_ARCHIVE_MIN_EPISODES)
                .sort((a, b) => b[0] - a[0]);
            }
            if (!years.length) return null;
            return (
              <nav aria-label="Évek archívuma" className="mt-10 border-t border-border pt-6">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Évek archívuma
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {years.map(([year, count]) => (
                    <li key={year}>
                      <Link
                        to={podcastYearArchivePath(podcastSlug, year, 1)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                      >
                        <span className="font-medium">{year}</span>
                        <span className="text-xs text-muted-foreground">{count} ep.</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            );
          })()}
        </>
      )}
      </section>
    </>
  );
}
