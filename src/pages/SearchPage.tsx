import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import { PodcastCard, PodcastLite } from "@/components/PodcastCard";
import { EpisodeList, EpisodeLite } from "@/components/EpisodeCard";
import { Building2, Hash, Search } from "lucide-react";
import { setSeo } from "@/lib/seo";
import { searchEpisodes, parseQuery, normalizeQuery, MATCH_LABEL } from "@/lib/search";
import { episodeExactFields, exactMatchLabel, exactPhraseMatch, parseExactPhraseQuery, stripSearchQuotes, type ExactPhraseInfo } from "@/lib/exactPhrase";
import { episodeScore } from "@/lib/episodeRank";
import { pushRecentSearch } from "@/lib/recentSearches";
import { notifyLiveEvent } from "@/lib/liveTelegramNotify";
import { trackSearchResultOpened, trackSearchSubmitted, type SearchResultKind } from "@/lib/analytics";
import { SearchStagedLoader } from "@/components/SearchStagedLoader";
import { buildPersonCardContextLine, type PersonCardData } from "@/components/PersonCard";
import { sanitizeHungarianPublicText } from "@/lib/publicTextLanguage";
import { categoryLabel } from "@/lib/categoryLabels";
import { imageSrcSet, optimizedImageUrl } from "@/lib/image";
import {
  readSearchResultsCache,
  readSearchScrollPosition,
  updateSearchResultsCache,
  writeSearchResultsCache,
  writeSearchScrollPosition,
} from "@/lib/searchResultsCache";

type SortKey = "best" | "newest" | "rank";
type SearchPersonData = PersonCardData & {
  gated_episode_count: number | null;
  is_public?: boolean | null;
  is_indexable?: boolean | null;
  activation_status?: string | null;
  ai_recommended_action?: string | null;
  ai_review_status?: string | null;
  identity_status?: string | null;
  is_deceased?: boolean | null;
  is_historical?: boolean | null;
  has_archival_evidence?: boolean | null;
};

const EXAMPLES = [
  "MNB kamatdöntés",
  "magyar tőzsde",
  "Hold Alapkezelő",
  "mesterséges intelligencia",
  "magyar gazdaság",
];

function escapeIlike(s: string) { return s.replace(/[%,_]/g, " ").replace(/[(),]/g, " "); }

function withSearchTimeout<T>(promise: Promise<T>, timeoutMs = 14500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("search_timeout")), timeoutMs);
    promise.then(
      (value) => { window.clearTimeout(timer); resolve(value); },
      (error) => { window.clearTimeout(timer); reject(error); },
    );
  });
}

function scorePodcast(p: any, terms: string[], fullPhrase: string): number {
  let s = 0;
  const title = (p.title || "").toLowerCase();
  const displayTitle = (p.display_title || "").toLowerCase();
  const summary = sanitizeHungarianPublicText(p.summary).toLowerCase();
  const desc = sanitizeHungarianPublicText(p.description).toLowerCase();
  const cat = (p.category || "").toLowerCase();
  const phrase = fullPhrase.toLowerCase().trim();
  // Full-phrase title hit: huge boost (e.g. "zsiday viktor" -> "Zsiday Viktor podcast")
  if (phrase && phrase.length >= 3) {
    if (title === phrase || displayTitle === phrase) s += 400;
    else if (title.includes(phrase) || displayTitle.includes(phrase)) s += 200;
    else if (summary.includes(phrase)) s += 30;
    else if (desc.includes(phrase)) s += 15;
  }
  terms.forEach((term) => {
    const t = term.toLowerCase();
    if (title === t) s += 50;
    if (title.includes(t)) s += 25;
    if (displayTitle.includes(t)) s += 20;
    if (cat.includes(t)) s += 8;
    if (summary.includes(t)) s += 6;
    if (desc.includes(t)) s += 3;
  });
  return s;
}

function sanitizeSearchAnswer(answer: string): string {
  const clean = sanitizeHungarianPublicText(answer);
  return clean.length >= 20 ? clean : "";
}

function sanitizeSearchWhy(reason: unknown): string | null {
  const clean = sanitizeHungarianPublicText(String(reason || ""));
  return clean.length >= 12 ? clean : null;
}

function isSafeSearchPerson(p: any): boolean {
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
  return Number(p.gated_episode_count ?? p.episode_count ?? 0) >= 1;
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initial = params.get("q") || "";
  const sortParam = (params.get("sort") as SortKey) || "best";
  const catParam = params.get("cat") || "";
  const [q, setQ] = useState(initial);
  const [podcasts, setPodcasts] = useState<PodcastLite[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryLabels, setCategoryLabels] = useState<Record<string, string>>({});
  const [heroPerson, setHeroPerson] = useState<SearchPersonData | null>(null);
  // Same-name catalog people whose identity is not confirmed (no auto-merge).
  const [personCandidates, setPersonCandidates] = useState<Array<{ name: string; slug: string | null; disambiguation_label?: string | null; gated_episode_count?: number | null }>>([]);
  const [broadened, setBroadened] = useState(false);
  const [semanticUsed, setSemanticUsed] = useState(false);
  const [suggestion, setSuggestion] = useState<string>("");
  const [aiAnswer, setAiAnswer] = useState<string>("");
  const [aiAnswerLoading, setAiAnswerLoading] = useState(false);
  // Sources the answer was generated from, frozen at request time so [n] always
  // points to the same episode regardless of later sorting/filtering.
  const [aiSources, setAiSources] = useState<{ title: string; href: string }[]>([]);
  const [piFallback, setPiFallback] = useState<{ candidates: any[]; staged: number } | null>(null);
  const [confidence, setConfidence] = useState<"high" | "medium" | "low" | null>(null);
  const [pinnedPodcast, setPinnedPodcast] = useState<any | null>(null);
  const [heroOrganization, setHeroOrganization] = useState<any | null>(null);
  const [heroTopic, setHeroTopic] = useState<any | null>(null);
  const [degradedSearch, setDegradedSearch] = useState<"timeout" | "fallback" | null>(null);
  const [timestampMatchCount, setTimestampMatchCount] = useState(0);
  // Set when the query asked for recent content ("mostanában", "a héten").
  const [recentWindowDays, setRecentWindowDays] = useState<number | null>(null);
  const [noRelevant, setNoRelevant] = useState(false);
  const [exactInfo, setExactInfo] = useState<ExactPhraseInfo | null>(null);
  const exactQuery = useMemo(() => parseExactPhraseQuery(initial), [initial]);
  const plainQuery = exactQuery.plainText || initial.trim();
  const lastLoggedRef = useRef<string>("");
  const answerAbortRef = useRef<AbortController | null>(null);
  const navigatingAwayRef = useRef(false);

  useEffect(() => { setQ(initial); }, [initial]);

  useEffect(() => {
    if (!initial) return;
    const restoreScroll = () => {
      const savedScrollY = readSearchScrollPosition(initial);
      if (savedScrollY > 0) window.scrollTo({ top: savedScrollY, behavior: "auto" });
    };
    const timers = [100, 400, 800].map((delay) => window.setTimeout(restoreScroll, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [initial]);

  useEffect(() => {
    if (!initial) return;
    navigatingAwayRef.current = false;
    let frame = 0;
    const rememberScroll = () => {
      if (navigatingAwayRef.current || window.location.pathname !== "/kereses") return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        if (navigatingAwayRef.current || window.location.pathname !== "/kereses") return;
        if (window.scrollY === 0) return;
        writeSearchScrollPosition(initial, window.scrollY);
      });
    };
    window.addEventListener("scroll", rememberScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", rememberScroll);
      window.cancelAnimationFrame(frame);
    };
  }, [initial]);

  // Load HU category label map (taxonomy_key -> HU name)
  useEffect(() => {
    supabase.from("categories").select("name,taxonomy_keys").then(({ data }) => {
      if (!data) return;
      const map: Record<string, string> = {};
      (data as any[]).forEach((c) => {
        (c.taxonomy_keys || []).forEach((k: string) => { if (k && !map[k]) map[k] = c.name; });
      });
      setCategoryLabels(map);
    }, () => {});
  }, []);

  // Hero person: best person match for the query (accent-insensitive via normalized_name)
  useEffect(() => {
    setHeroPerson(null);
    const phrase = stripSearchQuotes(initial);
    if (phrase.length < 3) return;
    const phraseNorm = phrase.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("people")
        .select("name,slug,image_url,short_bio,ai_bio,gated_episode_count,episode_count,podcast_count,is_public,is_indexable,activation_status,ai_recommended_action,ai_review_status,identity_status,normalized_name,disambiguation_label,identity_ambiguous,manual_approved,ai_bio_status,ai_bio_confidence,wikipedia_match_status,wikipedia_match_confidence,is_deceased,is_historical,has_archival_evidence,persona,is_topic_only,date_of_death,is_living,participant_count,host_count,guest_count")
        .ilike("normalized_name", `%${phraseNorm.replace(/[%_]/g, " ")}%`)
        .eq("is_public", true)
        .eq("is_indexable", true)
        .in("activation_status", ["indexable", "manual_approved", "active"])
        .order("gated_episode_count", { ascending: false, nullsFirst: false })
        .limit(5);
      if (cancelled || !data?.length) return;
      // Same-name homonyms or an unconfirmed exact identity: never pick one person.
      const exactRows = (data as any[]).filter((p) => (p.normalized_name || "") === phraseNorm);
      if (exactRows.length > 1 || (exactRows.length === 1 && !isSafeSearchPerson(exactRows[0]))) return;
      const safeRows = (data as any[]).filter(isSafeSearchPerson);
      const best = safeRows.find((p) => (p.normalized_name || "") === phraseNorm)
        || safeRows.find((p) => (p.normalized_name || "").includes(phraseNorm))
        || safeRows[0];
      if (best && (best.gated_episode_count ?? 0) >= 1) setHeroPerson(best as any);
    })();
    return () => { cancelled = true; };
  }, [initial]);


  useEffect(() => {
    setSeo({
      title: initial ? `${initial} – Podiverzum keresés` : "Keresés magyar podcastok között – Podiverzum",
      description: initial
        ? `Podcast epizódok ehhez a kereséshez: „${initial}”. Keress téma, név, cég vagy ötlet alapján.`
        : "Keress magyar podcast epizódok között téma, név, cég vagy ötlet alapján.",
      noindex: !initial,
    });
    // Quoted results can contain a permission-gated publisher transcript
    // match. Never serve a cached result across source/rights revocation or
    // feature-flag changes. Normal searches retain the existing cache.
    const cached = initial && !exactQuery.hasExact ? readSearchResultsCache(initial) : null;
    setBroadened(Boolean(cached?.metadata.broadened));
    setSemanticUsed(false);
    setSuggestion("");
    setAiAnswer(cached?.aiAnswer || "");
    setPiFallback(null);
    setConfidence((cached?.metadata.confidence as "high" | "medium" | "low" | null) || null);
    setPinnedPodcast(cached?.metadata.pinnedPodcast || null);
    setPersonCandidates(Array.isArray(cached?.metadata.personCandidates) ? cached.metadata.personCandidates as any[] : []);
    setHeroOrganization(cached?.metadata.heroOrganization || null);
    setHeroTopic(cached?.metadata.heroTopic || null);
    setDegradedSearch((cached?.metadata.degradedSearch as "timeout" | "fallback" | null) || null);
    setTimestampMatchCount(Number(cached?.metadata.timestampMatchCount || 0));
    setRecentWindowDays(Number(cached?.metadata.recentWindowDays) || null);
    setNoRelevant(Boolean(cached?.metadata.noRelevant));
    setExactInfo((cached?.metadata.exactPhrase as ExactPhraseInfo | null | undefined) || null);
    answerAbortRef.current?.abort();
    if (exactQuery.hasExact) setAiAnswerLoading(false);
    if (!initial) { setPodcasts([]); setEpisodes([]); setAiAnswerLoading(false); return; }
    if (cached) {
      setEpisodes(cached.episodes as EpisodeLite[]);
      setPodcasts(cached.podcasts as PodcastLite[]);
      setCategories(cached.categories);
      setSemanticUsed(Boolean(cached.metadata.semanticUsed));
      setSuggestion(String(cached.metadata.suggestion || ""));
      setLoading(false);
      setAiAnswerLoading(false);
      return;
    }
    setEpisodes([]);
    setPodcasts([]);
    pushRecentSearch(initial);
    notifyLiveEvent("search_submit", { q: initial });

    setLoading(true);
    let cancelled = false;
    (async () => {
      let mapped: EpisodeLite[] = [];
      let usedFallback = false;
      let semantic = false;
      let searchDiagnostics: any = null;
      let exactMeta: ExactPhraseInfo | null = null;

      const applyHybridResponse = (data: any) => {
        let eps = (data?.episodes || []) as any[];
        const next = eps.slice(0, 80).map((e) => {
          const safeWhy = sanitizeSearchWhy(e.why_matched);
          const evidenceLabel = typeof e.name_evidence?.label === "string" ? e.name_evidence.label : null;
          const exactLabel = typeof e.exact_match?.label === "string" ? e.exact_match.label : null;
          return { ...e, matchBadge: exactLabel || evidenceLabel || (safeWhy ? null : "Kulcsszavas találat"), why_matched: safeWhy };
        });
        setTimestampMatchCount(next.filter((e) => Number.isFinite(Number(e.chunk_match?.timestamp_start_seconds))).length);
        setCategories(Array.from(new Set(eps.map((e) => e.podcasts?.category).filter(Boolean) as string[])));
        return { mapped: next, semantic: !!data?.semantic, reranked: !!data?.reranked };
      };

      // Quality-first: one hybrid call with rerank enabled. The previous 2-phase
      // pattern (rerank:false → rerank:true) caused result flicker and surfaced
      // weak results above better final ones — explicitly disallowed by policy.
      try {
        const phase1 = await withSearchTimeout(supabase.functions.invoke("search-hybrid", {
          body: { q: initial, limit: 80, rerank: true, lang: "hu", latency_mode: "quality", soft_budget_ms: 13500 },
        }));
        if (phase1.error) throw phase1.error;
        if (cancelled) return;
        searchDiagnostics = phase1.data || null;
        setRecentWindowDays(Number(phase1.data?.temporal_intent?.window_days) || null);
        setNoRelevant(Boolean(phase1.data?.no_relevant_results));
        const r1 = applyHybridResponse(phase1.data);
        mapped = r1.mapped;
        semantic = r1.semantic;
        setEpisodes(mapped);
        setSemanticUsed(semantic || r1.reranked);
        const ex = phase1.data?.exact_phrase;
        if (ex && Array.isArray(ex.phrases)) {
          exactMeta = { phrases: ex.phrases.map(String), total: Number(ex.total) || mapped.length };
          setExactInfo(exactMeta);
        }
        const cb = phase1.data?.confidence_band;
        if (cb === "high" || cb === "medium" || cb === "low") setConfidence(cb);
        const pin = phase1.data?.podcast_pin;
        if (pin?.slug) {
          setPinnedPodcast({
            id: pin.slug, slug: pin.slug, title: pin.title,
            image_url: pin.image_url, description: pin.description,
            summary: pin.description,
          });
        }
        const candidates = Array.isArray(phase1.data?.person_candidates) ? phase1.data.person_candidates : [];
        setPersonCandidates(candidates.filter((c: any) => c?.name).slice(0, 6));
        const personPin = phase1.data?.person_pin;
        if (personPin?.slug && isSafeSearchPerson(personPin)) {
          setHeroPerson({
            name: personPin.name,
            slug: personPin.slug,
            image_url: personPin.image_url || null,
            short_bio: personPin.short_bio || null,
            ai_bio: personPin.ai_bio || null,
            gated_episode_count: personPin.gated_episode_count ?? null,
            episode_count: personPin.gated_episode_count ?? personPin.episode_count ?? 0,
            podcast_count: personPin.podcast_count ?? 0,
            is_public: personPin.is_public ?? null,
            is_indexable: personPin.is_indexable ?? null,
            activation_status: personPin.activation_status ?? null,
            ai_recommended_action: personPin.ai_recommended_action ?? null,
            ai_review_status: personPin.ai_review_status ?? null,
            identity_status: personPin.identity_status ?? null,
            disambiguation_label: personPin.disambiguation_label || null,
            identity_ambiguous: personPin.identity_ambiguous ?? null,
            manual_approved: personPin.manual_approved ?? null,
            ai_bio_status: personPin.ai_bio_status ?? null,
            ai_bio_confidence: personPin.ai_bio_confidence ?? null,
            wikipedia_match_status: personPin.wikipedia_match_status ?? null,
            wikipedia_match_confidence: personPin.wikipedia_match_confidence ?? null,
            is_deceased: personPin.is_deceased ?? null,
            is_historical: personPin.is_historical ?? null,
            has_archival_evidence: personPin.has_archival_evidence ?? null,
          });
        }
        const organizationPin = phase1.data?.organization_pin;
        if (organizationPin?.slug) setHeroOrganization(organizationPin);
        const topicPin = phase1.data?.topic_pin;
        if (topicPin?.slug) setHeroTopic(topicPin);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        console.warn("search-hybrid failed, falling back to legacy", err);
        usedFallback = true;
        setDegradedSearch((err as Error)?.message === "search_timeout" ? "timeout" : "fallback");
        const result = await searchEpisodes({ rawQuery: initial, scope: "all", limit: 80 });
        if (cancelled) return;
        if (result.suggestion && result.suggestion.toLowerCase() !== initial.toLowerCase()) setSuggestion(result.suggestion);
        let chosen = result.all;
        if (exactQuery.hasExact) {
          // Fallback list ignores quotes; keep only verified exact matches.
          chosen = chosen.filter((x) => exactPhraseMatch(episodeExactFields(x.e), exactQuery).ok);
        }
        const ranked = chosen.slice(0, 80);
        mapped = ranked.map((x) => {
          const exact = exactQuery.hasExact ? exactPhraseMatch(episodeExactFields(x.e), exactQuery) : null;
          return { ...x.e, matchBadge: exact ? exactMatchLabel(exact.fields) : (MATCH_LABEL[x.matchType] || "Kulcsszavas találat") };
        });
        if (exactQuery.hasExact) {
          exactMeta = { phrases: exactQuery.labels, total: mapped.length };
          setExactInfo(exactMeta);
        }
        semantic = result.semanticUsed;
        usedFallback = result.fallbackUsed || usedFallback;
        setCategories(Array.from(new Set(ranked.map((x) => x.e.podcasts?.category).filter(Boolean) as string[])));
        setTimestampMatchCount(0);
        setEpisodes(mapped);
        setSemanticUsed(semantic);
        setLoading(false);
      }

      setBroadened(usedFallback);

      if (lastLoggedRef.current !== initial) {
        lastLoggedRef.current = initial;
        const { data: sess } = await supabase.auth.getSession();
        const { terms } = parseQuery(normalizeQuery(initial).normalized || initial);
        supabase.from("search_events").insert({
          query: initial.slice(0, 200),
          terms_count: terms.length,
          result_count: mapped.length,
          fallback_used: usedFallback,
          timestamp_match_count: mapped.filter((e) => Number.isFinite(Number(e.chunk_match?.timestamp_start_seconds))).length,
          chunk_augmented_count: typeof searchDiagnostics?.chunk_augmented === "number" ? searchDiagnostics.chunk_augmented : 0,
          confidence_band: searchDiagnostics?.confidence_band || null,
          semantic_used: Boolean(searchDiagnostics?.semantic),
          reranked: Boolean(searchDiagnostics?.reranked),
          podcast_pin_slug: searchDiagnostics?.podcast_pin?.slug || null,
          person_pin_slug: searchDiagnostics?.person_pin?.slug || null,
          organization_pin_slug: searchDiagnostics?.organization_pin?.slug || null,
          topic_pin_slug: searchDiagnostics?.topic_pin?.slug || null,
          catalog_anchors: Array.isArray(searchDiagnostics?.catalog_anchors) ? searchDiagnostics.catalog_anchors : [],
          anchor_episode_candidates: typeof searchDiagnostics?.anchor_episode_candidates === "number" ? searchDiagnostics.anchor_episode_candidates : null,
          natural_question: searchDiagnostics?.natural_question || null,
          natural_question_fallback: typeof searchDiagnostics?.natural_question_fallback === "boolean" ? searchDiagnostics.natural_question_fallback : null,
          degraded_for_latency: Boolean(searchDiagnostics?.degraded_for_latency),
          timing: searchDiagnostics?.timing || null,
          viewport_width: typeof window !== "undefined" ? window.innerWidth : null,
          user_id: sess.session?.user.id || null,
        }).then(() => {}, () => {});
      }

      // Podcasts query (separate, simpler). Includes full-phrase title hit.
      // Quote marks are stripped here; exact mode re-verifies the phrase below.
      const { terms } = parseQuery(normalizeQuery(plainQuery).normalized || plainQuery);
      const fullPhrase = plainQuery;
      let pq = supabase
        .from("podcasts")
        .select("id,title,display_title,slug,summary,description,image_url,category,apple_url,spotify_url,youtube_url,website_url,featured,rss_status,podiverzum_rank,language_decision")
        .eq("language_decision", "accept_hungarian")
        .limit(60);
      if (fullPhrase.length >= 3) {
        const fp = `%${escapeIlike(fullPhrase)}%`;
        pq = pq.or([`title.ilike.${fp}`, `display_title.ilike.${fp}`, `description.ilike.${fp}`, `summary.ilike.${fp}`].join(","));
      }
      terms.forEach((t) => {
        const v = `%${escapeIlike(t)}%`;
        pq = pq.or([`title.ilike.${v}`, `display_title.ilike.${v}`, `description.ilike.${v}`, `summary.ilike.${v}`, `category.ilike.${v}`].join(","));
      });
      const { data: ps } = await pq;
      const visiblePs = (ps || []).filter((p: any) => {
        const status = String(p.rss_status || "");
        const decision = String(p.language_decision || "");
        return (
          decision === "accept_hungarian" &&
          !["failed", "inactive", "blocked", "dead"].includes(status)
        );
      }).filter((p: any) => !exactQuery.hasExact || exactPhraseMatch([
        { key: "title", text: p.title }, { key: "title", text: p.display_title },
        { key: "description", text: p.summary }, { key: "description", text: p.description },
      ], exactQuery).ok);
      const rankedPs = visiblePs
        .map((p) => ({ p, s: scorePodcast(p, terms, fullPhrase) + ((p.podiverzum_rank ?? 0) * 0.5) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 18)
        .map((x) => x.p);
      setPodcasts(rankedPs);

      const previousCache = exactQuery.hasExact ? null : readSearchResultsCache(initial);
      if (!exactQuery.hasExact) writeSearchResultsCache(initial, {
        createdAt: Date.now(),
        episodes: mapped,
        podcasts: rankedPs,
        categories: Array.from(new Set(mapped.map((e) => e.podcasts?.category).filter(Boolean) as string[])),
        metadata: {
          broadened: usedFallback,
          semanticUsed: semantic || Boolean(searchDiagnostics?.reranked),
          suggestion,
          confidence: searchDiagnostics?.confidence_band || null,
          pinnedPodcast: searchDiagnostics?.podcast_pin || null,
          heroOrganization: searchDiagnostics?.organization_pin || null,
          heroTopic: searchDiagnostics?.topic_pin || null,
          personCandidates: Array.isArray(searchDiagnostics?.person_candidates) ? searchDiagnostics.person_candidates.slice(0, 6) : [],
          degradedSearch,
          timestampMatchCount: mapped.filter((e) => Number.isFinite(Number(e.chunk_match?.timestamp_start_seconds))).length,
          recentWindowDays: Number(searchDiagnostics?.temporal_intent?.window_days) || null,
          noRelevant: Boolean(searchDiagnostics?.no_relevant_results),
          exactPhrase: exactMeta,
        },
        scrollY: previousCache?.scrollY || 0,
      });

      // PodcastIndex live fallback: if local DB has 0 podcast title matches and the
      // query looks like a name, ask PI byterm. The fallback fn also stages best
      // matches into pi_feed_staging so the pipeline ingests them in minutes.
      const looksLikeName = fullPhrase.length >= 3 && /[a-zA-ZáéíóöőúüűÁÉÍÓÖŐÚÜŰ]/.test(fullPhrase);
      if (!exactQuery.hasExact && rankedPs.length === 0 && mapped.length === 0 && looksLikeName) {
        supabase.functions.invoke("search-pi-fallback", {
          body: { query: fullPhrase, maxStage: 5 },
        }).then(({ data, error }) => {
          if (cancelled || error || !data?.candidates?.length) return;
          setPiFallback({ candidates: data.candidates, staged: data.staged || 0 });
        }, () => { /* ignore */ });
      }

      // Kick off streaming AI answer when we have enough top results.
      if (!exactQuery.hasExact && mapped.length >= 1) {
        setAiAnswerLoading(true);
        setAiSources(mapped.slice(0, 6).map((e: any) => ({
          title: e.display_title || e.title,
          href: e.podcasts?.slug && e.slug ? `/podcast/${e.podcasts.slug}/${e.slug}` : "",
        })));
        const ctrl = new AbortController();
        answerAbortRef.current = ctrl;
        try {
          // VITE_SUPABASE_URL can be missing in some production builds — fall back to
          // the known project URL so the AI answer never posts to "/undefined/...".
          const base = (import.meta.env.VITE_SUPABASE_URL as string) || "https://yoxewklaybougzpmzvkg.supabase.co";
          const anon = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlveGV3a2xheWJvdWd6cG16dmtnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1ODAxNDAsImV4cCI6MjA5NDE1NjE0MH0.R5tBT9VgFqWPvd5AYPIb16vJXmB7c116MSMfAuogwv8";
          const url = `${base}/functions/v1/search-answer`;
          const resp = await fetch(url, {
            method: "POST",
            signal: ctrl.signal,
            headers: { "Content-Type": "application/json", apikey: anon, Authorization: `Bearer ${anon}` },
            body: JSON.stringify({
              q: plainQuery,
              episodes: mapped.slice(0, 6).map((e: any) => ({
                title: e.display_title || e.title,
                podcast: e.podcasts?.title || "",
                summary: sanitizeHungarianPublicText(e.ai_summary) || sanitizeHungarianPublicText(e.summary) || "",
              })),
            }),
          });
          if (resp.ok && resp.body) {
            const reader = resp.body.getReader();
            const dec = new TextDecoder();
            let buf = ""; let acc = ""; let done = false;
            while (!done) {
              const { done: d, value } = await reader.read();
              if (d) break;
              buf += dec.decode(value, { stream: true });
              let nl: number;
              while ((nl = buf.indexOf("\n")) !== -1) {
                let line = buf.slice(0, nl); buf = buf.slice(nl + 1);
                if (line.endsWith("\r")) line = line.slice(0, -1);
                if (!line.startsWith("data: ")) continue;
                const js = line.slice(6).trim();
                if (js === "[DONE]") { done = true; break; }
                try {
                  const p = JSON.parse(js);
                  const c = p?.choices?.[0]?.delta?.content;
                  if (c) {
                    acc += c;
                    const nextAnswer = sanitizeSearchAnswer(acc);
                    setAiAnswer(nextAnswer);
                    updateSearchResultsCache(initial, { aiAnswer: nextAnswer });
                  }
                } catch { buf = line + "\n" + buf; break; }
              }
            }
          }
        } catch (e) {
          if ((e as any)?.name !== "AbortError") console.warn("answer stream", e);
        } finally {
          setAiAnswerLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      answerAbortRef.current?.abort();
    };
  }, [initial]);

  const flatTerms = useMemo(
    () => exactQuery.hasExact ? [...exactQuery.labels, ...exactQuery.freeTermsRaw] : parseQuery(initial).terms,
    [initial, exactQuery],
  );
  const labelOfCat = (c: string) => categoryLabels[c] || categoryLabel(c);
  // One button per visible label: different raw keys ("Önfejlesztés", "self-improvement")
  // can share the same Hungarian label, so dedupe by label and filter by label.
  const categoryButtons = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of categories) {
      const l = labelOfCat(c);
      if (!seen.has(l.toLowerCase())) seen.set(l.toLowerCase(), c);
    }
    return Array.from(seen.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, categoryLabels]);
  const displayedEpisodes = useMemo(() => {
    const catLabel = catParam ? labelOfCat(catParam).toLowerCase() : "";
    const filtered = catParam
      ? episodes.filter((episode) => {
          const c = episode.podcasts?.category || "";
          return c === catParam || (c && labelOfCat(c).toLowerCase() === catLabel);
        })
      : episodes;
    if (sortParam === "newest") {
      return filtered.slice().sort((a, b) => new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime());
    }
    if (sortParam === "rank") return filtered.slice().sort((a, b) => episodeScore(b) - episodeScore(a));
    return filtered;
  }, [episodes, catParam, sortParam]);

  const setSort = (s: SortKey) => {
    const next = new URLSearchParams(params);
    next.set("q", initial); next.set("sort", s);
    if (catParam) next.set("cat", catParam);
    setParams(next);
  };
  const setCat = (c: string) => {
    const next = new URLSearchParams(params);
    next.set("q", initial);
    if (sortParam) next.set("sort", sortParam);
    if (c) next.set("cat", c); else next.delete("cat");
    setParams(next);
  };

  // Hero podcast match: prefer the server-pinned podcast (accent-insensitive,
  // multi-tier RPC). Fall back to local word-boundary phrase match if no pin.
  const heroPodcast = useMemo(() => {
    if (loading) return null;
    if (pinnedPodcast) {
      const local = podcasts.find((p) => p.slug === pinnedPodcast.slug);
      return local || pinnedPodcast;
    }
    const phrase = plainQuery.toLowerCase();
    if (phrase.length < 3) return null;
    const phraseRe = new RegExp(
      `(^|[^\\p{L}\\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`,
      "iu"
    );
    return podcasts.find((p) => {
      const t = (p.title || "");
      const d = ((p as any).display_title || "");
      return phraseRe.test(t) || phraseRe.test(d);
    }) || null;
  }, [initial, podcasts, loading, pinnedPodcast]);

  const podcastsList = heroPodcast ? podcasts.filter((p) => p.id !== heroPodcast.id && p.slug !== heroPodcast.slug) : podcasts;

  return (
    <Layout>
      <div
        className="container mx-auto py-10"
        onClickCapture={(event) => {
          const anchor = (event.target as HTMLElement).closest("a");
          if (!anchor || !initial) return;
          const destination = new URL(anchor.href, window.location.origin);
          if (destination.pathname === "/kereses") return;
          if (event.isTrusted) {
            const p = destination.pathname;
            const segments = p.split("/").filter(Boolean);
            const kind: SearchResultKind =
              p.startsWith("/podcast/")
                ? (segments.length >= 3 && segments[2] !== "epizodok" ? "episode" : "podcast")
                : p.startsWith("/szemelyek/") ? "person"
                : p.startsWith("/ceg/") ? "organization"
                : p.startsWith("/temak/") ? "topic"
                : "other";
            trackSearchResultOpened({ resultKind: kind, slug: segments[segments.length - 1] || null });
          }
          navigatingAwayRef.current = true;
          if (window.scrollY > 0) {
            const savedScrollY = window.scrollY;
            writeSearchScrollPosition(initial, savedScrollY);
            window.addEventListener("popstate", () => {
              [100, 400, 800].forEach((delay) => {
                window.setTimeout(() => window.scrollTo({ top: savedScrollY, behavior: "auto" }), delay);
              });
            }, { once: true });
          }
        }}
      >
        <h1 className="text-3xl font-semibold mb-2">Keresés</h1>
        <p className="text-muted-foreground mb-4 text-sm">
          Írj be egy vagy több szót, pl. <em>magyar gazdaság</em>. Idézőjelek között (<code className="px-1 bg-secondary rounded">"magyar gazdaság"</code>) pontosan arra a kifejezésre keresünk. A <code className="px-1 bg-secondary rounded">+</code> jellel megadhatod, hogy egy szónak szerepelnie kell.
        </p>
        <form onSubmit={(e) => { e.preventDefault(); if (e.isTrusted) trackSearchSubmitted(q, "search_page"); setParams({ q }); }} className="relative max-w-2xl">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="magyar gazdaság"
            className="w-full pl-10 pr-24 py-3 rounded-md bg-card border border-border focus:border-accent outline-none"
          />
          <button className="absolute right-2 top-1/2 -translate-y-1/2 bg-primary text-primary-foreground px-3 py-1.5 rounded-md text-sm">
            Keresés
          </button>
        </form>

        {!initial && (
          <div className="flex flex-wrap gap-2 mt-3">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={(e) => { if (e.isTrusted) trackSearchSubmitted(ex, "example"); setQ(ex); setParams({ q: ex }); }}
                className="px-3 py-1 rounded-full bg-secondary text-xs hover:bg-accent hover:text-accent-foreground"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {initial && (
          <div className="mt-5 sm:mt-6 text-xs">
            {/* Mobile: compact native select */}
            <div className="sm:hidden flex items-center gap-2">
              <label htmlFor="sort-mobile" className="text-muted-foreground">Rendezés:</label>
              <select
                id="sort-mobile"
                value={sortParam}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="bg-card border border-border rounded-md px-2 py-1 text-xs focus:border-primary outline-none"
              >
                <option value="best">Relevancia</option>
                <option value="newest">Legfrissebb</option>
                <option value="rank">Időtálló</option>
              </select>
            </div>
            {/* Desktop/tablet: button group, kept as-is */}
            <div className="hidden sm:flex flex-wrap gap-2 items-center">
              <span className="text-muted-foreground">Rendezés:</span>
              {([
                ["best", "Legjobb találat"],
                ["newest", "Legújabb"],
                ["rank", "Rangsor szerint"],
              ] as const).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setSort(k)}
                  className={`px-2.5 py-1 rounded-full border ${sortParam === k ? "bg-foreground text-background border-foreground" : "bg-card border-border hover:border-foreground/40"}`}
                >
                  {l}
                </button>
              ))}
              {categoryButtons.length > 1 && (
                <>
                  <span className="text-muted-foreground ml-2">Kategória:</span>
                  <button onClick={() => setCat("")} className={`px-2.5 py-1 rounded-full border ${!catParam ? "bg-foreground text-background border-foreground" : "bg-card border-border hover:border-foreground/40"}`}>Mind</button>
                  {categoryButtons.slice(0, 8).map((c) => (
                    <button key={c} onClick={() => setCat(c)} className={`px-2.5 py-1 rounded-full border ${catParam === c ? "bg-foreground text-background border-foreground" : "bg-card border-border hover:border-foreground/40"}`}>{categoryLabels[c] || categoryLabel(c)}</button>
                  ))}
                </>
              )}
            </div>
          </div>
        )}

        {initial && loading && <SearchStagedLoader query={initial} />}

        {initial && !loading && exactQuery.hasExact && displayedEpisodes.length === 0 && (
          <div className="mt-10 p-6 border border-border rounded-lg bg-card text-sm text-muted-foreground">
            Nincs olyan epizód, amelyben pontosan ez szerepel: {exactQuery.labels.map((l) => `„${l}”`).join(", ")}.{" "}
            {plainQuery && (
              <>
                <button
                  onClick={() => { setQ(plainQuery); setParams({ q: plainQuery }); }}
                  className="underline text-foreground font-medium"
                >
                  Keresés idézőjelek nélkül
                </button>
                {" "}— így a hasonló, kapcsolódó találatokat is megmutatjuk.
              </>
            )}
          </div>
        )}

        {initial && !loading && !exactQuery.hasExact && podcasts.length === 0 && displayedEpisodes.length === 0 && !piFallback && !heroPerson && !heroOrganization && !heroTopic && (
          <div className="mt-10 p-6 border border-border rounded-lg bg-card text-sm text-muted-foreground">
            {noRelevant
              ? "Átnéztük a legjobb jelölteket, de egyik epizód sem szól igazán arról, amit keresel. Inkább nem mutatunk gyenge találatokat. Próbáld meg más szavakkal, vagy írd le röviden a témát."
              : "Nem találtunk elég erős egyezést. Próbálj meg más megfogalmazást vagy konkrétabb nevet/témát."}
            {suggestion && suggestion.toLowerCase() !== initial.toLowerCase() && (
              <> Esetleg erre gondoltál: <button onClick={() => { setQ(suggestion); setParams({ q: suggestion }); }} className="underline text-foreground font-medium">{suggestion}</button>?</>
            )}{" "}
            Vagy <Link to="/kategoriak" className="underline text-foreground">böngéssz a kategóriák között</Link>.
          </div>
        )}

        {initial && !loading && piFallback && piFallback.candidates.length > 0 && podcasts.length === 0 && (
          <div className="mt-8 p-5 rounded-xl border border-primary/30 bg-gradient-to-br from-primary/5 to-transparent">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {piFallback.staged > 0 ? "Hamarosan elérhető" : "Külső forrásban megtaláltuk"}
              </span>
              {piFallback.staged > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" aria-hidden />
              )}
            </div>
            <p className="text-sm text-foreground/80 mb-3">
              Ezek még nem voltak az adatbázisunkban. {piFallback.staged > 0
                ? `Most beraktuk ${piFallback.staged} feedet a feldolgozási sorba — pár percen belül megjelennek az epizódok.`
                : "Már a feldolgozási sorban vannak."}
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {piFallback.candidates.slice(0, 6).map((c, i) => {
                const inner = (
                  <div className="flex gap-3 p-3 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors h-full">
                    {c.image_url && (
                      <img
                        src={optimizedImageUrl(c.image_url, { width: 80, height: 80 }) || c.image_url}
                        srcSet={imageSrcSet(c.image_url, [56, 80, 112])}
                        sizes="56px"
                        alt={c.title}
                        loading="lazy"
                        fetchPriority="low"
                        decoding="async"
                        className="w-14 h-14 rounded-md object-cover shrink-0 border border-border/60" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm leading-tight line-clamp-2">{c.title}</div>
                      {c.author && <div className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">{c.author}</div>}
                      <div className="text-[10px] mt-1.5 inline-flex items-center gap-1">
                        {c.status === "indexed" && <span className="text-primary font-medium">Elérhető →</span>}
                        {c.status === "staged" && <span className="text-muted-foreground">Hamarosan</span>}
                        {c.status === "new" && <span className="text-muted-foreground">Hamarosan</span>}
                      </div>
                    </div>
                  </div>
                );
                return c.status === "indexed" && c.podcast_slug ? (
                  <Link key={i} to={`/podcast/${c.podcast_slug}`}>{inner}</Link>
                ) : (
                  <div key={i}>{inner}</div>
                );
              })}
            </div>
          </div>
        )}

        {heroPerson && (
          <div className="mt-8">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-2">Legjobb személy találat</div>
            <Link
              to={`/szemelyek/${heroPerson.slug}`}
              className="flex gap-4 p-4 rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-card to-card hover:border-primary/70 transition-colors"
            >
              {heroPerson.image_url ? (
                <img
                  src={optimizedImageUrl(heroPerson.image_url, { width: 128, height: 128 }) || heroPerson.image_url}
                  srcSet={imageSrcSet(heroPerson.image_url, [80, 128, 160])}
                  sizes="(max-width: 640px) 80px, 96px"
                  alt={heroPerson.name}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover shrink-0 border border-border/60" />
              ) : (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-muted shrink-0 border border-border/60" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-base sm:text-lg leading-tight line-clamp-2">{heroPerson.name}</div>
                {typeof heroPerson.gated_episode_count === "number" && heroPerson.gated_episode_count > 0 && (
                  <div className="text-xs text-muted-foreground mt-1">{heroPerson.gated_episode_count} epizód</div>
                )}
                {buildPersonCardContextLine(heroPerson) && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mt-1.5">{buildPersonCardContextLine(heroPerson)}</p>
                )}
                <div className="text-[11px] text-primary font-medium mt-2">Személy oldal megnyitása →</div>
              </div>
            </Link>
          </div>
        )}

        {!heroPerson && personCandidates.length > 0 && (
          <div className="mt-8 p-4 rounded-2xl border border-border bg-card">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              {personCandidates.length > 1 ? "Azonos nevű személyek" : "Lehetséges személy"}
            </div>
            <p className="text-sm text-muted-foreground">
              {personCandidates.length > 1
                ? "Több azonos nevű személy szerepel a katalógusban. A találatok nem feltétlenül ugyanarra az emberre vonatkoznak."
                : "Az azonosság nincs megerősítve: az azonos nevű epizódok más emberre is vonatkozhatnak."}
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {personCandidates.map((c) => (
                <li key={c.slug || c.name}>
                  {c.slug ? (
                    <Link to={`/szemelyek/${c.slug}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-border text-sm hover:border-primary/60">
                      {c.name}{c.disambiguation_label ? ` (${c.disambiguation_label})` : ""}
                      {typeof c.gated_episode_count === "number" && c.gated_episode_count > 0 && <span className="text-xs text-muted-foreground">· {c.gated_episode_count} epizód</span>}
                    </Link>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full border border-border text-sm">{c.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {heroPodcast && (
          <div className="mt-8">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-2">Legjobb podcast találat</div>
            <Link
              to={`/podcast/${heroPodcast.slug}`}
              className="flex gap-4 p-4 rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-card to-card hover:border-primary/70 transition-colors"
            >
              {heroPodcast.image_url && (
                <img
                  src={optimizedImageUrl(heroPodcast.image_url, { width: 128, height: 128 }) || heroPodcast.image_url}
                  srcSet={imageSrcSet(heroPodcast.image_url, [80, 128, 160])}
                  sizes="(max-width: 640px) 80px, 96px"
                  alt={(heroPodcast as any).display_title || heroPodcast.title}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover shrink-0 border border-border/60" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-base sm:text-lg leading-tight line-clamp-2">
                  {(heroPodcast as any).display_title || heroPodcast.title}
                </div>
                {heroPodcast.category && <div className="text-xs text-muted-foreground mt-1">{categoryLabels[heroPodcast.category] || categoryLabel(heroPodcast.category)}</div>}
                {(sanitizeHungarianPublicText(heroPodcast.summary) || sanitizeHungarianPublicText(heroPodcast.description)) && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mt-1.5">
                    {sanitizeHungarianPublicText(heroPodcast.summary) || sanitizeHungarianPublicText(heroPodcast.description)}
                  </p>
                )}
                <div className="text-[11px] text-primary font-medium mt-2">Podcast megnyitása →</div>
              </div>
            </Link>
          </div>
        )}

        {heroOrganization && (
          <div className="mt-8">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-2">Legjobb cég / szervezet találat</div>
            <Link
              to={`/ceg/${heroOrganization.slug}`}
              className="flex gap-4 p-4 rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-card to-card hover:border-primary/70 transition-colors"
            >
              {heroOrganization.image_url ? (
                <img
                  src={optimizedImageUrl(heroOrganization.image_url, { width: 128, height: 128 }) || heroOrganization.image_url}
                  srcSet={imageSrcSet(heroOrganization.image_url, [80, 128, 160])}
                  sizes="(max-width: 640px) 80px, 96px"
                  alt={heroOrganization.name}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-contain shrink-0 border border-border/60 bg-background" />
              ) : (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-muted shrink-0 border border-border/60 flex items-center justify-center">
                  <Building2 className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-base sm:text-lg leading-tight line-clamp-2">{heroOrganization.name}</div>
                {(heroOrganization.ticker || heroOrganization.sector) && (
                  <div className="text-xs text-muted-foreground mt-1">
                    {[heroOrganization.ticker, heroOrganization.sector].filter(Boolean).join(" · ")}
                  </div>
                )}
                {typeof heroOrganization.gated_episode_count === "number" && heroOrganization.gated_episode_count > 0 && (
                  <div className="text-xs text-muted-foreground mt-1">{heroOrganization.gated_episode_count} epizód</div>
                )}
                {sanitizeHungarianPublicText(heroOrganization.short_bio) && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mt-1.5">{sanitizeHungarianPublicText(heroOrganization.short_bio)}</p>
                )}
                <div className="text-[11px] text-primary font-medium mt-2">Cég / szervezet oldal megnyitása →</div>
              </div>
            </Link>
          </div>
        )}

        {heroTopic && (
          <div className="mt-8">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-2">Legjobb téma találat</div>
            <Link
              to={`/temak/${heroTopic.slug}`}
              className="flex gap-4 p-4 rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-card to-card hover:border-primary/70 transition-colors"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-muted shrink-0 border border-border/60 flex items-center justify-center">
                <Hash className="h-8 w-8 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-base sm:text-lg leading-tight line-clamp-2">{heroTopic.name}</div>
                {typeof heroTopic.gated_episode_count === "number" && heroTopic.gated_episode_count > 0 && (
                  <div className="text-xs text-muted-foreground mt-1">{heroTopic.gated_episode_count} epizód</div>
                )}
                {sanitizeHungarianPublicText(heroTopic.short_bio) && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mt-1.5">{sanitizeHungarianPublicText(heroTopic.short_bio)}</p>
                )}
                <div className="text-[11px] text-primary font-medium mt-2">Téma oldal megnyitása →</div>
              </div>
            </Link>
          </div>
        )}

        {initial && !loading && (aiAnswer || aiAnswerLoading) && (
          <div className="mt-8 p-5 rounded-xl border border-primary/30 bg-gradient-to-br from-primary/5 to-transparent">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">Találati összkép</span>
              {aiAnswerLoading && (
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" aria-hidden />
              )}
            </div>
            <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">
              {aiAnswer
                ? aiAnswer.split(/(\[\d+\])/g).map((part, i) => {
                    const m = part.match(/^\[(\d+)\]$/);
                    const src = m ? aiSources[Number(m[1]) - 1] : undefined;
                    return src?.href
                      ? <Link key={i} to={src.href} title={src.title} className="text-primary font-medium hover:underline">{part}</Link>
                      : <span key={i}>{part}</span>;
                  })
                : <span className="text-muted-foreground">Áttekintés készül a legerősebb epizódok alapján...</span>}
            </p>
            <p className="text-[10px] text-muted-foreground mt-2">Automatikus összegzés a találati lista alapján; hallgatás előtt nézd meg az epizód részleteit.</p>
          </div>
        )}

        {initial && !loading && (podcasts.length > 0 || displayedEpisodes.length > 0) && (
          <div className="mt-8 space-y-10">
            {displayedEpisodes.length > 0 && (
              <section>
                <h2 className="font-semibold mb-3 flex items-center gap-2 flex-wrap">
                  Találatok ({displayedEpisodes.length})
                  {suggestion && suggestion.toLowerCase() !== initial.toLowerCase() && (
                    <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                      Találatok erre: {suggestion}
                    </span>
                  )}
                  {semanticUsed && (
                    <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-primary/10 border border-primary/30 text-foreground/70">
                      kapcsolódó ötletekkel
                    </span>
                  )}
                  {timestampMatchCount > 0 && (
                    <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-primary/10 border border-primary/30 text-primary">
                      {timestampMatchCount} időpontos találat
                    </span>
                  )}
                  {broadened && !semanticUsed && (
                    <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                      Tágabb találatok
                    </span>
                  )}
                </h2>
                {exactQuery.hasExact ? (
                  <p className="text-xs text-muted-foreground -mt-1 mb-3">
                    Pontos kifejezés: {exactQuery.labels.map((l) => `„${l}”`).join(", ")} — csak azok az epizódok, amelyekben pontosan így szerepel (kis- és nagybetű, ékezet nem számít).{" "}
                    {plainQuery && (
                      <button
                        onClick={() => { setQ(plainQuery); setParams({ q: plainQuery }); }}
                        className="underline text-foreground"
                      >
                        Keresés idézőjelek nélkül
                      </button>
                    )}
                  </p>
                ) : (
                  <>
                    {recentWindowDays && (
                      <p className="text-xs text-muted-foreground -mt-1 mb-3">
                        Elöl az elmúlt {recentWindowDays} nap epizódjai, utánuk a régebbiek.
                      </p>
                    )}
                    {confidence === "medium" && (
                      <p className="text-xs text-muted-foreground -mt-1 mb-3">A legvalószínűbb kapcsolódó találatok.</p>
                    )}
                    {confidence === "low" && (
                      <p className="text-xs text-muted-foreground -mt-1 mb-3">Kevés erős egyezést találtunk — próbálj konkrétabb nevet vagy témát.</p>
                    )}
                  </>
                )}
                {degradedSearch && (
                  <p className="text-xs text-muted-foreground -mt-1 mb-3">
                    {degradedSearch === "timeout"
                      ? "A mélyebb keresés most lassú volt, ezért gyorsított találatokat mutatunk. Próbáld újra később a pontosabb rendezésért."
                      : "A mélyebb keresés most nem válaszolt, ezért tartalék találati listát mutatunk."}
                  </p>
                )}
                <EpisodeList items={displayedEpisodes} terms={flatTerms} showEntities />
              </section>
            )}
            {podcastsList.length > 0 && (
              <section>
                <h2 className="font-semibold mb-3">
                  {heroPodcast ? "További podcast találatok" : "Podcast találatok"} ({podcastsList.length})
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {podcastsList.map((p) => <PodcastCard key={p.id} p={p} />)}
                </div>
              </section>
            )}
          </div>
        )}

        <p className="text-xs text-muted-foreground mt-10">
          A találatok nyilvános podcastokból származnak. A sorrendet a relevancia, a frissesség és a Podiverzum egyedi rangsorolása határozza meg.
        </p>
      </div>
    </Layout>
  );
}
