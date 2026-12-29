import { useState, useMemo, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAppState } from "../context/AppState.jsx";
import { useMenu, isOutOfStock, discountPct, rankItems, isSpecialTab } from "../hooks/useMenu.js";
import RestaurantHero from "../components/RestaurantHero.jsx";
import { useI18n } from "../../i18n/index.jsx";
import SearchRow from "../components/SearchRow.jsx";
import BannerCarousel from "../components/BannerCarousel.jsx";
import CategoryTiles from "../components/CategoryTiles.jsx";
import ItemCard from "../components/ItemCard.jsx";
import ItemDetailSheet from "../components/ItemDetailSheet.jsx";
import { MenuSkeleton } from "../components/ui/Skeleton.jsx";
import { EmptyState, ErrorState } from "../components/StateViews.jsx";
import Icon from "../components/ui/Icon.jsx";
import { itemAddons } from "../utils/menuDisplay.js";

export default function HomePage() {
  const nav = useNavigate();
  const { t } = useI18n();
  const { api, base, cart, addToCart, filters } = useAppState();
  const { items, grouped, loading, error, reload, categoryImage, categoryIcon } = useMenu(api, { diet: filters.diet });
  const [openItem, setOpenItem] = useState(null);
  const [bestSellers, setBestSellers] = useState([]);
  const [profile, setProfile] = useState(null);
  useEffect(() => {
    let alive = true;
    api.bestSellers().then((d) => alive && setBestSellers(d?.items || [])).catch(() => {});
    api.profile().then((d) => alive && setProfile(d?.data || null)).catch(() => {});
    return () => { alive = false; };
  }, [api]);

  const handleAdd = (item, qty = 1, notes = "", addonIds = []) => addToCart(item, qty, notes, addonIds);
  const cardProps = (item) => ({ item, qty: cart.getQty(item._id), onOpen: setOpenItem, onAdd: (i) => handleAdd(i, 1), onInc: (i) => cart.incLine(i._id), onDec: (i) => cart.removeItem(i._id) });
  const onSearch = (q) => { filters.setSearch(q); if (q) { filters.setCategory("All"); nav(`${base}/menu`, { state: { focusSearch: true } }); } };
  const pickCategory = (c) => { filters.setCategory(c); nav(`${base}/menu`); };

  const popular = useMemo(() => rankItems((items || []).filter((i) => !isOutOfStock(i))).slice(0, 8), [items]);
  const more = useMemo(() => rankItems(items || []).filter((m) => !popular.includes(m)).slice(0, 6), [items, popular]);
  const orderable = useMemo(() => (items || []).filter((i) => !isOutOfStock(i)), [items]);
  const deals = useMemo(() => orderable.filter((m) => discountPct(m) > 0).sort((a, b) => discountPct(b) - discountPct(a)), [orderable]);

  return (
    <>
      <RestaurantHero />
      <SearchRow search={filters.search} onSearch={onSearch} diet={filters.diet} onDiet={filters.setDiet} />
      {loading && !items && <MenuSkeleton withHero />}
      {!loading && error && !items && <ErrorState message={error} onRetry={reload} />}
      {items && (
        <>
          <BannerCarousel banners={profile?.banners} specials={orderable.filter((i) => i.isTodaysSpecial)} chefsPicks={orderable.filter((i) => i.isChefsPick)}
            fastItems={orderable.filter((i) => i.isFastAvailable)} bestSellers={bestSellers}
            onBrowse={() => nav(`${base}/menu`)} onAdd={(it) => (itemAddons(it).length ? setOpenItem(it) : handleAdd(it, 1))} />
          {grouped.length > 0 && <CategoryTiles names={grouped.map(([c]) => c)} active="All" onPick={pickCategory} imageFor={categoryImage} iconFor={categoryIcon} isSpecial={isSpecialTab} />}
          {items.length === 0 ? <EmptyState icon="search" title={t("menu.noItems")} sub={t("menu.tryDifferent")} /> : (
            <>
              <div className="sec-h"><h3>{t("menu.popular")}</h3><Link to={`${base}/menu`} className="link">{t("menu.viewAll")} <Icon name="arrow" /></Link></div>
              <div className="rail">{popular.map((it) => <ItemCard key={it._id} {...cardProps(it)} context="popular" />)}</div>
              {deals.length > 0 && (
                <section className="promo"><div className="tx"><div className="kick"><Icon name="flame" className="ico" />{t("menu.deals")}</div><h4>{t("menu.upTo", { n: discountPct(deals[0]) })}</h4><p>{t("menu.onItems", { n: deals.length })}</p>
                  <Link to={`${base}/menu`} className="btn-cta">{t("menu.orderNow")}<i><Icon name="arrow" /></i></Link></div></section>
              )}
              {more.length > 0 && (<><div className="sec-h"><h3>{t("menu.more")}</h3><Link to={`${base}/menu`} className="link">{t("menu.fullMenu")} <Icon name="arrow" /></Link></div>
                <div className="grid">{more.map((it) => <ItemCard key={it._id} {...cardProps(it)} />)}</div></>)}
            </>
          )}
        </>
      )}
      {openItem && <ItemDetailSheet item={openItem} onClose={() => setOpenItem(null)} onAdd={handleAdd} />}
    </>
  );
}
