import { NavLink, useLocation } from "react-router-dom";
import { useAppState } from "../context/AppState.jsx";
import Icon from "./ui/Icon.jsx";
import { useI18n } from "../../i18n/index.jsx";

export default function BottomNav() {
  const { pathname } = useLocation();
  const { base } = useAppState();
  const { t } = useI18n();
  const tabs = [
    { to: base, label: t("nav.home"), icon: "home", end: true },
    { to: `${base}/menu`, label: t("nav.menu"), icon: "menu" },
    { to: `${base}/cart`, label: t("nav.cart"), icon: "bag" },
    { to: "/orders", label: t("nav.orders"), icon: "orders", match: (p) => p.startsWith("/orders") },
  ];
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `tab${(t.match ? t.match(pathname) : isActive) ? " active" : ""}`}>
          <span className="tab-pill"><Icon name={t.icon} /></span><span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
