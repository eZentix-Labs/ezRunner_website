import { NavLink, useLocation } from "react-router-dom";
import { useAppState } from "../context/AppState.jsx";
import Icon from "./ui/Icon.jsx";

export default function BottomNav() {
  const { pathname } = useLocation();
  const { base } = useAppState();
  const tabs = [
    { to: base, label: "Home", icon: "home", end: true },
    { to: `${base}/menu`, label: "Menu", icon: "menu" },
    { to: `${base}/cart`, label: "Cart", icon: "bag" },
    { to: "/orders", label: "Orders", icon: "orders", match: (p) => p.startsWith("/orders") },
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
