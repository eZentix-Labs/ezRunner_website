import { Link } from "react-router-dom";
import { usePlatform } from "../lib/platform.jsx";

const initials = (n) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** Restaurant card. Shows only facts the restaurant's backend/registry supplied; unknown values are simply omitted. */
export default function RestaurantCard({ r }) {
  const p = usePlatform();
  const d = r.delivery, saved = p.saved.includes(r.slug);
  const can = d.deliverable === true && d.acceptingOrders;
  const note = d.deliverable === false ? d.message : d.deliverable === true && !d.acceptingOrders ? "Closed right now" : d.deliverable === null ? (p.selected ? d.message : "Choose an address to check delivery") : null;
  const off = r.availability !== "available" || d.deliverable === false;
  return (
    <div className={`ezr-card${off ? " is-off" : ""}`}>
      <button type="button" className={`ezr-save${saved ? " on" : ""}`} aria-pressed={saved} aria-label={saved ? `Remove ${r.name} from saved` : `Save ${r.name}`} onClick={() => p.toggleSaved(r.slug)}>♥</button>
      <Link to={`/r/${r.slug}`} className="ezr-card-link" aria-label={`${r.name}${off ? " (not available)" : ""}`}>
        <div className="ezr-cover" style={r.cover ? { backgroundImage: `url(${r.cover})` } : undefined}>
          {r.logo ? <img className="ezr-logo" src={r.logo} alt="" loading="lazy" /> : <span className="ezr-logo ezr-logo-ph" aria-hidden="true">{initials(r.name)}</span>}
          <span className={`ezr-badge ${can ? "ok" : "off"}`}>{can ? "Delivers to you" : r.availability !== "available" ? "Unavailable" : d.deliverable === null ? "Open for delivery" : "Can't deliver"}</span>
          {r.mock && <span className="ezr-badge demo">Demo</span>}
        </div>
        <div className="ezr-body">
          <h3>{r.name}</h3>
          {(r.cuisines.length > 0 || r.topCategories.length > 0) && <p className="ezr-cuis">{(r.cuisines.length ? r.cuisines : r.topCategories).join(" · ")}</p>}
          <p className="ezr-meta">
            {d.avgDeliveryMinutes ? <span>🕒 {d.avgDeliveryMinutes} min</span> : null}
            {r.distanceKm != null ? <span>📍 {r.distanceKm} km</span> : null}
            {r.priceForOne ? <span>₹{r.priceForOne} avg dish</span> : null}
            {d.feePerKm ? <span>{d.deliveryFee != null ? `Delivery ₹${d.deliveryFee}` : `Delivery ₹${d.feePerKm}/km`}</span> : null}
            {d.minOrderAmount > 0 ? <span>Min ₹{d.minOrderAmount}</span> : null}
          </p>
          {note && <p className={`ezr-note-s ${d.deliverable === false || (d.deliverable === true && !can) ? "bad" : ""}`}>{note}</p>}
          {r.unavailableReason && <p className="ezr-note-s bad">{r.unavailableReason}</p>}
        </div>
      </Link>
    </div>
  );
}
