import { denyUntrustedCaller } from "../_shared/internal-auth.ts";
// Person + topic entity extractor.
// Reads HU-approved episodes, uses already-extracted `episodes.people`,
// `episodes.mentioned` and `podcasts.hosts` arrays. Upserts canonical
// `people` rows, aliases, mentions and podcast roles. Also maps episodes
// and podcasts to seeded `topics` using `topic_aliases` keyword match.
// No AI calls — pure DB pass. Safe to run on cron.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

import { slugify as sharedSlugify } from "../_shared/slug.ts";
import { canonicalizeHungarianPersonName } from "../_shared/hu-person-name.ts";
import { aliasSetFingerprint, isReviewedMention, personExtractorInputFingerprint, PERSON_EXTRACTOR_INPUT_POLICY } from "../_shared/person-extractor-fingerprint.ts";
import { personEpisodeInputs, isProtectedPersonPair } from "../_shared/person-extractor-inputs.ts";
import { runLog } from "../_shared/runner-run-log.ts";
import { allowTopicAlias } from "../_shared/topic-alias-context.ts";
// normalize() is kept as the comparison key for existing `people.normalized_name`
// rows — changing it would re-bucket the entire people table. The slugify path
// now uses the central HU-safe helper so new person slugs match site-wide rules.
function normalize(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
function slugify(s: string): string {
  return sharedSlugify(s, "person");
}
const COMMON_COLLISION_SURNAMES = new Set([
  "lakatos", "kiss", "nagy", "kovacs", "kovács", "toth", "tóth", "szabo", "szabó",
  "horvath", "horváth", "varga", "molnar", "molnár", "nemeth", "németh", "balogh",
  "farkas", "papp", "takacs", "takács", "juhasz", "juhász", "meszaros", "mészáros",
  "simon", "sipos", "szucs", "szűcs", "fekete", "feher", "fehér",
]);
const CONTEXT_LABEL: Record<string, string> = {
  business: "üzlet/gazdaság",
  sport_lifestyle: "sport/életmód",
  religion: "vallás",
  politics: "közélet/politika",
  culture: "kultúra",
  tech: "technológia",
  health: "egészség",
};

// Historical/eponym names that appear as topics or organization names in
// podcast metadata. They are not ordinary podcast participants unless a future
// archival-evidence path explicitly whitelists them.
const ORG_NAMED_HISTORICAL_PERSON_BLOCKLIST = new Set([
  "richter gedeon",
  "gedeon richter",
]);
const HISTORICAL_TOPIC_ONLY_PERSON_BLOCKLIST = new Set([
  "ady endre",
  "antall jozsef",
  "horthy miklos",
  "jozsef attila",
  "kadar janos",
  "matyas kiraly",
  "moricz zsigmond",
  "nagy imre",
  "petofi sandor",
  "rakosi matyas",
]);

function isLikelyFullName(name: string): boolean {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return false;
  if (parts.some(p => p.length < 2)) return false;
  return true;
}
function isCollisionProneName(name: string): boolean {
  const surname = normalize(name).split(" ")[0] || "";
  return COMMON_COLLISION_SURNAMES.has(surname);
}
function contextBucketFor(e: any, pod: any): string {
  const hay = normalize([
    pod?.title,
    e?.title,
    e?.ai_summary,
    e?.clean_text,
    ...(Array.isArray(e?.topics) ? e.topics : []),
  ].filter(Boolean).join(" "));
  const has = (re: RegExp) => re.test(hay);
  if (has(/\b(vallalkozas|cegepites|uzlet|business|startup|marketing|sales|vezetes|gazdasag|penzugy|befektetes|tozsde|ingatlan|kripto)\b/)) return "business";
  if (has(/\b(sport|foci|futball|labdarugas|edzes|eletmod|fitness|mozgas|teljesitmeny|taplalkozas|crossfit|futas|maraton)\b/)) return "sport_lifestyle";
  if (has(/\b(vallas|hit|biblia|kereszteny|baptista|katolikus|reformatus|gyulekezet|ige|ima|teologia|lelki)\b/)) return "religion";
  if (has(/\b(politika|kozelet|kormany|ellenzek|parlament|valasztas|part|geopolitika|kulpolitika)\b/)) return "politics";
  if (has(/\b(kultura|film|szinhaz|konyv|irodalom|zene|muveszet|media|popkultura)\b/)) return "culture";
  if (has(/\b(technologia|tech|informatika|szoftver|ai|mi|mesterseges intelligencia|chatgpt|digitalis)\b/)) return "tech";
  if (has(/\b(egeszseg|pszichologia|mentalis|terapia|orvos|gyogyitas|parkapcsolat|onismeret)\b/)) return "health";
  return "unknown";
}
function roleTypeForMention(mentionType: string): string {
  if (["host", "guest", "interviewee", "speaker"].includes(mentionType)) return "participant";
  if (mentionType === "subject") return "subject";
  return "mention";
}

function canonicalPersonInput(name: string) {
  return canonicalizeHungarianPersonName(name);
}

Deno.serve(async (req) => {
  { const denied = await denyUntrustedCaller(req, "person-entity-extractor"); if (denied) return denied; }
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const body = await req.json().catch(() => ({}));
  const limit = Math.min(Math.max(Number(body.limit) || 5000, 100), 20000);
  // Cursor mode walks the WHOLE catalog over repeated runs (keyset on
  // published_at DESC). Without it the runner only ever re-scanned the newest
  // `limit` episodes, so older episodes never got person_episode_mentions rows.
  const cursorMode = body.mode === "cursor" || body.cursor_mode === true;
  const startedAt = Date.now();
  const TIME_BUDGET_MS = Math.max(20000, Math.min(140000, Number(body.max_runtime_ms ?? 110000)));
  const CURSOR_KEY = "person_entity_extractor_state";
  const refreshTopicCounts = body.refresh_topic_counts === true || !cursorMode;

  const { data: runRow } = await supabase
    .from("entity_extraction_runs")
    .insert({ run_type: "mixed", status: "running" })
    .select("id").single();
  const runId = (runRow as any)?.id;

  let scanned = 0, peopleCreated = 0, peopleUpdated = 0, topicMaps = 0;
  let skippedUnchanged = 0, reviewedMentionsKept = 0;
  const changedFps: { episode_id: string; input_fp: string }[] = [];
  const log = runLog(supabase, "person-entity-extractor");
  await log.start({ mode: body.mode ?? null, limit });
  let cursorStart: string | null = null;
  let cursorEnd: string | null = null;
  let cycleCompleted = false;
  const errors: string[] = [];

  try {
    // ---------- Load topic aliases once ----------
    // Paged + ordered: a bare select returned an arbitrary 1000-row subset of the
    // 2000+ aliases, so matches (and the input fingerprint) changed run to run.
    const aliasRows: any[] = [];
    for (let off = 0; ; off += 1000) {
      const { data: page, error: aErr } = await supabase
        .from("topic_aliases")
        .select("topic_id, normalized_alias, weight, topics!inner(slug)")
        .order("topic_id", { ascending: true }).order("normalized_alias", { ascending: true })
        .range(off, off + 999);
      if (aErr) { errors.push(`topic_aliases: ${aErr.message}`); break; }
      aliasRows.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
    const aliasFp = await aliasSetFingerprint(aliasRows as any);
    const aliasMap = new Map<string, { topic_id: string; topic_slug: string; weight: number }[]>();
    (aliasRows || []).forEach((a: any) => {
      const arr = aliasMap.get(a.normalized_alias) || [];
      const topic_slug = Array.isArray(a.topics) ? a.topics[0]?.slug : a.topics?.slug;
      if (!topic_slug) { errors.push(`topic_alias_missing_slug: ${a.topic_id}`); return; }
      arr.push({ topic_id: a.topic_id, topic_slug, weight: a.weight });
      aliasMap.set(a.normalized_alias, arr);
    });

    // Organization aliases that must not become public person pages. This covers
    // company eponyms and brand/legal names such as "Richter Gedeon", "Magyar
    // Telekom" or "Ferencvárosi Torna Club" even when an upstream AI extractor
    // mistakenly emits them in a people/mentioned array.
    const blockedPersonNameNorms = new Set<string>([
      ...ORG_NAMED_HISTORICAL_PERSON_BLOCKLIST,
      ...HISTORICAL_TOPIC_ONLY_PERSON_BLOCKLIST,
    ]);
    function addOrgAliasNorm(raw: unknown) {
      const value = String(raw || "").trim();
      if (!value) return;
      blockedPersonNameNorms.add(normalize(value));
    }
    for (let fromOrgAlias = 0; ; fromOrgAlias += 1000) {
      const { data: page, error: aliasErr } = await supabase
        .from("canonical_entity_aliases")
        .select("normalized_alias, alias, canonical_name")
        .eq("entity_kind", "organization")
        .eq("status", "active")
        .range(fromOrgAlias, fromOrgAlias + 999);
      if (aliasErr) {
        errors.push(`organization_alias_cache: ${aliasErr.message}`);
        break;
      }
      (page || []).forEach((row: any) => {
        addOrgAliasNorm(row.normalized_alias);
        addOrgAliasNorm(row.alias);
        addOrgAliasNorm(row.canonical_name);
      });
      if (!page || page.length < 1000) break;
    }
    for (let fromOrgAlias = 0; ; fromOrgAlias += 1000) {
      const { data: page, error: aliasErr } = await supabase
        .from("organization_aliases")
        .select("normalized_alias, alias")
        .eq("status", "accepted")
        .range(fromOrgAlias, fromOrgAlias + 999);
      if (aliasErr) {
        errors.push(`organization_alias_table_cache: ${aliasErr.message}`);
        break;
      }
      (page || []).forEach((row: any) => {
        addOrgAliasNorm(row.normalized_alias);
        addOrgAliasNorm(row.alias);
      });
      if (!page || page.length < 1000) break;
    }

    // Cache all existing people. Supabase/PostgREST returns 1k rows by default,
    // which is not enough for this catalog; a partial cache creates new UUIDs
    // for already-known slugs and then the people_slug_key unique index rejects
    // the whole chunk. That cascades into FK failures for aliases/mentions.
    const existing: any[] = [];
    for (let fromExisting = 0; ; fromExisting += 1000) {
      const { data: page, error: existingError } = await supabase
        .from("people")
        .select("id, slug, name, normalized_name, canonical_identity_key, manual_approved, has_archival_evidence, is_deceased, is_historical, persona, date_of_death, is_living")
        .order("id", { ascending: true })
        .range(fromExisting, fromExisting + 999);
      if (existingError) {
        errors.push(`people_cache: ${existingError.message}`);
        break;
      }
      existing.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
    const peopleBySlug = new Map<string, string>();
    const peopleByNorm = new Map<string, string>();
    const peopleByIdentity = new Map<string, string>();
    const peopleSlugById = new Map<string, string>();
    // In cursor (windowed) mode we must NOT overwrite catalog-wide person
    // counters/gating from a partial window; recompute_person_gated_counts()
    // does that globally at the end of the run instead.
    const existingPersonIds = new Set<string>(existing.map((p: any) => String(p.id)));
    existing.forEach((p: any) => {
      if (p.slug) peopleBySlug.set(p.slug, p.id);
      if (p.normalized_name) peopleByNorm.set(p.normalized_name, p.id);
      if (p.canonical_identity_key) peopleByIdentity.set(p.canonical_identity_key, p.id);
      if (p.id && p.slug) peopleSlugById.set(p.id, p.slug);
      const temporalWithoutApproval = p.manual_approved !== true
        && p.has_archival_evidence !== true
        && (
          p.is_deceased === true
          || p.is_historical === true
          || p.persona === "historical"
          || p.date_of_death
          || p.is_living === false
        );
      if (temporalWithoutApproval) {
        if (p.normalized_name) blockedPersonNameNorms.add(p.normalized_name);
        if (p.name) blockedPersonNameNorms.add(normalize(p.name));
      }
    });

    // Mention accumulator: person_id -> { episodes: Map<ep, {type,confidence,source,podcast_id,published_at}>, podcasts: Map<pod, {role, count, latest}> }
    const personAgg = new Map<string, {
      name: string;
      slug: string;
      norm: string;
      mentions: {
        episode_id: string;
        podcast_id: string;
        mention_type: string;
        confidence: number;
        source: string;
        evidence?: string | null;
        source_evidence?: Record<string, unknown>;
      }[];
      podcastRoles: Map<string, { role: string; count: number; latest: string | null; confidence: number }>;
      maxConfidence: number;
      latest: string | null;
      context_bucket: string;
      disambiguation_label: string | null;
      canonical_identity_key: string | null;
    }>();

    function getOrCreatePerson(name: string, contextBucket = "unknown"): string | null {
      const canonical = canonicalPersonInput(name);
      const cleaned = canonical.name.trim();
      if (!cleaned) return null;
      const norm = normalize(cleaned);
      if (norm.length < 3) return null;
      if (blockedPersonNameNorms.has(norm)) return null;
      // Reject single first names / single tokens unless from hosts list
      if (!isLikelyFullName(cleaned)) return null;
      const useContext = contextBucket !== "unknown" && isCollisionProneName(cleaned);
      const identityKey = useContext ? `${norm}::${contextBucket}` : null;
      const baseSlug = slugify(cleaned);
      const contextSlug = useContext ? `${baseSlug}-${contextBucket.replace(/_/g, "-")}` : baseSlug;
      const slug = useContext && peopleBySlug.has(baseSlug) ? contextSlug : baseSlug;
      if (!slug) return null;
      const existingId = (identityKey ? peopleByIdentity.get(identityKey) : null) || peopleBySlug.get(slug) || (!useContext ? peopleByNorm.get(norm) : null);
      const id = existingId || crypto.randomUUID();
      const finalSlug = existingId ? (peopleSlugById.get(existingId) || slug) : slug;
      if (!existingId) {
        if (!useContext) peopleByNorm.set(norm, id);
        peopleBySlug.set(finalSlug, id);
        peopleSlugById.set(id, finalSlug);
        if (identityKey) peopleByIdentity.set(identityKey, id);
      }
      if (!personAgg.has(id)) {
        personAgg.set(id, {
          name: cleaned, slug: finalSlug, norm,
          mentions: [], podcastRoles: new Map(),
          maxConfidence: 0, latest: null,
          context_bucket: contextBucket,
          disambiguation_label: useContext ? CONTEXT_LABEL[contextBucket] || contextBucket.replace(/_/g, " ") : null,
          canonical_identity_key: identityKey,
        });
      }
      return id;
    }

    // ---------- Episode pull, paged ----------
    // Cursor pages stay small: the row payload includes ai_summary + evidence
    // jsonb, and 500-row pages hit the PostgREST statement timeout.
    const PAGE = cursorMode ? Math.max(50, Math.min(300, Number(body.page ?? 150))) : 500;
    let from = 0;
    // Keyset on the primary key: no sort is needed, so pages stay well inside
    // the PostgREST statement timeout (ordering 154k rows by published_at with
    // an inner join did not).
    let cursor: string | null = null;
    if (cursorMode) {
      const { data: stateRow } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", CURSOR_KEY)
        .maybeSingle();
      const raw = (stateRow?.value as any)?.last_episode_id;
      cursor = raw ? String(raw) : null;
      cursorStart = cursor;
    }
    const episodeTopicRows: { episode_id: string; topic_id: string; confidence: number; source: string }[] = [];
    const podcastTopicTally = new Map<string, Map<string, { count: number; maxConf: number }>>(); // pod -> topic -> stats

    // Cursor mode resolves the Hungarian podcast set up front and pages
    // episodes on the primary key only. The embedded-join variant needed a sort
    // over 154k rows and blew the 8s PostgREST statement timeout.
    const huPodcastById = new Map<string, any>();
    if (cursorMode) {
      for (let off = 0; ; off += 1000) {
        const { data: pods, error: podErr } = await supabase
          .from("podcasts")
          .select("id, language, language_decision, hosts, hosts_source, title")
          .eq("language_decision", "accept_hungarian")
          .order("id", { ascending: true })
          .range(off, off + 999);
        if (podErr) { errors.push(`podcast_cache: ${podErr.message}`); break; }
        for (const p of pods || []) huPodcastById.set(String(p.id), p);
        if (!pods || pods.length < 1000) break;
      }
    }

    while (scanned < limit) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) break;
      let query = cursorMode
        ? supabase
          .from("episodes")
          .select("id, podcast_id, title, ai_summary, people, mentioned, topics, entity_extraction_evidence, published_at")
        : supabase
          .from("episodes")
          .select("id, podcast_id, title, ai_summary, people, mentioned, topics, entity_extraction_evidence, published_at, podcasts!inner(id, language, language_decision, hosts, hosts_source, title)")
          .eq("podcasts.language_decision", "accept_hungarian");
      if (cursorMode) {
        query = query.order("id", { ascending: true }).limit(PAGE);
        if (cursor) query = query.gt("id", cursor);
      } else {
        query = query
          .order("published_at", { ascending: false, nullsFirst: false })
          .range(from, from + PAGE - 1);
      }
      const { data: eps, error } = await query;
      if (error) { errors.push(error.message); break; }
      if (!eps || eps.length === 0) { if (cursorMode) cycleCompleted = true; break; }
      if (cursorMode) {
        const last = (eps as any[])[eps.length - 1]?.id;
        if (last) { cursor = String(last); cursorEnd = cursor; }
        for (const e of eps as any[]) e.podcasts = huPodcastById.get(String(e.podcast_id)) || null;
      }
      const epIds = (eps as any[]).map((e: any) => e.id);
      const cleanRows: any[] = [];
      for (let c = 0; c < epIds.length; c += 100) {
        const { data: ctChunk } = await supabase
          .from("episode_clean_text")
          .select("episode_id,cleaned_text")
          .in("episode_id", epIds.slice(c, c + 100))
          .like("cleaner_method", "deterministic_v4%");
        if (ctChunk?.length) cleanRows.push(...ctChunk);
      }
      const cleanById = new Map(cleanRows.map((r: any) => [r.episode_id, r.cleaned_text || ""]));
      // Previously processed input fingerprints for this page.
      const prevFp = new Map<string, string>();
      for (let c = 0; c < epIds.length; c += 100) {
        const { data: fps } = await supabase.from("person_extractor_episode_inputs")
          .select("episode_id, input_fp").in("episode_id", epIds.slice(c, c + 100));
        for (const r of fps || []) prevFp.set(String((r as any).episode_id), String((r as any).input_fp));
      }

      for (const e of eps as any[]) {
        e.clean_text = cleanById.get(e.id) || "";
        scanned++;
        const pod = e.podcasts;
        if (!pod) continue;
        // Unchanged inputs since the last successful write: nothing to redo.
        const fp = await personExtractorInputFingerprint(e, pod, aliasFp);
        if (prevFp.get(String(e.id)) === fp) { skippedUnchanged++; continue; }
        changedFps.push({ episode_id: e.id, input_fp: fp });
        const inputs = personEpisodeInputs(e, pod);
        const contextBucket = contextBucketFor(e, pod);
        const titleNorm = normalize(e.title || "");
        const descNorm = normalize([e.ai_summary, e.clean_text].filter(Boolean).join(" "));
        const allText = titleNorm + " " + descNorm;

        // -------- People --------
        // Feed/manual roster candidates are show-level only; inheritance is
        // resolved exclusively by publisher-backed person_host_rules.
        for (const h of inputs.hosts) {
          const pid = getOrCreatePerson(h, contextBucket);
          if (!pid) continue;
          const agg = personAgg.get(pid)!;
          agg.maxConfidence = Math.max(agg.maxConfidence, 0.5);
          if (e.published_at && (!agg.latest || e.published_at > agg.latest)) agg.latest = e.published_at;
          agg.mentions.push({ episode_id: e.id, podcast_id: pod.id, mention_type: "host", confidence: 0.5, source: inputs.hostSource!,
            source_evidence: { scope: "podcast", hosts_source: inputs.hostsSource, episode_participation_verified: false } });
          const cur = agg.podcastRoles.get(pod.id) || { role: "host", count: 0, latest: null, confidence: 0.5 };
          cur.count++;
          if (e.published_at && (!cur.latest || e.published_at > cur.latest)) cur.latest = e.published_at;
          agg.podcastRoles.set(pod.id, cur);
        }

        const evidencePeople = inputs.evidence;

        // Guests / speakers: prefer v5 evidence-backed mentions, fall back to legacy episodes.people.
        for (const p of inputs.speakers) {
          const canonicalName = canonicalPersonInput(p);
          const pid = getOrCreatePerson(p, contextBucket);
          if (!pid) continue;
          const inTitle = titleNorm.includes(normalize(p));
          const evidence = evidencePeople.find((x: any) => normalize(canonicalPersonInput(x?.name || "").name) === normalize(canonicalName.name));
          const conf = Math.max(Number(evidence?.confidence || 0), inTitle ? 0.9 : 0.8);
          const agg = personAgg.get(pid)!;
          agg.maxConfidence = Math.max(agg.maxConfidence, conf);
          if (e.published_at && (!agg.latest || e.published_at > agg.latest)) agg.latest = e.published_at;
          agg.mentions.push({
            episode_id: e.id,
            podcast_id: pod.id,
            mention_type: "guest",
            confidence: conf,
            source: evidence?.source || (inTitle ? "title" : "ai_summary"),
            evidence: evidence?.evidence || null,
            source_evidence: evidence ? { extraction_version: 5, evidence: evidence.evidence, role: evidence.role, original_name: evidence.name, canonicalized_name: canonicalName.changed ? canonicalName.name : undefined, removed_suffix: canonicalName.removed_suffix } : {},
          } as any);
          const cur = agg.podcastRoles.get(pod.id) || { role: "recurring_guest", count: 0, latest: null, confidence: conf };
          cur.count++;
          if (e.published_at && (!cur.latest || e.published_at > cur.latest)) cur.latest = e.published_at;
          agg.podcastRoles.set(pod.id, cur);
        }

        // Mentioned (talked about, not speaking): prefer v5 evidence-backed mentions.
        for (const m of inputs.mentioned) {
          const canonicalName = canonicalPersonInput(m);
          const pid = getOrCreatePerson(m, contextBucket);
          if (!pid) continue;
          const evidence = evidencePeople.find((x: any) => normalize(canonicalPersonInput(x?.name || "").name) === normalize(canonicalName.name));
          const conf = Math.max(Number(evidence?.confidence || 0), evidence ? 0.72 : 0.7);
          const agg = personAgg.get(pid)!;
          agg.maxConfidence = Math.max(agg.maxConfidence, conf);
          if (e.published_at && (!agg.latest || e.published_at > agg.latest)) agg.latest = e.published_at;
          // "author" = author of the work read in the episode (literary shows): a mention, never a participant.
          const mentionType = evidence?.role === "subject" ? "subject" : evidence?.role === "author" ? "author" : "mentioned";
          agg.mentions.push({
            episode_id: e.id,
            podcast_id: pod.id,
            mention_type: mentionType,
            confidence: conf,
            source: evidence?.source || "ai_summary",
            evidence: evidence?.evidence || null,
            source_evidence: evidence ? { extraction_version: 5, evidence: evidence.evidence, role: evidence.role, original_name: evidence.name, canonicalized_name: canonicalName.changed ? canonicalName.name : undefined, removed_suffix: canonicalName.removed_suffix } : {},
          } as any);
          const cur = agg.podcastRoles.get(pod.id) || { role: "frequent_subject", count: 0, latest: null, confidence: conf };
          cur.count++;
          if (e.published_at && (!cur.latest || e.published_at > cur.latest)) cur.latest = e.published_at;
          agg.podcastRoles.set(pod.id, cur);
        }

        // -------- Topics: AI-supplied topics + alias hits in title --------
        const matchedTopics = new Map<string, { confidence: number; source: string }>();
        // From AI-extracted topics array
        for (const t of (e.topics || [])) {
          const normalizedTopic = normalize(t);
          const cands = aliasMap.get(normalizedTopic);
          if (!cands) continue;
          for (const c of cands) {
            if (!allowTopicAlias(normalizedTopic, c.topic_slug, titleNorm, "ai_topic")) continue;
            const conf = 0.75 + Math.min(0.2, c.weight * 0.05);
            const cur = matchedTopics.get(c.topic_id);
            if (!cur || cur.confidence < conf) matchedTopics.set(c.topic_id, { confidence: conf, source: "ai_topic" });
          }
        }
        // Title direct match (strongest)
        for (const [alias, cands] of aliasMap) {
          if (alias.length < 4) continue;
          if (titleNorm.includes(alias)) {
            for (const c of cands) {
              if (!allowTopicAlias(alias, c.topic_slug, titleNorm, "title_match")) continue;
              const conf = 0.85;
              const cur = matchedTopics.get(c.topic_id);
              if (!cur || cur.confidence < conf) matchedTopics.set(c.topic_id, { confidence: conf, source: "title_match" });
            }
          }
        }
        // Cap to top 5 specific topics per episode
        const ranked = [...matchedTopics.entries()].sort((a, b) => b[1].confidence - a[1].confidence).slice(0, 5);
        for (const [topic_id, info] of ranked) {
          episodeTopicRows.push({ episode_id: e.id, topic_id, confidence: info.confidence, source: info.source });
          // Tally for podcast-level
          const pmap = podcastTopicTally.get(pod.id) || new Map();
          const cur = pmap.get(topic_id) || { count: 0, maxConf: 0 };
          cur.count++;
          cur.maxConf = Math.max(cur.maxConf, info.confidence);
          pmap.set(topic_id, cur);
          podcastTopicTally.set(pod.id, pmap);
        }
      }
      if (eps.length < PAGE) break;
      from += PAGE;
    }

    // ---------- Persist people ----------
    const peopleRows: any[] = [];
    const aliasRowsToInsert: any[] = [];
    const mentionRows: any[] = [];
    const podcastRoleRows: any[] = [];

    for (const [pid, agg] of personAgg) {
      // Threshold: must have at least 1 ep mention to upsert
      if (agg.mentions.length === 0) continue;
      const epCount = new Set(agg.mentions.map(m => m.episode_id)).size;
      const podCount = agg.podcastRoles.size;
      const isHost = [...agg.podcastRoles.values()].some(r => r.role === "host");
      const inTitleAsGuest = agg.mentions.some(m => m.mention_type === "guest" && m.source === "title");
      // Public threshold per spec
      const meetsPublic = agg.maxConfidence >= 0.75 && (epCount >= 2 || isHost || inTitleAsGuest);
      // Indexable threshold
      const meetsIndex = epCount >= 2 || isHost;
      // Windowed run: never downgrade an existing person from partial counts.
      if (cursorMode && existingPersonIds.has(pid)) {
        for (const m of agg.mentions as any[]) {
          mentionRows.push({
            person_id: pid,
            ...m,
            evidence: m.evidence || null,
            role_type: roleTypeForMention(m.mention_type),
            role_confidence: m.confidence,
            source_evidence: m.source_evidence || {},
          });
        }
        for (const [pod_id, r] of agg.podcastRoles) {
          podcastRoleRows.push({ person_id: pid, podcast_id: pod_id, role: r.role, confidence: r.confidence, episode_count: r.count, latest_episode_at: r.latest });
        }
        continue;
      }
      peopleRows.push({
        id: pid,
        name: agg.name,
        slug: agg.slug,
        normalized_name: agg.norm,
        is_public: meetsPublic,
        is_indexable: meetsPublic && meetsIndex,
        confidence: agg.maxConfidence,
        episode_count: epCount,
        podcast_count: podCount,
        latest_episode_at: agg.latest,
        canonical_identity_key: agg.canonical_identity_key,
        disambiguation_label: agg.disambiguation_label,
        disambiguation_context: agg.context_bucket !== "unknown" ? agg.context_bucket : null,
        identity_confidence: agg.canonical_identity_key ? Math.max(0.65, agg.maxConfidence) : 0,
        identity_status: agg.canonical_identity_key ? "context_resolved" : "normal",
      });
      aliasRowsToInsert.push({ person_id: pid, alias: agg.name, normalized_alias: agg.norm, source: "episode_extraction", confidence: agg.maxConfidence });
      for (const m of agg.mentions as any[]) {
        mentionRows.push({
          person_id: pid,
          ...m,
          evidence: m.evidence || null,
          role_type: roleTypeForMention(m.mention_type),
          role_confidence: m.confidence,
          source_evidence: m.source_evidence || {},
        });
      }
      for (const [pod_id, r] of agg.podcastRoles) {
        podcastRoleRows.push({ person_id: pid, podcast_id: pod_id, role: r.role, confidence: r.confidence, episode_count: r.count, latest_episode_at: r.latest });
      }
    }

    // Chunked upserts. Small chunks in cursor mode: 500-row upserts hit the
    // PostgREST statement timeout on this catalog size.
    const WRITE_CHUNK = cursorMode ? 50 : 500;
    let writeErrors = 0;
    async function chunkUpsert(table: string, rows: any[], onConflict?: string, chunkSize = WRITE_CHUNK) {
      let inserted = 0, updated = 0;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const q = supabase.from(table).upsert(chunk, onConflict ? { onConflict, ignoreDuplicates: false } : undefined);
        const { error } = await q;
        if (error) { errors.push(`${table}: ${error.message}`); writeErrors++; }
        else inserted += chunk.length;
      }
      return { inserted, updated };
    }

    function dedupeRows(rows: any[], keyFn: (row: any) => string) {
      const out = new Map<string, any>();
      for (const row of rows) {
        const key = keyFn(row);
        const prev = out.get(key);
        if (!prev) {
          out.set(key, row);
          continue;
        }
        const prevConfidence = Number(prev.confidence ?? prev.role_confidence ?? 0);
        const nextConfidence = Number(row.confidence ?? row.role_confidence ?? 0);
        if (nextConfidence > prevConfidence) out.set(key, row);
      }
      return [...out.values()];
    }

    const peopleRowsUnique = dedupeRows(peopleRows, (r) => String(r.id));
    const aliasRowsUnique = dedupeRows(aliasRowsToInsert, (r) => `${r.person_id}:${r.normalized_alias}`);
    const mentionRowsUnique = dedupeRows(mentionRows, (r) => `${r.person_id}:${r.episode_id}:${r.mention_type}`);
    const podcastRoleRowsUnique = dedupeRows(podcastRoleRows, (r) => `${r.person_id}:${r.podcast_id}:${r.role}`);

    const peopleResult = await chunkUpsert("people", peopleRowsUnique, "id");
    peopleCreated = peopleResult.inserted;
    await chunkUpsert("person_aliases", aliasRowsUnique, "person_id,normalized_alias");
    // Mentions somebody already judged (AI judge, paid review, rule, manual) keep their
    // role/evidence fields; only new and never-reviewed rows are written.
    const reviewedKeys = new Set<string>();
    const protectedPairs = new Set<string>();
    const leaseDeferredEpisodes = new Set<string>();
    const mentionEpIds = Array.from(new Set(mentionRowsUnique.map((r: any) => String(r.episode_id))));
    for (let c = 0; c < mentionEpIds.length; c += 100) {
      const ids = mentionEpIds.slice(c, c + 100);
      for (let offset = 0; ; offset += 1000) {
        const { data: rv, error: rvErr } = await supabase.from("person_episode_mentions")
          .select("person_id, episode_id, mention_type, validation_source, relevance_status")
          .in("episode_id", ids).order("id").range(offset, offset + 999);
        if (rvErr) { errors.push(`reviewed_mentions: ${rvErr.message}`); writeErrors++; break; }
        for (const r of rv || []) {
          const pair = `${r.person_id}:${r.episode_id}`;
          if (isReviewedMention(r)) reviewedKeys.add(`${pair}:${r.mention_type}`);
          if (isProtectedPersonPair(r)) protectedPairs.add(pair);
        }
        if (!rv || rv.length < 1000) break;
      }
      // A new role must not circumvent an existing pair decision or a paid
      // review lease merely because its mention_type differs from the old row.
      for (let offset = 0; ; offset += 1000) {
        const { data: decisions, error } = await supabase.from("person_pair_dispositions")
          .select("person_id, episode_id, disposition, decided_by").in("episode_id", ids)
          .order("person_id").order("episode_id").range(offset, offset + 999);
        if (error) { errors.push(`protected_pairs: ${error.message}`); writeErrors++; break; }
        for (const r of decisions || []) if (isProtectedPersonPair(r)) protectedPairs.add(`${r.person_id}:${r.episode_id}`);
        if (!decisions || decisions.length < 1000) break;
      }
      for (let offset = 0; ; offset += 1000) {
        const { data: leased, error } = await supabase.from("person_relevance_work")
          .select("person_id, episode_id").in("episode_id", ids).gt("lease_until", new Date().toISOString())
          .order("person_id").order("episode_id").range(offset, offset + 999);
        if (error) { errors.push(`leased_pairs: ${error.message}`); writeErrors++; break; }
        for (const r of leased || []) {
          protectedPairs.add(`${r.person_id}:${r.episode_id}`);
          leaseDeferredEpisodes.add(String(r.episode_id));
        }
        if (!leased || leased.length < 1000) break;
      }
      if (writeErrors) break;
    }
    const mentionRowsWritable = writeErrors ? [] : mentionRowsUnique.filter((r: any) =>
      !reviewedKeys.has(`${r.person_id}:${r.episode_id}:${r.mention_type}`) && !protectedPairs.has(`${r.person_id}:${r.episode_id}`));
    reviewedMentionsKept = mentionRowsUnique.length - mentionRowsWritable.length;
    await chunkUpsert("person_episode_mentions", mentionRowsWritable, "person_id,episode_id,mention_type");
    await chunkUpsert("person_podcast_map", podcastRoleRowsUnique, "person_id,podcast_id,role");

    // ---------- Persist topic maps ----------
    await chunkUpsert("episode_topic_map", episodeTopicRows, "episode_id,topic_id");
    topicMaps += episodeTopicRows.length;

    const podcastTopicRows: any[] = [];
    for (const [pod_id, tally] of podcastTopicTally) {
      // Cap 8 per podcast, ranked by count*confidence
      const ranked = [...tally.entries()]
        .map(([topic_id, s]) => ({ topic_id, score: s.count * s.maxConf, conf: s.maxConf }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);
      for (const r of ranked) {
        podcastTopicRows.push({ podcast_id: pod_id, topic_id: r.topic_id, confidence: r.conf, source: "aggregated" });
      }
    }
    await chunkUpsert("podcast_topic_map", podcastTopicRows, "podcast_id,topic_id");

    // ---------- Refresh topic counters via direct SQL ----------
    if (refreshTopicCounts) {
      try {
        // Recompute episode_count and podcast_count per topic from mapping tables, HU-gated.
        const { data: topicIds } = await supabase.from("topics").select("id");
        for (const t of (topicIds || []) as any[]) {
          const { count: epCount } = await supabase
            .from("episode_topic_map")
            .select("episode_id, episodes!inner(podcast_id, podcasts!inner(language_decision))", { count: "exact", head: true })
            .eq("topic_id", t.id)
            .eq("episodes.podcasts.language_decision", "accept_hungarian");
          const { count: podCount } = await supabase
            .from("podcast_topic_map")
            .select("podcast_id, podcasts!inner(language_decision)", { count: "exact", head: true })
            .eq("topic_id", t.id)
            .eq("podcasts.language_decision", "accept_hungarian");
          const indexable = (podCount || 0) >= 5 || (epCount || 0) >= 15;
          await supabase.from("topics").update({
            episode_count: epCount || 0,
            podcast_count: podCount || 0,
            is_indexable: indexable,
            updated_at: new Date().toISOString(),
          }).eq("id", t.id);
        }
      } catch (e) {
        errors.push(`topic_count_refresh: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // ---------- Input fingerprints (only after every write succeeded) ----------
    // Leased pairs need another pass after release even if their inputs have not
    // changed. Marking these episodes complete would discard deferred evidence.
    const completedFps = changedFps.filter((r) => !leaseDeferredEpisodes.has(r.episode_id));
    if (writeErrors === 0 && completedFps.length) {
      for (let i = 0; i < completedFps.length; i += 200) {
        const { error: fpErr } = await supabase.from("person_extractor_episode_inputs")
          .upsert(completedFps.slice(i, i + 200).map((r) => ({ ...r, processed_at: new Date().toISOString() })), { onConflict: "episode_id" });
        if (fpErr) { errors.push(`fingerprints: ${fpErr.message}`); break; }
      }
    }

    // ---------- Cursor persistence + global person recount ----------
    if (cursorMode) {
      // Do not advance past a window whose writes partly failed — the next run
      // retries the same window instead of silently skipping episodes.
      const nextCursor = cycleCompleted ? null : (writeErrors > 0 ? cursorStart : cursorEnd);
      await supabase.from("app_settings").upsert({
        key: CURSOR_KEY,
        value: {
          last_episode_id: nextCursor,
          cycle_completed_at: cycleCompleted ? new Date().toISOString() : ((await supabase.from("app_settings").select("value").eq("key", CURSOR_KEY).maybeSingle()).data?.value as any)?.cycle_completed_at ?? null,
          updated_at: new Date().toISOString(),
        },
      });
      // Global recount is expensive; only run it when a full catalog sweep
      // finished (or when explicitly requested).
      if (cycleCompleted || body.recount === true) {
        const { error: recountErr } = await supabase.rpc("recompute_person_gated_counts");
        if (recountErr) errors.push(`recount: ${recountErr.message}`);
      }
    }

    await supabase.from("entity_extraction_runs").update({
      status: errors.length ? "failed" : "completed",
      scanned_episode_count: scanned,
      extracted_person_count: personAgg.size,
      created_person_count: peopleCreated,
      updated_person_count: peopleUpdated,
      error_message: errors.slice(0, 5).join(" | ") || null,
      finished_at: new Date().toISOString(),
    }).eq("id", runId);

    await log.finish(errors.length ? "error" : "ok", { input_policy: PERSON_EXTRACTOR_INPUT_POLICY, scanned, changed: changedFps.length, skipped_unchanged: skippedUnchanged, reviewed_mentions_kept: reviewedMentionsKept, mentions_written: mentionRowsWritable.length, cycle_completed: cycleCompleted }, errors.slice(0, 3).join(" | ") || null);
    return new Response(JSON.stringify({
      ok: true, input_policy: PERSON_EXTRACTOR_INPUT_POLICY, runId, scanned, changed: changedFps.length, skipped_unchanged: skippedUnchanged, reviewed_mentions_kept: reviewedMentionsKept,
      peopleAggregated: personAgg.size, peopleRows: peopleRows.length,
      mentions: mentionRows.length, podcastRoles: podcastRoleRows.length,
      episodeTopicMaps: episodeTopicRows.length, podcastTopicMaps: podcastTopicRows.length,
      cursor_mode: cursorMode, cursor_start: cursorStart, cursor_end: cursorEnd, cycle_completed: cycleCompleted,
      errors,
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log.finish("error", { scanned }, msg);
    await supabase.from("entity_extraction_runs").update({
      status: "failed", error_message: msg, finished_at: new Date().toISOString(),
    }).eq("id", runId);
    return new Response(JSON.stringify({ ok: false, error: msg }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
