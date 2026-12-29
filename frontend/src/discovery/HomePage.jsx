import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { discovery } from "../lib/api.js";
import { usePlatform, addressLine } from "../lib/platform.jsx";
import RestaurantCard from "./RestaurantCard.jsx";
import Listing from "./Listing.jsx";
import Icon from "../ui/Icon.jsx";
import { SkeletonCards, EmptyBox, ErrorBox } from "../ui/States.jsx";
import { useI18n } from "../i18n/index.jsx";

function Dish({ d }) {
  return (
    <Link to={`/r/${d.restaurant.slug}`} className="ezr-dish">
      <div className="im">{d.image ? <img src={d.image} alt="" loading="lazy" decoding="async" /> : <Icon name="plate" />}{d.discountPct ? <span className="off">{d.discountPct}% off</span> : null}</div>
      <div className="tx"><b>{d.name}</b><small>{d.restaurant.name}</small>
        <span className="pr">₹{d.price}{d.originalPrice > d.price && <s>₹{d.originalPrice}</s>}</span></div>
    </Link>
  );
}
function Section({ title, to, more, children }) {
  return <section className="ezr-sec" aria-label={title}><div className="ezr-sec-h"><h2>{title}</h2>{to && <Link to={to}>{more}</Link>}</div>{children}</section>;
}
const Rail = ({ title, items }) => (items.length ? <Section title={title}><div className="ezr-rail">{items}</div></Section> : null);
const cards = (list) => list.map((r) => <div key={r.slug} className="ezr-railcard"><RestaurantCard r={r} /></div>);

/** Every section is backed by real data and appears only when there is some: no invented ratings, offers or delivery times. */
export default function HomePage() {
  const p = usePlatform();
  const { t } = useI18n();
  const nav = useNavigate();
  const [s, setS] = useState({ loading: true, error: null, data: null });
  const [tries, setTries] = useState(0);
  const [q, setQ] = useState("");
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
    const collage = [...new Set([...(d.dishes || []).map((x) => x.image), ...d.restaurants.flatMap((r) => r.images || [])].filter(Boolean))].slice(0, 3);
    const best = (d.offers || []).reduce((m, o) => Math.max(m, o.discountPct || 0), 0);
    return { pool, popular: p.selected ? by((r) => r.distanceKm ?? 0) : pool, fast: by((r) => r.delivery.avgDeliveryMinutes).slice(0, 8), budget: by((r) => r.priceForOne).slice(0, 8), recent, collage, best };
  }, [d, p.selected, p.orders]);

  const submit = (e) => { e.preventDefault(); const v = q.trim(); if (v) nav(`/search?q=${encodeURIComponent(v)}`); };

  return (
    <main className="ezr-main">
      <section className="ezr-hero" aria-labelledby="ezr-h1">
        <div>
          <span className="ezr-hero-k"><Icon name="bike" style={{ width: 15, height: 15 }} />{t("hero.kicker")}</span>
          <h1 id="ezr-h1">{t("hero.title")}</h1>
          <p>{t("hero.sub")}</p>
          <form className="ezr-herosearch" onSubmit={submit} role="search">
            <Icon name="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.aria")} maxLength={80} enterKeyHint="search" />
            <button type="submit" aria-label={t("nav.search")}><span className="lbl">{t("nav.search")}</span><Icon name="arrow" className="ico go" /></button>
          </form>
          {!p.selected
            ? <button type="button" className="ezr-hero-loc" onClick={p.openPicker}><Icon name="pin" />{t("loc.set")}</button>
            : <div className="ezr-hero-note"><Icon name="check" style={{ width: 16, height: 16 }} />{t("hero.selected")} <button type="button" className="link-btn" style={{ color: "inherit", textDecoration: "underline", padding: 0 }} onClick={p.openPicker}>{addressLine(p.selected)}</button></div>}
        </div>
        <div className="ezr-hero-art" aria-hidden="true">
          {view?.collage.length ? (
            <div className="ezr-collage">{view.collage.map((src) => <figure key={src}><img src={src} alt="" loading="eager" /></figure>)}<img className="logo" src="/logo/logo.png" alt="" /></div>
          ) : <img className="mascot" src="/logo/logo.png" alt="" />}
        </div>
      </section>

      {view?.best > 0 && (
        <Link to="#offers" className="ezr-offerbar" onClick={(e) => { e.preventDefault(); document.getElementById("ezr-offers")?.scrollIntoView({ behavior: "smooth" }); }}>
          <div><small>{t("offers.title")}</small><h2>{t("offers.banner", { n: view.best })}</h2><p>{t("offers.bannerSub", { c: d.offers.length })}</p><span className="go">{t("offers.see")}<Icon name="arrow" style={{ width: 16, height: 16 }} /></span></div>
          <div className="thumbs" aria-hidden="true">{d.offers.filter((o) => o.image).slice(0, 3).map((o) => <span key={o._id} style={{ backgroundImage: `url(${o.image})` }} />)}</div>
        </Link>
      )}

      {s.loading && !d && <div style={{ marginTop: 34 }}><SkeletonCards n={3} /></div>}
      {s.error && <div style={{ marginTop: 34 }}><ErrorBox message={s.error} onRetry={() => setTries((n) => n + 1)} /></div>}
      {d && view && (<>
        {d.categories.length > 0 && (
          <Section title={t("sec.categories")}>
            <div className="ezr-cats" role="list">{d.categories.map((c) => (
              <button key={c.name} type="button" role="listitem" className="ezr-cat" onClick={() => nav(`/restaurants?category=${encodeURIComponent(c.name)}`)}>
                <span className="disc">{c.image ? <img src={c.image} alt="" loading="lazy" decoding="async" /> : <Icon name="plate" />}</span>
                <b>{c.name}</b>
              </button>))}</div>
          </Section>
        )}
        {p.selected && view.pool.length === 0 && <div style={{ margin: "34px 0" }}><EmptyBox icon="bike" title={t("state.noDelivery")} sub={t("state.noDeliverySub")}><button type="button" className="ezr-btn" onClick={p.openPicker}>{t("loc.change")}</button></EmptyBox></div>}
        <Rail title={t("sec.again")} items={cards(view.recent)} />
        {view.popular.length > 0 && <Section title={p.selected ? t("sec.popularNear") : t("sec.popular")} to="/restaurants" more={t("sec.seeAll")}><div className="ezr-grid">{view.popular.slice(0, 6).map((r) => <RestaurantCard key={r.slug} r={r} />)}</div></Section>}
        <Rail title={t("sec.fast")} items={cards(view.fast)} />
        <Rail title={t("sec.budget")} items={cards(view.budget)} />
        <Rail title={t("sec.dishes")} items={d.dishes.map((x) => <Dish key={`${x.restaurant.slug}${x._id}`} d={x} />)} />
        {d.offers.length > 0 && <div id="ezr-offers" style={{ scrollMarginTop: 90 }}><Rail title={t("offers.title")} items={d.offers.map((x) => <Dish key={`${x.restaurant.slug}${x._id}`} d={x} />)} /></div>}
        <section className="ezr-sec" aria-label={t("how.title")}>
          <div className="ezr-sec-h"><h2>{t("how.title")}</h2></div>
          <ul className="ezr-how" style={{ padding: 0, margin: 0 }}>
            {[1, 2, 3].map((n) => <li key={n}><span className="no">{n}</span><div><b>{t(`how.${n}`)}</b><span>{t(`how.${n}d`)}</span></div></li>)}
          </ul>
        </section>
      </>)}
      <Listing title={t("sec.all")} />
    </main>
  );
}
