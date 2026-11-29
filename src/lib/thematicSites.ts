export const catalogOrigin = "https://podiverzum.hu";

export const thematicPages = {
  "/mr6": {
    title: "Mr. Six – Max Biaggi",
    description: "A Podiverzum podcastválogatása Max Biaggiról: négy 250 cm³-es vb-cím (1994–1997), két Superbike-vb-cím (2010, 2012), eredeti interjúk.",
  },
  "/byd": {
    title: "Podcastok a BYD-ről | Podiverzum",
    description: "Magyar podcastepizódok a BYD-ről: autók, a szegedi gyár, a magyarországi beruházás – a Podiverzum katalógusából.",
  },
  "/kozflix": {
    title: "Közéleti hírek a Podiverzumon",
    description: "Friss magyar hír- és közéleti podcastepizódok egy helyen, a legújabbak elöl.",
  },
  "/anantara": {
    title: "Anantara – Podcastok megszakítás nélkül",
    description: "Magyar podcastválogatás a jógáról, a meditációról és az indiai filozófiáról, egymás után lejátszva.",
  },
} as const;

export type ThematicPath = keyof typeof thematicPages;

const domains = new Map<string, ThematicPath>([
  ["anantara.hu", "/anantara"],
  ["bydauto.hu", "/byd"],
  ["byd-cars.hu", "/byd"],
  ["kozflix.hu", "/kozflix"],
  ["xn--kzflix-wxa.hu", "/kozflix"],
  ["mr6budapest.hu", "/mr6"],
  ["mr6.hu", "/mr6"],
]);

export function thematicSite(hostname: string) {
  const host = hostname.replace(/^www\./, "");
  const path = domains.get(host);
  return path ? { host, path, home: `https://${host}/` } : undefined;
}

export const currentThematicSite = typeof window !== "undefined" ? thematicSite(window.location.hostname) : undefined;

export function catalogHref(path: string) {
  return currentThematicSite ? catalogOrigin + path : path;
}

export function thematicSeo(path: ThematicPath) {
  const site = currentThematicSite;
  return { ...thematicPages[path], canonical: site?.path === path ? site.home : catalogOrigin + path };
}
