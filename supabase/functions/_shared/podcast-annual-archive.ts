// Shared annual archive pagination & URL rules used by both React UI and crawler prerender.

export const ANNUAL_ARCHIVE_PAGE_SIZE = 100;
export const ANNUAL_ARCHIVE_MIN_EPISODES = 3;
export const ANNUAL_ARCHIVE_MIN_YEAR = 2000;
export const ANNUAL_ARCHIVE_MAX_YEAR = 2100;

export function parseStrictArchiveYear(raw: string | undefined | null): number | null {
  if (!raw || !/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  if (!Number.isInteger(year) || year < ANNUAL_ARCHIVE_MIN_YEAR || year > ANNUAL_ARCHIVE_MAX_YEAR) {
    return null;
  }
  return year;
}

// Strict positive integer without leading zeros (rejects "0", "01", "-2", "1.5", "abc").
export function parseStrictArchivePage(raw: string | undefined | null): number | null {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return null;
  const page = Number(raw);
  if (!Number.isSafeInteger(page) || page < 1) return null;
  return page;
}

export function podcastYearArchivePath(podcastSlug: string, year: number, page = 1): string {
  if (page <= 1) return `/podcast/${podcastSlug}/epizodok/${year}`;
  return `/podcast/${podcastSlug}/epizodok/${year}/oldal/${page}`;
}

export function podcastYearArchiveCanonicalUrl(
  site: string,
  podcastSlug: string,
  year: number,
  page = 1,
): string {
  return `${site.replace(/\/+$/, "")}${podcastYearArchivePath(podcastSlug, year, page)}`;
}

export type ArchivePaginationMeta = {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  prevPath: string | null;
  nextPath: string | null;
  pageNumbers: Array<number | "ellipsis">;
};

export function buildArchivePaginationMeta(
  podcastSlug: string,
  year: number,
  page: number,
  totalCount: number,
  pageSize = ANNUAL_ARCHIVE_PAGE_SIZE,
): ArchivePaginationMeta {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startIndex = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(totalCount, page * pageSize);
  const prevPath = page > 1 ? podcastYearArchivePath(podcastSlug, year, page - 1) : null;
  const nextPath = page < totalPages ? podcastYearArchivePath(podcastSlug, year, page + 1) : null;

  const pages = new Set<number>([1, totalPages]);
  for (let p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) {
    pages.add(p);
  }
  const sorted = [...pages].sort((a, b) => a - b);
  const pageNumbers: Array<number | "ellipsis"> = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) pageNumbers.push("ellipsis");
    pageNumbers.push(sorted[i]);
  }

  return {
    page,
    pageSize,
    totalCount,
    totalPages,
    startIndex,
    endIndex,
    prevPath,
    nextPath,
    pageNumbers,
  };
}

export function huYearAdjective(year: number): string {
  const mod100 = year % 100;
  const last = year % 10;
  if (mod100 === 0) return `${year}-as`;
  if (last === 0) return [10, 40, 50, 70, 90].includes(mod100) ? `${year}-es` : `${year}-as`;
  if (last === 3 || last === 8) return `${year}-as`;
  if (last === 5) return `${year}-ös`;
  if (last === 6) return `${year}-os`;
  return `${year}-es`;
}

export function huYearIn(year: number): string {
  const mod100 = year % 100;
  const last = year % 10;
  if (mod100 === 0) return `${year}-ban`;
  if (last === 0) return [10, 40, 50, 70, 90].includes(mod100) ? `${year}-ben` : `${year}-ban`;
  if (last === 3 || last === 6 || last === 8) return `${year}-ban`;
  return `${year}-ben`;
}

export function formatAnnualArchiveCopy(input: {
  podcastTitle: string;
  podcastId?: string;
  podcastSlug?: string;
  year: number;
  page: number;
  totalCount: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  episodeTitles?: readonly string[];
}): { title: string; description: string; heading: string; intro: string; latestEpisodeLabel?: string; sourceLinks?: ReadonlyArray<{url: string; label: string}> } {
  const { podcastTitle, year, page, totalCount, totalPages, startIndex, endIndex } = input;
  const countLabel = `${totalCount} epizód`;
  // Exact editorial SEO trial: this one archive has search demand for its latest 2026 broadcasts.
  // Count is dynamic from the catalogue, not a claim of publisher-wide completeness.
  if (input.podcastId === "2f564d96-279a-49b5-a4c1-21796fec2b73"
      && input.podcastSlug === "friderikusz-podcast" && podcastTitle === "Friderikusz Podcast"
      && year === 2026 && page === 1 && totalCount >= ANNUAL_ARCHIVE_MIN_EPISODES) {
    return {
      title: "Friderikusz Podcast 2026 – legújabb adások | Podiverzum",
      heading: "Friderikusz Podcast 2026 – adások és epizódok",
      description: `Friderikusz Sándor 2026-os podcastadásai: ${countLabel} a Podiverzumon, a legfrissebbtől visszafelé. Dátumok, összefoglalók és epizódlinkek.`,
      intro: `A Podiverzum ${totalCount} 2026-os Friderikusz Podcast-epizódot tart nyilván. A legfrissebb indexelt adás kerül a lista élére.`,
      latestEpisodeLabel: "Legújabb indexelt 2026-os adás",
    };
  }
  // APUTEST search intent includes the official 2026 gaming awards. Link to the
  // publisher's actual pages, never invent a feed episode or claim archive completeness.
  if (input.podcastId === "1533e552-a341-494e-9377-123ed41e0245"
      && input.podcastSlug === "aputest-podcast" && podcastTitle === "APUTEST Podcast"
      && year === 2026 && page === 1 && totalCount >= ANNUAL_ARCHIVE_MIN_EPISODES) {
    return {
      title: "APUTEST Podcast 2026 – epizódok és Awards | Podiverzum",
      heading: "APUTEST Podcast – 2026-os epizódok",
      description: "Az APUTEST Podcast 2026-os epizódjai a Podiverzumon, a kiadó decemberi adásának és az APUTEST Podcast Awards hivatalos eredményeinek linkjeivel.",
      intro: `A Podiverzum jelenleg ${totalCount} 2026-os APUTEST-epizódot tart nyilván. Az alábbi külső hivatkozások a kiadó december 3-i videóadására és a december 14-i APUTEST Podcast Awards eredményeire vezetnek.`,
      latestEpisodeLabel: "Legutóbbi indexelt epizód",
      sourceLinks: [
        { url: "https://www.youtube.com/watch?v=tEb-55gOraQ", label: "December 3. – Hírek, Game Awards és GTA VI (kiadói videóadás)" },
        { url: "https://apa.aputest.gg/archivum/2026", label: "APUTEST Podcast Awards 2026 – hivatalos eredmények" },
      ],
    };
  }
  // Page 3 has measured demand. Derive the day range only from the actual current
  // page data, not from its ordinal positions; additional episodes are not numbered days.
  if (input.podcastId === "b9b62713-d314-4da2-a69a-0b0dd2749df3"
      && input.podcastSlug === "biblia-egy-ev-alatt-podcast-fabry-kornel-puspok-atyaval"
      && podcastTitle === "Biblia egy év alatt - podcast Fábry Kornél püspök atyával"
      && year === 2026 && page === 3 && totalPages >= page
      && input.episodeTitles && input.episodeTitles.length === endIndex - startIndex + 1
      && input.episodeTitles.length > 0) {
    const nums = input.episodeTitles.map(title=>title.match(/^\s*(\d{1,3})\.?\s+nap(?:\s*[:–—-]|\s|$)/i))
      .filter((m): m is RegExpMatchArray=>!!m)
      .map(m=>Number(m[1]));
    const other = input.episodeTitles.length - nums.length;
    const min = Math.min(...nums), max = Math.max(...nums);
    if (nums.length > 0 && min >= 1 && max <= 365 && new Set(nums).size === nums.length && max-min+1 === nums.length) {
      const range = `${min}–${max}. nap`;
      const additional = other ? ` és ${other} egyéb epizód` : "";
      return {
        title: `Biblia egy év alatt 2026 – ${range}, 3. oldal`,
        heading: `Biblia egy év alatt 2026 – ${range}, 3. oldal`,
        description: `Fábry Kornél 2026-os Biblia egy év alatt adásai: ${range}${additional} az archívum 3. oldalán. A ${startIndex}–${endIndex}. listaelem a Podiverzumon.`,
        intro: `A Podiverzum ${totalCount} 2026-os megjelenést tart nyilván. Ezen az oldalon a ${startIndex}–${endIndex}. listaelem szerepel: ${nums.length} számozott napi olvasmány (${range})${additional}. A további napokat a többi archívumoldalon találod.`,
      };
    }
  }
  const yearAdj = huYearAdjective(year);
  const pageSuffix = page > 1 ? ` · ${page}/${totalPages}. oldal` : "";
  const title = `${podcastTitle} – ${year} (${countLabel})${pageSuffix} | Podiverzum`;
  const heading = page > 1
    ? `${podcastTitle} — ${year} epizódok (${page}. oldal)`
    : `${podcastTitle} — ${year} epizódok`;
  const description = (page > 1
    ? `${podcastTitle} ${yearAdj} archívuma (${countLabel}, ${startIndex}–${endIndex}. epizód, ${page}/${totalPages}. oldal) időrendi listában a Podiverzumon.`
    : `${podcastTitle} ${yearAdj} teljes archívuma (${countLabel}) időrendi listában, dátumokkal és összefoglalókkal a Podiverzumon.`).slice(0, 160);
  const yearIn = huYearIn(year);
  const intro = totalPages > 1
    ? `A ${podcastTitle} ${yearIn} összesen ${countLabel}ot tett közzé. Ezen az oldalon a ${startIndex}–${endIndex}. epizód látható (${page}/${totalPages}. oldal).`
    : `A ${podcastTitle} ${yearIn} összesen ${countLabel}ot tett közzé.`;
  return { title, description, heading, intro };
}