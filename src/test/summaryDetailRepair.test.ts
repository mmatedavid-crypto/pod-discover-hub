import { describe, expect, it } from "vitest";
import { detailVerifyPasses, judgeDetailRepair, namedItems } from "../../supabase/functions/_shared/summary-detail-repair.ts";

const src = {
  title: "Kerüljünk képbe, avagy beszéljünk a képregényekről!",
  podcast: "Könyvtársak Podcast",
  hosts: [],
  cleanText:
    "Régóta készülünk erre az adásra. Vendégünk Kiss Viki, akivel a képregényekről, mangákról beszélgetünk. " +
    "Az adásban említett művek: Maus, Persepolis, Nana, One Piece, Heartstopper. A Maus 1986-ban jelent meg. " +
    "Szó van a beszerzési forrásokról és arról, milyen nyelven érdemes olvasni.",
};
const oldSummary =
  "A Könyvtársak Podcast ezen epizódjában a képregények világát járják körül Kiss Viki vendéggel. A beszélgetés során a " +
  "résztvevők megosztják személyes élményeiket, és gyakorlati tanácsokat adnak a beszerzési forrásokkal kapcsolatban.";
const good =
  "A Könyvtársak Podcast epizódjában Kiss Viki vendéggel a képregényekről és a mangákról van szó. Név szerint említik a Maust, " +
  "a Persepolist, a Nanát, a One Piece-t és a Heartstoppert. Kitérnek a beszerzési forrásokra és arra is, milyen nyelven érdemes olvasni.";

describe("detail repair of a generic summary", () => {
  it("accepts a summary that names more of what the source names (suffixed forms included)", () => {
    const v = judgeDetailRepair(oldSummary, good, src);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.gained).toBeGreaterThanOrEqual(2);
  });

  it("rejects a name that is not in the source", () => {
    const v = judgeDetailRepair(oldSummary, good.replace("a Heartstoppert", "a Heartstoppert és a Watchment"), src);
    expect(v).toMatchObject({ ok: false, reason: "ungrounded_name" });
  });

  it("rejects a number that is not in the source and accepts one that is", () => {
    expect(judgeDetailRepair(oldSummary, good + " A Maus 1991-ben jelent meg.", src)).toMatchObject({ ok: false, reason: "ungrounded_number" });
    expect(judgeDetailRepair(oldSummary, good + " A Maus 1986-ban jelent meg.", src).ok).toBe(true);
  });

  it("rejects a role the source does not give", () => {
    const v = judgeDetailRepair(oldSummary, good.replace("Kiss Viki vendéggel", "Kiss Viki szakértővel"), src);
    expect(v).toMatchObject({ ok: false, reason: "ungrounded_role" });
  });

  it("rejects a rewrite that is not more specific or drops a name the old one had", () => {
    const reworded = oldSummary.replace("járják körül", "mutatják be") + " A műsor a képregényolvasás szokásairól is szól, részletesen és közérthetően.";
    expect(judgeDetailRepair(oldSummary, reworded, src)).toMatchObject({ ok: false, reason: "not_more_specific" });
    const dropped = good.replace("Kiss Viki vendéggel a", "a").replace("epizódjában", "epizódjában egy vendéggel");
    expect(judgeDetailRepair(oldSummary, dropped, src)).toMatchObject({ ok: false, reason: "lost_name" });
  });

  it("rejects a rewrite that drops the host the stored summary named", () => {
    const hosted = { ...src, hosts: ["Leindler Milán"] };
    const oldHosted = oldSummary + " A műsort Leindler Milán vezeti.";
    expect(judgeDetailRepair(oldHosted, good, hosted)).toMatchObject({ ok: false, reason: "lost_name" });
    expect(judgeDetailRepair(oldHosted, good + " A műsort Leindler Milán vezeti.", hosted).ok).toBe(true);
  });

  it("rejects cut, too short and unchanged texts", () => {
    expect(judgeDetailRepair(oldSummary, good.slice(0, 220) + "…", src)).toMatchObject({ ok: false, reason: "incomplete" });
    expect(judgeDetailRepair(oldSummary, "Rövid szöveg.", src)).toMatchObject({ ok: false, reason: "length" });
    expect(judgeDetailRepair(good, good, src)).toMatchObject({ ok: false, reason: "unchanged" });
  });

  it("does not treat an ordinary sentence-initial word as a name", () => {
    expect(namedItems("Elemzik a helyzetet. Emellett szó van a Mausról.").names).toEqual(["mausrol"]);
  });

  it("second opinion passes only on a clean, well-formed answer", () => {
    expect(detailVerifyPasses({ unsupported_statements: [], promo_or_listener_call: false })).toEqual({ ok: true });
    expect(detailVerifyPasses({ unsupported_statements: ["A PFS-Partners Kft. tevékenysége kapcsán"], promo_or_listener_call: false }))
      .toMatchObject({ ok: false, reason: "unsupported_claim" });
    expect(detailVerifyPasses({ unsupported_statements: [], promo_or_listener_call: true })).toMatchObject({ ok: false, reason: "promo_or_listener_call" });
    expect(detailVerifyPasses(null)).toMatchObject({ ok: false, reason: "verifier_malformed" });
    expect(detailVerifyPasses({ unsupported_statements: "none" })).toMatchObject({ ok: false, reason: "verifier_malformed" });
  });
});
