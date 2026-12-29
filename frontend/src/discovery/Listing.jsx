import { useEffect, useState } from "react";
import { discovery } from "../lib/api.js";
import { usePlatform } from "../lib/platform.jsx";
import RestaurantCard from "./RestaurantCard.jsx";
import { SkeletonCards, EmptyBox, ErrorBox } from "../ui/States.jsx";
import { useI18n } from "../i18n/index.jsx";

/** Filterable restaurant listing (Home and /restaurants). Filters only offer what the data can support (no ratings exist yet). */
export default function Listing({ title, presets = {} }) {
  const p = usePlatform();
  const { t } = useI18n();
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
      <div className="ezr-sec-h"><h2>{title}</h2></div>
      <div className="ezr-filters">
        <label><span>{t("filter.sort")}</span><select value={f.sort} onChange={set("sort")}><option value="relevance">{t("filter.relevance")}</option><option value="distance">{t("filter.distance")}</option><option value="time">{t("filter.time")}</option><option value="price">{t("filter.price")}</option></select></label>
        <label><span>{t("filter.time")}</span><select value={f.maxMinutes} onChange={set("maxMinutes")}><option value="">{t("filter.any")}</option><option value="20">≤ 20 {t("card.min")}</option><option value="30">≤ 30 {t("card.min")}</option><option value="45">≤ 45 {t("card.min")}</option></select></label>
        <label><span>{t("filter.priceForOne")}</span><select value={f.maxPrice} onChange={set("maxPrice")}><option value="">{t("filter.any")}</option><option value="150">≤ ₹150</option><option value="250">≤ ₹250</option><option value="400">≤ ₹400</option></select></label>
        <button type="button" className="ezr-fbtn" aria-pressed={f.accepting} onClick={() => setF((x) => ({ ...x, accepting: !x.accepting }))}>{t("filter.accepting")}</button>
        <button type="button" className="ezr-fbtn" aria-pressed={f.deliverable} onClick={() => setF((x) => ({ ...x, deliverable: !x.deliverable }))} disabled={!p.selected} title={p.selected ? "" : t("card.chooseAddress")}>{t("filter.deliversToMe")}</button>
      </div>
      {cats.length > 0 && <div className="ezr-chips" role="toolbar" aria-label={t("filter.categories")}>{cats.map((c) => <button key={c} type="button" aria-pressed={f.category === c} onClick={() => setF((x) => ({ ...x, category: x.category === c ? "" : c }))}>{c}</button>)}</div>}
      {s.loading && list.length === 0 && <SkeletonCards n={3} />}
      {s.error && <ErrorBox message={s.error} onRetry={() => setTries((n) => n + 1)} />}
      {!s.loading && !s.error && list.length === 0 && <EmptyBox icon="store" title={t("state.noMatch")} sub={t("state.noMatchSub")} />}
      {list.length > 0 && <div className="ezr-grid">{list.map((r) => <RestaurantCard key={r.slug} r={r} />)}</div>}
    </section>
  );
}
