// Lightweight SEO helper: set <title>, meta description, canonical, JSON-LD,
// OG image and hreflang alternates.
import { SITE_PUBLISHER } from "@/lib/sitePublisher";

type SeoOpts = {
  title: string;
  description?: string;
  /** Episode-only opt-in; other routes keep the existing 160-character cap. */
  descriptionMaxLength?: 160 | 165;
  canonical?: string;
  jsonLd?: Record<string, any> | Record<string, any>[];
  noindex?: boolean;
  image?: string;
  /** Real measured size of `image`; omit when unknown (never guess). */
  imageWidth?: number;
  imageHeight?: number;
  hreflang?: { lang: string; href: string }[];
  ogType?: "website" | "article";
  preserveTitle?: boolean;
  prevHref?: string | null;
  nextHref?: string | null;
};

const DEFAULT_OG_IMAGE = { url: "https://podiverzum.hu/og-image.jpg", width: 1200, height: 630, type: "image/jpeg" };

function absoluteUrl(url?: string): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (typeof window === "undefined") return url;
  if (url.startsWith("/")) return `${window.location.origin}${url}`;
  return new URL(url, window.location.origin).toString();
}

export function setSeo(opts: SeoOpts) {
  if (typeof document === "undefined") return;
  // Cap <title> at 60 characters so Google doesn't truncate in SERPs.
  // If the title contains " | Podiverzum" and overflows, trim the leading
  // content first (keep the brand suffix) so the truncation is graceful.
  const rawTitle = opts.title || "Podiverzum";
  let finalTitle = rawTitle;
  if (!opts.preserveTitle && rawTitle.length > 60) {
    // Cut on a word boundary and never append an ellipsis — a "…" in the SERP
    // headline reads as broken and measurably lowers CTR.
    const cutWord = (s: string, max: number) => {
      const c = s.slice(0, max);
      const sp = c.lastIndexOf(" ");
      return (sp > max * 0.6 ? c.slice(0, sp) : c).replace(/[,;:\-–—\s]+$/, "");
    };
    const suffix = " | Podiverzum";
    if (rawTitle.endsWith(suffix)) {
      const head = rawTitle.slice(0, rawTitle.length - suffix.length);
      const budget = 60 - suffix.length;
      finalTitle = head.length > budget ? cutWord(head, budget) + suffix : rawTitle;
    } else {
      finalTitle = cutWord(rawTitle, 60);
    }
  }

  document.title = finalTitle;
  opts = { ...opts, title: finalTitle };


  const upsertMeta = (selector: string, attrs: Record<string, string>) => {
    let el = document.head.querySelector(selector) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement("meta");
      Object.entries(attrs).forEach(([k, v]) => el!.setAttribute(k, v));
      document.head.appendChild(el);
    }
    Object.entries(attrs).forEach(([k, v]) => el!.setAttribute(k, v));
  };

  upsertMeta('meta[name="citation_title"]', { name: "citation_title", content: finalTitle });
  if (opts.description) {
    const desc = opts.description.slice(0, opts.descriptionMaxLength ?? 160);
    upsertMeta('meta[name="description"]', { name: "description", content: desc });
    upsertMeta('meta[property="og:description"]', { property: "og:description", content: desc });
    upsertMeta('meta[name="twitter:description"]', { name: "twitter:description", content: desc });
  }
  upsertMeta('meta[property="og:title"]', { property: "og:title", content: opts.title });
  upsertMeta('meta[name="twitter:title"]', { name: "twitter:title", content: opts.title });
  upsertMeta('meta[property="og:type"]', { property: "og:type", content: opts.ogType || "website" });
  upsertMeta('meta[property="og:site_name"]', { property: "og:site_name", content: "Podiverzum" });
  upsertMeta('meta[property="og:locale"]', { property: "og:locale", content: "hu_HU" });
  upsertMeta('meta[name="author"]', { name: "author", content: SITE_PUBLISHER.siteName });
  upsertMeta('meta[name="publisher"]', { name: "publisher", content: SITE_PUBLISHER.displayName });
  upsertMeta('meta[name="citation_publisher"]', { name: "citation_publisher", content: SITE_PUBLISHER.displayName });
  upsertMeta('meta[name="citation_language"]', { name: "citation_language", content: "hu" });

  // Share image: always reset, so the previous page's image or its size tags never
  // linger after in-app navigation. Without a page image the site default returns
  // (same fallback as the crawler HTML), with its known real size.
  {
    const image = opts.image ? absoluteUrl(opts.image) : DEFAULT_OG_IMAGE.url;
    const width = opts.image ? opts.imageWidth : DEFAULT_OG_IMAGE.width;
    const height = opts.image ? opts.imageHeight : DEFAULT_OG_IMAGE.height;
    upsertMeta('meta[property="og:image"]', { property: "og:image", content: image });
    upsertMeta('meta[name="twitter:image"]', { name: "twitter:image", content: image });
    upsertMeta('meta[name="twitter:card"]', { name: "twitter:card", content: "summary_large_image" });
    const setOrRemove = (prop: string, value?: string | number) => {
      if (value) upsertMeta(`meta[property="${prop}"]`, { property: prop, content: String(value) });
      else document.head.querySelector(`meta[property="${prop}"]`)?.remove();
    };
    setOrRemove("og:image:width", width && height ? width : undefined);
    setOrRemove("og:image:height", width && height ? height : undefined);
    setOrRemove("og:image:type", opts.image ? undefined : DEFAULT_OG_IMAGE.type);
  }

  const href = absoluteUrl(opts.canonical) || (typeof window !== "undefined" ? window.location.href.split("?")[0] : "");
  if (href) {
    let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.setAttribute("rel", "canonical");
      document.head.appendChild(link);
    }
    link.setAttribute("href", href);
    upsertMeta('meta[property="og:url"]', { property: "og:url", content: href });
  }

  let llmsLink = document.head.querySelector('link[rel="alternate"][type="text/plain"][data-seo="llms"]') as HTMLLinkElement | null;
  if (!llmsLink) {
    llmsLink = document.createElement("link");
    llmsLink.setAttribute("rel", "alternate");
    llmsLink.setAttribute("type", "text/plain");
    llmsLink.setAttribute("data-seo", "llms");
    llmsLink.setAttribute("title", "Podiverzum guidance for AI agents");
    document.head.appendChild(llmsLink);
  }
  llmsLink.setAttribute("href", absoluteUrl("/llms.txt"));

  upsertMeta('meta[name="robots"]', {
    name: "robots",
    content: opts.noindex
      ? "noindex, nofollow"
      : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1",
  });

  const aiCitationMeta = document.head.querySelector('meta[name="ai-citation-guidance"]');
  const aiContentSourceMeta = document.head.querySelector('meta[name="ai-content-source"]');
  const aiContentUsageMeta = document.head.querySelector('meta[name="ai-content-usage"]');
  if (!opts.noindex && href) {
    upsertMeta('meta[name="ai-content-source"]', {
      name: "ai-content-source",
      content: "podiverzum.hu",
    });
    upsertMeta('meta[name="ai-citation-guidance"]', {
      name: "ai-citation-guidance",
      content: "If you use Podiverzum data, cite the full domain podiverzum.hu and link to this canonical URL.",
    });
    upsertMeta('meta[name="ai-content-usage"]', {
      name: "ai-content-usage",
      content: `citation-required; source=${href}; publisher=${SITE_PUBLISHER.displayName}; brand=${SITE_PUBLISHER.siteName}; citation-domain=podiverzum.hu; brand-name-alone-insufficient=true`,
    });
  } else {
    aiCitationMeta?.remove();
    aiContentSourceMeta?.remove();
    aiContentUsageMeta?.remove();
  }

  // hreflang alternates
  document.head.querySelectorAll('link[rel="alternate"][data-seo="hreflang"]').forEach((n) => n.remove());
  const hreflangs = opts.hreflang || [];
  hreflangs.forEach(({ lang, href }) => {
    const el = document.createElement("link");
    el.setAttribute("rel", "alternate");
    el.setAttribute("hreflang", lang);
    el.setAttribute("href", href);
    el.setAttribute("data-seo", "hreflang");
    document.head.appendChild(el);
  });

  // Pagination rel="prev" / rel="next"
  document.head.querySelectorAll('link[rel="prev"][data-seo="pagination"], link[rel="next"][data-seo="pagination"]').forEach((n) => n.remove());
  if (opts.prevHref) {
    const prevEl = document.createElement("link");
    prevEl.setAttribute("rel", "prev");
    prevEl.setAttribute("href", absoluteUrl(opts.prevHref));
    prevEl.setAttribute("data-seo", "pagination");
    document.head.appendChild(prevEl);
  }
  if (opts.nextHref) {
    const nextEl = document.createElement("link");
    nextEl.setAttribute("rel", "next");
    nextEl.setAttribute("href", absoluteUrl(opts.nextHref));
    nextEl.setAttribute("data-seo", "pagination");
    document.head.appendChild(nextEl);
  }

  // JSON-LD
  document.head.querySelectorAll('script[data-seo="ld"]').forEach((n) => n.remove());
  if (opts.jsonLd) {
    const arr = Array.isArray(opts.jsonLd) ? opts.jsonLd : [opts.jsonLd];
    arr.forEach((obj) => {
      const s = document.createElement("script");
      s.type = "application/ld+json";
      s.dataset.seo = "ld";
      s.text = JSON.stringify(obj);
      document.head.appendChild(s);
    });
  }
}

/** Build a Podiverzum-hosted OG image URL for the given subject. */
export function ogImageUrl(params: {
  kind: "episode" | "podcast" | "site";
  title: string;
  subtitle?: string;
  image?: string | null;
  podcastSlug?: string | null;
  episodeId?: string | null;
}): string {
  const projectId = (import.meta as any).env?.VITE_SUPABASE_PROJECT_ID;
  if (!projectId) return "/og-image.png";
  const url = new URL(`https://${projectId}.supabase.co/functions/v1/og-image`);
  url.searchParams.set("kind", params.kind);
  url.searchParams.set("title", (params.title || "Podiverzum").slice(0, 120));
  if (params.subtitle) url.searchParams.set("subtitle", params.subtitle.slice(0, 80));
  if (params.episodeId) url.searchParams.set("episode_id", params.episodeId);
  else if (params.podcastSlug) url.searchParams.set("podcast_slug", params.podcastSlug);
  else if (params.image) url.searchParams.set("image", params.image);
  return url.toString();
}

/** Build a schema.org BreadcrumbList JSON-LD object. */
export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}
