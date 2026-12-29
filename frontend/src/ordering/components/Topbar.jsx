import { Link } from "react-router-dom";
import { useAppState } from "../context/AppState.jsx";
import { usePlatform, addressLine } from "../../lib/platform.jsx";
import Icon from "./ui/Icon.jsx";

/** Restaurant page header: back to all restaurants, the restaurant, where we're delivering, cart. */
export default function Topbar() {
  const { cart, favorites, restaurant, base } = useAppState();
  const p = usePlatform();
  return (
    <header className="topbar">
      <Link to="/" className="icon-btn" aria-label="All restaurants" title="All restaurants"><Icon name="back" /></Link>
      <div className="hello">
        <small>Delivering to</small>
        <h1>{restaurant.name}</h1>
        <button type="button" className="table-chip" onClick={p.openPicker} style={{ border: 0, cursor: "pointer" }}>
          📍 {p.selected ? addressLine(p.selected).slice(0, 34) : "Choose delivery address"} ▾
        </button>
      </div>
      <Link to={`${base}/menu`} className={`icon-btn${favorites.count > 0 ? " on" : ""}`} aria-label={`Favourite dishes${favorites.count ? ` (${favorites.count})` : ""}`}><Icon name="heart" /></Link>
      <Link to={`${base}/cart`} className="icon-btn" aria-label={`Cart, ${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"}`}>
        <Icon name="bag" />{cart.itemCount > 0 && <span className="count">{cart.itemCount}</span>}
      </Link>
    </header>
  );
}
