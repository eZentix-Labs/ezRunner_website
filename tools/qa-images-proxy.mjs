// QA ONLY — never part of the product. Sits between Vite and a (sandbox) ezRunner backend and adds placeholder image URLs to
// JSON responses so layouts can be checked with photos present. Placeholder art is generated SVG, served by this proxy.
//   node tools/qa-images-proxy.mjs <listenPort> <targetPort>
import http from "node:http";
const [listen, target] = process.argv.slice(2).map(Number);
const HUES = [24, 8, 38, 46, 14, 340, 100];
const art = (i, label = "") => `http://localhost:${listen}/qa-img/${i}.svg?l=${encodeURIComponent(label.slice(0, 2))}`;
const svg = (i, l) => { const h = HUES[i % HUES.length]; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><radialGradient id="g" cx="35%" cy="30%" r="90%"><stop offset="0" stop-color="hsl(${h},90%,72%)"/><stop offset="1" stop-color="hsl(${h + 14},75%,38%)"/></radialGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="200" cy="150" r="96" fill="hsla(${h},60%,94%,.9)"/><circle cx="200" cy="150" r="64" fill="hsl(${h + 8},80%,52%)"/><text x="200" y="168" font-family="sans-serif" font-size="56" font-weight="800" text-anchor="middle" fill="#fff">${l}</text></svg>`; };
let n = 0;
const decorate = (o, depth = 0) => {
  if (Array.isArray(o)) return o.map((x) => decorate(x, depth + 1));
  if (o && typeof o === "object") {
    for (const k of Object.keys(o)) o[k] = decorate(o[k], depth + 1);
    if (typeof o._id === "string" && typeof o.name === "string" && "price" in o && !o.image) o.image = art(n++, o.name);
    if (Array.isArray(o.offers) && Array.isArray(o.dishes) && o.offers.length === 0) o.offers = o.dishes.slice(0, 3).map((d) => ({ ...d, originalPrice: Math.ceil(d.price * 1.3), discountPct: 23 })); // QA: exercise the offers UI
    if (Array.isArray(o.categories)) for (const c of o.categories) if (c && typeof c.name === "string" && "dishes" in c && !c.image) c.image = art(n++, c.name);
    if (typeof o.slug === "string" && "delivery" in o && !(o.images || []).length) o.images = [art(n++, o.name), art(n++, o.name)];
  }
  return o;
};
http.createServer((req, res) => {
  if (req.url.startsWith("/qa-img/")) { const m = /\/qa-img\/(\d+)\.svg\?l=(.*)/.exec(req.url); res.writeHead(200, { "content-type": "image/svg+xml", "access-control-allow-origin": "*" }); return res.end(svg(Number(m?.[1] || 0), decodeURIComponent(m?.[2] || ""))); }
  const up = http.request({ host: "127.0.0.1", port: target, path: req.url, method: req.method, headers: req.headers }, (r) => {
    const ct = r.headers["content-type"] || "";
    if (!ct.includes("json")) { res.writeHead(r.statusCode, r.headers); return r.pipe(res); }
    const chunks = []; r.on("data", (c) => chunks.push(c));
    r.on("end", async () => { let body = Buffer.concat(chunks); try {
      n = 0; let j = JSON.parse(body);
      if (req.url.startsWith("/api/home") && Array.isArray(j.dishes) && j.dishes.length === 0) { // QA: real menu items as "recommended dishes"
        const m = await (await fetch(`http://127.0.0.1:${target}/api/r/hotel-khoai/menu`)).json();
        j.dishes = m.map((i) => ({ _id: i._id, name: i.name, price: i.price, originalPrice: null, rating: i.rating, category: i.category, restaurant: { slug: "hotel-khoai", name: j.restaurants[0].name, logo: j.restaurants[0].logo } }));
      }
      body = Buffer.from(JSON.stringify(decorate(j)));
    } catch { /* leave */ } const h = { ...r.headers }; delete h["content-length"]; delete h.etag; res.writeHead(r.statusCode, h); res.end(body); });
  });
  req.pipe(up); up.on("error", () => { res.writeHead(502); res.end(); });
}).listen(listen, () => console.log("qa proxy", listen, "->", target));
