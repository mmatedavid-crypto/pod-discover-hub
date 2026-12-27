import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import { setSeo } from "@/lib/seo";
import { EpisodeList, EpisodeLite } from "@/components/EpisodeCard";
import NotFoundState from "@/components/NotFoundState";
import ListLoadError from "@/components/ListLoadError";
import { compareByScore } from "@/lib/episodeRank";
import { mapEpisodeCardRow } from "@/lib/episodeCards";

import PersonAvatar from "@/components/PersonAvatar";
import { matchesEntitySlug } from "@/lib/entity";
import { snippet } from "@/lib/text";
import { isUsefulPersonIdentityLabel } from "@/components/PersonCard";
import { sanitizeHungarianPublicText } from "@/lib/publicTextLanguage";
import { getReviewedPersonProfile } from "../../supabase/functions/_shared/reviewed-person-profiles";
import { formatPersonPage, isVerifiedAuthorLink } from "../../supabase/functions/_shared/person-page-copy";

interface Person {
  id: string; name: string; slug: string;
  ai_bio: string | null; short_bio: string | null;
  ai_bio_status: string | null;
  overview_text: string | null;
  wikipedia_url: string | null; wikipedia_title: string | null;
  wikipedia_match_status: string | null;
  wikipedia_match_confidence?: number | null;
  wikipedia_extract: string | null;
  wikipedia_description: string | null;
  short_description_hu: string | null;
  image_url: string | null;
  image_original_url: string | null;
  image_attribution: string | null;
  image_license: string | null;
  episode_count: number; podcast_count: number;
  is_indexable: boolean;
  latest_episode_at: string | null;
  disambiguation_label: string | null;
  disambiguation_context: string | null;
  identity_ambiguous?: boolean | null;
  manual_approved?: boolean | null;
  ai_bio_confidence?: number | null;
  is_deceased?: boolean | null;
  is_historical?: boolean | null;
  has_archival_evidence?: boolean | null;
  persona?: string | null;
  is_topic_only?: boolean | null;
  date_of_death?: string | null;
  is_living?: boolean | null;
  participant_count?: number | null;
  host_count?: number | null;
  guest_count?: number | null;
  overview_sources?: any;
  occupation_labels?: string[] | null;
  page_summary_hu?: string | null;
}

interface PersonFaq { question: string; answer: string }


function hasVerifiedWiki(person: Pick<Person, "wikipedia_match_status">): boolean {
  return person.wikipedia_match_status === "verified";
}

function isAmbiguousWithoutTrustedIdentity(person: Person): boolean {
  if (!person.identity_ambiguous) return false;
  if (person.manual_approved) return false;
  if (hasVerifiedWiki(person) && Number(person.wikipedia_match_confidence || 0) >= 0.8) return false;
  return true;
}

function isTemporalTopicOnlyPerson(person: Person | any): boolean {
  if (!person || person.has_archival_evidence === true || person.manual_approved === true) return false;
  if (person.is_deceased === true || person.is_historical === true || person.persona === "historical") return true;
  if (person.date_of_death || person.is_living === false) return true;
  return false;
}

function personCollectionIntro(name: string, count: number): string {
  if (count > 0) {
    return `${name} kapcsolódó magyar podcast epizódjai egy helyen: róla szóló adások, kontextusok és említések a Podiverzum katalógusából.`;
  }
  return `${name} nevéhez a Podiverzum katalógusában még nincs ellenőrzött magyar podcast epizód.`;
}

function firstSeoSentence(value?: string | null): string {
  const text = snippet(sanitizeHungarianPublicText(value), 240).replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.match(/^(.{40,220}?[.!?])(?:\s|$)/)?.[1]?.trim() || text;
}

function safePersonSeoLead(person: Person | any): string {
  if (!person || isAmbiguousWithoutTrustedIdentity(person as Person)) return "";
  const aiBioSafe = person.ai_bio_status === "published" && Number(person.ai_bio_confidence || 0) >= 0.75
    ? person.ai_bio
    : null;
  return firstSeoSentence(
    person.overview_text
      || person.short_description_hu
      || person.wikipedia_description
      || person.short_bio
      || aiBioSafe,
  );
}

function safePersonIdentityLabel(label?: string | null): string | null {
  if (!isUsefulPersonIdentityLabel(label || null)) return null;
  return sanitizeHungarianPublicText(label || "") || null;
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold mt-1">{value}</div>
    </div>
  );
}

export default function PersonDetailPage() {
  const navigate = useNavigate();
  const { slug = "" } = useParams();
  const decodedSlug = useMemo(() => decodeURIComponent(slug), [slug]);
  const [person, setPerson] = useState<Person | null>(null);
  const [eps, setEps] = useState<(EpisodeLite & { mention_type?: string; role_type?: string; verified?: boolean })[]>([]);
  const [related, setRelated] = useState<{ slug: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [faqs, setFaqs] = useState<PersonFaq[]>([]);
  // A failed load (DB timeout) must not look like "this person has no episodes".
  const [epsError, setEpsError] = useState(false);
  const [totals, setTotals] = useState<{ episodes: number; podcasts: number; latest: string | null }>({ episodes: 0, podcasts: 0, latest: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [pageCopy, setPageCopy] = useState<ReturnType<typeof formatPersonPage> | null>(null);


  useEffect(() => {
    if (!slug) return;
    (async () => {
      setLoading(true);
      setNotFound(false);
      setFaqs([]);
      const { data: p } = await supabase
        .from("people")
        .select("id, name, slug, ai_bio, ai_bio_status, ai_bio_confidence, short_bio, overview_text, overview_sources, occupation_labels, page_summary_hu, wikipedia_url, wikipedia_title, wikipedia_match_status, wikipedia_match_confidence, wikipedia_extract, wikipedia_description, short_description_hu, image_url, image_original_url, image_attribution, image_license, episode_count, podcast_count, is_indexable, is_public, latest_episode_at, activation_status, ai_recommended_action, ai_review_status, disambiguation_label, disambiguation_context, identity_status, identity_ambiguous, needs_human_review_identity, manual_approved, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, topic_figure_seeded, topic_figure_origin, editorial_notes, date_of_death, is_living, participant_count, host_count, guest_count")
        .eq("slug", slug)
        .maybeSingle();
      const pp: any = p;
      if (!pp || pp.identity_status === "merged_into") {
        const { data: canonicalSlug } = await supabase.rpc("resolve_person_redirect_v1", { p_slug: slug });
        if (typeof canonicalSlug === "string" && canonicalSlug !== slug) {
          navigate(`/szemelyek/${canonicalSlug}`, { replace: true });
          return;
        }
        if (pp?.identity_status === "merged_into") {
          setNotFound(true);
          setLoading(false);
          return;
        }
      }
      const historicalWithoutEvidence = isTemporalTopicOnlyPerson(pp);
      const hiddenCompanyEponym = Boolean(pp)
        && typeof pp.editorial_notes === "string"
        && pp.editorial_notes.includes("hidden_as_company_eponym_without_podcast_person_evidence");
      if (historicalWithoutEvidence || hiddenCompanyEponym) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      const blocked = !pp || !pp.is_public || pp.activation_status === "inactive"
        || ["hide","reject"].includes(pp.ai_recommended_action || "")
        || ["needs_human_review","duplicate_candidate"].includes(pp.ai_review_status || "")
        || ["split_resolved"].includes(pp.identity_status || "");
      if (blocked) {
        const selectCols = "id, title, display_title, slug, image_url, published_at, ai_summary, summary, description, audio_url, topics, people, mentioned, companies, tickers, podcast_id, podcasts!inner(slug, title, display_title, image_url, category, podiverzum_rank, rank_label, rss_status, featured, language_decision)";
        const { data: fallbackRows } = await supabase
          .from("episodes")
          .select(selectCols)
          .or("people.not.is.null,mentioned.not.is.null")
          .eq("podcasts.language_decision", "accept_hungarian")
          .order("published_at", { ascending: false, nullsFirst: false })
          .limit(1600);

        const podMap = new Map<string, any>();
        let exemplar = decodedSlug;
        const fallbackEps: any[] = [];
        (fallbackRows || []).forEach((e: any) => {
          const people = (e.people || []) as string[];
          const mentioned = (e.mentioned || []) as string[];
          const participantHit = people.find((v) => matchesEntitySlug("person", v, decodedSlug));
          const mentionedHit = mentioned.find((v) => matchesEntitySlug("person", v, decodedSlug));
          const hit = participantHit || mentionedHit;
          if (!hit) return;
          if (exemplar === decodedSlug) exemplar = hit;
          fallbackEps.push({
            ...e,
            // Name-only match (no reviewed person link): never claimed as a participant.
            mention_type: "mention",
            role_type: "mention",
          });
          if (e.podcasts) podMap.set(e.podcast_id, e.podcasts);
        });

        if (!fallbackEps.length) {
          setNotFound(true);
          setLoading(false);
          return;
        }

        const sorted = fallbackEps.sort(compareByScore);
        setPerson({
          id: `fallback-${decodedSlug}`,
          name: exemplar,
          slug: decodedSlug,
          ai_bio: null,
          short_bio: null,
          ai_bio_status: null,
          overview_text: null,
          wikipedia_url: null,
          wikipedia_title: null,
          wikipedia_match_status: null,
          wikipedia_extract: null,
          wikipedia_description: null,
          short_description_hu: null,
          image_url: null,
          image_original_url: null,
          image_attribution: null,
          image_license: null,
          episode_count: sorted.length,
          podcast_count: podMap.size,
          is_indexable: sorted.length >= 5,
          latest_episode_at: sorted.reduce((m: string | null, x: any) => (x.published_at && (!m || x.published_at > m) ? x.published_at : m), null),
          disambiguation_label: null,
          disambiguation_context: null,
          identity_ambiguous: false,
          manual_approved: false,
          ai_bio_confidence: null,
          wikipedia_match_confidence: null,
        });
        setEps(sorted.slice(0, 40) as any);
        setTotals({ episodes: sorted.length, podcasts: podMap.size, latest: null });
        const fallbackCopy = formatPersonPage({ name: exemplar, count: sorted.length, episodes: sorted.map(e => ({ ...e, verified: false })) });
        setPageCopy(fallbackCopy);
        setRelated([]);
        setLoading(false);

        const pageUrl = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";
        const fallbackEpCount = sorted.length;
        setSeo({
          title: fallbackCopy.title,
          description: fallbackCopy.description,
          canonical: pageUrl,
          noindex: fallbackEpCount < 5,
          jsonLd: fallbackEpCount < 5 ? undefined : [
            {
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: `${exemplar} podcast epizódok`,
              url: pageUrl,
            },
          ],
        });
        return;
      }
      setPerson(p as any);

      // Grounded Q&A block for the person page (generated from indexed episodes).
      const { data: faqRows } = await supabase
        .from("person_faqs")
        .select("question, answer, position")
        .eq("person_id", (p as any).id)
        .order("position", { ascending: true });
      const faqList = ((faqRows || []) as any[])
        .map((f) => ({ question: String(f.question || ""), answer: String(f.answer || "") }))
        .filter((f) => f.question && f.answer);
      setFaqs(faqList);



      // One request, one rule: `get_person_page_episodes_v1` reads person_public_episode_links_v1,
      // the same rows the counts, chips, prerender and sitemap use, and returns the true totals.
      const [{ data: pageRows, error: pageError }, { data: hasTraffic }] = await Promise.all([
        supabase.rpc("get_person_page_episodes_v1", { p_person_id: (p as any).id, p_limit: 250 }),
        supabase.rpc("person_page_has_search_traffic_v1", { p_slug: (p as any).slug }),
      ]);
      const rows = (pageRows || []) as any[];
      setEpsError(Boolean(pageError) && rows.length === 0);
      const pageTotals = {
        episodes: Number(rows[0]?.total_episodes ?? 0),
        podcasts: Number(rows[0]?.total_podcasts ?? 0),
        latest: (rows[0]?.latest_episode_at as string | null) ?? null,
      };
      setTotals(pageTotals);
      const copy = formatPersonPage({ personId: p.id, name: (p as any).name, count: pageTotals.episodes,
        identityLabel: (p as any).disambiguation_label,
        historical: Boolean((p as any).is_deceased || (p as any).is_historical), episodes: rows,
        reviewedProfile: getReviewedPersonProfile(p, rows) });
      setPageCopy(copy);
      const epList: any[] = rows.map((row) => ({
        ...mapEpisodeCardRow(row),
        mention_type: row.mention_type,
        // A name match is not a verified identity: only reviewed links keep participant/subject.
        role_type: row.role_type,
        verified: row.verified === true,
      }));
      setEps(epList.sort(compareByScore) as any);

      const tally = new Map<string, number>();
      epList.forEach((e: any) => {
        [...(e.people || []), ...(e.mentioned || [])].forEach((n: string) => {
          if (n.toLowerCase() !== (p as any).name.toLowerCase()) {
            tally.set(n, (tally.get(n) || 0) + 1);
          }
        });
      });
      const topNames = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
      if (topNames.length > 0) {
        const { data: rel } = await supabase
          .from("people")
          .select("slug, name, is_indexable, activation_status, ai_recommended_action, ai_review_status, identity_status, identity_ambiguous, manual_approved, wikipedia_match_status, wikipedia_match_confidence, is_deceased, is_historical, has_archival_evidence, persona, is_topic_only, date_of_death, is_living, participant_count, host_count, guest_count")
          .eq("is_public", true)
          .eq("is_indexable", true)
          .in("name", topNames);
        const safeRelated = ((rel || []) as any[]).filter((r) => {
          const trustedWiki = r.wikipedia_match_status === "verified" && Number(r.wikipedia_match_confidence || 0) >= 0.8;
          if (r.activation_status === "inactive") return false;
          if (["hide", "reject"].includes(r.ai_recommended_action || "")) return false;
          if (["needs_human_review", "duplicate_candidate"].includes(r.ai_review_status || "")) return false;
          if (r.identity_status === "split_resolved") return false;
          if (isTemporalTopicOnlyPerson(r)) return false;
          if (r.identity_ambiguous && !r.manual_approved && !trustedWiki) return false;
          return true;
        });
        setRelated(safeRelated.map((r) => ({ slug: r.slug, name: r.name })) as any);
      }

      setLoading(false);

      const pageUrl = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";
      const verifiedWiki = (p as any).wikipedia_match_status === "verified" && Number((p as any).wikipedia_match_confidence || 0) >= 0.8;
      const safeDesc = copy.description;
      // Backend `is_indexable` már 1+ HU epizódnál true (person-single-ep-indexable,
      // 2026-05-21) — SEO okból ne írjuk kliensen felül `noindex`-re a "vékony"
      // (1 epizódos) oldalakat, mert Googlebot JS-t futtat és pont ezekre a
      // személy-név lekérdezésekre veszítünk pozíciót (GSC 2026-07: 66.7% CTR
      // amikor személy-oldal megjelenik, de alig jelenik meg).
      const thinPage = false;

      const jsonLd: any[] = [
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Podiverzum", item: "https://podiverzum.hu/" },
            { "@type": "ListItem", position: 2, name: "Személyek", item: "https://podiverzum.hu/szemelyek" },
            { "@type": "ListItem", position: 3, name: (p as any).name, item: pageUrl },
          ],
        },
      ];
      if (faqList.length >= 2) {
        jsonLd.push({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqList.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer },
          })),
        });
      }
      if (verifiedWiki) {
        jsonLd.unshift({
          "@context": "https://schema.org",
          "@type": "Person",
          name: (p as any).name,
          description: safeDesc,
          url: pageUrl,
          sameAs: (p as any).wikipedia_url ? [(p as any).wikipedia_url] : undefined,
        });
      } else {
        jsonLd.unshift({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: `${(p as any).name} podcast epizódok`,
          url: pageUrl,
        });
      }

      const epCount = pageTotals.episodes;
      // An empty page stays reachable (old links keep working) but is only indexed when it has a
      // verified profile or still brings Google visitors; never noindex pages that have episodes.
      const hasVerifiedProfile = verifiedWiki || Boolean((p as any).overview_text);
      const emptyThin = !pageError && epCount === 0 && !hasVerifiedProfile && hasTraffic !== true;
      setSeo({
        title: copy.title,
        preserveTitle: copy.preserveTitle,
        description: copy.description,
        canonical: pageUrl,
        noindex: !(p as any).is_indexable || thinPage || emptyThin,
        jsonLd: (!(p as any).is_indexable || thinPage || emptyThin) ? undefined : jsonLd,
      });
    })();
  }, [slug, decodedSlug, reloadKey, navigate]);

  const isHistorical = Boolean((person as any)?.is_deceased || (person as any)?.is_historical);
  const hasArchival = Boolean((person as any)?.has_archival_evidence);

  const segments = useMemo(() => {
    // Three canonical role groups per episode, sourced from role_type.
    const archival = eps.filter(e => e.mention_type === "archival_source");
    // Historical rule: a deceased/historical person is NEVER labelled "vendég/interjúalany"
    // unless the episode has explicit archival_source evidence. Fold non-archival
    // participant rows into the subject bucket.
    const rawParticipants = eps.filter(e => e.role_type === "participant");
    const participants = isHistorical
      ? rawParticipants.filter(e => e.mention_type === "archival_source")
      : rawParticipants;
    const subjectsBase = eps.filter(e => e.role_type === "subject");
    const subjects = isHistorical
      ? [
          ...subjectsBase,
          ...rawParticipants.filter(e => e.mention_type !== "archival_source"),
        ]
      : subjectsBase;
    // Verified authorship (the person's work is read in the episode) is its own group: "Szerző".
    const authorWorks = eps.filter(e => isVerifiedAuthorLink(e));
    const mentions = eps.filter(e => e.role_type === "mention" && !isVerifiedAuthorLink(e));
    return { participants, subjects, mentions, archival, authorWorks };
  }, [eps, isHistorical]);

  const last30 = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
    return eps.filter(e => e.published_at && new Date(e.published_at).getTime() >= cutoff).length;
  }, [eps]);

  if (loading) return <Layout><div className="container mx-auto py-20 text-muted-foreground">Betöltés…</div></Layout>;
  if (notFound || !person) return <NotFoundState title="Nincs ilyen személy" message="A keresett személy nem található vagy még nem nyilvános." />;

  const hasParticipants = segments.participants.length > 0;
  const hasSubjects = segments.subjects.length > 0;
  const hasMentions = segments.mentions.length > 0;
  const hasArchivalSection = segments.archival.length > 0;
  const hasAuthorWorks = segments.authorWorks.length > 0;
  const onlyAuthorWorks = hasAuthorWorks && segments.authorWorks.length === eps.length;
  const distinctSections = [hasParticipants, hasSubjects, hasMentions, hasArchivalSection, hasAuthorWorks].filter(Boolean).length;
  const useDistinct = distinctSections >= 2;
  const introText = pageCopy?.intro || personCollectionIntro(person.name, totals.episodes);
  const avatarUrl = isAmbiguousWithoutTrustedIdentity(person)
    ? null
    : person.image_url || person.image_original_url || null;
  const identityLabel = safePersonIdentityLabel(person.disambiguation_label);

  const pCount = segments.participants.length;
  const sCount = segments.subjects.length;
  const mCount = segments.mentions.length;
  const dominantRole: "participant" | "subject" | "mention" | null =
    pCount === 0 && sCount === 0 && mCount === 0
      ? null
      : pCount >= Math.max(sCount, mCount)
        ? "participant"
        : sCount >= mCount
          ? "subject"
          : "mention";
  return (
    <Layout>
      <section className="border-b border-border bg-background">
        <div className="container mx-auto py-10 max-w-5xl">
          <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground mb-4">
            <Link to="/" className="hover:text-foreground">Podiverzum</Link> ›{" "}
            <Link to="/szemelyek" className="hover:text-foreground">Személyek</Link> ›{" "}
            <span className="text-foreground">{person.name}</span>
          </nav>
          <div className="flex flex-col sm:flex-row items-start gap-6">
            <PersonAvatar name={person.name} size="xl" imageUrl={avatarUrl} loading="eager" fetchPriority="high" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] uppercase tracking-[0.22em] text-primary">Podcastokban</div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mt-2">{person.name}</h1>
              {identityLabel && (
                <div className="text-sm text-muted-foreground mt-1">{identityLabel}</div>
              )}
              <p className="text-foreground/85 mt-3 max-w-2xl leading-relaxed">{introText}</p>
              {avatarUrl && person.image_license && (
                <div className="text-xs text-muted-foreground mt-3 flex flex-wrap gap-x-3 gap-y-1">
                  <span>Fotó: {person.image_attribution || "Wikimedia Commons"}</span>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5 max-w-xl">
                <StatCard label="Indexelt epizódok" value={totals.episodes} />
                <StatCard label="Elmúlt 30 nap" value={last30} />
                <StatCard label="Podcastok" value={totals.podcasts} />
                <StatCard label="Legutóbbi epizód" value={totals.latest ? new Date(totals.latest).toLocaleDateString("hu-HU") : "—"} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto py-10 max-w-5xl space-y-12">
        {person.id === "67e078d8-a704-4236-bfac-201923b15ae8" && person.is_indexable !== false && (
          <section className="rounded-xl border border-border bg-card/60 px-5 py-4">
            <h2 className="text-lg font-semibold">Kapcsolódó aktuális hírek</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Ruff Bálinttal kapcsolatos hírek partnerünk, a{" "}
              <a href="https://hirekx.hu/tag/ruff-balint" className="font-medium text-primary hover:underline">HIREKX.hu</a>{" "}
              hírgyűjtő oldalán.
            </p>
          </section>
        )}
        {pageCopy?.reviewedProfile && (
          <section aria-label="Forrásolt bemutatás" className="rounded-2xl border border-border bg-card p-6 sm:p-8">
            <h2 className="text-xl font-semibold mb-4">Ki ő?</h2>
            <div className="space-y-4">
              {pageCopy.reviewedProfile.claims.map((claim, i) => (
                <div key={i}>
                  <p className="text-foreground/90 leading-relaxed">{claim.text}</p>
                  <a className="text-sm text-primary hover:underline" href={claim.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {claim.sourceLabel} ({claim.sourceDate})
                  </a>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-5">Források ellenőrizve: {pageCopy.reviewedProfile.reviewedAt}</p>
          </section>
        )}
        {(() => {
          // A reviewed profile has claim-local citations; don't repeat generated legacy biographies.
          // Preserve manually curated existing biography separately.
          if (pageCopy?.reviewedProfile && !person.manual_approved) return null;
          const aiBioSafe = person.ai_bio_status === "published" && Number(person.ai_bio_confidence || 0) >= 0.75 ? person.ai_bio : null;
          const verifiedBioText = person.overview_text || aiBioSafe || person.short_bio || person.wikipedia_extract || person.page_summary_hu;
          const paragraphs = verifiedBioText ? String(verifiedBioText).split(/\n\n+/).map(s => s.trim()).filter(Boolean) : [];
          const sources: any[] = Array.isArray(person.overview_sources) ? person.overview_sources : [];
          const occupations: string[] = Array.isArray((person as any).occupation_labels) ? (person as any).occupation_labels : [];
          if (paragraphs.length === 0 && sources.length === 0 && occupations.length === 0) return null;
          return (
            <section className="rounded-2xl border border-border bg-card p-6 sm:p-8">
              <h2 className="text-xl font-semibold mb-4">Ki ő?</h2>
              {occupations.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-5">
                  {occupations.map((o) => (
                    <span key={o} className="px-2.5 py-1 rounded-full text-xs bg-primary/10 text-primary border border-primary/20">{o}</span>
                  ))}
                </div>
              )}
              {paragraphs.length > 0 && (
                <div className="prose prose-sm sm:prose-base max-w-none dark:prose-invert text-foreground/90 leading-relaxed">
                  {paragraphs.map((p, i) => (
                    <p key={i} className="mb-4 last:mb-0">{p}</p>
                  ))}
                </div>
              )}
              {sources.length > 0 && (
                <div className="mt-6 pt-5 border-t border-border">
                  <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground mb-2">Külső források</div>
                  <ul className="flex flex-wrap gap-2">
                    {sources.map((s: any, i: number) => s?.url ? (
                      <li key={i}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer nofollow"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border bg-background text-sm hover:border-primary/50">
                          <span>{s.label || s.type || s.url}</span>
                          <span aria-hidden className="opacity-60">↗</span>
                        </a>
                      </li>
                    ) : null)}
                  </ul>
                </div>
              )}
            </section>
          );
        })()}

        {eps.length === 0 && (epsError
          ? <ListLoadError onRetry={() => setReloadKey((k) => k + 1)} />
          : (
            <section className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-lg font-semibold">Még nincs ellenőrzött epizód</h2>
              <p className="text-sm text-foreground/80 mt-2 max-w-2xl">
                {person.name} nevét a katalógus ismeri, de egyetlen epizódnál sem igazolt még, hogy róla van szó
                — azonos nevű emberek miatt csak ellenőrzött kapcsolatot mutatunk. Amint egy epizód átmegy az ellenőrzésen, itt jelenik meg.
              </p>
              <div className="flex flex-wrap gap-2 mt-4">
                <Link
                  to={`/kereses?q=${encodeURIComponent(`"${person.name}"`)}`}
                  className="inline-flex items-center px-3 py-1.5 rounded-full border border-border bg-background text-sm hover:border-primary/50"
                >
                  Keresés pontos névre: „{person.name}”
                </Link>
                <Link to="/szemelyek" className="inline-flex items-center px-3 py-1.5 rounded-full border border-border bg-background text-sm hover:border-primary/50">
                  Személyek a podcastokban
                </Link>
              </div>
            </section>
          ))}

        {isHistorical && !onlyAuthorWorks && (
          <div className="text-xs text-muted-foreground -mt-6">
            Történelmi / már nem élő személy — az epizódok róla szólnak, illetve megemlítik. A „vendég" vagy „interjúalany" jelölést szándékosan nem használjuk archív forrásbizonyíték nélkül.
          </div>
        )}

        {useDistinct ? (
          <>
            {/* Sorted by ranking priority: participant > subject > mention */}
            {hasParticipants && (
              <section>
                <h2 className="text-xl font-semibold mb-3">
                  {isHistorical ? "Archív megszólalások" : "Szereplései és megszólalásai"}
                </h2>
                {!isHistorical && (
                  <p className="text-xs text-muted-foreground mb-3">
                    Epizódok, ahol vendég, házigazda, interjúalany vagy szereplő.
                  </p>
                )}
                <EpisodeList items={segments.participants.slice(0, 20)} showEntities />
              </section>
            )}
            {hasSubjects && (
              <section>
                <h2 className="text-xl font-semibold mb-3">
                  {isHistorical
                    ? `${person.name} életművéről szóló adások`
                    : `Róla szóló adások`}
                </h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Adások, amelyekben {person.name} témaként szerepel — elemzések, beszélgetések a munkájáról, szerepéről, hatásáról.
                </p>
                <EpisodeList items={segments.subjects.slice(0, 20)} showEntities />
              </section>
            )}
            {hasAuthorWorks && (
              <section>
                <h2 className="text-xl font-semibold mb-3">Szerző</h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Adások, amelyekben {person.name} művei hallhatók.
                </p>
                <EpisodeList items={segments.authorWorks.slice(0, 20)} showEntities />
              </section>
            )}
            {hasMentions && (
              <section>
                <h2 className="text-xl font-semibold mb-3">Említések</h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Epizódok, amelyek kontextusként említik {person.name} nevét.
                </p>
                <EpisodeList items={segments.mentions.slice(0, 20)} showEntities />
              </section>
            )}
            {hasArchivalSection && hasArchival && !isHistorical && (
              <section>
                <h2 className="text-xl font-semibold mb-3">Archív megszólalások</h2>
                <p className="text-xs text-muted-foreground mb-3">Eredeti felvétel vagy archív hanganyag az epizódban.</p>
                <EpisodeList items={segments.archival.slice(0, 20)} showEntities />
              </section>
            )}
          </>
        ) : (
          eps.length > 0 && (
            <section>
              <h2 className="text-xl font-semibold mb-3">
                {onlyAuthorWorks
                  ? "Szerző"
                  : isHistorical
                  ? `${person.name} témaként`
                  : dominantRole === "participant" ? "Szereplései és megszólalásai"
                  : dominantRole === "subject" ? "Róla szóló adások"
                  : "Említések"}
              </h2>
              {onlyAuthorWorks && (
                <p className="text-xs text-muted-foreground mb-3">
                  Adások, amelyekben {person.name} művei hallhatók.
                </p>
              )}
              <EpisodeList items={eps.slice(0, 30)} showEntities />
            </section>
          )
        )}

        {faqs.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold mb-3">Gyakori kérdések: {person.name}</h2>
            <div className="space-y-3">
              {faqs.map((f, i) => (
                <details key={i} className="rounded-xl border border-border bg-card p-4" open={i === 0}>
                  <summary className="cursor-pointer font-medium">{f.question}</summary>
                  <p className="text-sm text-foreground/85 mt-2 leading-relaxed">{f.answer}</p>
                </details>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              A válaszok a Podiverzum által indexelt epizódok adataiból készültek.
            </p>
          </section>
        )}

        {related.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold mb-3">Kapcsolódó személyek</h2>
            <div className="flex flex-wrap gap-2">
              {related.map(r => (
                <Link key={r.slug} to={`/szemelyek/${r.slug}`} className="px-3 py-1.5 rounded-full border border-border bg-card text-sm hover:border-primary/50">{r.name}</Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </Layout>
  );
}
