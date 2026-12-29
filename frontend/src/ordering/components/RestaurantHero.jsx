import { useEffect, useState } from "react";
import { useAppState } from "../context/AppState.jsx";
import { usePlatform, addressLine } from "../../lib/platform.jsx";
import Icon from "../../ui/Icon.jsx";
import { useI18n } from "../../i18n/index.jsx";
import { deliveryMessage } from "../../i18n/delivery.js";

/** Restaurant header: cover photo, who they are, delivery time / minimum order / fee, and whether THEY deliver to the chosen address.
 * Everything shown is the restaurant's own data; a missing value is left out (no ratings or times are invented).
 * Cover = the restaurant's cover, else one of its own dish photos, else a branded placeholder. */
export default function RestaurantHero() {
  const { api, restaurant } = useAppState();
  const p = usePlatform();
  const { t, pick } = useI18n();
  const [d, setD] = useState(null);
  const addr = p.selected;
  useEffect(() => {
    let alive = true; setD(null);
    api.deliveryCheck(addr ? { ...addr } : null).then((x) => alive && setD(x)).catch(() => alive && setD({ deliverable: false, code: "RESTAURANT_UNREACHABLE", message: "This restaurant can't be reached right now" }));
    return () => { alive = false; };
  }, [api, addr?.id, addr?.lat, addr?.lng, addr?.pincode]); // eslint-disable-line react-hooks/exhaustive-deps
  const cover = restaurant.cover || restaurant.images?.[0] || null;
  const name = pick(restaurant.name, restaurant.nameBn);
  const ok = d && d.deliverable === true && d.acceptingOrders;
  const tone = !d ? "" : ok ? "ok" : d.deliverable === null ? "" : "bad";
  const phone = restaurant.contact?.phone;
  return (
    <section className="rhero" aria-label={name}>
      <div className={`rhero-cover${cover ? "" : " ph"}`} style={cover ? { backgroundImage: `url(${cover})` } : undefined}>{!cover && <img src="/logo/logo.png" alt="" />}</div>
      <div className="rhero-card">
        {restaurant.logo && <img className="rhero-logo" src={restaurant.logo} alt="" width="72" height="72" />}
        <div className="rhero-main">
          <h1>{name}</h1>
          {restaurant.cuisines?.length > 0 && <p className="rhero-cuis">{restaurant.cuisines.join(" · ")}</p>}
          <ul className="rhero-facts">
            {d?.openNow === true && <li className="open"><i />{t("rest.open")}</li>}
            {d?.openNow === false && <li className="closed"><i />{t("rest.closedNow")}</li>}
            {d?.avgDeliveryMinutes ? <li><Icon name="clock" />{d.avgDeliveryMinutes} {t("card.min")}</li> : null}
            {d?.feePerKm ? <li><Icon name="bike" />{t("rest.perKm", { n: d.feePerKm })}</li> : null}
            {d?.minOrderAmount ? <li><Icon name="tag" />{t("rest.minOrder", { n: d.minOrderAmount })}</li> : null}
            {ok && d.distanceKm != null ? <li><Icon name="pin" />{t("rest.km", { n: d.distanceKm })}</li> : null}
          </ul>
        </div>
        <div className="rhero-side">
          <button type="button" className={`rhero-addr ${tone}`} onClick={p.openPicker} role="status" aria-live="polite">
            <Icon name={!d ? "clock" : ok ? "check" : d.deliverable === false ? "warning" : "pin"} />
            <span>
              {addr && <small>{addressLine(addr)}</small>}
              <b>{!d ? t("rest.checking") : deliveryMessage(t, d)}</b>
            </span>
            <em>{addr ? t("rest.updateAddress") : t("rest.choose")}</em>
          </button>
          {phone && <a className="rhero-call" href={`tel:${phone}`} aria-label={`${t("rest.callUs")} ${name}`}><Icon name="phone" />{t("rest.callUs")}</a>}
        </div>
      </div>
    </section>
  );
}
