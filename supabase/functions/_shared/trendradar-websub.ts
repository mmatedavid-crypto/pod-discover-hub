// TrendRadar early discovery — WebSub (PubSubHubbub) rules for YouTube channel feeds. Pure, no I/O
// except through the injected deps. The database decides subscription state; see
// drizzle/migrations/0206_trendradar_video_first_discovery.sql.
export const WEBSUB_HUB_URL = "https://pubsubhubbub.appspot.com/subscribe";
export const WEBSUB_MAX_BODY_BYTES = 1_000_000;
const CHANNEL_RE = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_RE = /^[A-Za-z0-9_-]{11}$/;
const TOKEN_RE = /^[a-f0-9]{48,128}$/;

export const isChannelId = (s: unknown): s is string => typeof s === "string" && CHANNEL_RE.test(s);
export const isVideoId = (s: unknown): s is string => typeof s === "string" && VIDEO_RE.test(s);
export const channelTopicUrl = (channelId: string) => `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${channelId}`;
export const channelFeedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

/** The channel a hub topic names, or null when it is not exactly a YouTube channel upload feed. */
export function topicChannelId(topic: string | null | undefined): string | null {
  if (!topic || topic.length > 300) return null;
  let u: URL;
  try { u = new URL(topic); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.port || u.hash) return null;
  if (u.hostname !== "www.youtube.com" && u.hostname !== "youtube.com") return null;
  if (u.pathname !== "/xml/feeds/videos.xml" && u.pathname !== "/feeds/videos.xml") return null;
  const keys = [...u.searchParams.keys()];
  if (keys.length !== 1 || keys[0] !== "channel_id") return null;
  const c = u.searchParams.get("channel_id");
  return isChannelId(c) ? c : null;
}

/** Length-independent comparison of two secrets. */
export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let d = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) d |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return d === 0;
}

const ALGOS: Record<string, { name: string; hexLen: number }> = {
  sha1: { name: "SHA-1", hexLen: 40 }, sha256: { name: "SHA-256", hexLen: 64 }, sha384: { name: "SHA-384", hexLen: 96 }, sha512: { name: "SHA-512", hexLen: 128 },
};

export function parseHubSignature(header: string | null | undefined): { algo: string; hex: string } | null {
  if (!header || header.length > 200) return null;
  const m = /^(sha1|sha256|sha384|sha512)=([0-9a-fA-F]+)$/.exec(header.trim());
  if (!m || m[2].length !== ALGOS[m[1]].hexLen) return null;
  return { algo: m[1], hex: m[2].toLowerCase() };
}

export async function hmacHex(algo: string, secret: string, body: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: ALGOS[algo].name }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, body as BufferSource));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** True only for a supported algorithm and a matching HMAC of the exact body bytes. */
export async function verifyHubSignature(header: string | null | undefined, secret: string, body: Uint8Array): Promise<boolean> {
  const p = parseHubSignature(header);
  if (!p || !secret) return false;
  return timingSafeEqual(await hmacHex(p.algo, secret, body), p.hex);
}

export type AtomEntry = { videoId: string; channelId: string; published: string | null; updated: string | null; title: string | null; shortHint: boolean };
export type ParsedAtom =
  | { ok: true; feedChannelId: string | null; entries: AtomEntry[]; deleted: string[]; entryCount: number }
  | { ok: false; error: string };

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#(\d{1,7});/g, (_, n) => safeCp(Number(n))).replace(/&#x([0-9a-fA-F]{1,6});/g, (_, n) => safeCp(parseInt(n, 16)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function safeCp(n: number) { try { return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ""; } catch { return ""; } }
const tag = (block: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block);
  return m ? decode(m[1]).trim() : null;
};
const isoOrNull = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s) && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null);

/**
 * Reads a YouTube channel Atom document (notification or feed). Only explicit yt:videoId + yt:channelId
 * pairs count; nothing is fetched; a document declaring a DOCTYPE or entity is refused outright.
 */
export function parseYoutubeAtom(xml: string, maxEntries = 60): ParsedAtom {
  if (typeof xml !== "string" || !xml.trim()) return { ok: false, error: "empty" };
  if (xml.length > WEBSUB_MAX_BODY_BYTES) return { ok: false, error: "too_large" };
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { ok: false, error: "doctype_refused" };
  if (!/<feed[\s>]/.test(xml)) return { ok: false, error: "not_atom_feed" };
  const head = xml.slice(0, xml.search(/<entry[\s>]/) >= 0 ? xml.search(/<entry[\s>]/) : xml.length);
  const feedCh = tag(head, "yt:channelId");
  const feedChannelId = feedCh ? (isChannelId(feedCh) ? feedCh : isChannelId(`UC${feedCh}`) ? `UC${feedCh}` : null) : null;
  const entries: AtomEntry[] = [];
  const seen = new Set<string>();
  const blocks = xml.match(/<entry[\s>][\s\S]*?<\/entry>/g) ?? [];
  for (const b of blocks.slice(0, maxEntries)) {
    const v = tag(b, "yt:videoId"), c = tag(b, "yt:channelId");
    if (!isVideoId(v) || !isChannelId(c) || seen.has(v)) continue;
    const id = tag(b, "id");
    if (id && id !== `yt:video:${v}`) continue; // the entry must name the same video twice
    seen.add(v);
    const title = tag(b, "title");
    entries.push({ videoId: v, channelId: c, published: isoOrNull(tag(b, "published")), updated: isoOrNull(tag(b, "updated")),
      title: title ? title.slice(0, 300) : null, shortHint: /<link[^>]+href="https:\/\/www\.youtube\.com\/shorts\//.test(b) });
  }
  const deleted: string[] = [];
  for (const m of xml.matchAll(/<at:deleted-entry\s[^>]*ref="yt:video:([A-Za-z0-9_-]{11})"/g)) if (!deleted.includes(m[1])) deleted.push(m[1]);
  return { ok: true, feedChannelId, entries, deleted: deleted.slice(0, maxEntries), entryCount: blocks.length };
}

export type IngestItem = { v: string; p?: string | null; u?: string | null; t?: string | null; s?: boolean; d?: boolean };
/** Items of one known channel only: entries naming another channel are dropped. */
export function atomToIngestItems(parsed: ParsedAtom, channelId: string): IngestItem[] {
  if (!parsed.ok) return [];
  if (parsed.feedChannelId && parsed.feedChannelId !== channelId) return [];
  const out: IngestItem[] = parsed.entries.filter((e) => e.channelId === channelId).map((e) => ({ v: e.videoId, p: e.published, u: e.updated, t: e.title, s: e.shortHint }));
  for (const v of parsed.deleted) out.push({ v, d: true });
  return out;
}

export type WebsubSubscription = { callback_token: string; hub_secret: string; active: boolean };
export type WebsubDeps = {
  lookup: (channelId: string) => Promise<WebsubSubscription | null>;
  verify: (channelId: string, mode: string, leaseSeconds: number | null) => Promise<boolean>;
  notify: (channelId: string, items: IngestItem[]) => Promise<void>;
  badSignature: (channelId: string) => Promise<void>;
};

const plain = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });

/**
 * The public callback. GET = the hub's verification of intent (challenge echoed only for a subscription
 * the database recognises); POST = a signed notification, queued and acknowledged without any API work.
 */
export async function handleWebsubRequest(req: Request, deps: WebsubDeps): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") return plain("method not allowed", 405);
  const url = new URL(req.url);
  const c = url.searchParams.get("c"), t = url.searchParams.get("t") ?? "";
  if (!isChannelId(c) || !TOKEN_RE.test(t)) return plain("not found", 404);
  const sub = await deps.lookup(c);
  // compare even when the channel is unknown, so the answer does not reveal which channels exist
  const tokenOk = timingSafeEqual(sub?.callback_token ?? "0".repeat(64), t);
  if (!sub || !tokenOk) return plain("not found", 404);

  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode") ?? "";
    if (!["subscribe", "unsubscribe", "denied"].includes(mode)) return plain("not found", 404);
    if (topicChannelId(url.searchParams.get("hub.topic")) !== c) return plain("not found", 404);
    if (mode === "denied") { await deps.verify(c, "denied", null); return plain("", 200); }
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    if (!challenge || challenge.length > 256 || !/^[\x21-\x7e]+$/.test(challenge)) return plain("not found", 404);
    const leaseRaw = url.searchParams.get("hub.lease_seconds");
    const lease = leaseRaw && /^\d{1,9}$/.test(leaseRaw) ? Number(leaseRaw) : null;
    // a subscription without a real, positive lease is refused: no default is invented and nothing is rounded up
    if (mode === "subscribe" && !(lease !== null && lease > 0)) return plain("not found", 404);
    if (!(await deps.verify(c, mode, lease))) return plain("not found", 404);
    return plain(challenge, 200);
  }

  if (!sub.active) return plain("gone", 410);
  // A missing or malformed signature is discarded before a single body byte is read.
  if (!parseHubSignature(req.headers.get("x-hub-signature"))) {
    await req.body?.cancel().catch(() => {});
    await deps.badSignature(c).catch(() => {});
    return plain("ignored", 202);
  }
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > WEBSUB_MAX_BODY_BYTES) { await req.body?.cancel().catch(() => {}); return plain("too large", 413); }
  const parts: Uint8Array[] = [];
  let bytes = 0;
  const reader = req.body?.getReader();
  if (reader) {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > WEBSUB_MAX_BODY_BYTES) { await reader.cancel().catch(() => {}); return plain("too large", 413); }
      parts.push(value);
    }
  }
  const body = new Uint8Array(bytes);
  let at = 0;
  for (const p of parts) { body.set(p, at); at += p.length; }
  // An unsigned or wrongly signed notification is acknowledged and discarded (WebSub §5.3): nothing is queued.
  if (!(await verifyHubSignature(req.headers.get("x-hub-signature"), sub.hub_secret, body))) {
    await deps.badSignature(c).catch(() => {});
    return plain("ignored", 202);
  }
  const parsed = parseYoutubeAtom(new TextDecoder().decode(body));
  const items = atomToIngestItems(parsed, c);
  if (!items.length) return plain("ignored", 202);
  await deps.notify(c, items);
  return new Response(null, { status: 204 });
}
