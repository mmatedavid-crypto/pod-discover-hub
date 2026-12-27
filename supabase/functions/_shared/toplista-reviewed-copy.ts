// Copy follows chart-fetcher and get_trending_podcasts as of 2026-12-27.
// Ranking is unchanged: represented source count, RRF sum, then best rank.
export const TOPLISTA_TITLE = "Magyar podcast toplista – legnépszerűbb műsorok | Podiverzum";
export const TOPLISTA_DESCRIPTION = "Magyar podcast toplista az Apple Podcasts rangsora, valamint a Spotify keresési és YouTube nézettségi mutatói alapján. Módszertan és források.";
export const TOPLISTA_INTRO = "A Podiverzum magyar podcast toplistája három eltérő forrás mutatóit kapcsolja össze. Az Apple Podcasts hivatalos magyar listája mellett a Spotify keresési helyezéseit és a figyelt YouTube-csatornák nézettségének változását használja.";
export const TOPLISTA_METHOD = "A Spotify és a YouTube adatai nem hivatalos podcast-toplisták. A Spotify esetében több keresés találati sorrendjét egyesítjük; a YouTube esetében az utolsó hét nézettségváltozását, ennek hiányában a feliratkozók számát használjuk. Előnyt élvez a műsor, ha több forrásban is szerepel. Ezután a helyezésekből számolt reciprok rangösszeg (1/(60+helyezés)), végül a legjobb forráshelyezés dönt. A lista nem hallgatószámot mér és nem a teljes magyar podcast-katalógust rangsorolja.";
export function latestToplistaSnapshot(rows: {snapshot_at?: string | null}[]) {
  const valid = rows.map(r => Date.parse(r.snapshot_at || "")).filter(Number.isFinite);
  if (!valid.length) return null;
  const date = new Date(Math.max(...valid));
  return { iso: date.toISOString(), label: new Intl.DateTimeFormat("hu-HU", {
    year: "numeric", month: "long", day: "numeric", timeZone: "Europe/Budapest",
  }).format(date) };
}
