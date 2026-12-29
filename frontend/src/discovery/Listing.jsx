import { useEffect, useState } from "react";
import { discovery } from "../lib/api.js";
import { usePlatform } from "../lib/platform.jsx";
import RestaurantCard from "./RestaurantCard.jsx";

/** Filterable restaurant listing (Home and /restaurants). Filters only offer what the data can support (no ratings exist yet). */
export default function Listing({ title = "All restaurants", presets = {} }) {
  const p = usePlatform();
  const [f, setF] = useState({ category: "", sort: "relevance", maxMinutes: "", maxPrice: "", accepting: false, deliverable: false, ...presets });
  const [cats, setCats] = useState([]);
  const [s, setS] = useState({ loading: true, error: null, list: [] });
  const [tries, setTries] = useState(0);
  useEffect(() => { discovery.filters().then((d) => setCats(d.categories)).catch(() => {}); }, []);
  useEffect(() => {
    let alive = true; setS((x) => ({ ...x, loading: true, error: null }));
    discovery.list(p.loc, { category: f.category, sort: f.sort, maxMinutes: f.maxMinutes, maxPrice: f.maxPrice, accepting: f.accepting ? "true" : undefined, deliverable: f.deliverable ? "true" : undefined })
      .then((d) => alive && setS({ loading: false, error: null, list: d.restaurants })).catch((e) => alive && setS({ loading: false, error: e.message, list: [] }));
    return () => { alive = false; };
  }, [p.loc?.lat, p.loc?.lng, p.loc?.pincode, f, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const list = s.list;
  return (
    <section className="ezr-sec" aria-label={title}>
      <h2>{title}</h2>
      <div className="ezr-filters">
        <label><span>Sort</span><select value={f.sort} onChange={set("sort")}><option value="relevance">Relevance</option><option value="distance">Distance</option><option value="time">Delivery time</option><option value="price">Price: low to high</option></select></label>
        <label><span>Delivery time</span><select value={f.maxMinutes} onChange={set("maxMinutes")}><option value="">Any</option><option value="20">Under 20 min</option><option value="30">Under 30 min</option><option value="45">Under 45 min</option></select></label>
        <label><span>Price for one</span><select value={f.maxPrice} onChange={set("maxPrice")}><option value="">Any</option><option value="150">Up to ₹150</option><option value="250">Up to ₹250</option><option value="400">Up to ₹400</option></select></label>
        <button type="button" aria-pressed={f.accepting} onClick={() => setF((x) => ({ ...x, accepting: !x.accepting }))}>Accepting orders now</button>
        <button type="button" aria-pressed={f.deliverable} onClick={() => setF((x) => ({ ...x, deliverable: !x.deliverable }))} disabled={!p.selected} title={p.selected ? "" : "Choose an address first"}>Delivers to me</button>
      </div>
      {cats.length > 0 && <div className="ezr-chips" role="toolbar" aria-label="Food categories">{cats.map((c) => <button key={c} type="button" aria-pressed={f.category === c} onClick={() => setF((x) => ({ ...x, category: x.category === c ? "" : c }))}>{c}</button>)}</div>}
      {s.loading && list.length === 0 && <div className="ezr-grid" role="status" aria-label="Loading restaurants">{[0, 1, 2].map((i) => <div key={i} className="ezr-skel" />)}</div>}
      {s.error && <div className="ezr-empty" role="alert"><div>📡</div><h3>{s.error}</h3><button type="button" onClick={() => setTries((n) => n + 1)}>Try again</button></div>}
      {!s.loading && !s.error && list.length === 0 && <div className="ezr-empty"><div>🍽️</div><h3>No restaurants match</h3><p>Try a different address or clear the filters.</p></div>}
      {list.length > 0 && <div className="ezr-grid">{list.map((r) => <RestaurantCard key={r.slug} r={r} />)}</div>}
    </section>
  );
}
