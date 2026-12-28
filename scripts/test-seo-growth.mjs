// Run with Node >=22.18: node --test scripts/test-seo-growth.mjs
// Pure behavior checks: no network, database writes or production deployment.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CATEGORY_TO_HU } from "../supabase/functions/_shared/category-labels.ts";
import worker from "../infra/cloudflare-worker/worker.js";
import { categoryHeading, categoryIntro, categoryMetaDescription } from "../supabase/functions/_shared/category-copy.ts";
import { discoveryCategories, DISCOVERY_LINKS } from "../supabase/functions/_shared/discovery-navigation.ts";

async function exerciseWorker({ fixture = "<h1>prerender fixture</h1>", status = 200, marked = false, networkError = false, path = "/podcast/test/test-episode", ua = "Googlebot", originHtml = null } = {}) {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const calls = { upstream: 0, origin: 0, cached: [] };
  const pending = [];
  globalThis.caches = { default: {
    match: async () => undefined,
    put: async (key, value) => { calls.cached.push({ key: key.url, status: value.status }); },
  } };
  globalThis.fetch = async (request) => {
    if (typeof request === "string" && request.includes("/functions/v1/prerender")) {
      calls.upstream++;
      if (networkError) throw new Error("synthetic upstream outage");
      return new Response(fixture, { status, headers: {
        "Content-Type": "text/html", "X-Prerendered": "1",
        ...(marked ? { "X-Prerender-Missing": "1" } : {}),
      } });
    }
    calls.origin++;
    if (originHtml) {
      return new Response(originHtml, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    return new Response("origin fixture", { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request(`https://podiverzum.hu${path}`, { headers: { "User-Agent": ua } }), {}, { waitUntil: (promise) => pending.push(promise) });
    await Promise.all(pending);
    return { response, body: await response.text(), calls };
  } finally { globalThis.fetch = originalFetch; globalThis.caches = originalCaches; }
}

test("Worker mirrors are identical", async () => {
  assert.equal(await readFile(new URL("../infra/cloudflare-worker/worker.js", import.meta.url), "utf8"), await readFile(new URL("../.lovable/cloudflare-worker.js", import.meta.url), "utf8"));
});
for (const status of [404, 410]) test(`Confirmed ${status} reaches crawler without origin fallback`, async () => {
  const { response, body, calls } = await exerciseWorker({ status, marked: true });
  assert.equal(response.status, status);
  assert.match(body, /prerender fixture/);
  assert.equal(calls.origin, 0);
  assert.match(response.headers.get("X-Robots-Tag"), /noindex/);
  assert.match(response.headers.get("Cache-Control"), /max-age=60(?:$|,)/);
  assert.equal(calls.cached[0].status, status);
});
for (const status of [404, 401, 429, 500, 503]) test(`Unconfirmed upstream ${status} keeps origin and is not cached`, async () => {
  const { response, body, calls } = await exerciseWorker({ status });
  assert.equal(response.status, 200);
  assert.equal(body, "origin fixture");
  assert.equal(calls.cached.length, 0);
  assert.equal(calls.origin, 1);
});
test("Network outage is not mistaken for content removal", async () => {
  const { body, calls } = await exerciseWorker({ networkError: true });
  assert.equal(body, "origin fixture"); assert.equal(calls.cached.length, 0);
});
test("Unimplemented hub keeps origin rendering", async () => {
  const { body, calls } = await exerciseWorker({ path: "/napi", status: 404 });
  assert.equal(body, "origin fixture"); assert.equal(calls.cached.length, 0);
});
test("Healthy content uses new cache namespace and retains upstream metadata", async () => {
  const { response, calls } = await exerciseWorker();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-Prerendered"), "1");
  assert.equal(response.headers.get("X-Robots-Tag"), null);
  assert.match(calls.cached[0].key, /__podi_prerender=20261020-episode-nonews/);
});
test("Non-episode routes keep their existing cache namespace", async () => {
  const { calls } = await exerciseWorker({ path: "/podcast/test" });
  assert.match(calls.cached[0].key, /__podi_prerender=20260916-seo/);
});
for (const path of ["/heti", "/heti/2026-42-a-het-a-podiverzumon-okt-12-19", "/rolunk", "/kapcsolat", "/szerkesztoseg"]) {
  test(`Crawler request for ${path} is prerendered, not origin shell`, async () => {
    const { body, calls } = await exerciseWorker({ path });
    assert.match(body, /prerender fixture/);
    assert.equal(calls.origin, 0);
  });
}
test("Human requests keep the interactive application", async () => {
  const { body, calls } = await exerciseWorker({ ua: "Mozilla/5.0" });
  assert.equal(body, "origin fixture"); assert.equal(calls.upstream, 0);
});
test("Category headings, fallback text and metadata are useful and bounded", () => {
  assert.equal(categoryHeading({ name: "Tech", slug: "tech" }), "Tech podcastok");
  assert.equal(categoryHeading({ name: "Tech podcastok", slug: "tech" }), "Tech podcastok");
  assert.match(categoryIntro({ name: "Tech", slug: "tech" }), /mesterséges intelligencia/);
  assert.equal(categoryIntro({ name: "Tech", slug: "tech", description: "<b>Szerkesztett</b> leírás" }), "Szerkesztett leírás");
  assert.equal(categoryMetaDescription({ name: "Tech", slug: "tech", seoDescription: "a".repeat(200) }).length, 160);
});
test("Discovery links only use real active categories, with no duplicates", () => {
  const rows = [ { name: "Tech", slug: "tech", active: true }, { name: "Régi", slug: "uzlet", active: false }, { name: "Tech", slug: "tech", active: true }, { name: "Hibás", slug: "../admin", active: true }, { name: "Sport", slug: "sport", active: true } ];
  assert.deepEqual(discoveryCategories(rows).map((r) => r.slug), ["tech", "sport"]);
  assert.deepEqual(discoveryCategories(rows, "tech").map((r) => r.slug), ["sport"]);
  assert.ok(DISCOVERY_LINKS.some((l) => l.href === "/kategoriak"));
  assert.ok(DISCOVERY_LINKS.some((l) => l.href === "/szemelyek"));
  assert.ok(!DISCOVERY_LINKS.some((l) => l.href === "/podcastok"));
});

const SHELL = '<!doctype html><html lang="hu"><head><title>Podiverzum</title></head><body></body></html>';
test("Origin fallback gets a self-referencing canonical", async () => {
  const { response, body } = await exerciseWorker({ path: "/temak/nappali-menetfeny", status: 404, originHtml: SHELL });
  assert.equal(response.status, 200);
  assert.match(body, /<link rel="canonical" href="https:\/\/podiverzum\.hu\/temak\/nappali-menetfeny" \/>/);
  assert.match(body, /<meta property="og:url" content="https:\/\/podiverzum\.hu\/temak\/nappali-menetfeny" \/>/);
  assert.equal(response.headers.get("X-Canonical-Injected"), "1");
});
test("Human shell also receives its own canonical", async () => {
  const { body } = await exerciseWorker({ path: "/napi", ua: "Mozilla/5.0", originHtml: SHELL });
  assert.match(body, /canonical" href="https:\/\/podiverzum\.hu\/napi"/);
});
test("Existing canonical is never duplicated", async () => {
  const withCanonical = SHELL.replace("</head>", '<link rel="canonical" href="https://podiverzum.hu/x" /></head>');
  const { response, body } = await exerciseWorker({ path: "/napi", status: 404, originHtml: withCanonical });
  assert.equal(body.match(/rel="canonical"/g).length, 1);
  assert.equal(response.headers.get("X-Canonical-Injected"), null);
});
test("Trailing slash canonicalizes to the clean path", async () => {
  const { body } = await exerciseWorker({ path: "/rolunk/", status: 404, originHtml: SHELL });
  assert.match(body, /canonical" href="https:\/\/podiverzum\.hu\/rolunk"/);
});

const CRAWLER_UA_CASES = [
  ["Claude-User", true],
  ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)", true],
  ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)", true],
  ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot", true],
  ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", true],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36", false],
];
for (const [ua, expectBot] of CRAWLER_UA_CASES) test(`Crawler detection: ${expectBot ? "prerender" : "app"} for ${ua.slice(0, 60)}`, async () => {
  const { body, calls } = await exerciseWorker({ path: "/", ua });
  assert.equal(calls.upstream, expectBot ? 1 : 0);
  if (expectBot) assert.match(body, /prerender fixture/);
  else assert.equal(body, "origin fixture");
});

test("A–Z stays a directory and distinct from ABC on bot and human requests", async () => {
  for (const ua of ["Googlebot", "Mozilla/5.0"]) {
    for (const path of ["/cegek/abc", "/cegek/abc/", "/ceg/abc"]) {
      const { response, calls } = await exerciseWorker({ path, ua });
      assert.equal(response.status, 200);
      assert.equal(calls.upstream, ua === "Googlebot" ? 1 : 0);
    }
    for (const [path, expected] of [["/szervezetek/abc", "/cegek/abc"], ["/cegek/abc-tv", "/ceg/abc-tv"]]) {
      const { response } = await exerciseWorker({ path: path + "?q=x", ua });
      assert.equal(response.status, 301);
      assert.equal(response.headers.get("Location"), "https://podiverzum.hu" + expected + "?q=x");
    }
  }
});

test("Crawler labels match the entire shared taxonomy and preserve other content", async () => {
  for (const [key, { label }] of Object.entries(CATEGORY_TO_HU)) {
    const raw = key.replaceAll("&", "&amp;");
    for (const [path, prefix] of [["/podcast/demo", "<header><h1>Comedy</h1><p><em>"], ["/toplista", "<li><a><strong>Comedy</strong></a> <em>· "]]) {
      const sample = name => prefix + name + "</em><p><em>Comedy</em></p>";
      for (const name of [raw, label, "New Category"]) {
        const { body, calls } = await exerciseWorker({ path, fixture: sample(name) });
        assert.equal(body, sample(name === raw ? label : name));
        assert.match(calls.cached[0].key, /-hu-labels-v1$/);
      }
    }
  }
});
