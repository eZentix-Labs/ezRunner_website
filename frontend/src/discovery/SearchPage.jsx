import { useEffect, useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { discovery } from "../lib/api.js";
import { usePlatform } from "../lib/platform.jsx";
import RestaurantCard from "./RestaurantCard.jsx";

export default function SearchPage() {
  const [sp, setSp] = useSearchParams();
  const p = usePlatform();
  const q = sp.get("q") || "";
  const [text, setText] = useState(q);
  const [s, setS] = useState({ loading: false, error: null, data: null });
  useEffect(() => {
    if (q.trim().length < 2) { setS({ loading: false, error: null, data: null }); return undefined; }
    let alive = true; setS({ loading: true, error: null, data: null });
    discovery.search(p.loc, q.trim()).then((d) => alive && setS({ loading: false, error: null, data: d })).catch((e) => alive && setS({ loading: false, error: e.message, data: null }));
    return () => { alive = false; };
  }, [q, p.loc?.lat, p.loc?.lng, p.loc?.pincode]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = s.data;
  return (
    <main className="ezr-main">
      <form className="ezr-search" onSubmit={(e) => { e.preventDefault(); setSp(text.trim() ? { q: text.trim() } : {}); }} role="search">
        <span aria-hidden="true">🔍</span><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search for restaurant or dish" aria-label="Search" autoFocus maxLength={80} />
      </form>
      {q.trim().length < 2 && <div className="ezr-empty"><div>🔍</div><h3>Search food or restaurants</h3><p>Type at least 2 letters.</p></div>}
      {s.loading && <p className="ezr-note" role="status">Searching…</p>}
      {s.error && <div className="ezr-empty" role="alert"><h3>{s.error}</h3></div>}
      {d && d.restaurants.length === 0 && d.dishes.length === 0 && <div className="ezr-empty"><div>🍽️</div><h3>Nothing found for “{q}”</h3><p>{p.selected ? "Only restaurants that deliver to your address are searched." : "Choose an address to narrow results to restaurants that deliver to you."}</p></div>}
      {d?.dishes.length > 0 && <section className="ezr-sec"><h2>Dishes</h2><div className="ezr-list">{d.dishes.map((x) => (
        <Link key={`${x.restaurant.slug}${x._id}`} to={`/r/${x.restaurant.slug}`} className="ezr-row">
          {x.image ? <img src={x.image} alt="" loading="lazy" /> : <span className="ezr-dish-ph" aria-hidden="true">🍽️</span>}
          <span><b>{x.name}</b><small>{x.restaurant.name}</small></span><span className="ezr-price">₹{x.price}</span></Link>))}</div></section>}
      {d?.restaurants.length > 0 && <section className="ezr-sec"><h2>Restaurants</h2><div className="ezr-grid">{d.restaurants.map((r) => <RestaurantCard key={r.slug} r={r} />)}</div></section>}
    </main>
  );
}
