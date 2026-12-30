type Client = Pick<typeof import("@/integrations/supabase/client").supabase, "from">;
type Cursor = { id: string; published_at: string | null };

const PAGE = 300;
const MAX_PAGES = 40;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;
// Include the alias status in the same request. The old URLs still redirect.
const SELECT = "id,title,display_title,slug,published_at,is_prefetch_placeholder,ai_summary,summary,description,audio_url,audio_health_status,audio_manual_override,image_url,episode_url,spotify_url,apple_url,youtube_url,topics,people,companies,tickers,ingredients,alias_map:episode_canonical_mappings!episode_canonical_mappings_alias_episode_id_fkey(status)";

function request(client: Client, podcastId: string, cutoff: string, dated: boolean, after: Cursor | null) {
  const query = client.from("episodes").select(SELECT).eq("podcast_id", podcastId).limit(PAGE);
  if (!dated) {
    query.is("published_at", null).order("id", { ascending: false });
    if (after) query.lt("id", after.id);
  } else {
    // Match idx_episodes_podcast_pub_id_desc. Keep the original timestamp precision
    // when building a strict (published_at, id) boundary for PostgREST.
    query.not("published_at", "is", null).lte("published_at", cutoff)
      .order("published_at", { ascending: false }).order("id", { ascending: false });
    if (after) {
      query.or(`published_at.lt.${after.published_at},and(published_at.eq.${after.published_at},id.lt.${after.id})`);
    }
  }
  return query;
}

async function readPage(...args: Parameters<typeof request>) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await request(...args);
      if (!error && Array.isArray(data)) return data;
    } catch {
      // A transport failure gets the same single retry as a statement timeout.
    }
  }
  return null;
}

type Episode = NonNullable<Awaited<ReturnType<typeof readPage>>>[number];

export async function fetchAllEpisodes(client: Client, podcastId: string) {
  const cutoff = new Date().toISOString();
  const seen = new Set<string>();

  async function collect(dated: boolean) {
    const rows: Episode[] = [];
    let after: Cursor | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await readPage(client, podcastId, cutoff, dated, after);
      if (!data || data.length > PAGE) return null;
      for (const row of data) {
        if (!row || !UUID.test(row.id) || seen.has(row.id)) return null;
        if (dated ? !TIMESTAMP.test(row.published_at ?? "") : row.published_at !== null) return null;
        seen.add(row.id);
        if (!row.is_prefetch_placeholder && row.alias_map?.status !== "active") rows.push(row);
      }
      if (data.length < PAGE) return rows;
      // Even if all rows were hidden, the cursor must advance by the raw response.
      after = data[data.length - 1];
    }
    return null;
  }

  // The dated index excludes NULLs. Read both ranges concurrently and publish
  // a complete list only. A partial response would also corrupt search and SEO counts.
  const [dated, undated] = await Promise.all([collect(true), collect(false)]);
  if (!dated || !undated) return { rows: [], failed: true };
  return { rows: dated.concat(undated), failed: false };
}
