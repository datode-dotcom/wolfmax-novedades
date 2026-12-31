const BASE = "https://wolfmax4k.net";
const MANIFEST = {
  id: "datode.wolfmax.novedades",
  version: "1.0.0",
  name: "Wolfmax Novedades",
  description: "Catálogo de títulos recientes publicados en Wolfmax4K. Solo metadatos; no ofrece reproducción ni descargas.",
  resources: ["catalog", "meta"],
  types: ["movie", "series"],
  catalogs: [
    { type: "movie", id: "wolfmax-peliculas", name: "Wolfmax · Películas recientes" },
    { type: "series", id: "wolfmax-series", name: "Wolfmax · Series recientes" }
  ],
  idPrefixes: ["wolfmax:"]
};

let cachedItems = [];
let cachedAt = 0;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" }
  });
}

async function getCatalog() {
  if (cachedItems.length && Date.now() - cachedAt < 15 * 60 * 1000) return cachedItems;

  const response = await fetch(BASE + "/", {
    headers: { "user-agent": "Mozilla/5.0 (compatible; WolfmaxNovedades/1.0)" }
  });
  if (!response.ok) throw new Error("Wolfmax HTTP " + response.status);

  const items = [];
  const seen = new Set();
  let current = null;

  const rewriter = new HTMLRewriter()
    .on("a[href]", {
      element(el) {
        const href = el.getAttribute("href");
        let absolute;
        try { absolute = new URL(href, BASE).href; } catch { return; }
        if (!absolute.startsWith(BASE)) return;
        const path = new URL(absolute).pathname;
        const type = /^\/pelicula(?:1080|4k)\//i.test(path) ? "movie" :
          /^\/serie\//i.test(path) ? "series" : null;
        if (!type) return;
        current = { href: absolute, path, type, title: "", poster: "", alt: "" };
        el.onEndTag(() => {
          if (!current) return;
          const rawTitle = (current.alt || current.title).replace(/\s+/g, " ").trim();
          const title = rawTitle.replace(/^(?:(?:1080p|720p|4k|2160p)\s*)+(?:(?:19|20)\d{2}\s*)?/i, "").trim() || rawTitle;
          const id = "wolfmax:" + current.path.replace(/\/$/, "").replace(/[^a-zA-Z0-9:_-]/g, "-");
          if (title && !seen.has(id)) {
            seen.add(id);
            const year = (title.match(/\b(?:19|20)\d{2}\b/) || [])[0];
            items.push({
              id, type: current.type, name: title,
              poster: current.poster || undefined, posterShape: "poster",
              description: "Listado en Wolfmax4K", releaseInfo: year
            });
          }
          current = null;
        });
      },
      text(chunk) { if (current) current.title += chunk.text; }
    })
    .on("a[href] img", {
      element(el) {
        if (!current) return;
        const src = el.getAttribute("src") || el.getAttribute("data-src") || el.getAttribute("data-lazy-src");
        if (src) { try { current.poster = new URL(src, BASE).href; } catch {} }
        const alt = el.getAttribute("alt");
        if (alt) current.alt = alt.trim();
      }
    });

  await rewriter.transform(response).text();
  cachedItems = items;
  cachedAt = Date.now();
  return items;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "content-type"
      }});
    }
    if (url.pathname === "/") {
      return new Response("Wolfmax Novedades está activo. Consulta /manifest.json", {
        headers: { "content-type": "text/plain; charset=utf-8" }
      });
    }
    if (url.pathname === "/manifest.json") return json(MANIFEST);

    const match = url.pathname.match(/^\/catalog\/(movie|series)\/([^/]+)\.json$/);
    if (match) {
      try {
        const items = await getCatalog();
        const skip = Math.max(0, Number.parseInt(url.searchParams.get("skip") || "0", 10) || 0);
        const catalogItems = items.filter(item => item.type === match[1]);
        return json({ metas: catalogItems.slice(skip, skip + 100) });
      } catch {
        return json({ metas: [], error: "No se pudo consultar el catálogo público de Wolfmax4K." }, 502);
      }
    }

    const metaMatch = url.pathname.match(/^\/meta\/(movie|series)\/([^/]+)\.json$/);
    if (metaMatch) {
      try {
        const item = (await getCatalog()).find(x => x.type === metaMatch[1] && x.id === decodeURIComponent(metaMatch[2]));
        return item ? json({ meta: item }) : json({ meta: null }, 404);
      } catch { return json({ meta: null }, 502); }
    }
    return new Response("Not found", { status: 404 });
  }
};
