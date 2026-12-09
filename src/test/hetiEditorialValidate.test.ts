import { describe, expect, it } from "vitest";
import { validateHetiDraft, verifyQuoteStrict, unsupportedProperNouns, unsupportedNumbers, repairHetiDraft, normEvidence } from "../../supabase/functions/_shared/heti-editorial-validate";

const evidence = [
  { title: "Tavasszal jön az újabb adócsomag?", podcast: "Della", source: "A kormány adópolitikai döntéseiről és a vagyonadóról beszélget a Della. A vendég az EY üzletág-vezetője. Kik számára jelent üzleti lehetőséget a 2027-es adócsomag?", verifiedPeople: [] },
  { title: "A véres játszma: megindult a csata Afrikáért", podcast: "Partizán", source: "A nagyhatalmak Afrika erőforrásaiért folytatott küzdelméről Nagy Gergő Máté nemzetközi kapcsolatok szakértő beszél a Szignálban.", verifiedPeople: ["Nagy Gergő Máté"] },
];
const good = {
  headline: "Vagyonadó és adócsomag, valamint a nagyhatalmak küzdelme Afrikáért",
  intro: "A válogatás két, egymástól független témát hoz: az egyik adás az adópolitikai döntéseket, a másik a nagyhatalmak afrikai küzdelmét járja körül.",
  items: [
    { teaser: "A Della adása a kormány adópolitikai döntéseit és a vagyonadót veszi sorra, az EY üzletág-vezetőjével. Azt járja körül, kiknek jelenthet üzleti lehetőséget az adócsomag.", quote: "" },
    { teaser: "A Szignál adásában Nagy Gergő Máté nemzetközi kapcsolatok szakértő beszél arról, hogyan küzdenek a nagyhatalmak Afrika erőforrásaiért.", quote: "" },
  ],
};

describe("Heti article evidence checks", () => {
  it("accepts a factual, topic-led article backed by the sources", () => {
    expect(validateHetiDraft(good, evidence)).toEqual({ ok: true });
  });
  it("rejects the old date-only template headline", () => {
    const r = validateHetiDraft({ ...good, headline: "A hét a Podiverzumon — nov. 30. – 7." }, evidence);
    expect(r.ok).toBe(false);
  });
  it("rejects a name that is not in the episode's own evidence", () => {
    const bad = { ...good, items: [good.items[0], { teaser: "A Szignál adásában Kovács Béla politológus beszél arról, hogyan küzdenek a nagyhatalmak Afrika erőforrásaiért.", quote: "" }] };
    const r = validateHetiDraft(bad, evidence);
    expect(r.ok).toBe(false);
    expect((r as { reason?: string }).reason).toContain("Kovács");
  });
  it("a name from another episode does not count as evidence for this one", () => {
    expect(unsupportedProperNouns("Az adásban megszólal Nagy Gergő is.", normEvidence(evidence[0].source))).toContain("Gergő");
  });
  it("rejects an invented number and a non-verbatim quoted span", () => {
    const num = { ...good, intro: good.intro + " Az adócsomag 450 milliárd forintot érint." };
    expect(validateHetiDraft(num, evidence).ok).toBe(false);
    const quoted = { ...good, intro: good.intro + " Az adásban elhangzik: „a kontinens sorsa már eldőlt”." };
    expect(validateHetiDraft(quoted, evidence).ok).toBe(false);
  });
  it("tolerates Hungarian case endings on supported names", () => {
    expect(unsupportedProperNouns("A műsor Afrikáról és a Dellában elhangzottakról szól.", normEvidence(evidence.map((e) => e.title + " " + e.podcast + " " + e.source).join(" ")))).toEqual([]);
  });
  it("keeps a quote only when the whole quote is in the source (no first/last fragment match)", () => {
    const src = "Az első negyven karakter pontosan így szerepel a szövegben, a közepe viszont egészen másról szól, mint amit az idézet állít, de a vége megint ugyanaz, mint az utolsó negyven karakter.";
    const fake = "Az első negyven karakter pontosan így szerepel a szövegben, KITALÁLT KÖZÉP, de a vége megint ugyanaz, mint az utolsó negyven karakter";
    expect(verifyQuoteStrict(fake, src)).toBe("");
    expect(verifyQuoteStrict("a közepe viszont egészen másról szól, mint amit az idézet állít", src)).not.toBe("");
  });
  it("finds a number that stands next to other numbers in the source", () => {
    expect(unsupportedNumbers("Az ApCsel 22 részletei.", "343. nap – ApCsel 22, 2 Kor 9–11, Péld 29:5–7")).toEqual([]);
    expect(unsupportedNumbers("Az ApCsel 23 részletei.", "343. nap – ApCsel 22, 2 Kor 9–11")).toEqual(["23"]);
  });
  it("repair only removes unsupported sentences and the rest must still pass", () => {
    const bad = { ...good, items: [good.items[0], { teaser: good.items[1].teaser + " Kovács Béla szerint a kontinens sorsa már eldőlt.", quote: "" }] };
    expect(validateHetiDraft(bad, evidence).ok).toBe(false);
    const r = repairHetiDraft(bad, evidence);
    expect(r.removed).toBe(1);
    expect(r.draft.items[1].teaser).toBe(good.items[1].teaser);
    expect(validateHetiDraft(r.draft, evidence)).toEqual({ ok: true });
  });
  it("rejects an evaluative headline word the sources do not use", () => {
    const r = validateHetiDraft({ ...good, headline: "Adópolitikai válság és a nagyhatalmak küzdelme Afrikáért" }, evidence);
    expect(r.ok).toBe(false);
    expect((r as { reason?: string }).reason).toContain("valsag");
  });
});


describe("review regressions: unsupported facts never pass", () => {
  it.each([
    "Zelenszkij az adópolitika és a vagyonadó kérdéseiről beszél az adásban, kitérve a döntésekre.",
    good.items[0].teaser + " Az adó 9 százalék.",
    good.items[0].teaser + ' Az adásban elhangzik: „titkos terv”.',
  ])("rejects unsupported sentence-initial names, single digits and short quotes", (teaser) => {
    expect(validateHetiDraft({ ...good, items: [{ teaser, quote: "" }, good.items[1]] }, evidence).ok).toBe(false);
  });
  it("checks quotations in headlines as well", () => {
    expect(validateHetiDraft({ ...good, headline: 'Vagyonadó és adócsomag: „titkos terv” Afrikáért' }, evidence).ok).toBe(false);
  });
});

import { hetiEpisodeEligible } from "../../supabase/functions/_shared/heti-editorial-validate";
describe("placeholder episodes are never editorial candidates", () => {
  it("rejects a pre-created placeholder", () => {
    expect(hetiEpisodeEligible({ is_prefetch_placeholder: true, ai_summary_source: "prefetch_bible_plan_v1" })).toBe(false);
  });
  it("rejects generated pre-publication text even after the flag was cleared", () => {
    expect(hetiEpisodeEligible({ is_prefetch_placeholder: false, ai_summary_source: "prefetch_bible_plan_v1" })).toBe(false);
  });
  it("accepts a released episode with publisher text", () => {
    expect(hetiEpisodeEligible({ is_prefetch_placeholder: null, ai_summary_source: "description" })).toBe(true);
    expect(hetiEpisodeEligible({})).toBe(true);
  });
});
