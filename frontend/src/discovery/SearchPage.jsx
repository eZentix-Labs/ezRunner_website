import { useEffect, useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { discovery } from "../lib/api.js";
import { usePlatform } from "../lib/platform.jsx";
import RestaurantCard from "./RestaurantCard.jsx";
import Icon from "../ui/Icon.jsx";
import { EmptyBox, ErrorBox } from "../ui/States.jsx";
import { useI18n } from "../i18n/index.jsx";

export default function SearchPage() {
  const [sp, setSp] = useSearchParams();
  const p = usePlatform();
  const { t } = useI18n();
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
        <Icon name="search" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.aria")} autoFocus maxLength={80} />
      </form>
      {q.trim().length < 2 && <EmptyBox icon="search" title={t("state.searchTitle")} sub={t("state.searchHint")} />}
      {s.loading && <p className="ezr-note" role="status">{t("state.loading")}</p>}
      {s.error && <ErrorBox message={s.error} />}
      {d && d.restaurants.length === 0 && d.dishes.length === 0 && <EmptyBox icon="search" title={t("state.nothingFor", { q })} sub={p.selected ? "" : t("card.chooseAddress")} />}
      {d?.dishes.length > 0 && <section className="ezr-sec"><div className="ezr-sec-h"><h2>{t("sec.dishesFound")}</h2></div><div className="ezr-list">{d.dishes.map((x) => (
        <Link key={`${x.restaurant.slug}${x._id}`} to={`/r/${x.restaurant.slug}`} className="ezr-row">
          {x.image ? <img src={x.image} alt="" loading="lazy" /> : <span className="ezr-dish-ph" aria-hidden="true"><Icon name="plate" /></span>}
          <span><b>{x.name}</b><small>{x.restaurant.name}</small></span><span className="ezr-price">₹{x.price}</span></Link>))}</div></section>}
      {d?.restaurants.length > 0 && <section className="ezr-sec"><div className="ezr-sec-h"><h2>{t("sec.restaurants")}</h2></div><div className="ezr-grid">{d.restaurants.map((r) => <RestaurantCard key={r.slug} r={r} />)}</div></section>}
    </main>
  );
}
