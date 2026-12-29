import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { usePlatform, addressLine, activeCart } from "../lib/platform.jsx";
import LocationPicker from "./LocationPicker.jsx";

/** ezRunner's own chrome: logo, delivery location, search, account, cart — plus a mobile bottom bar. */
export default function PlatformShell() {
  const p = usePlatform();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const cart = activeCart();
  const go = (e) => { e.preventDefault(); const t = q.trim(); if (t) nav(`/search?q=${encodeURIComponent(t)}`); };
  return (
    <div className="ezr">
      <header className="ezr-head">
        <Link to="/" className="ezr-brand" aria-label="ezRunner home"><span className="ezr-mark" aria-hidden="true">ez</span><span>ezRunner</span></Link>
        <button type="button" className="ezr-where" onClick={p.openPicker} aria-label="Change delivery location">
          <span aria-hidden="true">📍</span><span className="ezr-where-t"><small>Deliver to</small><b>{p.selected ? addressLine(p.selected) : "Choose your location"}</b></span><span aria-hidden="true">▾</span>
        </button>
        <form className="ezr-hsearch" onSubmit={go} role="search"><span aria-hidden="true">🔍</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for restaurant or dish" aria-label="Search food or restaurants" maxLength={80} /></form>
        <nav className="ezr-hnav" aria-label="Account">
          <Link to="/account">Log in / Account</Link>
          <Link to={cart ? `/r/${cart.slug}/cart` : "/"} className="ezr-cartbtn" aria-label={`Cart${cart ? `, ${cart.count} items` : ""}`}>🛒{cart && <span>{cart.count}</span>}</Link>
        </nav>
      </header>
      <Outlet />
      <nav className="ezr-bottom" aria-label="Main">
        <NavLink to="/" end>🏠<span>Home</span></NavLink>
        <NavLink to="/search">🔍<span>Search</span></NavLink>
        <NavLink to="/orders">🧾<span>Orders</span></NavLink>
        <NavLink to="/account">👤<span>Account</span></NavLink>
      </nav>
      {p.picker && <LocationPicker />}
    </div>
  );
}
