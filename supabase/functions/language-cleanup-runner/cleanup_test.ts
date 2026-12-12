// Regression tests for the destructive foreign-show cleanup: an audited manual
// correction keeps a show (and all of its data) out of deletion, an ordinary
// foreign-rejected show is still deleted exactly as before.
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { runLanguageCleanup } from "./cleanup.ts";
import { CLEANUP_ELIGIBLE_OR, hasManualLanguageDecision, isCleanupProtected, NOT_MANUALLY_PRESERVED_OR } from "../_shared/language-manual-guard.ts";

// ---- minimal in-memory PostgREST stand-in (filters evaluated with SQL null semantics) ----
function pathValue(row: any, path: string): unknown {
  const parts = path.split(/->>|->/);
  let v: any = row;
  for (const p of parts) v = v == null || typeof v !== "object" ? null : v[p];
  if (v == null) return null;
  return path.includes("->>") ? (typeof v === "object" ? JSON.stringify(v) : String(v)) : v;
}
function orMatches(row: any, expr: string): boolean {
  return expr.split(",").some((c) => {
    const m = c.match(/^(.*)\.(is|eq|neq)\.(.*)$/);
    if (!m) throw new Error(`unsupported filter ${c}`);
    const v = pathValue(row, m[1]);
    if (m[2] === "is") return m[3] === "null" ? v === null : false;
    if (v === null) return false; // NULL = x and NULL <> x are both not true
    return m[2] === "eq" ? v === m[3] : v !== m[3];
  });
}
type Hook = (op: string, table: string, db: Db) => void;
type Db = Record<string, any[]>;
function fakeAdmin(db: Db, hook?: Hook) {
  const ops: Array<{ op: string; table: string; n: number }> = [];
  const from = (table: string) => {
    const rows = () => (db[table] ||= []);
    const filters: Array<(r: any) => boolean> = [];
    let op = "select", patch: any = null, limit = Infinity, head = false, single = false;
    const b: any = {
      select: (_c?: string, o?: any) => { if (o?.head) head = true; return b; },
      delete: () => { op = "delete"; return b; },
      update: (v: any) => { op = "update"; patch = v; return b; },
      insert: (v: any) => { op = "insert"; patch = v; return b; },
      upsert: (v: any) => { op = "insert"; patch = v; return b; },
      eq: (k: string, v: any) => { filters.push((r) => { const x = pathValue(r, k); return x !== null && x === v; }); return b; },
      in: (k: string, vs: any[]) => { filters.push((r) => vs.includes(pathValue(r, k))); return b; },
      or: (e: string) => { filters.push((r) => orMatches(r, e)); return b; },
      limit: (n: number) => { limit = n; return b; },
      maybeSingle: () => { single = true; return b; },
      then: (res: any, rej: any) => {
        try {
          hook?.(op, table, db);
          let out: any;
          if (op === "insert") { rows().push(...(Array.isArray(patch) ? patch : [patch])); out = { data: null, error: null, count: 1 }; }
          else {
            const hit = rows().filter((r) => filters.every((f) => f(r))).slice(0, limit);
            if (op === "delete") db[table] = rows().filter((r) => !hit.includes(r));
            if (op === "update") hit.forEach((r) => Object.assign(r, patch));
            if (op !== "select") ops.push({ op, table, n: hit.length });
            out = { data: head ? null : single ? (hit[0] ?? null) : hit, error: null, count: hit.length };
          }
          return Promise.resolve(out).then(res, rej);
        } catch (e) { return Promise.reject(e).then(res, rej); }
      },
    };
    return b;
  };
  return { from, ops };
}

const MARK = { preserve_manual_decision: true, allow_cleanup: false, reason: "audited_foreign", by: "root" };
function seed(extra: Record<string, any> = {}): Db {
  const pod = (id: string, o: any = {}) => ({ id, title: id, rss_url: `https://x.test/${id}.xml`, language_decision: "reject_foreign", language_evidence: {}, ...o });
  const db: Db = {
    podcasts: [
      pod("protected", { language_evidence: { manual_correction: MARK } }),
      pod("ordinary"),
      pod("hungarian", { language_decision: "accept_hungarian" }),
      ...Object.entries(extra).map(([id, o]) => pod(id, o)),
    ],
    episodes: [], episode_youtube_links: [], podcast_youtube_candidates: [], episode_clean_text: [],
    episode_chunks: [], episode_embeddings: [], pi_feed_staging: [], podcast_feed_blocklist: [], podcast_language_cleanup_log: [],
  };
  for (const p of db.podcasts) {
    db.episodes.push({ id: `${p.id}-e1`, podcast_id: p.id }, { id: `${p.id}-e2`, podcast_id: p.id });
    db.episode_youtube_links.push({ episode_id: `${p.id}-e1`, podcast_id: p.id });
    db.podcast_youtube_candidates.push({ podcast_id: p.id });
    db.episode_clean_text.push({ episode_id: `${p.id}-e1` });
    db.episode_chunks.push({ podcast_id: p.id });
    db.episode_embeddings.push({ episode_id: `${p.id}-e1`, podcast_id: p.id });
    db.pi_feed_staging.push({ rss_url: p.rss_url });
  }
  return db;
}
const TABLES = ["podcasts", "episodes", "episode_youtube_links", "podcast_youtube_candidates", "episode_clean_text", "episode_chunks", "episode_embeddings", "pi_feed_staging"];
function footprint(db: Db, id: string) {
  const out: Record<string, number> = {};
  for (const t of TABLES) out[t] = (db[t] || []).filter((r) => r.id === id || r.podcast_id === id || String(r.episode_id || "").startsWith(`${id}-`) || r.rss_url === `https://x.test/${id}.xml`).length;
  return out;
}
const run = (admin: any, o: Partial<Parameters<typeof runLanguageCleanup>[1]> = {}) =>
  runLanguageCleanup(admin, { dryRun: false, blockFeed: false, blockReason: "test", limit: 200, explicitIds: null, ...o });

Deno.test("marker predicate and its database filter agree", () => {
  const cases: Array<[any, boolean, boolean]> = [ // evidence, manual, cleanup-protected
    [null, false, false], [{}, false, false], [{ manual_correction: {} }, false, false],
    [{ manual_correction: { preserve_manual_decision: false, allow_cleanup: false } }, false, false],
    [{ manual_correction: { preserve_manual_decision: true, allow_cleanup: false } }, true, true],
    [{ manual_correction: { preserve_manual_decision: "true", allow_cleanup: "false" } }, true, true],
    [{ manual_correction: { preserve_manual_decision: true } }, true, true], // missing allow_cleanup: fail safe
    [{ manual_correction: { preserve_manual_decision: true, allow_cleanup: true } }, true, false],
  ];
  for (const [ev, manual, prot] of cases) {
    const row = { language_evidence: ev };
    assertEquals(hasManualLanguageDecision(ev), manual, JSON.stringify(ev));
    assertEquals(isCleanupProtected(ev), prot, JSON.stringify(ev));
    assertEquals(orMatches(row, NOT_MANUALLY_PRESERVED_OR), !manual, `writer filter ${JSON.stringify(ev)}`);
    assertEquals(orMatches(row, CLEANUP_ELIGIBLE_OR), !prot, `cleanup filter ${JSON.stringify(ev)}`);
  }
});

Deno.test("global cleanup: protected show keeps every row, ordinary foreign show is deleted as before", async () => {
  const db = seed();
  const before = { protected: footprint(db, "protected"), hungarian: footprint(db, "hungarian") };
  const s = await run(fakeAdmin(db));
  assertEquals(footprint(db, "protected"), before.protected);
  assertEquals(footprint(db, "hungarian"), before.hungarian);
  assertEquals(Object.values(footprint(db, "ordinary")).reduce((a, b) => a + b, 0), 0);
  assertEquals(s.podcasts_deleted, 1);
  assertEquals(s.episodes_deleted, 2);
  assertEquals(s.youtube_links_deleted, 1);
  assertEquals(s.youtube_candidates_deleted, 1);
  assertEquals(s.protected_skipped, 1);
  assertEquals(s.protected[0].podcast_id, "protected");
  assertEquals(db.podcast_language_cleanup_log.map((l) => l.podcast_id), ["ordinary"]);
});

Deno.test("explicit podcast_ids + block_feed cannot delete or block a protected show", async () => {
  const db = seed();
  const before = footprint(db, "protected");
  const admin = fakeAdmin(db);
  const s = await run(admin, { explicitIds: ["protected"], blockFeed: true });
  assertEquals(footprint(db, "protected"), before);
  assertEquals(db.podcast_feed_blocklist.length, 0);
  assertEquals(s.podcasts_deleted, 0);
  assertEquals(s.protected_skipped, 1);
  assertEquals(admin.ops.filter((o) => o.n > 0).length, 0);
  assertEquals(footprint(db, "ordinary").podcasts, 1); // not named, not touched
});

Deno.test("dry run lists only deletable shows", async () => {
  const db = seed();
  const s = await run(fakeAdmin(db), { dryRun: true });
  assertEquals(s.details.map((d: any) => d.podcast_id), ["ordinary"]);
  assertEquals(s.protected_skipped, 1);
});

Deno.test("stale selection: marker written after the selection → nothing is deleted or blocked", async () => {
  const db = seed();
  const before = footprint(db, "ordinary");
  let selects = 0;
  const admin = fakeAdmin(db, (op, table, d) => {
    // the correction lands right after the run has selected its targets
    if (op === "select" && table === "podcasts" && ++selects === 3) d.podcasts.find((p) => p.id === "ordinary")!.language_evidence = { manual_correction: MARK };
  });
  const s = await run(admin, { blockFeed: true });
  assertEquals(footprint(db, "ordinary"), before);
  assertEquals(db.podcast_feed_blocklist.length, 0);
  assertEquals(s.podcasts_deleted, 0);
  assertEquals(admin.ops.filter((o) => o.n > 0).length, 0);
  assert(s.protected.some((p: any) => p.podcast_id === "ordinary" && p.skipped.startsWith("manual_correction_protected")));
});

Deno.test("marker written while a run is already deleting: show, episodes and YouTube pairs survive", async () => {
  const db = seed();
  const admin = fakeAdmin(db, (op, table, d) => {
    if (op === "delete" && table === "episode_clean_text") d.podcasts.find((p) => p.id === "ordinary")!.language_evidence = { manual_correction: MARK };
  });
  const s = await run(admin);
  const left = footprint(db, "ordinary");
  assertEquals(left.podcasts, 1);
  assertEquals(left.episodes, 2);
  assertEquals(left.episode_youtube_links, 1);
  assertEquals(left.podcast_youtube_candidates, 1);
  assertEquals(s.podcasts_deleted, 0);
  assertEquals(db.podcast_language_cleanup_log.length, 0);
});

Deno.test("final podcast delete is itself conditional on the marker and the decision", async () => {
  for (const change of [
    (p: any) => { p.language_evidence = { manual_correction: MARK }; },
    (p: any) => { p.language_decision = "accept_hungarian"; },
  ]) {
    const db = seed();
    const admin = fakeAdmin(db, (op, table, d) => {
      if (op === "insert" && table === "podcast_language_cleanup_log") change(d.podcasts.find((p) => p.id === "ordinary")!);
    });
    const s = await run(admin);
    assertEquals(footprint(db, "ordinary").podcasts, 1);
    assertEquals(s.podcasts_deleted, 0);
    assertEquals(s.state_changed_skipped + s.protected_skipped >= 1, true);
  }
});

Deno.test("allow_cleanup:true releases a manually corrected show to the normal deletion", async () => {
  const db = seed({ released: { language_evidence: { manual_correction: { ...MARK, allow_cleanup: true } } } });
  const s = await run(fakeAdmin(db), { explicitIds: ["released"] });
  assertEquals(footprint(db, "released").podcasts, 0);
  assertEquals(footprint(db, "released").episodes, 0);
  assertEquals(s.podcasts_deleted, 1);
  assertEquals(footprint(db, "ordinary").podcasts, 1);
});

// ---- automatic language writers: the marker is enforced by the UPDATE itself ----
import { applyLanguageReevaluation } from "../_shared/hu-language-reeval.ts";

const SPANISH_FEED = {
  rss_language: "es", channel_title: "Noticias del día", channel_description: "Las noticias más importantes de hoy, explicadas para todos los que quieren saber qué pasa en el mundo.",
  episode_titles: ["Las noticias de hoy lunes", "Qué pasó esta semana en el mundo", "Entrevista con el presidente del gobierno", "Resumen de la semana"],
  episode_descriptions: ["Todo lo que tienes que saber sobre las noticias de hoy.", "Un resumen de lo que pasó en el mundo durante esta semana."],
};
const stalePod = () => ({ id: "p", title: "Noticias del día", rss_url: "https://x.test/p.xml", language: "hu", language_decision: "accept_hungarian",
  language_checked_at: "2026-12-01T00:00:00+00:00", language_evidence: { decision_path: ["rss=hu:+15", "accept:hu_signal_dominant"], rss_lang: "hu" } });

Deno.test("feed re-evaluation: unprotected stale accept is rewritten (control)", async () => {
  const db: Db = { podcasts: [stalePod()], podcast_language_review_queue: [] };
  const r = await applyLanguageReevaluation(fakeAdmin(db), "p", SPANISH_FEED);
  assert(r.action !== "skip", JSON.stringify(r));
  assert(db.podcasts[0].language_decision !== "accept_hungarian");
});

Deno.test("feed re-evaluation: manual correction written between its read and its write is not overwritten, even with the decision unchanged", async () => {
  for (const land of [
    (p: any) => { p.language_evidence = { ...p.language_evidence, manual_correction: MARK }; },                    // same decision, same stamp
    (p: any) => { p.language_checked_at = "2026-12-12T09:00:00+00:00"; p.language_evidence = { note: "other writer" }; }, // any other language write
  ]) {
    const db: Db = { podcasts: [stalePod()], podcast_language_review_queue: [] };
    const frozen = { p: null as any };
    const admin = fakeAdmin(db, (op, table, d) => {
      if (op === "update" && table === "podcasts") { land(d.podcasts[0]); frozen.p = structuredClone(d.podcasts[0]); }
    });
    const r = await applyLanguageReevaluation(admin, "p", SPANISH_FEED);
    assertEquals(r, { action: "skip", reason: "decision_changed_concurrently" });
    assertEquals(db.podcasts[0], frozen.p);
    assertEquals(db.podcast_language_review_queue.length, 0);
  }
});

Deno.test("AI/heuristic writers: every language-writing UPDATE carries the marker condition", async () => {
  const guardedUpdate = /\.update\((?:[^;]|;(?!\n))*?\)\s*\.eq\("id",[^;]*?\.or\(NOT_MANUALLY_PRESERVED_OR\)/s;
  for (const [file, minWrites] of [["ai-language-verifier", 1], ["language-audit-runner", 1], ["pi-language-recheck", 1], ["seo-enrich-runner", 2]] as const) {
    const src = await Deno.readTextFile(new URL(`../${file}/index.ts`, import.meta.url));
    // each podcasts update statement that sets a language field must end in the conditional filter
    const stmts = src.split(/(?=from\("podcasts"\)\s*\.update\()/).slice(1).map((s) => s.slice(0, s.indexOf(";") + 1));
    const langWrites = stmts.filter((s) => /\b(language|language_decision|is_hungarian|language_evidence)\s*:|update\(patch\)/.test(s));
    assert(langWrites.length >= minWrites, `${file}: expected ${minWrites} language write(s), found ${langWrites.length}`);
    for (const s of langWrites) assert(s.includes(".or(NOT_MANUALLY_PRESERVED_OR)"), `${file}: unguarded language write: ${s.slice(0, 120)}`);
    assert(guardedUpdate.test(src) || src.includes(".or(NOT_MANUALLY_PRESERVED_OR)"));
  }
});
