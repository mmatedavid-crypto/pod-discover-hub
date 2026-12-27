import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { classifyPrior, normalizeRssLanguage, planLanguageReevaluation, hasDurableHungarianDecision } from "./hu-language-reeval.ts";
import { runHuIngestionGate } from "./hu-ingestion-gate.ts";
import { fetchOne, languageEpisodeSample } from "./fetch-one.ts";

const EN_EPISODES = [
  "What the new study says about your brain", "The story behind the biggest news of the week",
  "A conversation with the host of the show", "Why people are talking about this today",
  "The best and the worst of the last season", "Welcome to the first episode of the series",
];
const HU_EPISODES = [
  "Mi lesz a magyar gazdasággal jövőre?", "Beszélgetés egy budapesti iskolaigazgatóval",
  "Hogyan neveljünk gyereket a képernyők világában?", "Heti hírek: politika, pénz és kultúra",
  "Miért fontos a család és a közös munka?", "Új évad, új vendégek, régi kérdések",
];
const feed = (rss_language: string, titles: string[], description = "") => ({
  rss_language, channel_title: "", channel_description: description,
  episode_titles: titles, episode_descriptions: titles.map((t) => `${t} – ${t}`),
});
// What the old chart path stored: accept on a bare, never-fetched `hu` tag.
const METADATA_ONLY_EVIDENCE = { decision_path: ["rss=hu:+35", "accept:hu_outweighs_foreign"], rss_lang: "hu", hu_domain: null, hu_words_count: 0, hu_accent_ratio: 0, episode_titles_count: 0, corpus_length: 27 };
const PROVEN_EVIDENCE = { decision_path: ["rss=hu:+35", "hu_words:12", "accept:very_strong_hu"], rss_lang: "hu", hu_domain: null, hu_words_count: 12, hu_accent_ratio: 0.06, episode_titles_count: 5 };

Deno.test("normalizeRssLanguage keeps real labels incl. English, drops mul/und", () => {
  assertEquals(normalizeRssLanguage("<![CDATA[ en-US ]]>"), "en-us");
  assertEquals(normalizeRssLanguage("HU"), "hu");
  assertEquals(normalizeRssLanguage("mul"), "");
  assertEquals(normalizeRssLanguage("und"), "");
  assertEquals(normalizeRssLanguage(""), "");
});

Deno.test("prior kinds: metadata-only vs proven vs AI vs manual", () => {
  assertEquals(classifyPrior("accept_hungarian", METADATA_ONLY_EVIDENCE), "metadata_only");
  assertEquals(classifyPrior("accept_hungarian", PROVEN_EVIDENCE), "proven");
  assertEquals(classifyPrior("accept_hungarian", { ai: { lang: "hu", conf: 1 } }), "ai_verified");
  assertEquals(classifyPrior("accept_hungarian", { ...METADATA_ONLY_EVIDENCE, manual_correction: { preserve_manual_decision: true } }), "manual");
  assertEquals(classifyPrior(null, null), "new");
  // One accent in a bare title is not content proof.
  const thin = runHuIngestionGate({ title: "Café Olé", rss_language: null });
  assertEquals(classifyPrior(thin.fields.language_decision, thin.fields.language_evidence), thin.fields.language_decision === "accept_hungarian" ? "thin" : "review");
});

Deno.test("chart show staged with unknown language: gate does not accept, real HU feed promotes it", () => {
  const gate = runHuIngestionGate({ title: "Galaxy Brain", description: null, rss_language: null, rss_url: "https://feeds.megaphone.fm/galaxybrain" });
  assertEquals(gate.result.language_decision, "review_uncertain");
  const staged = runHuIngestionGate({ title: "Esti Kor", description: null, rss_language: null, rss_url: "https://anchor.fm/s/abc/podcast/rss" });
  assertEquals(staged.result.language_decision, "review_uncertain");
  assert(staged.result.language_decision !== "reject_foreign");
  const plan = planLanguageReevaluation(
    { title: "Esti Kör", language: null, rss_url: "https://anchor.fm/s/abc/podcast/rss", language_decision: staged.fields.language_decision, language_evidence: staged.fields.language_evidence },
    feed("hu", HU_EPISODES, "Heti beszélgetés a magyar közéletről és a mindennapi életről, minden héten új vendéggel."),
  );
  assertEquals(plan.action, "apply");
  assertEquals(plan.update?.language_decision, "accept_hungarian");
  assertEquals(plan.update?.is_hungarian, true);
  assertEquals(plan.update?.language, "hu");
});

Deno.test("true English RSS + English episodes: stale metadata-only accept becomes reject, language=en", () => {
  const plan = planLanguageReevaluation(
    { title: "Galaxy Brain", language: "hu", rss_url: "https://feeds.megaphone.fm/galaxybrain", website_url: "https://podcasts.apple.com/hu/podcast/galaxy-brain/id1378618386", language_decision: "accept_hungarian", language_evidence: METADATA_ONLY_EVIDENCE },
    feed("en", EN_EPISODES, "The show about the people and the stories that will change your life and your work."),
  );
  assertEquals(plan.action, "apply");
  assertEquals(plan.update?.language_decision, "reject_foreign");
  assertEquals(plan.update?.is_hungarian, false);
  assertEquals(plan.update?.language, "en");
});

Deno.test("HU content mislabeled en: accepted, catalogue language stays Hungarian, real label kept in evidence", () => {
  const fromReview = planLanguageReevaluation(
    { title: "Esti Kör", language: null, language_decision: "review_uncertain", language_evidence: { decision_path: ["review:insufficient_data"], rss_lang: null } },
    feed("en", HU_EPISODES, "Heti beszélgetés a magyar közéletről és a mindennapi életről, minden héten új vendéggel."),
  );
  assertEquals(fromReview.update?.language_decision, "accept_hungarian");
  assertEquals(fromReview.update?.language, "hu");
  assertEquals((fromReview.update?.language_evidence as any).rss_lang, "en");
  assertEquals(fromReview.queue, "close");

  const proven = planLanguageReevaluation(
    { title: "Esti Kör", language: "hu", language_decision: "accept_hungarian", language_evidence: PROVEN_EVIDENCE },
    feed("en", HU_EPISODES),
  );
  assertEquals(proven.update?.language_decision ?? "accept_hungarian", "accept_hungarian");
  assertEquals(proven.update?.language, undefined);
});

Deno.test("empty or text-less feed never changes a decision (no downgrade, no promotion)", () => {
  for (const [decision, evidence] of [["accept_hungarian", PROVEN_EVIDENCE], ["accept_hungarian", METADATA_ONLY_EVIDENCE], ["review_uncertain", { decision_path: [] }]] as const) {
    const plan = planLanguageReevaluation({ title: "X", language: "hu", language_decision: decision, language_evidence: evidence }, feed("en", []));
    assertEquals(plan.action, "skip");
    assert(["no_meaningful_content", "durable_hungarian_decision"].includes(plan.reason));
    assertEquals(plan.update, undefined);
  }
});

Deno.test("content-proven accept is not re-judged while the feed label is unchanged", () => {
  const plan = planLanguageReevaluation({ title: "Esti Kör", language: "hu", language_decision: "accept_hungarian", language_evidence: PROVEN_EVIDENCE }, feed("hu", EN_EPISODES));
  assertEquals(plan.action, "skip");
});

Deno.test("proven accept + thin foreign sample is kept; AI-verified accept is never downgraded", () => {
  const thin = planLanguageReevaluation({ title: "Esti Kör", language: "hu", language_decision: "accept_hungarian", language_evidence: PROVEN_EVIDENCE }, feed("en", EN_EPISODES.slice(0, 2)));
  assert(thin.update?.language_decision === undefined || thin.update?.language_decision === "accept_hungarian");
  const ai = planLanguageReevaluation({ title: "Esti Kör", language: "hu", language_decision: "accept_hungarian", language_evidence: { ai: { lang: "hu", conf: 1 } } }, feed("en", EN_EPISODES));
  assertEquals(ai.action, "skip");
});

Deno.test("thin title-only accept: real foreign episodes reject it, real Hungarian episodes confirm it, a tie keeps it", () => {
  const thin = runHuIngestionGate({ title: "Café Olé", rss_language: null });
  assertEquals(thin.fields.language_decision, "accept_hungarian");
  const stored = { title: "Café Olé", language: null, language_decision: "accept_hungarian", language_evidence: thin.fields.language_evidence };
  const foreign = planLanguageReevaluation(stored, feed("en", EN_EPISODES, "The show about the people and the stories that will change your life and your work."));
  assertEquals(foreign.update?.language_decision, "reject_foreign");
  const hu = planLanguageReevaluation(stored, feed("", HU_EPISODES));
  assertEquals(hu.update?.language_decision, "accept_hungarian");
  const unclear = planLanguageReevaluation(stored, feed("", ["#12", "#11"]));
  assert(unclear.update?.language_decision !== "reject_foreign" && unclear.update?.language_decision !== "review_uncertain");
});

Deno.test("manual correction is untouched, including the language column", () => {
  const plan = planLanguageReevaluation(
    { title: "Galaxy Brain", language: "hu", language_decision: "accept_hungarian", language_evidence: { ...METADATA_ONLY_EVIDENCE, manual_correction: { preserve_manual_decision: true, decision: "accept_hungarian" } } },
    feed("en", EN_EPISODES),
  );
  assertEquals(plan.action, "skip");
  assertEquals(plan.reason, "manual_decision");
});

Deno.test("unchanged input is not re-judged twice; Spotify language change re-opens a review", () => {
  const stored = { title: "Mystery Show", language: null, language_decision: "review_uncertain", language_evidence: { decision_path: ["review:insufficient_data"], rss_lang: null } as any, spotify_languages: null as string[] | null, spotify_description: null as string | null };
  const f = feed("", ["Mystery 12", "Mystery 11", "Mystery 10"]);
  const first = planLanguageReevaluation(stored, f);
  assertEquals(first.action, "apply");
  const after = { ...stored, language_decision: first.update!.language_decision as string, language_evidence: first.update!.language_evidence };
  assertEquals(planLanguageReevaluation(after, f).action, "skip");
  assertEquals(after.language_decision, "review_uncertain");
  const withSpotify = planLanguageReevaluation({ ...after, spotify_languages: ["en"], spotify_description: "The weekly show about the people and the stories of the world." }, f);
  assertEquals(withSpotify.action, "apply");
  assertEquals((withSpotify.update!.language_evidence as any).reeval.description_source, "spotify_description");
});

// --- fetchOne: a 304 or a failed fetch must not write any language field ---
function fakeSupabase(writes: any[]) {
  const builder = (table: string): any => {
    const b: any = {};
    for (const m of ["select", "eq", "is", "in", "like", "not", "or", "order", "limit", "insert", "upsert"]) b[m] = () => b;
    b.update = (v: any) => { writes.push({ table, v }); return b; };
    b.maybeSingle = () => Promise.resolve({ data: table === "podcasts" ? { language_decision: "accept_hungarian" } : null, error: null });
    b.single = () => Promise.resolve({ data: null, error: null });
    b.then = (res: any) => res({ data: null, error: null });
    return b;
  };
  return { from: builder, rpc: () => Promise.resolve({ data: null, error: null }) };
}
const LANG_KEYS = ["language", "language_decision", "is_hungarian", "language_evidence", "detected_language"];
async function runFetch(response: () => Promise<Response>) {
  const writes: any[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = response as any;
  try {
    const r = await fetchOne(fakeSupabase(writes), { id: "p1", rss_url: "https://example.com/feed.xml", language: "hu", language_decision: "accept_hungarian", feed_reconciliation: { last_full_check_at: new Date().toISOString() }, last_etag: "x" });
    return { r, writes };
  } finally { globalThis.fetch = original; }
}

Deno.test("fetchOne 304: no language write", async () => {
  const { r, writes } = await runFetch(() => Promise.resolve(new Response(null, { status: 304 })));
  assertEquals((r as any).not_modified, true);
  assert(writes.length > 0);
  for (const w of writes) for (const k of LANG_KEYS) assert(!(k in w.v), `304 wrote ${k}`);
});

Deno.test("fetchOne failed fetch / HTTP 500 / 404: no language write", async () => {
  for (const resp of [() => Promise.reject(new Error("timeout")), () => Promise.resolve(new Response("x", { status: 500 })), () => Promise.resolve(new Response("x", { status: 404 }))]) {
    const { r, writes } = await runFetch(resp);
    assertEquals(r.ok, false);
    for (const w of writes) for (const k of LANG_KEYS) assert(!(k in w.v), `failure wrote ${k}`);
  }
});

Deno.test("episode descriptions are part of the input: new real descriptions under unchanged titles re-open a review", () => {
  const titles = ["Mystery 12", "Mystery 11", "Mystery 10"];
  const bare = { rss_language: "", channel_title: "", channel_description: "", episode_titles: titles, episode_descriptions: [] as string[] };
  const stored = { title: "Mystery Show", language: null, language_decision: "review_uncertain", language_evidence: { decision_path: ["review:insufficient_data"], rss_lang: null } as any, spotify_languages: null as string[] | null, spotify_description: null as string | null };
  const first = planLanguageReevaluation(stored, bare);
  assertEquals(first.action, "apply");
  const after = { ...stored, language_decision: first.update!.language_decision as string, language_evidence: first.update!.language_evidence };
  assertEquals(after.language_decision, "review_uncertain");
  assertEquals(planLanguageReevaluation(after, bare).action, "skip"); // same titles, same (no) descriptions
  // whitespace-only differences are not a change
  const withDescs = { ...bare, episode_descriptions: [
    "Ebben az adásban arról beszélgetünk, hogy miért nem működik a magyar egészségügy, és mit lehet tenni.",
    "A vendégünk egy háziorvos, aki elmondja, hogyan változott a munkája az elmúlt években.",
    "Műsorunk mai kérdése: kell-e félni a mesterséges intelligenciától, vagy csak tanulni kell tőle?",
  ] };
  const second = planLanguageReevaluation(after, withDescs);
  assertEquals(second.action, "apply");
  assertEquals(second.update!.language_decision, "accept_hungarian");
  const accepted = { ...after, language_decision: "accept_hungarian", language_evidence: second.update!.language_evidence };
  const spaced = { ...withDescs, episode_descriptions: withDescs.episode_descriptions.map((d) => d.replace(/ /g, "  ")) };
  assert(planLanguageReevaluation(accepted, spaced).action !== "apply");
});

Deno.test("language sample: oldest-first feed yields the latest released episodes, scheduled and removed items excluded", () => {
  const now = Date.parse("2026-12-12T09:00:00Z");
  const day = (n: number) => new Date(Date.parse("2026-01-01T00:00:00Z") + n * 86400000).toUTCString();
  const items = Array.from({ length: 30 }, (_, i) => ({ title: `Old English episode ${i + 1}`, description: `<p>about   ${i + 1}</p>`, guid: `g${i}`, published: day(i) }));
  items.push({ title: "Scheduled future episode", description: "x", guid: "future", published: "Mon, 01 Feb 2027 00:00:00 GMT" });
  items.push({ title: "Removed item", description: "x", guid: "gone", published: "Fri, 11 Dec 2026 00:00:00 GMT" });
  const s = languageEpisodeSample(items, [{ podcast_id: "p1", guid: "gone", asset_id: null, old_slug: null }] as any, "p1", now);
  assertEquals(s.episode_titles.length, 12);
  assertEquals(s.episode_titles[0], "Old English episode 30");
  assertEquals(s.episode_titles[11], "Old English episode 19");
  assert(!s.episode_titles.includes("Scheduled future episode") && !s.episode_titles.includes("Removed item"));
  assertEquals(s.episode_descriptions[0], " about   30 ");
  // the raw first 12 (what was sampled before) would have been episodes 1–12
  assert(!s.episode_titles.includes("Old English episode 1"));
});

Deno.test("durable HU decision survives changed RSS label and foreign guest episode", () => {
  const plan = planLanguageReevaluation({ language_decision: "accept_hungarian", language_evidence: PROVEN_EVIDENCE }, feed("en", EN_EPISODES));
  assertEquals(plan.action,"skip");
  assertEquals(plan.reason,"durable_hungarian_decision");
  assert(!hasDurableHungarianDecision("accept_hungarian", METADATA_ONLY_EVIDENCE));
  assert(!hasDurableHungarianDecision("accept_hungarian", { hu_domain: "example.hu" }));
  assert(!hasDurableHungarianDecision("accept_hungarian", {}));
  assert(hasDurableHungarianDecision("accept_hungarian", { ai: { lang: "hu" } }));
  assert(hasDurableHungarianDecision("accept_hungarian", { manual_correction: { preserve_manual_decision: true } }));
});
Deno.test("existing rejection never re-opens on ordinary refresh", () => {
  assertEquals(planLanguageReevaluation({language_decision:"reject_foreign"},feed("hu",HU_EPISODES)).reason,"foreign_decision");
});
Deno.test("fetchOne refuses current foreign row before fetching", async () => {
  const b:any={select:()=>b,eq:()=>b,maybeSingle:async()=>({data:{language_decision:"reject_foreign"},error:null})};
  const result=await fetchOne({from:()=>b},{id:"foreign",rss_url:"https://example.invalid"});
  assertEquals(result.error,"foreign_show");
});
