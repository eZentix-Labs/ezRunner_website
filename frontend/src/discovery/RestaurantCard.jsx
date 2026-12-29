import { Link } from "react-router-dom";
import { usePlatform } from "../lib/platform.jsx";
import Icon from "../ui/Icon.jsx";
import { useI18n } from "../i18n/index.jsx";
import { deliveryMessage } from "../i18n/delivery.js";

const initials = (n) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** Restaurant card. Shows only facts the restaurant's backend/registry supplied; unknown values are simply omitted.
 * The picture is the restaurant's cover, else one of its own dish photos, else a branded placeholder — never stock photography. */
export default function RestaurantCard({ r }) {
  const p = usePlatform();
  const { t, pick } = useI18n();
  const d = r.delivery, saved = p.saved.includes(r.slug);
  const can = d.deliverable === true && d.acceptingOrders;
  const note = d.deliverable === false ? deliveryMessage(t, d) : d.deliverable === true && !d.acceptingOrders ? t("card.closed") : d.deliverable === null ? (p.selected ? deliveryMessage(t, d) : t("card.chooseAddress")) : null;
  const off = r.availability !== "available" || d.deliverable === false;
  const name = pick(r.name, r.nameBn);
  const photo = r.cover || r.images?.[0] || null;
  const badge = can ? ["ok", t("card.deliversToYou"), "check"] : r.availability !== "available" ? ["off", t("card.unavailable")] : d.deliverable === null ? ["open", t("card.openForDelivery")] : ["off", t("card.cantDeliver")];
  return (
    <div className={`ezr-card${off ? " is-off" : ""}`}>
      <button type="button" className={`ezr-save${saved ? " on" : ""}`} aria-pressed={saved} aria-label={saved ? t("card.unsave") : t("card.save")} onClick={() => p.toggleSaved(r.slug)}><Icon name="heart" /></button>
      <Link to={`/r/${r.slug}`} className="ezr-card-link" aria-label={`${name}${off ? ` (${t("card.unavailable")})` : ""}`}>
        <div className={`ezr-media${photo ? "" : " ph"}`}>
          {photo ? <img className="cover" src={photo} alt="" loading="lazy" decoding="async" /> : <img className="mk" src="/logo/logo.png" alt="" />}
          <span className={`ezr-badge ${badge[0]}`}>{badge[2] && <Icon name={badge[2]} />}{badge[1]}</span>
          {r.mock && <span className="ezr-badge off" style={{ left: "auto", right: 58 }}>Demo</span>}
          {r.logo ? <img className="ezr-logo" src={r.logo} alt="" loading="lazy" /> : <span className="ezr-logo ph" aria-hidden="true">{initials(r.name)}</span>}
        </div>
        <div className="ezr-body">
          <h3>{name}</h3>
          {(r.cuisines.length > 0 || r.topCategories.length > 0) && <p className="ezr-cuis">{(r.cuisines.length ? r.cuisines : r.topCategories).join(" · ")}</p>}
          <ul className="ezr-meta">
            {d.avgDeliveryMinutes ? <li><Icon name="clock" />{d.avgDeliveryMinutes} {t("card.min")}</li> : null}
            {r.distanceKm != null ? <li><Icon name="pin" />{r.distanceKm} km</li> : null}
            {r.priceForOne ? <li><Icon name="tag" />₹{r.priceForOne} {t("card.avgDish")}</li> : null}
            {d.feePerKm ? <li><Icon name="bike" />{d.deliveryFee != null ? `${t("card.delivery")} ₹${d.deliveryFee}` : `${t("card.delivery")} ₹${d.feePerKm}${t("card.perKm")}`}</li> : null}
            {d.minOrderAmount > 0 ? <li>{t("card.minOrder", { n: d.minOrderAmount })}</li> : null}
          </ul>
          {note && <p className={`ezr-note-s ${d.deliverable === false || (d.deliverable === true && !can) ? "bad" : ""}`}>{note}</p>}
          {r.unavailableReason && <p className="ezr-note-s bad">{r.unavailableReason === "Temporarily unavailable" ? t("card.tempUnavailable") : t("card.notReachable")}</p>}
        </div>
      </Link>
    </div>
  );
}
