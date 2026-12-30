// Only the fields selected by the anonymous podcast and episode reads may reach prerender.
type Row = Record<string, unknown>;
type Check = (v: unknown) => boolean;

const object = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const optional = (v: unknown) => v === null || typeof v === "string";
const names = (v: unknown) => Array.isArray(v) && Array.from(v).every(s => typeof s === "string");
const tags = (v: unknown) => v === null || names(v);
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
const slug = (v: unknown) => typeof v === "string" && /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(v);

const parentFields = {
  id: uuid, title: text, display_title: optional, slug, image_url: optional, language: optional,
  language_decision: (v: unknown) => v === "accept_hungarian",
  rss_status: (v: unknown) => text(v) && v !== "inactive", rss_url: optional,
};
const showFields = {
  ...parentFields, description: optional, summary: optional, website_url: optional,
  seo_title: optional, seo_description: optional, category: optional, hosts: names,
};
const latestFields = {
  id: uuid, title: text, display_title: optional, slug, published_at: text, ai_summary: optional,
  summary: optional, description: optional, companies: tags, people: tags, topics: tags,
};
const episodeFields = {
  ...latestFields, podcast_id: uuid, audio_url: optional, audio_health_status: text,
  audio_manual_override: optional, episode_url: optional, spotify_url: optional, apple_url: optional,
  youtube_url: optional, youtube_video_id: optional, image_url: optional, seo_title: optional,
  seo_description: optional, ai_summary_source: optional, tickers: tags, ingredients: tags,
  duration_seconds: (v: unknown) => v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0),
  is_prefetch_placeholder: (v: unknown) => v === false,
};

function project(input: unknown, fields: Record<string, Check>): Row | null {
  if (!object(input)) return null;
  const out: Row = {};
  for (const [key, valid] of Object.entries(fields)) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) return null;
    const value = input[key];
    if (!valid(value)) return null;
    out[key] = Array.isArray(value) ? Array.from(value) : value;
  }
  return out;
}

// Date.parse alone collapses the last three fractional digits of a PostgreSQL timestamp.
function micros(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parts = /^(\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.(\d{1,6}))?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(value);
  if (!parts) return null;
  const [, local, fraction = "", zone] = parts;
  const whole = Date.parse(local + zone);
  if (!Number.isFinite(whole) || new Date(local + "Z").toISOString().slice(0, 19) !== local) return null;
  const us = whole * 1000 + Number(fraction.padEnd(6, "0"));
  return Number.isSafeInteger(us) ? us : null;
}

function checked(reply: unknown, showSlug: string, episodeSlug: string | null, cutoff: number) {
  if (!object(reply)) return null;
  const pod = project(reply.pod, episodeSlug === null ? showFields : parentFields);
  if (!pod || pod.slug !== showSlug) return null;
  if (episodeSlug !== null) {
    const episode = project(reply.episode, episodeFields);
    if (!episode || episode.podcast_id !== pod.id || episode.slug !== episodeSlug) return null;
    const at = micros(episode.published_at);
    return at !== null && at <= cutoff ? { pod, episode } : null;
  }

  const { total, episodes: rows } = reply;
  if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0 ||
      !Array.isArray(rows) || rows.length !== Math.min(50, total)) return null;
  const episodes: Row[] = [];
  const ids = new Set<unknown>();
  const slugs = new Set<unknown>();
  let previous = Infinity;
  for (const row of rows) {
    // The anonymous listing omits podcast_id. Check it if included, then discard it.
    if (!object(row) || ("podcast_id" in row && row.podcast_id !== pod.id)) return null;
    const ep = project(row, latestFields);
    if (!ep || ids.has(ep.id) || slugs.has(ep.slug)) return null;
    const at = micros(ep.published_at);
    if (at === null || at > cutoff || at >= previous) return null;
    previous = at;
    ids.add(ep.id);
    slugs.add(ep.slug);
    episodes.push(ep);
  }
  return { pod, episodes, total };
}

export async function readCheckedCatalog(
  start: (signal: AbortSignal) => PromiseLike<unknown>,
  showSlug: string,
  episodeSlug: string | null,
  cutoff: string,
): Promise<any | null> {
  const until = micros(cutoff);
  if (until === null || !slug(showSlug) || (episodeSlug !== null && !slug(episodeSlug))) return null;
  const controller = new AbortController();
  const expires = Date.now() + 500;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>(resolve => {
    timer = setTimeout(() => {
      resolve(null);
      controller.abort();
    }, 500);
  });
  try {
    const reply = await Promise.race([start(controller.signal), timeout]);
    const result = checked(reply, showSlug, episodeSlug, until);
    return Date.now() < expires ? result : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
