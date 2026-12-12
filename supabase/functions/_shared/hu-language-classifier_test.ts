import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { classifyHungarianPodcastCandidate } from "./hu-language-classifier.ts";
import { CHILE, JUAN } from "./hu-language-fixtures.ts";

Deno.test("HU podcast with empty RSS lang is accepted", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Partizán Podcast",
    description: "Heti politikai és közéleti beszélgetések a Partizán műsorvezetőivel. Minden héten új vendég, izgalmas téma a magyar közéletből.",
    rss_language: "",
    website_url: "https://partizan.hu",
    episode_titles: [
      "Orbán Viktor és a magyar gazdaság jövője",
      "Mi lesz a tanárokkal? Beszélgetés egy iskolaigazgatóval",
      "Brüsszel és Budapest – újabb csörte",
      "Vendég a stúdióban: Magyar Péter",
      "Heti hírek és politikai elemzés",
    ],
  });
  assertEquals(r.language_decision, "accept_hungarian");
});

Deno.test("Cybersecurity Headlines is rejected as English", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Cybersecurity Headlines",
    description: "The daily cybersecurity news and headlines podcast for security professionals. Stay up to date with the latest threats, breaches, and best practices.",
    rss_language: "en",
    rss_url: "https://cisoseries.com/cybersecurity-headlines",
    episode_titles: [
      "Daily news headlines for security teams",
      "Top cybersecurity stories of the week",
      "New ransomware attack on healthcare systems",
      "What you need to know about today's breach",
      "Weekly podcast review: best of cyber news",
    ],
  });
  assertEquals(r.language_decision, "reject_foreign");
  assertEquals(r.detected_language, "en");
});

Deno.test("SANS Internet Stormcenter is rejected as English", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "SANS Internet Stormcenter Daily Cyber Security Podcast",
    description: "A brief daily summary of what is important in cyber security from the SANS Internet Stormcenter handlers.",
    rss_language: "en-US",
    rss_url: "https://isc.sans.edu/podcast.xml",
    website_url: "https://sans.org",
    episode_titles: [
      "Daily Stormcaster: phishing campaign update",
      "What is happening with the new vulnerability today",
      "Weekly handler podcast: top security stories",
      "How to detect this attack in your network",
      "Episode 8000: the week in review",
    ],
  });
  assertEquals(r.language_decision, "reject_foreign");
});

Deno.test("The Big Picture is rejected", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "The Big Picture",
    description: "Sean Fennessey and Amanda Dobbins discuss the latest movies, talking through Hollywood news, reviews, and interviews with directors.",
    rss_language: "en",
    rss_url: "https://feeds.megaphone.fm/the-big-picture",
    website_url: "https://theringer.com",
    episode_titles: [
      "The best movies of the year",
      "Top 5 films we are talking about this week",
      "Interview with a Hollywood director",
      "Weekly movie reviews and news",
      "What we are watching now",
    ],
  });
  assertEquals(r.language_decision, "reject_foreign");
});

Deno.test("Arabic-script feed is hard rejected", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "بودكاست الأخبار اليومية",
    description: "بودكاست يومي يقدم آخر الأخبار والتحليلات السياسية والاقتصادية من جميع أنحاء العالم العربي.",
    rss_language: "ar",
    episode_titles: [
      "أخبار اليوم: ما يحدث في المنطقة",
      "تحليل سياسي: الانتخابات القادمة",
      "حلقة جديدة: ضيف خاص في الاستوديو",
    ],
  });
  assertEquals(r.language_decision, "reject_foreign");
  assertEquals(r.detected_language, "arabic");
});

Deno.test("HU podcast with hu RSS lang accepted", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Heti Beszélgetés",
    description: "Magyar közéleti és kulturális beszélgetések minden héten.",
    rss_language: "hu-HU",
    episode_titles: ["Vendég a stúdióban", "Heti hírek", "Új évad indul"],
  });
  assertEquals(r.language_decision, "accept_hungarian");
});

Deno.test("Empty / very short metadata goes to review", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Test",
    description: "",
    rss_language: "",
    episode_titles: [],
  });
  assertEquals(r.language_decision, "review_uncertain");
});

Deno.test("Bilingual goes to review, not auto-reject", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Tech Talk Magyar / English",
    description: "Beszélgetések magyar és angol nyelven a technológiáról és podcasting-ról. A Hungarian and English podcast about technology.",
    rss_language: "",
    episode_titles: [
      "Az új iPhone és a mesterséges intelligencia",
      "Interview with a Silicon Valley founder",
      "Magyar startup hírek a héten",
      "What is happening in tech this week",
    ],
  });
  assertEquals(r.language_decision === "accept_hungarian" || r.language_decision === "review_uncertain", true);
});

Deno.test("HU podcast with bilingual marketing copy NOT rejected (Friderikusz)", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Friderikusz Podcast",
    description: "A Friderikusz Podcast egy heti rendszerességgel jelentkező magyar nyelvű beszélgetős műsor, ahol Friderikusz Sándor a vendégekkel a hét legfontosabb közéleti, kulturális és gazdasági témáit beszéli ki. New episode every week.",
    rss_language: "hu",
    episode_titles: [
      "Heti vendég: a magyar gazdaság helyzete",
      "Friderikusz Sándor: így működik a közélet",
      "Új évad indul: minden héten új vendég",
      "Beszélgetés a magyar kultúráról",
    ],
  });
  if (r.language_decision === "reject_foreign") {
    throw new Error(`HU podcast was rejected! hu=${r.hungarian_score} foreign=${r.foreign_score} evidence=${JSON.stringify(r.evidence)}`);
  }
});

Deno.test("HU podcast with English title accent NOT rejected (Apaidő)", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Apaidő",
    description: "Magyar apák beszélgetnek a gyereknevelésről, a családi életről és arról, milyen ma apának lenni Magyarországon.",
    rss_language: "",
    episode_titles: [
      "Hogyan beszéljünk a gyerekkel a nehéz dolgokról",
      "Apaként a karrier és a család között",
      "Magyar apák őszintén",
    ],
  });
  if (r.language_decision === "reject_foreign") {
    throw new Error(`HU podcast was rejected! hu=${r.hungarian_score} foreign=${r.foreign_score}`);
  }
});

// --- 2026-12 regression: a bare `hu` tag is not Hungarian content ---
Deno.test("Galaxy Brain: bare rss=hu from a HU storefront is review, not accept", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Galaxy Brain", rss_language: "hu",
    rss_url: "https://feeds.megaphone.fm/galaxybrain",
    website_url: "https://podcasts.apple.com/hu/podcast/galaxy-brain/id1378618386?uo=4",
  });
  assertEquals(r.language_decision, "review_uncertain");
});

Deno.test("David Guetta: bare rss=hu with no Hungarian text is review, not accept", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "David Guetta", rss_language: "hu",
    rss_url: "https://feeds.megaphone.fm/davidguetta",
    website_url: "https://podcasts.apple.com/hu/podcast/david-guetta/id325406129?uo=4",
  });
  assertEquals(r.language_decision, "review_uncertain");
});

Deno.test("Hungarian show on a .rs domain with Hungarian episodes is accepted", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Vajdasági Hangok", rss_language: "sr",
    rss_url: "https://szabadmagyarszo.rs/feed/podcast", website_url: "https://szabadmagyarszo.rs",
    description: "Heti beszélgetések a vajdasági magyar közélet szereplőivel: politika, kultúra és mindennapi élet.",
    episode_titles: ["Mi lesz a magyar iskolákkal Szabadkán?", "Beszélgetés a zentai polgármesterrel", "Hogyan élnek a fiatalok Újvidéken?", "Heti hírek és elemzés a Vajdaságból"],
  });
  assertEquals(r.language_decision, "accept_hungarian");
});

Deno.test("Telex show with Hungarian text stays accepted", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Telex After", rss_language: "hu", rss_url: "https://telex.hu/rss/podcast/after",
    description: "A Telex heti közéleti műsora: beszélgetés a hét legfontosabb híreiről.",
    episode_titles: ["Mi történt a héten a magyar politikában?", "Vendégünk a miniszter volt tanácsadója"],
  });
  assertEquals(r.language_decision, "accept_hungarian");
});

Deno.test("Mixed-language show with strong Hungarian text is never rejected", () => {
  const r = classifyHungarianPodcastCandidate({
    title: "Startup Talks Budapest", rss_language: "en",
    description: "Beszélgetések magyar alapítókkal és befektetőkkel. Some episodes are in English with international guests and founders.",
    episode_titles: ["Hogyan építs céget Magyarországon?", "The future of work with a guest from London", "Miért nehéz befektetőt találni?", "Új évad, új vendégek és kérdések"],
  });
  if (r.language_decision === "reject_foreign") throw new Error("mixed HU show rejected");
});

// --- foreign RSS tag: accents/homographs shared with other languages are not Hungarian proof ---
Deno.test("Spanish shows (este/ha + shared accents, rss=es) are review, never accepted, scores unchanged", () => {
  for (const [show, hu, foreign] of [[CHILE, 39, 40], [JUAN, 39, 40]] as const) {
    const r = classifyHungarianPodcastCandidate(show);
    assertEquals(r.language_decision, "review_uncertain", show.title);
    assertEquals([r.hungarian_score, r.foreign_score], [hu, foreign], show.title);
    assertEquals(r.evidence.specific_hu_evidence, false);
    assertEquals((r.evidence.decision_path as string[]).at(-1), "review:foreign_rss_without_specific_hu_evidence");
    // a smaller sample of the same feed must not flip back to accept either
    const small = classifyHungarianPodcastCandidate({ ...show, episode_titles: show.episode_titles.slice(0, 2), episode_descriptions: show.episode_descriptions.slice(0, 1) });
    assert(small.language_decision !== "accept_hungarian", `${show.title} small sample`);
  }
});

Deno.test("Hungarian shows mislabeled with a foreign RSS tag stay accepted (ő/ű or distinct Hungarian words)", () => {
  const shows = [
    { title: "Hétköznapi hősök", rss_language: "en", rss_url: "https://anchor.fm/s/abc/podcast/rss",
      episode_titles: ["Az első lépés a legnehezebb", "Miért félünk a változástól?", "Beszélgetés egy tűzoltóval"] },
    { title: "Anya vagyok", rss_language: "en-us", rss_url: "https://podcast.example.rs/feed.xml", website_url: "https://example.rs/anya",
      episode_titles: ["Hogyan altassuk el a babát?", "Nem kell tökéletesnek lenni", "Vendég: egy védőnő"] },
    { title: "Pénz és ész", rss_language: "de", rss_url: "https://feeds.buzzsprout.com/1.rss",
      description: "Heti beszélgetés a pénzügyekről: hogyan spóroljunk, mibe érdemes befektetni, és miért nem kell félni a tőzsdétől.",
      episode_titles: [] },
  ];
  for (const show of shows) {
    const r = classifyHungarianPodcastCandidate(show);
    assertEquals(r.language_decision, "accept_hungarian", show.title);
    assertEquals(r.evidence.specific_hu_evidence, true, show.title);
  }
});

Deno.test("Foreign-tag safeguard never creates a rejection and does not apply without a foreign tag", () => {
  // short accented title + foreign tag, no content proof: the one intended uncertainty case
  const short = classifyHungarianPodcastCandidate({ title: "Café Atlántico", rss_language: "es", rss_url: "https://anchor.fm/s/x/podcast/rss", episode_titles: ["Episodio único"] });
  assert(short.language_decision !== "accept_hungarian");
  // the same Spanish text without any RSS tag keeps whatever the classifier decided before this safeguard
  const untagged = classifyHungarianPodcastCandidate({ ...JUAN, rss_language: "" });
  assert(!(untagged.evidence.decision_path as string[]).includes("review:foreign_rss_without_specific_hu_evidence"));
  // a .hu publisher domain is specific evidence even under a foreign tag
  const huSite = classifyHungarianPodcastCandidate({ title: "Reggeli kávé", rss_language: "en", rss_url: "https://reggelikave.hu/feed", website_url: "https://reggelikave.hu",
    episode_titles: ["Hétfő reggel", "Kedd reggel", "Szerda reggel"] });
  assert(!(huSite.evidence.decision_path as string[]).includes("review:foreign_rss_without_specific_hu_evidence"));
});
