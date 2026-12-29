import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { usePlatform, addressLine, activeCart } from "../lib/platform.jsx";
import LocationPicker from "./LocationPicker.jsx";
import Footer from "./Footer.jsx";
import Icon from "../ui/Icon.jsx";
import LangSwitch from "../ui/LangSwitch.jsx";
import { useI18n } from "../i18n/index.jsx";

/** ezRunner's own chrome: logo, delivery location, search, language, account, cart — plus a mobile bottom bar and the footer. */
export default function PlatformShell() {
  const p = usePlatform();
  const { t } = useI18n();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [q, setQ] = useState("");
  const cart = activeCart();
  const go = (e) => { e.preventDefault(); const s = q.trim(); if (s) nav(`/search?q=${encodeURIComponent(s)}`); };
  return (
    <div className="ezr">
      <header className="ezr-head">
        <div className="ezr-wrap ezr-head-in">
          <Link to="/" className="ezr-brand" aria-label="ezRunner"><img src="/logo/logo.png" alt="" width="42" height="42" /><span>ez<b>Runner</b></span></Link>
          <button type="button" className="ezr-where" onClick={p.openPicker} aria-label={t("loc.change")}>
            <Icon name="pin" />
            <span className="ezr-where-t"><small>{t("loc.deliverTo")}</small><b>{p.selected ? addressLine(p.selected) : t("loc.choose")}</b></span>
            <Icon name="down" className="ico down" />
          </button>
          <form className="ezr-hsearch" onSubmit={go} role="search">
            <Icon name="search" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.aria")} maxLength={80} enterKeyHint="search" />
          </form>
          <nav className="ezr-hnav" aria-label={t("nav.account")}>
            <LangSwitch />
            <Link to="/account" className="ezr-pill ezr-login"><Icon name="user" />{t("nav.login")}</Link>
            <Link to={cart ? `/r/${cart.slug}/cart` : "/"} className="ezr-pill ezr-cartbtn" aria-label={cart ? t("rest.cartAria", { n: cart.count }) : t("nav.cart")}>
              <Icon name="bag" />{cart && <span className="n">{cart.count}</span>}
            </Link>
          </nav>
        </div>
      </header>
      <Outlet />
      {(pathname === "/" || pathname === "/restaurants") && <Footer />}
      <nav className="ezr-bottom" aria-label="Main">
        <NavLink to="/" end><Icon name="home" /><span>{t("nav.home")}</span></NavLink>
        <NavLink to="/search"><Icon name="search" /><span>{t("nav.search")}</span></NavLink>
        <NavLink to="/orders"><Icon name="orders" /><span>{t("nav.orders")}</span></NavLink>
        <NavLink to="/account"><Icon name="user" /><span>{t("nav.account")}</span></NavLink>
      </nav>
      {p.picker && <LocationPicker />}
    </div>
  );
}
