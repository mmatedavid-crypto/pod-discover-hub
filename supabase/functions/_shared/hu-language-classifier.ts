// Pure-heuristic Hungarian language classifier.
// No AI calls — fast, free, deterministic. Use as ingestion gate + audit.
//
// classifyHungarianPodcastCandidate(candidate) =>
//   { language_decision, hungarian_score, foreign_score, detected_language,
//     rejection_reason, evidence }

export type LanguageDecision = "accept_hungarian" | "reject_foreign" | "review_uncertain";

export interface LanguageCandidate {
  title?: string | null;
  description?: string | null;
  author?: string | null;
  rss_language?: string | null;
  rss_url?: string | null;
  website_url?: string | null;
  episode_titles?: (string | null | undefined)[] | null;
  episode_descriptions?: (string | null | undefined)[] | null;
  categories?: (string | null | undefined)[] | null;
  // Spotify's declared show languages (ISO codes, e.g. ["en"], ["hu","en"]).
  // Passed through from `podcasts.spotify_languages`. When Spotify explicitly
  // declares ONLY foreign languages, that is a very strong signal that the
  // RSS <language> tag is wrong (BBC, NPR, and many international feeds
  // ship `hu` by mistake).
  spotify_languages?: (string | null | undefined)[] | null;
}

export interface LanguageResult {
  language_decision: LanguageDecision;
  hungarian_score: number; // 0..100
  foreign_score: number;   // 0..100
  detected_language: string; // 'hu' | 'en' | 'ar' | 'de' | ... | 'unknown'
  rejection_reason: string | null;
  evidence: Record<string, unknown>;
}

// Hungarian-specific accent characters
const HU_ACCENTS = "áéíóöőúüűÁÉÍÓÖŐÚÜŰ";

// High-signal Hungarian function words and very common nouns/verbs.
// Loanwords shared with English ("podcast", "interview" etc.) are intentionally excluded
// so they don't double-count on both sides.
const HU_WORDS = new Set([
  "és","hogy","nem","van","csak","már","így","mert","lehet","kell","volt",
  "most","még","azt","aki","ami","ezt","ezek","azok","mint","sem","ha",
  "vagy","majd","után","előtt","közben","felé","fölött","mellett","helyett",
  "magyar","magyarországi","budapest","beszélgetés","epizód","adás",
  "vendég","élet","világ","történet","évad","rész","műsor","heti",
  "napi","kérdés","válasz","gondolat","gondolkodás","barát","család","gyerek",
  "iskola","munka","pénz","ember","emberek","férfi","nő","fiatal","idős",
  "hogyan","miért","melyik","milyen","mikor","hol",
  "egy","két","három","négy","öt","tíz","száz","ezer","millió",
  "új","régi","jó","rossz","szép","fontos","érdekes","igaz","hamis",
  "ország","város","falu","ház","autó","út",
  "üdvözöljük","köszönöm","kérem","segítség","figyelem",
  "üzlet","vállalkozás","gazdaság","politika","kultúra","zene",
  "minden","semmi","valami","valaki","mindig","soha","gyakran",
  "szerint","alatt","fölött","között","során","végén","elején",
  "tegnap","holnap","ma","este","reggel","délután",
  "saját","közös","együtt","külön","nélkül","miatt",
  "ahol","ahogy","akkor","azért","mégis","tehát","persze",
  "boldog","szomorú","nehéz","könnyű","fiatalok","idősek",
]);

// Acceptance safeguard for an explicitly foreign RSS language. Shared accents
// and homographs such as "este"/"ha" are not Hungarian-specific evidence.
// Count distinct high-signal Hungarian words, never repeated title weighting.
const HU_SPECIFIC_WORDS = new Set([
  "hogy", "nem", "csak", "mert", "lehet", "kell", "vagy", "hogyan", "miért",
  "magyar", "beszélgetés", "műsor", "adás", "epizód", "vendég", "évad", "kérdés", "válasz",
]);

// English function/content words. EXCLUDES loanwords also common in HU ("podcast",
// "interview", "online", "tech", "sport", "business", "music", "film", "video").
const EN_WORDS = new Set([
  "the","and","with","this","that","from","what","your","about","have","has",
  "are","was","were","will","would","could","should","been","being","they",
  "their","them","there","these","those","which","when","where","while",
  "episode","show","host","guest","welcome","today","week","weekly",
  "daily","season","series","story","stories","news","update",
  "talk","talking","discuss","discussion","conversation","review","reviews",
  "best","new","top","big","small","more","less","most","first","last",
  "people","person","man","woman","kids","family","friend","life","work",
  "money","economy","politics","culture","sports",
  "movie","movies","films","technology","science","health",
  "security","cybersecurity","stormcenter","headlines",
]);

// German / French / Spanish / Italian / Russian (transliterated) signal words
const DE_WORDS = new Set(["und","der","die","das","ist","mit","nicht","ein","eine","nicht","wir","ihr","sie","sein","haben","werden","über","ohne","podcast","folge","staffel","interview"]);
const FR_WORDS = new Set(["le","la","les","et","est","une","des","dans","pour","avec","sans","plus","mais","nous","vous","ils","elles","être","avoir","épisode","émission"]);
const ES_WORDS = new Set(["el","la","los","las","y","es","una","con","por","para","sin","más","pero","nosotros","vosotros","ellos","ser","tener","episodio","programa"]);
const IT_WORDS = new Set(["il","lo","la","gli","le","e","è","una","con","per","senza","più","ma","noi","voi","loro","essere","avere","episodio","puntata"]);

const HU_DOMAINS = [
  ".hu","podkaszt.hu","hallod.hu","telex.hu","444.hu","index.hu","partizan",
  "mandiner","g7.hu","mediaklikk","spirit.hu","klubradio","hvg.hu","portfolio.hu",
  "qubit.hu","valaszonline","azonnali.hu","atlatszo.hu","forbes.hu","napi.hu",
  "ado.hu","penzcentrum","origo.hu","blikk.hu","nlc.hu","wmn.hu","arcanum",
  "atv.hu","blogger.hu","fidelio","fortepan","prae.hu","kotvenymagazin",
];

// Content-language signals only. Hosting/distribution platforms (spotify,
// podcasters.spotify.com, anchor.fm, iheart, wondery, podcastone, apple podcasts)
// are language-neutral and MUST NOT count as foreign evidence — they host plenty
// of Hungarian podcasts too.
const FOREIGN_DOMAINS = [
  "npr.org","bbc.co.uk","bbc.com","theringer.com","sans.org","cisa.gov",
  "wnyc.org","wbur.org","kqed.org","sciencemag.org","stanford.edu","mit.edu",
  "nytimes.com","wsj.com","ft.com","economist.com","reuters.com","bloomberg.com",
  "tagesschau.de","faz.net","spiegel.de","zeit.de","lemonde.fr","lefigaro.fr",
  "elpais.com","abc.es","corriere.it","repubblica.it","rt.com","cnn.com",
  "joerogan","theguardian",
];

const SCRIPT_RANGES: Array<{ name: string; test: (cp: number) => boolean }> = [
  { name: "arabic",   test: (c) => (c >= 0x0600 && c <= 0x06FF) || (c >= 0x0750 && c <= 0x077F) || (c >= 0xFB50 && c <= 0xFDFF) || (c >= 0xFE70 && c <= 0xFEFF) },
  { name: "hebrew",   test: (c) => c >= 0x0590 && c <= 0x05FF },
  { name: "cyrillic", test: (c) => c >= 0x0400 && c <= 0x04FF },
  { name: "cjk",      test: (c) => (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3400 && c <= 0x4DBF) },
  { name: "japanese", test: (c) => (c >= 0x3040 && c <= 0x309F) || (c >= 0x30A0 && c <= 0x30FF) },
  { name: "korean",   test: (c) => c >= 0xAC00 && c <= 0xD7AF },
  { name: "greek",    test: (c) => c >= 0x0370 && c <= 0x03FF },
  { name: "devanagari", test: (c) => c >= 0x0900 && c <= 0x097F },
  { name: "thai",     test: (c) => c >= 0x0E00 && c <= 0x0E7F },
];

function tokenize(text: string): string[] {
  // Words including HU accents and dashes
  const matches = text.toLowerCase().match(/[a-záéíóöőúüűàâäçèêëìîïñòôöùûÿß'-]+/giu);
  return matches || [];
}

function scoreScripts(text: string) {
  const scripts: Record<string, number> = {};
  let latin = 0;
  let total = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80 || (cp >= 0xC0 && cp <= 0x024F)) { latin++; total++; continue; }
    let matched = false;
    for (const r of SCRIPT_RANGES) {
      if (r.test(cp)) {
        scripts[r.name] = (scripts[r.name] || 0) + 1;
        matched = true;
        total++;
        break;
      }
    }
    if (!matched && /\S/.test(ch)) total++;
  }
  return { scripts, latin, total };
}

function countMatches(words: string[], set: Set<string>): { count: number; samples: string[] } {
  let count = 0;
  const samples: string[] = [];
  for (const w of words) {
    if (set.has(w)) {
      count++;
      if (samples.length < 8) samples.push(w);
    }
  }
  return { count, samples };
}

function huAccentRatio(text: string): number {
  if (!text) return 0;
  let huChars = 0;
  let alpha = 0;
  for (const ch of text) {
    if (HU_ACCENTS.includes(ch)) huChars++;
    if (/[\p{L}]/u.test(ch)) alpha++;
  }
  return alpha > 0 ? huChars / alpha : 0;
}

function safeStr(x: any): string {
  return typeof x === "string" ? x : "";
}

function matchAnyDomain(haystack: string, needles: string[]): string | null {
  const h = haystack.toLowerCase();
  for (const n of needles) if (h.includes(n)) return n;
  return null;
}

export function classifyHungarianPodcastCandidate(c: LanguageCandidate): LanguageResult {
  const title = safeStr(c.title);
  const description = safeStr(c.description);
  const author = safeStr(c.author);
  const epTitles = (c.episode_titles || []).map(safeStr).filter(Boolean);
  const epDescs = (c.episode_descriptions || []).map(safeStr).filter(Boolean);
  const categories = (c.categories || []).map(safeStr).filter(Boolean);

  // Combined corpus for analysis. Title + episode titles weighted by repetition (more signal).
  const titleHeavy = [title, title, ...epTitles, ...epTitles, description, ...epDescs.slice(0, 5), author, ...categories].join(" \n ").trim();
  const corpus = titleHeavy.slice(0, 8000);

  const scripts = scoreScripts(corpus);
  const words = tokenize(corpus);
  const huMatches = countMatches(words, HU_WORDS);
  const enMatches = countMatches(words, EN_WORDS);
  const deMatches = countMatches(words, DE_WORDS);
  const frMatches = countMatches(words, FR_WORDS);
  const esMatches = countMatches(words, ES_WORDS);
  const itMatches = countMatches(words, IT_WORDS);

  const huAccentRatioVal = huAccentRatio(titleHeavy);

  const rssLangRaw = safeStr(c.rss_language).trim().toLowerCase();
  const rssLang = rssLangRaw.replace(/[_-].*$/, ""); // hu-HU -> hu, en_US -> en

  // Spotify-declared languages: if the show explicitly declares foreign-only
  // languages (no 'hu'), the RSS `<language>hu</language>` tag is almost
  // certainly wrong (BBC, NPR, etc.). We downgrade the rss=hu trust in that
  // case and add a foreign hint.
  const spotifyLangs = (c.spotify_languages || [])
    .map((v) => safeStr(v).trim().toLowerCase().replace(/[_-].*$/, ""))
    .filter(Boolean);
  const spotifySaysHu = spotifyLangs.includes("hu");
  const spotifyForeignOnly = spotifyLangs.length > 0 && !spotifySaysHu;

  const urlHaystack = `${c.rss_url || ""} ${c.website_url || ""}`.toLowerCase();
  const huDomain = matchAnyDomain(urlHaystack, HU_DOMAINS);
  const foreignDomain = matchAnyDomain(urlHaystack, FOREIGN_DOMAINS);

  let hu = 0;
  let foreign = 0;
  let detected = "unknown";
  let rejectReason: string | null = null;
  const path: string[] = [];

  // --- HARD REJECTS (non-Latin script dominance) ---
  const nonLatinScriptCounts = Object.entries(scripts.scripts);
  const totalCharsForRatio = Math.max(scripts.latin + nonLatinScriptCounts.reduce((s, [, v]) => s + v, 0), 1);
  let dominantForeignScript: string | null = null;
  for (const [name, count] of nonLatinScriptCounts) {
    if (count / totalCharsForRatio > 0.05 && count > 8) {
      dominantForeignScript = name;
      break;
    }
  }
  if (dominantForeignScript) {
    detected = dominantForeignScript;
    rejectReason = `non_latin_script_dominant:${dominantForeignScript}`;
    path.push(`hard_reject:${dominantForeignScript}`);
    return {
      language_decision: "reject_foreign",
      hungarian_score: 0,
      foreign_score: 100,
      detected_language: detected,
      rejection_reason: rejectReason,
      evidence: { scripts: scripts.scripts, decision_path: path, rss_lang: rssLang, foreign_domain: foreignDomain, hu_domain: huDomain },
    };
  }

  // --- Scoring ---

  // HU signals
  // Spotify override: if the show is explicitly listed on Spotify as foreign-only,
  // the RSS <language>hu</language> tag is almost certainly wrong (this is common
  // for BBC/NPR-style feeds where podiverzum imported from the Apple `/hu/` URL).
  // Skip the rss=hu boost and treat as a foreign hint instead.
  const effectiveRssHu = rssLang === "hu" && !spotifyForeignOnly;
  if (effectiveRssHu) { hu += 35; path.push("rss=hu:+35"); }
  else if (rssLang === "hu" && spotifyForeignOnly) { path.push(`rss=hu_ignored:spotify=${spotifyLangs.join(",")}`); }
  if (huDomain) { hu += 20; path.push(`hu_domain:${huDomain}:+20`); }
  if (huAccentRatioVal > 0.015) { hu += Math.min(30, Math.round(huAccentRatioVal * 1000)); path.push(`hu_accent_ratio:${huAccentRatioVal.toFixed(3)}`); }
  hu += Math.min(40, huMatches.count * 3);
  if (huMatches.count > 0) path.push(`hu_words:${huMatches.count}`);

  // EN/foreign signals
  const enScore = Math.min(45, enMatches.count * 2);

  // DE/FR/ES/IT: only register when there are MANY distinct matches AND there's no
  // strong Hungarian signal. Otherwise common particles like "mit", "per", "in"
  // misfire on Hungarian text.
  const hasStrongHu = huMatches.count >= 5 || huAccentRatioVal >= 0.01 || rssLang === "hu";
  const SECONDARY_MIN = hasStrongHu ? 6 : 4;
  const secondaryScore = (count: number) =>
    count >= SECONDARY_MIN ? Math.min(30, (count - SECONDARY_MIN + 1) * 5) : 0;
  const deScore = secondaryScore(deMatches.count);
  const frScore = secondaryScore(frMatches.count);
  const esScore = secondaryScore(esMatches.count);
  const itScore = secondaryScore(itMatches.count);

  // Determine dominant foreign language
  const foreignTallies: Array<[string, number]> = [
    ["en", enScore],
    ["de", deScore],
    ["fr", frScore],
    ["es", esScore],
    ["it", itScore],
  ];
  foreignTallies.sort((a, b) => b[1] - a[1]);
  const [topForeignLang, topForeignScore] = foreignTallies[0];

  foreign += topForeignScore;
  if (topForeignScore > 0) {
    detected = topForeignLang;
    path.push(`${topForeignLang}_words_score:${topForeignScore}`);
  }

  if (rssLang && rssLang !== "hu" && rssLang.length === 2) {
    // Explicit non-HU RSS language — weak metadata signal only. Many Hungarian
    // shows ship with wrong/default `<language>` tags (en, en-US, …). Treat as
    // a small hint, never as standalone evidence to reject.
    foreign += 10;
    if (!detected || detected === "unknown") detected = rssLang;
    path.push(`rss=${rssLang}:+10`);
  }

  if (foreignDomain) { foreign += 25; path.push(`foreign_domain:${foreignDomain}:+25`); }

  // Spotify foreign-only signal: strong hint that the whole show is foreign.
  // Adds to the foreign score AND counts as positive foreign content so it can
  // rescue rejections when Hungarian words are absent (e.g. English-only titles).
  if (spotifyForeignOnly) {
    foreign += 30;
    const spotifyLangGuess = spotifyLangs[0] || "en";
    if (!detected || detected === "unknown") detected = spotifyLangGuess;
    path.push(`spotify_langs=${spotifyLangs.join(",")}:+30`);
  }

  // NOTE: absence of `.hu` domain and absence of Hungarian accents are NEVER
  // counted as foreign evidence. A Hungarian podcast may live on .fm, .com,
  // Spotify, Apple, YouTube, Anchor, Buzzsprout, Substack, etc. Foreign
  // classification must come from positive foreign-language content signals
  // (foreign words, foreign script, foreign publisher domain).

  // Positive foreign-content evidence flag — used by all rejection branches
  // below. We only reject when actual foreign-language content is detected.
  const hasPositiveForeignContent = topForeignScore > 0 || !!foreignDomain || spotifyForeignOnly;

  // --- Decision ---
  hu = Math.max(0, Math.min(100, hu));
  foreign = Math.max(0, Math.min(100, foreign));

  let decision: LanguageDecision;
  let finalDetected = detected;

  // Tie-breakers and conservative thresholds.
  //
  // CORE PRINCIPLE: a podcast with strong Hungarian signal must NEVER be auto-rejected,
  // even if it also contains foreign words (bilingual marketing copy, English titles
  // mixed in, etc.). Worst case for a HU-positive podcast is "review_uncertain".
  // STRONG HU evidence — strict definition. Tiny accent ratios (e.g. 0.01) and
  // bare `rss=hu` are NOT enough on their own, because French/Spanish/Italian
  // text easily reaches 0.02 accent ratio and RSS lang tags lie often.
  // Text-based HU evidence must come BEFORE the composite check below: a bare
  // `<language>hu</language>` RSS tag (+35) must never count as "strong" on its
  // own — many foreign feeds (BBC, Reuters, TED, etc.) misdeclare it, and with a
  // tiny/empty description corpus that was the ONLY signal (2026-09-17 fix after
  // ~70 EN shows slipped in as accept_hungarian via `accept:hu_signal_dominant`).
  const hasHuTextEvidence = huAccentRatioVal > 0 || huMatches.count >= 2 || !!huDomain;
  const strongHuSignal =
    !!huDomain ||                                                 // known HU publisher / .hu domain
    (hu >= 35 && hasHuTextEvidence) ||                            // composite HU score + real text evidence
    huMatches.count >= 3 ||                                       // 3+ real HU function words
    (huAccentRatioVal >= 0.02 && huMatches.count >= 1) ||         // HU accents + ≥1 HU word
    (huAccentRatioVal >= 0.04) ||                                 // very dense HU accents
    (effectiveRssHu && (huAccentRatioVal >= 0.01 || huMatches.count >= 2 || !!huDomain));

  // VERY strong HU (dominant native text) — accept even when foreign loanwords
  // push the foreign score high. Bilingual marketing copy with lots of native HU
  // (e.g. MOL Talks, SztereoTrip) belongs in the HU catalogue.
  const veryStrongHu =
    huMatches.count >= 10 ||
    huAccentRatioVal >= 0.05 ||
    (effectiveRssHu && huMatches.count >= 5 && huAccentRatioVal >= 0.03);

  if (veryStrongHu) {
    decision = "accept_hungarian";
    finalDetected = "hu";
    path.push("accept:very_strong_hu");
  } else if (effectiveRssHu && foreign < 30 && hasHuTextEvidence) {
    decision = "accept_hungarian";
    finalDetected = "hu";
    path.push("accept:rss_hu+text_evidence+low_foreign");
  } else if (hu >= 55 && foreign < 30) {
    decision = "accept_hungarian";
    finalDetected = "hu";
    path.push("accept:strong_hu");
  } else if (strongHuSignal && foreign < 50) {
    decision = "accept_hungarian";
    finalDetected = "hu";
    path.push("accept:hu_signal_dominant");
  } else if (strongHuSignal) {
    // Genuine bilingual / mixed — keep in review but tighter than before.
    decision = "review_uncertain";
    path.push("review:hu_signal_with_foreign");
  } else if (foreign >= 55 && hu < 20 && hasPositiveForeignContent) {
    decision = "reject_foreign";
    rejectReason = `text_dominant_${finalDetected}`;
    path.push("reject:strong_foreign");
  } else if (foreign >= 70 && hu < 30 && hasPositiveForeignContent) {
    decision = "reject_foreign";
    rejectReason = `text_dominant_${finalDetected}`;
    path.push("reject:very_strong_foreign");
  } else if (titleHeavy.length < 100 && hu < 20 && foreign < 20) {
    decision = "review_uncertain";
    path.push("review:insufficient_data");
  } else if (hu < 20 && foreign < 20 && !rssLang) {
    decision = "review_uncertain";
    path.push("review:low_signal_no_rss_lang");
  } else if (hu > 0 && foreign > 0 && Math.abs(hu - foreign) < 25) {
    decision = "review_uncertain";
    path.push("review:bilingual_or_ambiguous");
  } else if (hu > foreign && hasHuTextEvidence) {
    decision = "accept_hungarian";
    finalDetected = "hu";
    path.push("accept:hu_outweighs_foreign");
  } else if (hu > foreign) {
    // Only a declared `hu` tag, no Hungarian word, accent or domain: the tag alone
    // is not content (Galaxy Brain / David Guetta, 2026-12). Wait for real feed text.
    decision = "review_uncertain";
    path.push("review:hu_metadata_without_text");
  } else if (foreign > hu + 15 && hasPositiveForeignContent) {
    decision = "reject_foreign";
    rejectReason = `text_foreign_${finalDetected}`;
    path.push("reject:foreign_outweighs_hu");
  } else {
    decision = "review_uncertain";
    path.push("review:default_tie");
  }

  // --- AUTO-EXCLUDE override (drain review_uncertain) ---
  // review_uncertain MUST NOT be a manual-moderation queue. Drain ONLY when
  // there is POSITIVE foreign-language content evidence (foreign words or a
  // foreign publisher domain). RSS lang alone, missing .hu domain, or missing
  // HU accents are NOT sufficient to reject — Hungarian podcasts routinely
  // live on .com/.fm/Spotify/Apple/Anchor with wrong <language> tags.
  if (decision === "review_uncertain" && !strongHuSignal && hasPositiveForeignContent) {
    const isNonHuRss = !!rssLang && rssLang !== "hu" && rssLang.length === 2;
    const clearlyForeignDetected = finalDetected && finalDetected !== "unknown" && finalDetected !== "hu";
    let triggered: string | null = null;
    if (foreign >= 40) triggered = `foreign>=40`;
    else if (isNonHuRss && foreign >= 35) triggered = `rss=${rssLang}+foreign>=35`;
    else if (clearlyForeignDetected && foreign >= 30) triggered = `detected=${finalDetected}+foreign>=30`;
    if (triggered) {
      decision = "reject_foreign";
      rejectReason = `auto_exclude_${finalDetected || rssLang || "foreign"}`;
      if ((!finalDetected || finalDetected === "unknown") && rssLang) finalDetected = rssLang;
      path.push(`auto_exclude:${triggered}`);
    }
  }

  // --- SECOND-PASS DRAIN ---
  // strongHuSignal triggered by huMatches>=3 alone can produce false positives
  // on Spanish/French/Catalan/Turkish texts that happen to contain a few words
  // also in the HU dictionary ("minden", "most", "soha", …). Reject ONLY when
  // there is positive foreign-content evidence dominating the Hungarian one.
  // Absence of a .hu domain is NOT used as a signal here — Hungarian podcasts
  // may live on any TLD or hosting platform.
  if (decision === "review_uncertain" && hasPositiveForeignContent) {
    const looksLikeAccidentalHu =
      huMatches.count < 8 &&
      huAccentRatioVal < 0.04 &&
      hu < 45;
    const isNonHuRss = !!rssLang && rssLang !== "hu" && rssLang.length === 2;
    if (looksLikeAccidentalHu && (foreign >= 50 || (isNonHuRss && foreign >= 35))) {
      decision = "reject_foreign";
      rejectReason = `auto_exclude_accidental_hu_${finalDetected || rssLang || "foreign"}`;
      if ((!finalDetected || finalDetected === "unknown") && rssLang) finalDetected = rssLang;
      path.push(`auto_exclude:accidental_hu+foreign=${foreign}`);
    }
  }

  // Do not turn a foreign RSS tag into a rejection. When acceptance rests
  // only on accents shared with other languages or incidental homographs,
  // retain uncertainty until actual Hungarian text/publisher evidence exists.
  // Run after the drain rules so this safeguard cannot auto-reject a HU show.
  const huSpecificWords = [...new Set(words.filter(w => HU_SPECIFIC_WORDS.has(w)))];
  const hasHuDoubleAcute = /[őű]/iu.test(corpus);
  const hasSpecificHuEvidence = !!huDomain || hasHuDoubleAcute || huSpecificWords.length >= 2;
  const foreignRssNeedsHuEvidence = !!rssLang && rssLang !== "hu" && rssLang.length === 2;
  if (decision === "accept_hungarian" && foreignRssNeedsHuEvidence && !hasSpecificHuEvidence) {
    decision = "review_uncertain";
    finalDetected = detected;
    path.push("review:foreign_rss_without_specific_hu_evidence");
  }

  return {
    language_decision: decision,
    hungarian_score: hu,
    foreign_score: foreign,
    detected_language: decision === "accept_hungarian" ? "hu" : finalDetected,
    rejection_reason: decision === "reject_foreign" ? rejectReason : null,
    evidence: {
      decision_path: path,
      rss_lang: rssLang || null,
      hu_domain: huDomain,
      foreign_domain: foreignDomain,
      hu_words_count: huMatches.count,
      hu_words_sample: huMatches.samples,
      en_words_count: enMatches.count,
      en_words_sample: enMatches.samples,
      de_words_count: deMatches.count,
      fr_words_count: frMatches.count,
      es_words_count: esMatches.count,
      it_words_count: itMatches.count,
      hu_accent_ratio: Number(huAccentRatioVal.toFixed(4)),
      scripts: scripts.scripts,
      corpus_length: titleHeavy.length,
      episode_titles_count: epTitles.length,
      hu_specific_words: huSpecificWords,
      hu_double_acute_present: hasHuDoubleAcute,
      specific_hu_evidence: hasSpecificHuEvidence,
    },
  };
}
