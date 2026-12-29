import { Link } from "react-router-dom";
import { useAppState } from "../context/AppState.jsx";
import { usePlatform, addressLine } from "../../lib/platform.jsx";
import Icon from "./ui/Icon.jsx";
import LangSwitch from "../../ui/LangSwitch.jsx";
import { useI18n } from "../../i18n/index.jsx";

/** Restaurant page header: back to all restaurants, the restaurant, language, favourites, cart. */
export default function Topbar() {
  const { cart, favorites, restaurant, base } = useAppState();
  const p = usePlatform();
  const { t, pick } = useI18n();
  return (
    <header className="topbar">
      <Link to="/" className="icon-btn" aria-label={t("nav.allRestaurants")} title={t("nav.allRestaurants")}><Icon name="back" /></Link>
      <div className="hello">
        {restaurant.logo && <img className="tb-logo" src={restaurant.logo} alt="" width="32" height="32" />}
        <b className="tb-name">{pick(restaurant.name, restaurant.nameBn)}</b>
      </div>
      <button type="button" className="table-chip tb-addr" onClick={p.openPicker}>
        <Icon name="pin" />{p.selected ? addressLine(p.selected) : t("rest.chooseAddress")}<Icon name="down" />
      </button>
      <LangSwitch className="tb-lang" />
      <Link to={`${base}/menu`} className={`icon-btn${favorites.count > 0 ? " on" : ""}`} aria-label={`${t("rest.favourites")}${favorites.count ? ` (${favorites.count})` : ""}`}><Icon name="heart" /></Link>
      <Link to={`${base}/cart`} className="icon-btn" aria-label={t("rest.cartAria", { n: cart.itemCount })}>
        <Icon name="bag" />{cart.itemCount > 0 && <span className="count">{cart.itemCount}</span>}
      </Link>
    </header>
  );
}
