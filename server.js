const express = require("express");
const cheerio = require("cheerio");
const app = express();
const PORT = process.env.PORT || 10000;
const BASE = "https://wolfmax4k.net";
const manifest = {
  id: "datode.wolfmax.novedades", version: "1.0.0",
  name: "Wolfmax Novedades",
  description: "Catálogo de títulos recientes de Wolfmax4K. Solo metadatos; no ofrece reproducción ni descargas.",
  resources: ["catalog", "meta"], types: ["movie", "series"],
  catalogs: [
    { type: "movie", id: "wolfmax-peliculas", name: "Wolfmax · Películas recientes" },
    { type: "series", id: "wolfmax-series", name: "Wolfmax · Series recientes" }
  ],
  idPrefixes: ["wolfmax:"]
};
let cache = { at: 0, items: [] };
const absolute = u => { try { return new URL(u, BASE).href; } catch { return ""; } };

async function getCatalog() {
  if (cache.items.length && Date.now() - cache.at < 15 * 60 * 1000) return cache.items;
  const response = await fetch(BASE + "/", {
    headers: { "user-agent": "Mozilla/5.0 WolfmaxNovedades/1.0" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Wolfmax HTTP " + response.status);
  const $ = cheerio.load(await response.text());
  const items = [], seen = new Set();
  $("a[href]").each((_, el) => {
    const a = $(el), href = absolute(a.attr("href"));
    if (!href.startsWith(BASE)) return;
    const path = new URL(href).pathname;
    const type = /^\/pelicula(?:1080|4k)\//i.test(path) ? "movie" :
      /^\/serie\//i.test(path) ? "series" : null;
    if (!type) return;
    const title = (a.text().replace(/\s+/g, " ").trim() || a.find("img").attr("alt") || "").trim();
    const poster = absolute(a.find("img").first().attr("src") || a.find("img").first().attr("data-src"));
    const id = "wolfmax:" + path.replace(/\/$/, "").replace(/[^a-zA-Z0-9:_-]/g, "-");
    if (!title || seen.has(id)) return;
    seen.add(id);
    const year = (title.match(/\b(?:19|20)\d{2}\b/) || [])[0];
    items.push({ id, type, name: title, poster: poster || undefined, posterShape: "poster",
      description: "Listado en Wolfmax4K", releaseInfo: year });
  });
  cache = { at: Date.now(), items };
  return items;
}
app.get("/", (_, res) => res.type("text").send("Wolfmax Novedades está activo. Consulta /manifest.json"));
app.get("/manifest.json", (_, res) => res.json(manifest));
app.get("/catalog/:type/:id.json", async (req, res) => {
  try {
    if (!["movie", "series"].includes(req.params.type)) return res.json({ metas: [] });
    const items = await getCatalog();
    res.set("Cache-Control", "public, max-age=300")
      .json({ metas: items.filter(x => x.type === req.params.type).slice(0, 100) });
  } catch {
    res.status(502).json({ metas: [], error: "No se pudo consultar el catálogo público de Wolfmax4K." });
  }
});
app.get("/meta/:type/:id.json", async (req, res) => {
  try {
    const item = (await getCatalog()).find(x => x.id === req.params.id && x.type === req.params.type);
    res.status(item ? 200 : 404).json({ meta: item || null });
  } catch { res.status(502).json({ meta: null }); }
});
app.listen(PORT, () => console.log("Wolfmax Novedades escuchando en puerto " + PORT));
