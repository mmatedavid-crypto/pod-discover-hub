// Cloudflare Worker kozflix-podiverzum. Bundle as an ES module with esbuild.
import { catalogOrigin, thematicPages, thematicSite } from "../../src/lib/thematicSites";

const publicFiles = new Set([
  "/favicon.ico", "/favicon-48x48.png", "/apple-touch-icon.png", "/icon-192.png",
  "/icon-512.png", "/site.webmanifest", "/og-image.jpg", "/placeholder.svg",
]);

function textFile(request, content, type) {
  return new Response(request.method === "HEAD" ? null : content, {
    headers: { "Content-Type": type + "; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}

function landingHtml(response, site) {
  const page = thematicPages[site.path];
  const setContent = (value) => ({ element: (el) => el.setAttribute("content", value) });
  // The origin serves a shared app shell. Send the same metadata as the hydrated page.
  return new HTMLRewriter()
    .on("title", { element: (el) => el.setInnerContent(page.title) })
    .on('meta[property="og:title"]', setContent(page.title))
    .on('meta[name="twitter:title"]', setContent(page.title))
    .on('meta[name="citation_title"]', setContent(page.title))
    .on('meta[name="description"]', setContent(page.description))
    .on('meta[property="og:description"]', setContent(page.description))
    .on('meta[name="twitter:description"]', setContent(page.description))
    .on('link[rel="canonical"]', { element: (el) => el.remove() })
    .on('meta[property="og:url"]', { element: (el) => el.remove() })
    .on("head", { element: (el) => el.append(
      `<link rel="canonical" href="${site.home}"><meta property="og:url" content="${site.home}">`, { html: true },
    ) })
    .transform(response);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const site = thematicSite(url.hostname);
    if (!site) return new Response(null, { status: 404 });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const path = url.pathname;
    if (path === site.path || path === site.path + "/") return Response.redirect(site.home + url.search, 301);
    if (path === "/robots.txt") return textFile(request, `User-agent: *\nAllow: /\nSitemap: ${site.home}sitemap.xml\n`, "text/plain");
    if (path === "/sitemap.xml") {
      return textFile(request, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site.home}</loc></url></urlset>`, "application/xml");
    }

    const asset = publicFiles.has(path) || path.startsWith("/assets/") || path.startsWith("/__l5e/");
    if (path !== "/" && !asset) return Response.redirect(catalogOrigin + path + url.search, 301);
    if (url.protocol !== "https:" || url.hostname !== site.host) {
      return Response.redirect("https://" + site.host + path + url.search, 301);
    }

    const headers = new Headers();
    for (const name of ["Accept", "Accept-Language", "User-Agent"]) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    }
    if (asset) {
      for (const name of ["Range", "If-None-Match", "If-Modified-Since"]) {
        if (request.headers.has(name)) headers.set(name, request.headers.get(name));
      }
    }
    const result = await fetch(catalogOrigin + (asset ? path : site.path) + url.search, {
      method: request.method, headers, redirect: "manual",
    });
    const html = (result.headers.get("content-type") || "").toLowerCase().includes("text/html");
    if (asset && html) return new Response(null, { status: 404 });
    const response = new Response(result.body, result);
    response.headers.delete("Set-Cookie");
    if (!asset && result.ok && html) {
      response.headers.delete("ETag");
      response.headers.delete("Content-Length");
      if (request.method === "GET") return landingHtml(response, site);
    }
    return response;
  },
};
