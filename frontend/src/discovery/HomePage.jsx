import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { discovery } from "../lib/api.js";
import { usePlatform } from "../lib/platform.jsx";
import RestaurantCard from "./RestaurantCard.jsx";
import Listing from "./Listing.jsx";

function Dish({ d }) {
  return (
    <Link to={`/r/${d.restaurant.slug}`} className="ezr-dish">
      {d.image ? <img src={d.image} alt="" loading="lazy" /> : <span className="ezr-dish-ph" aria-hidden="true">🍽️</span>}
      <b>{d.name}</b><small>{d.restaurant.name}</small>
      <span>₹{d.price}{d.originalPrice > d.price && <s> ₹{d.originalPrice}</s>}{d.discountPct ? <em> {d.discountPct}% off</em> : null}</span>
    </Link>
  );
}
const Rail = ({ title, items }) => (items.length ? <section className="ezr-sec"><h2>{title}</h2><div className="ezr-rail">{items}</div></section> : null);
const cards = (list) => list.map((r) => <div key={r.slug} className="ezr-railcard"><RestaurantCard r={r} /></div>);

/** Sections appear only when real data backs them: nothing is fabricated (e.g. no "top rated" — restaurants share no ratings). */
export default function HomePage() {
  const p = usePlatform();
  const nav = useNavigate();
  const [s, setS] = useState({ loading: true, error: null, data: null });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true; setS((x) => ({ ...x, loading: true, error: null }));
    discovery.home(p.loc).then((d) => alive && setS({ loading: false, error: null, data: d })).catch((e) => alive && setS({ loading: false, error: e.message, data: null }));
    return () => { alive = false; };
  }, [p.loc?.lat, p.loc?.lng, p.loc?.pincode, tries]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = s.data;
  const view = useMemo(() => {
    if (!d) return null;
    const ok = d.restaurants.filter((r) => r.delivery.deliverable === true && r.delivery.acceptingOrders);
    const pool = p.selected ? ok : d.restaurants.filter((r) => r.availability === "available");
    const by = (fn) => [...pool].filter((r) => fn(r) != null).sort((a, b) => fn(a) - fn(b));
    const recent = [...new Map(p.orders.map((o) => [o.slug, o])).values()].map((o) => pool.find((r) => r.slug === o.slug)).filter(Boolean);
    return { pool, popular: p.selected ? by((r) => r.distanceKm ?? 0) : pool, fast: by((r) => r.delivery.avgDeliveryMinutes).slice(0, 8), budget: by((r) => r.priceForOne).slice(0, 8), recent };
  }, [d, p.selected, p.orders]);

  return (
    <main className="ezr-main">
      <section className="ezr-hero2">
        <h1>Order food you love, delivered to your door</h1>
        {!p.selected ? <button type="button" className="ezr-cta" onClick={p.openPicker}>📍 Set your delivery location</button> : <p>Showing restaurants that deliver to your address.</p>}
      </section>
      {s.loading && !d && <div className="ezr-grid" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="ezr-skel" />)}</div>}
      {s.error && <div className="ezr-empty" role="alert"><div>📡</div><h3>{s.error}</h3><button type="button" onClick={() => setTries((n) => n + 1)}>Try again</button></div>}
      {d && view && (<>
        {p.selected && view.pool.length === 0 && <div className="ezr-empty"><div>🛵</div><h3>No restaurant delivers to this address right now</h3><p>Try another address or PIN code.</p><button type="button" onClick={p.openPicker}>Change location</button></div>}
        <Rail title="Order it again" items={cards(view.recent)} />
        <Rail title={p.selected ? "Popular restaurants near you" : "Popular restaurants"} items={cards(view.popular.slice(0, 8))} />
        <Rail title="Fast delivery" items={cards(view.fast)} />
        <Rail title="Budget-friendly" items={cards(view.budget)} />
        <Rail title="Popular food categories" items={d.categories.map((c) => <button key={c.name} type="button" className="ezr-cat" onClick={() => nav(`/restaurants?category=${encodeURIComponent(c.name)}`)}><b>{c.name}</b><small>{c.restaurants} restaurant{c.restaurants > 1 ? "s" : ""}</small></button>)} />
        <Rail title="Recommended dishes" items={d.dishes.map((x) => <Dish key={`${x.restaurant.slug}${x._id}`} d={x} />)} />
        <Rail title="Offers & discounts" items={d.offers.map((x) => <Dish key={`${x.restaurant.slug}${x._id}`} d={x} />)} />
        <p className="ezr-note">Ratings aren't shown because restaurants haven't shared any with ezRunner yet.</p>
      </>)}
      <Listing title="All restaurants" />
    </main>
  );
}
