import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import { Apple, Brain, Music, Youtube, ExternalLink, Play, Pause, Globe, CalendarDays, ArrowLeft, Sparkles, Clock } from "lucide-react";
import { setSeo, breadcrumbJsonLd } from "@/lib/seo";
import { selectEpisodeEditorialImage } from "../../supabase/functions/_shared/episode-editorial-image";
import { formatEpisodeSearchIntentSeo, resolveEpisodeIntentNavigation, type EpisodeIntentNavigationLink } from "../../supabase/functions/_shared/episode-search-intent-seo";
import { resolveVerifiedTextArticle } from "../../supabase/functions/_shared/verified-text-article";
import { dailySeriesSeo } from "@/lib/dailySeriesSeo";
import { PERSON_JSONLD_SELECT, isSafeIndexablePerson, buildPersonJsonLd, personMentionRef } from "@/lib/personSchema";
import { formatDurationHu, toIsoDuration } from "@/lib/duration";
import NotFoundState from "@/components/NotFoundState";
import { pickEpisodeDescription, pickEpisodeFullSummary } from "@/lib/episodeText";
import { sanitizeHungarianPublicText } from "@/lib/publicTextLanguage";
import { EpisodeList, EpisodeLite } from "@/components/EpisodeCard";
import { ENTITY_COLUMN, EntityKind, ENTITY_LABEL, entityHref } from "@/lib/entity";
import { EpisodeDetailSkeleton } from "@/components/Skeletons";
import { SimilarEpisodes } from "@/components/SimilarEpisodes";
import { SharePanel } from "@/components/SharePanel";
import { PodcastNewEpisodeSubscribe } from "@/components/PodcastNewEpisodeSubscribe";
import { EpisodeMarks } from "@/components/EpisodeMarks";
import { freshnessOf, relativeTime } from "@/lib/freshness";
import { categoryHref, categoryLabel } from "@/lib/categoryLabels";
import { recordVisit } from "@/lib/recentlyPlayed";
import { extractKeyMoments } from "@/lib/keyMoments";
import { KeyMoments } from "@/components/KeyMoments";
import { InlineAudioPlayer } from "@/components/InlineAudioPlayer";
import { EpisodeAudioPlayer } from "@/components/smart-player/EpisodeAudioPlayer";
import { useSmartPlayer, type SmartPlayerEpisode } from "@/components/smart-player/SmartPlayerProvider";
import { isAudioSourceProvenBroken, playableAudioUrl } from "@/lib/playerAudio";
import { playbackAlternative, playbackPageUrl } from "@/lib/playerFallback";
import { Button } from "@/components/ui/button";
import { getProgress } from "@/lib/playerProgress";
import { logPlayerEvent } from "@/lib/playerEvents";
import { RelatedEpisodes } from "@/components/smart-player/RelatedEpisodes";
import { getEpisodeUnderstanding } from "@/lib/episodeUnderstanding";
import { PodcastCover } from "@/components/PodcastCover";
import { EpisodeClusterChips } from "@/components/EpisodeClusterChips";
import { EpisodeAnswers } from "@/components/EpisodeAnswers";
import { EpisodeSourceInsights } from "@/components/EpisodeSourceInsights";
import { parsePublicCleanDescription, publicSourceLabel, type PublicCleanDescription } from "@/lib/publicCleanDescription";

const ENT_KINDS: { kind: EntityKind; label: string }[] = [
  { kind: "topic", label: "Témák" },
  { kind: "person", label: "Személyek" },
  { kind: "company", label: "Szervezetek" },
  { kind: "ticker", label: "Részvények" },
  { kind: "ingredient", label: "Hozzávalók" },
];


export default function EpisodeDetail() {
  const { podcastSlug, episodeSlug } = useParams();
  const [aliasRedirectTo, setAliasRedirectTo] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [moreFromPod, setMoreFromPod] = useState<EpisodeLite[]>([]);
  const [personLinks, setPersonLinks] = useState<{ name: string; slug: string }[]>([]);
  const [cleanDesc, setCleanDesc] = useState<PublicCleanDescription | null>(null);
  const [intentNavigation, setIntentNavigation] = useState<{episodeId:string; links:EpisodeIntentNavigationLink[]} | null>(null);
  useEffect(() => {
    setIntentNavigation(null);
    if (!data?.e || !data?.p || data.textArticle) return;
    let alive = true;
    const sourceId = data.e.id;
    resolveEpisodeIntentNavigation(data.e,data.p,supabase as any)
      .then(links => { if (alive && links.length) setIntentNavigation({episodeId:sourceId,links}); })
      .catch(() => { /* no unverified link */ });
    return () => { alive=false; };
  }, [data?.e,data?.p]);
  const episodeIdForClean: string | undefined = data?.textArticle ? undefined : data?.e?.id;
  useEffect(() => {
    setCleanDesc(null);
    if (!episodeIdForClean) return;
    let alive = true;
    (supabase as any).rpc("get_episode_public_clean_description_v2", { p_episode_id: episodeIdForClean })
      .then(({ data: d }: { data: unknown }) => { if (alive) setCleanDesc(parsePublicCleanDescription(d)); })
      .catch(() => { /* fall back to the RSS description */ });
    return () => { alive = false; };
  }, [episodeIdForClean]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { playerVisible: smartPlayerVisible, play, toggle, currentEpisode, isPlaying, error: playerError, resume, seekTo } = useSmartPlayer();
  const location = useLocation();
  const deepLinkAppliedRef = useRef<string | null>(null);

  // ?t=<sec> deep-link → autoplay at that position once data is loaded.
  useEffect(() => {
    if (!data?.e || !data?.p) return;
    const params = new URLSearchParams(location.search);
    const tRaw = params.get("t");
    if (!tRaw) return;
    const t = Math.max(0, Math.floor(Number(tRaw)));
    if (!isFinite(t) || t <= 0) return;
    const key = `${data.e.id}:${t}`;
    if (deepLinkAppliedRef.current === key) return;
    deepLinkAppliedRef.current = key;
    const playerAudioUrl = playableAudioUrl(data.e);
    if (!playerAudioUrl) return;
    if (currentEpisode?.id === data.e.id) {
      seekTo(t);
      return;
    }
    const ep: SmartPlayerEpisode = {
      id: data.e.id,
      title: data.e.display_title || data.e.title,
      podcastId: data.p.id,
      podcastTitle: data.p.display_title || data.p.title,
      podcastSlug: data.p.slug || null,
      episodeSlug: data.e.slug || null,
      imageUrl: data.e.image_url || data.p.image_url || null,
      audioUrl: playerAudioUrl,
      externalUrl: playbackPageUrl(data.e, playerAudioUrl),
    };
    play(ep, { startAt: t });
  }, [data, location.search, currentEpisode, play, seekTo]);

  useEffect(() => {
    if (!podcastSlug || !episodeSlug) return;
    (async () => {
      setLoading(true);
      setCoverImage(null);
      setAliasRedirectTo(null);
      const { data: redirRows } = await (supabase as any).rpc("resolve_podcast_redirect_v1", {
        p_podcast_slug: podcastSlug,
        p_episode_slug: episodeSlug,
        p_year: null,
        p_page: null,
      });
      const redir = Array.isArray(redirRows) ? redirRows[0] : redirRows;
      if (typeof redir?.redirect_path === "string" && redir.redirect_path) {
        setAliasRedirectTo(`${redir.redirect_path}${location.search || ""}`);
        setLoading(false);
        return;
      }
      const { data: p } = await supabase.from("podcasts").select("*").eq("slug", podcastSlug).maybeSingle();
      if (!p || p.rss_status === "inactive") { setData(null); setLoading(false); return; }
      const isForeignRejected = ["reject_foreign", "confirmed_foreign", "reject_non_hungarian"].includes(String(p.language_decision || ""));
      if (isForeignRejected) {
        setData(null);
        setLoading(false);
        return;
      }
      const { data: e } = await supabase.from("episodes").select("*").eq("podcast_id", p.id).eq("slug", episodeSlug).maybeSingle();
      // A verified text-only publisher item is not a podcast listening session.
      const textArticle = await resolveVerifiedTextArticle(e, p);
      if (e && textArticle) {
        const { data: imageAudit } = await (supabase as any)
          .from("episode_image_audit").select("checks").eq("episode_id", e.id).maybeSingle();
        const image = selectEpisodeEditorialImage({ episodeImage: e.image_url, podcastImage: p.image_url, checks: imageAudit?.checks });
        setCoverImage(image.url);
        setSeo({
          title: textArticle.title, description: textArticle.description, canonical: textArticle.canonical,
          noindex: false, ogType: "article", image: image.url || undefined,
          imageWidth: image.width, imageHeight: image.height,
          jsonLd: [textArticle.schema, breadcrumbJsonLd([
            { name: "Kezdőlap", url: "https://podiverzum.hu/" },
            { name: p.display_title || p.title, url: `https://podiverzum.hu/podcast/${p.slug}` },
            { name: textArticle.heading, url: textArticle.canonical },
          ])],
        });
        setData({ p, e, textArticle });
        setLoading(false);
        return;
      }
      setData(e ? { p, e } : { p, e: null });
      setLoading(false);
      if (!e) {
        // Removed/merged episode URL: mark it noindex so Google drops it instead of
        // treating the shell (with homepage metadata) as a soft 404 duplicate.
        setSeo({
          title: "Az epizód nem található | Podiverzum",
          description: "Ez az epizód már nem elérhető ezen a címen.",
          canonical: `https://podiverzum.hu/podcast/${p.slug}`,
          noindex: true,
        });
        return;
      }


      // Track for "Continue listening" on the homepage
      recordVisit({
        podcastSlug: p.slug,
        episodeSlug: e.slug,
        title: e.display_title || e.title,
        podcastTitle: p.display_title || p.title,
        imageUrl: e.image_url || p.image_url,
      });

      const { data: imageAudit } = await (supabase as any)
        .from("episode_image_audit").select("checks").eq("episode_id", e.id).maybeSingle();
      const editorialImage = selectEpisodeEditorialImage({ episodeImage: e.image_url, podcastImage: p.image_url, checks: imageAudit?.checks });
      setCoverImage(editorialImage.url);
      const summary = sanitizeHungarianPublicText(e.summary);
      const desc = sanitizeHungarianPublicText(e.description);
      // Unified resolver: ai_summary → clean_text → RSS summary/description
      const bestDesc = pickEpisodeDescription(e, 320);
      const safeSeoDescription = sanitizeHungarianPublicText(e.seo_description);
      const safeSeoTitle = sanitizeHungarianPublicText(e.seo_title);
      const intentSeo = await formatEpisodeSearchIntentSeo(e, p);
      // Daily-numbered series override (e.g. Fábry Kornél "N. nap:") — bake host name +
      // day number into <title>/description so we rank #1 on "<host> <N>" queries.
      const isPlaceholder = !!e.is_prefetch_placeholder;
      const dailySeries = dailySeriesSeo(p.slug, p.title, e.title, { isPlaceholder });
      const snippetPeople = Array.isArray(e.people)
        ? (e.people as unknown[])
            .filter((name): name is string => typeof name === "string" && name.trim().length >= 2)
            .map((name) => name.trim())
            .filter((name, index, all) => all.indexOf(name) === index)
            .slice(0, 4)
        : [];
      const snippetBase = dailySeries?.description || safeSeoDescription || bestDesc || `${p.display_title || p.title} podcast epizódja — Podiverzum.`;
      const snippetPeopleLabel = `Szereplők: ${snippetPeople.join(", ")}.`;
      const fallbackMetaDesc = snippetPeople.length && !snippetPeople.some((name) => snippetBase.toLocaleLowerCase("hu-HU").includes(name.toLocaleLowerCase("hu-HU")))
        ? `${snippetBase.slice(0, Math.max(40, 160 - snippetPeopleLabel.length - 1)).trimEnd()} ${snippetPeopleLabel}`.slice(0, 160)
        : snippetBase.slice(0, 160);
      const metaDesc = intentSeo?.description || fallbackMetaDesc;
      const moments = extractKeyMoments(desc || summary);

      const canonical = typeof window !== "undefined" ? `https://podiverzum.hu/podcast/${p.slug}/${e.slug}` : undefined;
      const origin = typeof window !== "undefined" ? window.location.origin : "https://podiverzum.hu";
      const isAcceptedHungarian = p.language_decision === "accept_hungarian";

      // Person JSON-LD (Person node with sameAs + PodcastEpisode.about), same gate as the prerender.
      // A matching display name is not an identity: people are resolved only from this
      // episode's person links (never rejected/needs_review; an unreviewed namesake is
      // never attached to an already verified person). Person JSON-LD / `about` only for
      // accepted, reviewed links.
      let safePeople: any[] = [];
      let verifiedPeople: any[] = [];
      if (isAcceptedHungarian) {
        const { data: linkRows } = await (supabase as any).rpc("get_episode_person_links_v1", { p_episode_id: e.id });
        const links = ((linkRows || []) as any[]).filter((r) => r?.person_id);
        const verifiedIds = new Set(links.filter((r) => r.verified === true).map((r) => String(r.person_id)));
        if (links.length) {
          const { data: personRows } = await supabase
            .from("people")
            .select(PERSON_JSONLD_SELECT)
            .in("id", links.map((r) => r.person_id).slice(0, 40));
          safePeople = ((personRows || []) as any[]).filter(isSafeIndexablePerson).slice(0, 25);
          verifiedPeople = safePeople.filter((row) => verifiedIds.has(String(row.id)));
        }
      }
      const personJsonLd = verifiedPeople.map((row) => buildPersonJsonLd(row, origin));
      const personMentions = verifiedPeople.map((row) => personMentionRef(row, origin));
      setPersonLinks(
        safePeople
          .filter((row) => row.slug && row.name)
          .map((row) => ({ name: String(row.name), slug: String(row.slug) })),
      );


      setSeo({
        title: intentSeo?.title || dailySeries?.title || safeSeoTitle || `${e.display_title || e.title} — ${p.display_title || p.title} | Podiverzum`,
        description: metaDesc,
        canonical,
        noindex: !isAcceptedHungarian,
        ogType: "article",
        // The same real episode image (or honest show fallback) as the crawler HTML,
        // the schema and the visible cover; original URL, never a thumbnail.
        image: editorialImage.url || undefined,
        imageWidth: editorialImage.width,
        imageHeight: editorialImage.height,
        jsonLd: !isAcceptedHungarian ? undefined : (() => {
          // Podcast catalog episodes are third-party RSS show notes, not original
          // Podiverzum journalism, so they carry PodcastEpisode only (no NewsArticle).
          return [
            {
              "@context": "https://schema.org",
              "@type": "PodcastEpisode",
              name: e.title,
              description: safeSeoDescription || bestDesc || undefined,
              datePublished: e.published_at || undefined,
              timeRequired: toIsoDuration(e.duration_seconds) || undefined,
              url: canonical,
              mainEntityOfPage: canonical,
              image: editorialImage.url || undefined,
              inLanguage: "hu-HU",
              isAccessibleForFree: true,
              partOfSeries: {
                "@type": "PodcastSeries",
                name: p.title,
                inLanguage: "hu-HU",
                image: p.image_url || undefined,
                url: typeof window !== "undefined" ? `${window.location.origin}/podcast/${p.slug}` : undefined,
                webFeed: p.rss_url || undefined,
              },
              associatedMedia: playableAudioUrl(e)
                ? {
                    "@type": "AudioObject",
                    contentUrl: playableAudioUrl(e),
                    duration: toIsoDuration(e.duration_seconds) || undefined,
                    encodingFormat: "audio/mpeg",
                  }
                : undefined,
              potentialAction: {
                "@type": "ListenAction",
                target: playableAudioUrl(e) || playbackPageUrl(e) || canonical,
              },
              uploadDate: e.published_at || undefined,
              hasPart: moments.length
                ? moments.map((m) => ({
                    "@type": "Clip",
                    name: m.label,
                    startOffset: m.timeSec,
                  }))
                : undefined,
              ...(personMentions.length ? { about: personMentions } : {}),
            },
            ...personJsonLd,
            breadcrumbJsonLd([
              { name: "Kezdőlap", url: typeof window !== "undefined" ? window.location.origin + "/" : "/" },
              { name: p.display_title || p.title, url: typeof window !== "undefined" ? `${window.location.origin}/podcast/${p.slug}` : `/podcast/${p.slug}` },
              { name: e.display_title || e.title, url: typeof window !== "undefined" ? window.location.href : "" },
            ]),
          ];
        })(),
      });

      const { data: mp } = await supabase
        .from("episodes")
        .select("id,title,display_title,slug,image_url,published_at,ai_summary,summary,description,audio_url,topics,podcasts!inner(slug,title,display_title,image_url,category,podiverzum_rank,rank_label)")
        .eq("podcast_id", p.id).neq("id", e.id)
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(12);
      setMoreFromPod((mp || []) as any);
    })();
  }, [podcastSlug, episodeSlug]);

  const moments = useMemo(
    () => extractKeyMoments(sanitizeHungarianPublicText(data?.e?.description) || sanitizeHungarianPublicText(data?.e?.summary)),
    [data?.e?.description, data?.e?.summary],
  );

  if (aliasRedirectTo) return <Navigate to={aliasRedirectTo} replace />;
  if (loading) return <Layout><EpisodeDetailSkeleton /></Layout>;
  if (!data?.e) return <NotFoundState title="Nincs ilyen epizód" message="Ez az epizód nem létezik vagy eltávolításra került." />;
  const { p, e, textArticle } = data;
  if (textArticle) return (
    <Layout>
      <article className="container mx-auto max-w-3xl py-8 sm:py-12">
        <Link to={`/podcast/${p.slug}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft className="h-4 w-4" /> {p.display_title || p.title}
        </Link>
        <p className="mt-6 text-sm font-medium text-muted-foreground">Infostart · Szöveges hír</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">{textArticle.heading}</h1>
        <time className="mt-3 block text-sm text-muted-foreground" dateTime={textArticle.publishedDate}>{textArticle.publishedLabel}</time>
        {coverImage && <div className="mt-5 max-w-40"><PodcastCover title={textArticle.heading} src={coverImage} originalImage size="lg" loading="eager" /></div>}
        <p className="mt-5 text-lg leading-relaxed">{textArticle.context}</p>
        <section className="mt-8 rounded-xl border border-border p-5">
          <h2 className="font-semibold">Eredeti forrás</h2>
          <p className="mt-2 text-sm text-muted-foreground">{textArticle.notice}</p>
          <p className="mt-3">{textArticle.sourceTitle}</p>
          <a href={textArticle.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-3 font-semibold text-primary-foreground">
            <ExternalLink className="h-4 w-4" />{textArticle.sourceLabel}
          </a>
        </section>
      </article>
    </Layout>
  );
  const summary = pickEpisodeFullSummary(e, 420) || sanitizeHungarianPublicText(e.summary);
  const description = sanitizeHungarianPublicText(e.description);
  const understanding = getEpisodeUnderstanding(e);
  const handleSeek = (sec: number) => {
    const a = audioRef.current;
    if (!a) return;
    try {
      a.currentTime = sec;
      void a.play();
    } catch { /* noop */ }
  };
  const displayCategory = categoryLabel(p.category);
  const hasEntities =
    ENT_KINDS.some(({ kind }) => ((e[ENTITY_COLUMN[kind]] || []) as string[]).length > 0) || personLinks.length > 0;
  const personSlugByName = new Map(personLinks.map((r) => [r.name.trim().toLowerCase(), r.slug]));

  const EntList = ({ kind, label }: { kind: EntityKind; label: string }) => {
    let items: string[] = e[ENTITY_COLUMN[kind]] || [];
    if (kind === "person") {
      // Add canonical (alias-resolved) people that the raw array didn't contain.
      const seen = new Set(items.map((v) => String(v).trim().toLowerCase()));
      const extra = personLinks.filter((r) => !seen.has(r.name.trim().toLowerCase())).map((r) => r.name);
      items = [...items, ...extra];
    }
    if (!items?.length) return null;
    return (
      <div>
        <div className="text-xs uppercase tracking-wide text-muted-foreground mb-2">{label}</div>
        <div className="flex flex-wrap gap-2">
          {items.map((v) => {
            const canonicalSlug = kind === "person" ? personSlugByName.get(String(v).trim().toLowerCase()) : undefined;
            // A person name without a link on this episode stays plain text: guessing the
            // page from the name would attach a namesake to someone else's identity.
            if (kind === "person" && !canonicalSlug) {
              return (
                <span key={v} className="px-2.5 py-1 rounded-full bg-secondary text-sm">
                  {v}
                </span>
              );
            }
            return (
              <Link
                key={v}
                to={canonicalSlug ? `/szemelyek/${canonicalSlug}` : entityHref(kind, v)}
                rel={canonicalSlug ? undefined : "nofollow"}
                className="px-2.5 py-1 rounded-full bg-secondary text-sm hover:bg-accent hover:text-accent-foreground"
              >
                {v}
              </Link>
            );
          })}
        </div>
      </div>
    );

  };

  return (
    <Layout>
      <div className="container mx-auto py-6 sm:py-10 max-w-5xl">
        <section className="border-b border-border pb-8">
          <Link
            to={`/podcast/${p.slug}`}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            {p.display_title || p.title}
          </Link>

          <div className="mt-5 grid gap-5 sm:grid-cols-[132px_1fr] lg:grid-cols-[160px_1fr]">
            <div className="mx-auto w-32 sm:mx-0 sm:w-40">
              <PodcastCover
                title={p.display_title || p.title}
                src={coverImage || e.image_url || p.image_url}
                originalImage
                size="lg"
                loading="eager"
                fetchPriority="high"
              />
            </div>

            <div className="min-w-0 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <Link
                  to={`/podcast/${p.slug}`}
                  className="inline-flex items-center rounded-full border border-border bg-card px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground hover:border-primary/40 hover:text-primary"
                >
                  {p.display_title || p.title}
                </Link>
                {displayCategory && (
                  <Link
                    to={categoryHref(p.category)}
                    className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary"
                  >
                    {displayCategory}
                  </Link>
                )}
                {e.published_at && freshnessOf(e.published_at) === "new" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-1 text-[10px] font-semibold text-primary">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" /> ÚJ
                  </span>
                )}
              </div>

              <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl">
                {e.display_title || e.title}
              </h1>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground sm:justify-start">
                {e.published_at && (
                  <span className="inline-flex items-center gap-1.5" title={new Date(e.published_at).toLocaleString()}>
                    <CalendarDays className="h-4 w-4" />
                    {relativeTime(e.published_at)}
                  </span>
                )}
                {formatDurationHu(e.duration_seconds) && (
                  <span className="inline-flex items-center gap-1.5" title="Epizód hossza">
                    <Clock className="h-4 w-4" />
                    {formatDurationHu(e.duration_seconds)}
                  </span>
                )}
                {understanding?.headline && (
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Podiverzum ajánlóval
                  </span>
                )}
              </div>

              {summary && (
                <p className="mx-auto mt-4 max-w-3xl text-base leading-relaxed text-foreground/85 sm:mx-0 sm:text-lg">
                  {summary}
                </p>
              )}
              {intentNavigation && intentNavigation.episodeId === e.id && intentNavigation.links.length > 0 && (
                <nav aria-label="Kapcsolódó adások és források" className="mt-4 rounded-lg border border-border p-3 text-sm sm:text-left">
                  <h2 className="font-medium">Kapcsolódó adások és források</h2>
                  <ul className="mt-2 space-y-2">
                    {intentNavigation.links.map(link => <li key={link.href}>
                      {link.external
                        ? <a href={link.href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">{link.label}</a>
                        : <Link to={link.href} className="font-medium text-primary underline-offset-4 hover:underline">{link.label}</Link>}
                    </li>)}
                  </ul>
                </nav>
              )}
              <div className="mt-4 flex justify-center sm:justify-start">
                <EpisodeClusterChips episodeId={e.id} limit={6} />
              </div>
            </div>
          </div>
        </section>

        {(() => {
          const playerAudioUrl = playableAudioUrl(e);
          const canInternalPlay = !!playerAudioUrl;
          const isProvenBroken = isAudioSourceProvenBroken(e);
          const isCurrent = currentEpisode?.id === e.id;
          const isThisPlaying = isCurrent && isPlaying;
          const hasPlaybackError = isCurrent && !!playerError;
          const alternative = playbackAlternative(e, isCurrent ? currentEpisode?.audioUrl : (playerAudioUrl || e.audio_url));
          const alternativeHref = alternative?.href ?? null;

          const handleInternalPrimary = () => {
            if (!playerAudioUrl) return;
            if (isCurrent) {
              toggle();
              return;
            }
            const prog = getProgress(e.id);
            const canResume = !!prog && prog.currentTime > 30 && !prog.completed;
            const ep: SmartPlayerEpisode = {
              id: e.id,
              title: e.display_title || e.title,
              podcastId: p.id,
              podcastTitle: p.display_title || p.title,
              podcastSlug: p.slug || null,
              episodeSlug: e.slug || null,
              imageUrl: e.image_url || p.image_url || null,
              audioUrl: playerAudioUrl,
              externalUrl: alternativeHref,
            };
            play(ep, { resume: canResume });
          };

          const trackExternal = (platform: string, url: string) => {
            logPlayerEvent({
              eventType: "external_open",
              episodeId: e.id,
              podcastId: p.id,
              meta: { platform, url },
            });
          };

          const externalFallbackHref = alternativeHref;
          const externalFallbackLabel = alternative?.label ?? "Megnyitás az eredeti oldalon";
          const externalFallbackPlatform = alternative?.platform ?? "original_page";

          const isPlaceholder = !!e.is_prefetch_placeholder;

          return (
            <>
              {/* Primary CTA */}
              <div className="mt-6 flex flex-wrap items-center gap-2">
                {isPlaceholder ? (
                  <div className="w-full rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5">
                    <div className="flex items-center gap-2 text-primary font-semibold text-sm sm:text-base">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary" />
                      </span>
                      Az új epizód ma este 01:00-kor érkezik
                    </div>
                    <p className="mt-2 text-sm text-foreground/80">
                      Mentsd el ezt az oldalt, vagy kérj e-mailt — amint befut az RSS-en, egy kattintással itt tudod meghallgatni.
                    </p>
                    <div className="mt-3">
                      <PodcastNewEpisodeSubscribe podcastId={p.id} podcastTitle={p.display_title || p.title} />
                    </div>
                  </div>
                ) : hasPlaybackError ? (
                  <>
                    <span className="w-full text-sm text-muted-foreground" role="status">Ez a hangforrás most nem játszható le.</span>
                    {alternativeHref && (
                      <Button asChild>
                        <a href={alternativeHref} target="_blank" rel="noopener noreferrer" onClick={() => trackExternal("original_page", alternativeHref)}>
                          <ExternalLink className="mr-2 h-4 w-4" />Megnyitás másik oldalon
                        </a>
                      </Button>
                    )}
                    <Button variant={alternativeHref ? "outline" : "default"} onClick={resume}>Újrapróbálás</Button>
                  </>
                ) : canInternalPlay ? (
                  <button
                    onClick={handleInternalPrimary}
                    aria-label={isThisPlaying ? "Szünet" : "Hallgatás"}
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 font-semibold text-primary-foreground shadow-[0_6px_22px_-8px_hsl(var(--brand-red)/0.55)] transition-colors hover:bg-primary/90"
                  >
                    {isThisPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                    <span>{isThisPlaying ? "Szünet" : isCurrent ? "Folytatás" : "Hallgatás"}</span>
                  </button>
                ) : externalFallbackHref ? (
                  <>
                    {isProvenBroken && (
                      <span className="w-full text-sm text-muted-foreground">
                        A beágyazott hangfájl már nem elérhető ennél a kiadónál — az epizód itt hallgatható meg:
                      </span>
                    )}
                    <a
                      href={externalFallbackHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackExternal(externalFallbackPlatform, externalFallbackHref)}
                      className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 font-semibold text-primary-foreground shadow-[0_6px_22px_-8px_hsl(var(--brand-red)/0.55)] transition-colors hover:bg-primary/90"
                    >
                      <ExternalLink className="h-5 w-5" />
                      <span>{externalFallbackLabel}</span>
                    </a>
                  </>
                ) : null}
                {!isPlaceholder && <EpisodeMarks episodeId={e.id} />}
                {!isPlaceholder && (
                  <SharePanel title={`${e.display_title || e.title} — ${p.display_title || p.title}`} />
                )}
              </div>

              {!isPlaceholder && dailySeriesSeo(p.slug, p.title, e.title) && (
                <div className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
                  <div className="text-sm font-medium text-foreground mb-2">
                    Kérsz e-mailt a következő napi epizódról?
                  </div>
                  <PodcastNewEpisodeSubscribe podcastId={p.id} podcastTitle={p.display_title || p.title} />
                </div>
              )}

              {/* Secondary platform row: the episode's own platform link first, the show's otherwise */}
              {(() => {
                const appleHref: string | null = e.apple_url || p.apple_url || null;
                const spotifyHref: string | null = e.spotify_url || p.spotify_url || null;
                const youtubeHref: string | null = e.youtube_url || p.youtube_url || null;
                if (!(appleHref || spotifyHref || youtubeHref)) return null;
                return (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground mr-1 hidden sm:inline">
                    Más platformon
                  </span>
                  {appleHref && (
                    <a
                      href={appleHref}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => trackExternal("apple", appleHref)}
                      aria-label="Megnyitás Apple Podcasts-ban"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-card/60 text-xs text-foreground/80 hover:bg-secondary hover:text-foreground transition-colors"
                    >
                      <Apple className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Apple</span>
                    </a>
                  )}
                  {spotifyHref && (
                    <a
                      href={spotifyHref}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => trackExternal("spotify", spotifyHref)}
                      aria-label="Megnyitás Spotify-on"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-card/60 text-xs text-foreground/80 hover:bg-secondary hover:text-foreground transition-colors"
                    >
                      <Music className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Spotify</span>
                    </a>
                  )}
                  {youtubeHref && (
                    <a
                      href={youtubeHref}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => trackExternal("youtube", youtubeHref)}
                      aria-label="Megnyitás YouTube-on"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-card/60 text-xs text-foreground/80 hover:bg-secondary hover:text-foreground transition-colors"
                    >
                      <Youtube className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">YouTube</span>
                    </a>
                  )}
                  {canInternalPlay && playbackPageUrl({ episode_url: e.episode_url, audio_url: e.audio_url }) && (
                    <a
                      href={e.episode_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => trackExternal("original_page", e.episode_url)}
                      aria-label="Eredeti oldal megnyitása"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-card/60 text-xs text-foreground/80 hover:bg-secondary hover:text-foreground transition-colors"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Eredeti</span>
                    </a>
                  )}
                </div>
                );
              })()}

              {/* Smart Player card (or legacy inline fallback) */}
              {smartPlayerVisible ? (
                !(isProvenBroken && externalFallbackHref) && <EpisodeAudioPlayer episode={e} podcast={p} />
              ) : (
                canInternalPlay && playerAudioUrl && (
                  <InlineAudioPlayer ref={audioRef} src={playerAudioUrl} title={e.display_title || e.title} />
                )
              )}
            </>
          );
        })()}

        {understanding && (
          <section className="mt-6 rounded-lg border border-primary/30 bg-primary/5 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
              <Brain className="h-4 w-4 text-primary" />
              A Podiverzum szerint
            </div>
            <p className="text-base font-medium text-foreground">{understanding.headline}</p>
            {understanding.chips.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {understanding.chips.map((chip) => {
                  // Person chips link only through this episode's person links (never by name).
                  const personSlug = chip.kind === "person" ? personSlugByName.get(chip.label.trim().toLowerCase()) : undefined;
                  if (chip.kind === "person" && !personSlug) {
                    return (
                      <span key={`${chip.kind}-${chip.label}`} className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground/85">
                        {chip.label}
                      </span>
                    );
                  }
                  return (
                    <Link
                      key={`${chip.kind}-${chip.label}`}
                      to={personSlug ? `/szemelyek/${personSlug}` : entityHref(chip.kind, chip.label)} rel="nofollow"
                      className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground/85 transition-colors hover:border-primary/40 hover:text-primary"
                      aria-label={`${ENTITY_LABEL[chip.kind]}: ${chip.label}`}
                    >
                      {chip.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Kapcsolódó epizódok — előre hozva, hogy a social forgalom is lássa a fold közelében. */}
        <RelatedEpisodes episodeIdOverride={e.id} podcastIdOverride={p.id} variant="compact" />

        {cleanDesc ? (
          <section className="mt-6 rounded-lg border border-border bg-card p-4">
            <div className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Leírás</div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{cleanDesc.text}</div>
            <p className="mt-3 text-xs text-muted-foreground">
              Forrás:{" "}
              {cleanDesc.source_url ? (
                <a href={cleanDesc.source_url} target="_blank" rel="noopener nofollow" className="underline hover:text-primary">
                  {publicSourceLabel(cleanDesc.source)}
                </a>
              ) : publicSourceLabel(cleanDesc.source)}
              {" "}(reklámok és linkek nélkül)
            </p>
          </section>
        ) : description && description !== summary && (
          <section className="mt-6 rounded-lg border border-border bg-card p-4">
            <div className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Leírás</div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{description}</div>
          </section>
        )}

        <EpisodeAnswers episodeId={e.id} />
        <EpisodeSourceInsights episodeId={e.id} />

        {moments.length > 0 && (
          <KeyMoments moments={moments} audioUrl={playableAudioUrl(e)} onSeek={playableAudioUrl(e) ? handleSeek : undefined} />
        )}

        {hasEntities && (
          <div className="grid gap-4 mt-8 rounded-lg border border-border bg-card p-4">
            {ENT_KINDS.map(({ kind, label }) => <EntList key={kind} kind={kind} label={label} />)}
          </div>
        )}

        {/* "Ha tetszett, oszd meg" — másodlagos share panel az oldal alján, közvetlenül a similar előtt */}
        <section className="mt-10 rounded-lg border border-primary/25 bg-primary/5 p-4">
          <div className="text-sm font-semibold text-foreground mb-2">Tetszett? Oszd meg egy ismerőssel:</div>
          <SharePanel title={`${e.display_title || e.title} — ${p.display_title || p.title}`} />
        </section>

        <SimilarEpisodes episodeId={e.id} />

        {moreFromPod.length > 0 && (
          <section className="mt-10">
            <h2 className="font-semibold mb-3">További epizódok — {p.display_title || p.title}</h2>
            <EpisodeList items={moreFromPod} showEntities />
          </section>
        )}

        <p className="text-xs text-muted-foreground mt-10">
          Nyilvános RSS-forrásból indexelve{p.rss_url ? ` (${(() => { try { return new URL(p.rss_url).hostname; } catch { return "forrás"; } })()})` : ""}.
          Frissesség, forrásminőség és relevancia alapján rangsorolva.
        </p>
      </div>
    </Layout>
  );
}
