import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  atomToIngestItems, channelTopicUrl, handleWebsubRequest, hmacHex, parseHubSignature, parseYoutubeAtom, timingSafeEqual, topicChannelId,
  verifyHubSignature, type IngestItem, type WebsubDeps,
} from "./trendradar-websub.ts";
import { boundedPool, buildVerifyRows, buildVideosListUrl, feedHasGap, parseIsoDuration, playlistToIngestItems, readPlaylistPage, buildPlaylistItemsUrl, uploadsPlaylistId, youtubeGet } from "./trendradar-discovery.ts";
import { boundedVideosByDeadline, orderVideosByDeadline } from "./trendradar-milestones.ts";

import { fetchVideoViewCounts } from "./youtube-batch-stats.ts";
import { buildMilestoneResults } from "./trendradar-milestones.ts";
const CH = "UCEFpEvuosfPGlV1VyUF6QOA", OTHER = "UCQAeX1_gw45xb3Cg-OwEFcw";
const TOKEN = "a".repeat(64), SECRET = "b".repeat(64);
const CB = `https://x.test/functions/v1/trendradar-websub-callback?c=${CH}&t=${TOKEN}`;
const entry = (v: string, ch = CH, pub = "2026-12-12T08:56:59+00:00", extra = "") =>
  `<entry><id>yt:video:${v}</id><yt:videoId>${v}</yt:videoId><yt:channelId>${ch}</yt:channelId><title>C&amp;m ${v}</title>
   <link rel="alternate" href="https://www.youtube.com/watch?v=${v}"/><published>${pub}</published><updated>2026-12-12T09:00:00+00:00</updated>${extra}</entry>`;
const feed = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
  <link rel="hub" href="https://pubsubhubbub.appspot.com"/><link rel="self" href="${channelTopicUrl(CH)}"/><title>YouTube video feed</title>${body}</feed>`;

function deps(over: Partial<WebsubDeps> = {}) {
  const calls = { verify: [] as any[], notify: [] as { c: string; items: IngestItem[] }[], bad: 0 };
  const d: WebsubDeps = {
    lookup: async (c) => (c === CH ? { callback_token: TOKEN, hub_secret: SECRET, active: true } : null),
    verify: async (c, mode, lease) => { calls.verify.push({ c, mode, lease }); return true; },
    notify: async (c, items) => { calls.notify.push({ c, items }); },
    badSignature: async () => { calls.bad++; },
    ...over,
  };
  return { d, calls };
}
const challengeUrl = (p: Record<string, string>, base = CB) => `${base}&${new URLSearchParams(p).toString()}`;
const signedPost = async (xml: string, secret = SECRET, algo = "sha1", url = CB) =>
  new Request(url, { method: "POST", headers: { "x-hub-signature": `${algo}=${await hmacHex(algo, secret, new TextEncoder().encode(xml))}`, "content-type": "application/atom+xml" }, body: xml });

Deno.test("topic: only an exact YouTube channel feed names a channel", () => {
  assertEquals(topicChannelId(channelTopicUrl(CH)), CH);
  assertEquals(topicChannelId(`http://www.youtube.com/feeds/videos.xml?channel_id=${CH}`), CH);
  for (const bad of [`https://evil.test/xml/feeds/videos.xml?channel_id=${CH}`, `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${CH}&x=1`,
    `https://www.youtube.com/xml/feeds/videos.xml?playlist_id=${CH}`, `https://www.youtube.com.evil.test/feeds/videos.xml?channel_id=${CH}`,
    `https://www.youtube.com/feeds/videos.xml?channel_id=UCshort`, "", null]) assertEquals(topicChannelId(bad as any), null);
});

Deno.test("challenge: echoed as text/plain + nosniff only for the known subscription and its own topic", async () => {
  const { d, calls } = deps();
  const r = await handleWebsubRequest(new Request(challengeUrl({ "hub.mode": "subscribe", "hub.topic": channelTopicUrl(CH), "hub.challenge": "abc123XYZ", "hub.lease_seconds": "432000" })), d);
  assertEquals(r.status, 200);
  assertEquals(await r.text(), "abc123XYZ");
  assert(r.headers.get("content-type")!.startsWith("text/plain"));
  assertEquals(r.headers.get("x-content-type-options"), "nosniff");
  assertEquals(calls.verify, [{ c: CH, mode: "subscribe", lease: 432000 }]);
});

Deno.test("challenge: wrong topic, wrong token, unknown channel, no pending request, bad challenge → 404 and no echo", async () => {
  const ok = { "hub.mode": "subscribe", "hub.topic": channelTopicUrl(CH), "hub.challenge": "abc" };
  const { d, calls } = deps();
  const cases: Request[] = [
    new Request(challengeUrl({ ...ok, "hub.topic": channelTopicUrl(OTHER) })),                                   // another channel's topic
    new Request(challengeUrl({ ...ok, "hub.topic": "https://evil.test/feed" })),
    new Request(challengeUrl(ok, CB.replace(TOKEN, "c".repeat(64)))),                                            // wrong capability
    new Request(challengeUrl({ ...ok, "hub.topic": channelTopicUrl(OTHER) }, CB.replace(CH, OTHER))),            // channel we do not watch
    new Request(challengeUrl({ ...ok, "hub.challenge": "<script>alert(1)</script> x" })),
    new Request(challengeUrl({ ...ok, "hub.mode": "publish" })),
    new Request(`https://x.test/cb?${new URLSearchParams(ok)}`),                                                 // no capability at all
  ];
  for (const req of cases) {
    const r = await handleWebsubRequest(req, d);
    assertEquals(r.status, 404);
    assertEquals(await r.text(), "not found");
  }
  assertEquals(calls.verify.length, 0);
  // the database refuses (nothing pending / inactive): still no echo
  const refused = deps({ verify: async () => false });
  const r = await handleWebsubRequest(new Request(challengeUrl(ok)), refused.d);
  assertEquals(r.status, 404);
  // unsubscribe goes through the same database decision
  const un = deps({ verify: async (_c, mode) => mode !== "unsubscribe" });
  assertEquals((await handleWebsubRequest(new Request(challengeUrl({ ...ok, "hub.mode": "unsubscribe" })), un.d)).status, 404);
});

Deno.test("signature: supported algorithms, exact bytes, constant-time compare", async () => {
  const body = new TextEncoder().encode("hello");
  for (const a of ["sha1", "sha256", "sha384", "sha512"]) assert(await verifyHubSignature(`${a}=${await hmacHex(a, SECRET, body)}`, SECRET, body));
  assert(!(await verifyHubSignature(`sha1=${await hmacHex("sha1", "other", body)}`, SECRET, body)));
  assert(!(await verifyHubSignature(`sha1=${await hmacHex("sha1", SECRET, body)}`, SECRET, new TextEncoder().encode("hello!"))));
  assert(!(await verifyHubSignature(`md5=${"0".repeat(32)}`, SECRET, body)));
  assert(!(await verifyHubSignature(`sha256=${await hmacHex("sha1", SECRET, body)}`, SECRET, body))); // length must match the algorithm
  assert(!(await verifyHubSignature(null, SECRET, body)));
  assertEquals(parseHubSignature("sha1=xyz"), null);
  assert(timingSafeEqual("abc", "abc") && !timingSafeEqual("abc", "abd") && !timingSafeEqual("abc", "abcd"));
});

Deno.test("notification: a valid signed upload is queued once per video and acknowledged with 204", async () => {
  const { d, calls } = deps();
  const xml = feed(entry("eDZD4VTgvnU") + entry("eDZD4VTgvnU") + entry("abcdefghijk"));
  const r = await handleWebsubRequest(await signedPost(xml), d);
  assertEquals(r.status, 204);
  assertEquals(calls.notify.length, 1);
  assertEquals(calls.notify[0].items.map((i) => i.v), ["eDZD4VTgvnU", "abcdefghijk"]);
  assertEquals(calls.notify[0].items[0].t, "C&m eDZD4VTgvnU");
  assertEquals(calls.notify[0].items[0].p, "2026-12-12T08:56:59.000Z");
  assertEquals((await handleWebsubRequest(await signedPost(xml, SECRET, "sha256"), d)).status, 204);
});

Deno.test("notification: wrong or missing signature is acknowledged but nothing is queued", async () => {
  const { d, calls } = deps();
  const xml = feed(entry("eDZD4VTgvnU"));
  assertEquals((await handleWebsubRequest(await signedPost(xml, "wrong-secret"), d)).status, 202);
  assertEquals((await handleWebsubRequest(new Request(CB, { method: "POST", body: xml }), d)).status, 202);
  const tampered = await signedPost(xml);
  const r = await handleWebsubRequest(new Request(CB, { method: "POST", headers: tampered.headers, body: xml.replace("eDZD4VTgvnU", "zzzzzzzzzzz") }), d);
  assertEquals(r.status, 202);
  assertEquals(calls.notify.length, 0);
  assertEquals(calls.bad, 3);
});

Deno.test("notification: unknown channel / wrong capability rejected before reading the body; other channel's entries dropped", async () => {
  const { d, calls } = deps();
  const xml = feed(entry("eDZD4VTgvnU"));
  assertEquals((await handleWebsubRequest(await signedPost(xml, SECRET, "sha1", CB.replace(CH, OTHER)), d)).status, 404);
  assertEquals((await handleWebsubRequest(await signedPost(xml, SECRET, "sha1", CB.replace(TOKEN, "d".repeat(64))), d)).status, 404);
  // correctly signed, but the entry belongs to a different channel than the subscription
  assertEquals((await handleWebsubRequest(await signedPost(feed(entry("eDZD4VTgvnU", OTHER))), d)).status, 202);
  assertEquals((await handleWebsubRequest(await signedPost(feed(entry("bad id!!"))), d)).status, 202);
  assertEquals(calls.notify.length, 0);
  const inactive = deps({ lookup: async () => ({ callback_token: TOKEN, hub_secret: SECRET, active: false }) });
  assertEquals((await handleWebsubRequest(await signedPost(xml), inactive.d)).status, 410);
  assertEquals((await handleWebsubRequest(new Request(CB, { method: "PUT" }), d)).status, 405);
});

Deno.test("xml: DOCTYPE/entities refused, deleted entries are hints, payload URLs are never followed", async () => {
  assertEquals(parseYoutubeAtom(`<?xml version="1.0"?><!DOCTYPE feed [<!ENTITY x SYSTEM "file:///etc/passwd">]>${feed(entry("eDZD4VTgvnU"))}`), { ok: false, error: "doctype_refused" });
  assertEquals(parseYoutubeAtom("<html></html>"), { ok: false, error: "not_atom_feed" });
  assertEquals(parseYoutubeAtom("x".repeat(1_000_001)), { ok: false, error: "too_large" });
  const del = parseYoutubeAtom(feed(`<at:deleted-entry ref="yt:video:eDZD4VTgvnU" when="2026-12-12T10:00:00+00:00"><link href="https://www.youtube.com/watch?v=eDZD4VTgvnU"/></at:deleted-entry>`));
  assert(del.ok && del.deleted.length === 1);
  assertEquals(atomToIngestItems(del, CH), [{ v: "eDZD4VTgvnU", d: true }]);
  // id and yt:videoId must agree
  const forged = parseYoutubeAtom(feed(`<entry><id>yt:video:AAAAAAAAAAA</id><yt:videoId>eDZD4VTgvnU</yt:videoId><yt:channelId>${CH}</yt:channelId></entry>`));
  assert(forged.ok && forged.entries.length === 0);
  const short = parseYoutubeAtom(feed(entry("eDZD4VTgvnU").replace("watch?v=", "shorts/")));
  assert(short.ok && short.entries[0].shortHint);
  let fetched = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (() => { fetched++; return Promise.reject(new Error("no network in handler")); }) as typeof fetch;
  try {
    const { d } = deps();
    await handleWebsubRequest(await signedPost(feed(entry("eDZD4VTgvnU", CH, "2026-12-12T08:56:59+00:00", `<link rel="enclosure" href="http://169.254.169.254/latest"/>`))), d);
  } finally { globalThis.fetch = orig; }
  assertEquals(fetched, 0);
});

Deno.test("feed fallback: feed-level channel id without the UC prefix is accepted, a foreign feed is not", () => {
  const real = parseYoutubeAtom(feed(`<yt:channelId>${CH.slice(2)}</yt:channelId>` + entry("eDZD4VTgvnU")));
  assert(real.ok && real.feedChannelId === CH);
  assertEquals(atomToIngestItems(real, CH).length, 1);
  assertEquals(atomToIngestItems(real, OTHER).length, 0);
});

Deno.test("feed gap: only a full page newer than the last successful read asks for uploads reconciliation", () => {
  const mk = (n: number, from: string) => Array.from({ length: n }, (_, i) => ({ videoId: `v${String(i).padStart(10, "0")}`, channelId: CH,
    published: new Date(Date.parse(from) + i * 60000).toISOString(), updated: null, title: null, shortHint: false }));
  assert(feedHasGap(mk(15, "2026-12-12T10:00:00Z"), 15, true, "2026-12-12T09:30:00Z"));
  assert(!feedHasGap(mk(15, "2026-12-12T09:00:00Z"), 15, true, "2026-12-12T09:30:00Z")); // an older entry is still on the page
  assert(!feedHasGap(mk(15, "2026-12-12T10:00:00Z"), 15, false, null));                   // first read is the baseline
  assert(!feedHasGap(mk(3, "2026-12-12T10:00:00Z"), 3, true, "2026-12-12T09:30:00Z"));
});

Deno.test("metadata: videos.list rows — upload, upcoming premiere, live archive, private, omitted, foreign id", () => {
  const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc", "ddddddddddd", "eeeeeeeeeee"];
  const rows = buildVerifyRows(ids, { items: [
    { id: "aaaaaaaaaaa", snippet: { channelId: CH, publishedAt: "2026-12-12T08:00:00Z", title: "Adás", liveBroadcastContent: "none" }, contentDetails: { duration: "PT1H2M3S" }, status: { privacyStatus: "public" } },
    { id: "bbbbbbbbbbb", snippet: { channelId: CH, publishedAt: "2026-12-10T08:00:00Z", liveBroadcastContent: "upcoming" }, status: { privacyStatus: "public" }, liveStreamingDetails: { scheduledStartTime: "2026-12-14T18:00:00Z" } },
    { id: "ccccccccccc", snippet: { channelId: CH, publishedAt: "2026-12-09T08:00:00Z", liveBroadcastContent: "none" }, contentDetails: { duration: "PT45M" }, status: { privacyStatus: "public" },
      liveStreamingDetails: { scheduledStartTime: "2026-12-11T18:00:00Z", actualStartTime: "2026-12-11T18:01:30Z", actualEndTime: "2026-12-11T18:47:00Z" } },
    { id: "ddddddddddd", snippet: { channelId: OTHER, publishedAt: "2026-12-12T08:00:00Z" }, status: { privacyStatus: "private" } },
    { id: "zzzzzzzzzzz", snippet: { channelId: CH } }, // not requested: ignored
  ] });
  assertEquals(rows.length, 5);
  assertEquals(rows[0], { v: "aaaaaaaaaaa", found: true, ch: CH, privacy: "public", lbc: "none", pub: "2026-12-12T08:00:00.000Z", sched: null, start: null, end: null, dur: 3723, title: "Adás" });
  assertEquals([rows[1].lbc, rows[1].sched, rows[1].start], ["upcoming", "2026-12-14T18:00:00.000Z", null]);
  assertEquals([rows[2].pub, rows[2].start], ["2026-12-09T08:00:00.000Z", "2026-12-11T18:01:30.000Z"]); // announcement vs real start kept apart
  assertEquals([rows[3].ch, rows[3].privacy], [OTHER, "private"]);
  assertEquals(rows[4], { v: "eeeeeeeeeee", found: false });
  const u = new URL(buildVideosListUrl(ids, "KEY"));
  assertEquals(u.pathname, "/youtube/v3/videos");
  assertEquals(u.searchParams.get("part"), "snippet,contentDetails,status,liveStreamingDetails");
  assert(!u.searchParams.get("part")!.includes("statistics"));
  assertEquals([parseIsoDuration("PT58S"), parseIsoDuration("P1DT1S"), parseIsoDuration("P0D"), parseIsoDuration("nonsense"), parseIsoDuration("PT")], [58, 86401, 0, null, null]);
  assertEquals(uploadsPlaylistId(CH), "UUEFpEvuosfPGlV1VyUF6QOA");
  assertEquals(playlistToIngestItems({ items: [{ contentDetails: { videoId: "aaaaaaaaaaa", videoPublishedAt: "2026-12-12T08:00:00Z" } }, { contentDetails: { videoId: "bad" } }] }),
    [{ v: "aaaaaaaaaaa", p: "2026-12-12T08:00:00.000Z" }]);
});

Deno.test("api errors: sanitized, quota/auth refusals stop, the key never leaks", async () => {
  const quota = await youtubeGet("https://y.test/?key=SECRETKEY", (() => Promise.resolve(new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 }))) as any);
  assertEquals(quota, { ok: false, status: 403, stop: true, quota: true, error: "youtube_http_403_quotaExceeded" });
  const forbidden = await youtubeGet("https://y.test/?key=SECRETKEY", (() => Promise.resolve(new Response(JSON.stringify({ error: { errors: [{ reason: "forbidden" }] } }), { status: 403 }))) as any);
  assert(!forbidden.ok && forbidden.stop && !forbidden.quota);
  const net = await youtubeGet("https://y.test/?key=SECRETKEY", (() => Promise.reject(new Error("https://y.test/?key=SECRETKEY failed"))) as any);
  assertEquals(net, { ok: false, status: 0, stop: false, quota: false, error: "youtube_network_error" });
  assert(!JSON.stringify([quota, forbidden, net]).includes("SECRETKEY"));
});

Deno.test("bounded pool: fixed concurrency, stops handing out work at the deadline", async () => {
  let running = 0, peak = 0, n = 0;
  const { done, skipped } = await boundedPool(Array.from({ length: 40 }, (_, i) => i), 5, async (i) => {
    running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 2)); running--; n++; return i;
  }, () => n >= 20);
  assert(peak <= 5);
  assertEquals(done.length + skipped.length, 40);
  assert(skipped.length > 0 && done.length >= 20);
});

Deno.test("collector order: each video once, nearest deadline first across both ledgers", () => {
  const m = (v: string, due: string, id = 1) => ({ id, youtube_video_id: v, milestone_hours: 24, due_at: due, attempts: 0 });
  assertEquals(orderVideosByDeadline([m("b", "2026-12-12T10:10:00Z"), m("a", "2026-12-12T10:30:00Z")], [m("a", "2026-12-12T10:00:00Z"), m("c", "2026-12-12T10:20:00Z")]), ["a", "b", "c"]);
  assertEquals(orderVideosByDeadline([], []), []);
});

Deno.test("callback body: streamed oversized notification is refused before signature work", async () => {
  const { d, calls } = deps();
  const r = await handleWebsubRequest(new Request(CB, { method: "POST", headers: { "x-hub-signature": `sha1=${"a".repeat(40)}` }, body: "x".repeat(1_000_001) }), d);
  assertEquals(r.status, 413);
  assertEquals(calls.notify.length, 0);
  assertEquals(calls.bad, 0);
});

Deno.test("collector combined cap: 500 old + 500 video-first never becomes a 1000-video run", () => {
  const mk = (prefix: string, n: number, offset: number) => Array.from({length:n},(_,i)=>({id:i,youtube_video_id:prefix+i,milestone_hours:24,
    due_at:new Date(Date.parse("2026-12-12T10:00:00Z")+(i+offset)*1000).toISOString(),attempts:0}));
  const a=mk("old",500,0),b=mk("new",500,-1);
  const out=boundedVideosByDeadline(500,a,b);
  assertEquals(out.length,500);
  assertEquals(out[0],"new0");
  assertEquals(new Set(out).size,500);
  assertEquals(boundedVideosByDeadline(0,a,b),[]);
});

// ── independent-review corrections (2026-12-12) ──
Deno.test("hub lease: a subscribe confirmation without a real positive lease is refused; the supplied lease is passed on unchanged", async () => {
  const base = { "hub.mode": "subscribe", "hub.topic": channelTopicUrl(CH), "hub.challenge": "abc" };
  for (const bad of [undefined, "0", "-5", "abc", "", "1e3"]) {
    const { d, calls } = deps();
    const r = await handleWebsubRequest(new Request(challengeUrl(bad === undefined ? base : { ...base, "hub.lease_seconds": bad })), d);
    assertEquals(r.status, 404, `lease ${bad}`);
    assertEquals(calls.verify.length, 0, `lease ${bad} must not reach the database`);
  }
  for (const good of [1800, 432000]) {
    const { d, calls } = deps();
    const r = await handleWebsubRequest(new Request(challengeUrl({ ...base, "hub.lease_seconds": String(good) })), d);
    assertEquals(r.status, 200);
    assertEquals(calls.verify, [{ c: CH, mode: "subscribe", lease: good }]);
  }
  // a repeated GET the database no longer recognises is not echoed
  const { d } = deps({ verify: async () => false });
  assertEquals((await handleWebsubRequest(new Request(challengeUrl({ ...base, "hub.lease_seconds": "432000" })), d)).status, 404);
});

Deno.test("callback bounds: a malformed signature is discarded before any body byte is read", async () => {
  for (const sig of [null, "md5=abc", "sha1=xyz", "sha1=" + "a".repeat(39), "sha256=" + "a".repeat(40), "a".repeat(300)]) {
    const { d, calls } = deps();
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({ pull(ctrl) { pulled++; ctrl.enqueue(new Uint8Array(65536)); } }); // endless, chunked, no Content-Length
    const headers: Record<string, string> = sig === null ? {} : { "x-hub-signature": sig };
    const r = await handleWebsubRequest(new Request(CB, { method: "POST", headers, body, duplex: "half" } as RequestInit), d);
    assertEquals(r.status, 202);
    assert(pulled <= 2, `body must not be consumed (pulled ${pulled})`);
    assertEquals(calls.bad, 1);
    assertEquals(calls.notify.length, 0);
  }
});

Deno.test("callback bounds: an endless chunked body with a well-formed signature stops at the byte cap", async () => {
  const { d, calls } = deps();
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({ pull(ctrl) { sent += 65536; ctrl.enqueue(new Uint8Array(65536)); } });
  const r = await handleWebsubRequest(new Request(CB, { method: "POST", headers: { "x-hub-signature": `sha1=${"a".repeat(40)}` }, body, duplex: "half" } as RequestInit), d);
  assertEquals(r.status, 413);
  assert(sent <= 1_000_000 + 4 * 65536, `read stopped near the cap (sent ${sent})`);
  assertEquals(calls.notify.length, 0);
});

Deno.test("uploads paging: page token is carried, a response without an items array is a failed read", () => {
  const u = new URL(buildPlaylistItemsUrl(CH, "k", "CDIQAA"));
  assertEquals(u.searchParams.get("pageToken"), "CDIQAA");
  assertEquals(u.searchParams.get("playlistId"), uploadsPlaylistId(CH));
  assertEquals(new URL(buildPlaylistItemsUrl(CH, "k", "bad token!")).searchParams.get("pageToken"), null);
  assertEquals(readPlaylistPage({ error: "x" }), { ok: false });
  assertEquals(readPlaylistPage(null), { ok: false });
  assertEquals(readPlaylistPage({ items: [] }), { ok: true, items: [], next: null });
  const page = readPlaylistPage({ nextPageToken: "CDIQAA", items: [{ contentDetails: { videoId: "eDZD4VTgvnU", videoPublishedAt: "2026-12-12T08:00:00Z" } }] });
  assert(page.ok && page.next === "CDIQAA" && page.items.length === 1);
});

Deno.test("collector: a hanging statistics call ends at the timeout and the claimed clock travels with every result row", async () => {
  const hang = ((_u: string, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted")))) ) as unknown as typeof fetch;
  const t0 = Date.now();
  const r = await fetchVideoViewCounts(["eDZD4VTgvnU"], "k", hang, 1000);
  assert(!r.ok && r.error === "youtube_network_error" && r.stop === false);
  assert(Date.now() - t0 < 5000);
  const rows = buildMilestoneResults([{ id: 1, youtube_video_id: "aaaaaaaaaaa", milestone_hours: 24, due_at: "2026-12-12T10:00:00Z", attempts: 0, pub: "2026-12-11T10:00:00Z" },
    { id: 2, youtube_video_id: "bbbbbbbbbbb", milestone_hours: 24, due_at: "2026-12-12T10:00:00Z", attempts: 0 }],
    { views: new Map([["aaaaaaaaaaa", 0]]), missing: ["bbbbbbbbbbb"], invalid: [] }, new Date("2026-12-12T10:01:00Z"));
  assertEquals(rows[0], { id: 1, v: "aaaaaaaaaaa", r: "ok", n: 0, o: "2026-12-12T10:01:00.000Z", pub: "2026-12-11T10:00:00Z" });
  assertEquals(rows[1], { id: 2, v: "bbbbbbbbbbb", r: "missing", o: "2026-12-12T10:01:00.000Z" });
});
