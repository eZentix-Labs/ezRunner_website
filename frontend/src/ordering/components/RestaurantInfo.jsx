import { useEffect, useState } from "react";
import { useAppState } from "../context/AppState.jsx";
import { usePlatform } from "../../lib/platform.jsx";

/** Restaurant header card: who they are, delivery time / minimum order, and whether THEY deliver to the chosen address. */
export default function RestaurantInfo() {
  const { api, restaurant } = useAppState();
  const p = usePlatform();
  const [d, setD] = useState(null);
  const addr = p.selected;
  useEffect(() => {
    let alive = true; setD(null);
    api.deliveryCheck(addr ? { ...addr } : null).then((x) => alive && setD(x)).catch(() => alive && setD({ deliverable: false, code: "RESTAURANT_UNREACHABLE", message: "This restaurant can't be reached right now" }));
    return () => { alive = false; };
  }, [api, addr?.id, addr?.lat, addr?.lng, addr?.pincode]); // eslint-disable-line react-hooks/exhaustive-deps
  const tone = !d ? "" : d.deliverable === true && d.acceptingOrders ? "ok" : d.deliverable === null ? "" : "danger";
  return (
    <section className="card" aria-label="Restaurant info" style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      {restaurant.logo && <img src={restaurant.logo} alt="" width="56" height="56" style={{ borderRadius: 14, objectFit: "cover", flex: "none" }} />}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="card-title" style={{ marginBottom: 2 }}>{restaurant.name}</div>
        {restaurant.cuisines?.length > 0 && <div className="muted small">{restaurant.cuisines.join(" · ")}</div>}
        <div className="muted small" style={{ marginTop: 4 }}>
          {d?.avgDeliveryMinutes ? `🕒 ~${d.avgDeliveryMinutes} min` : ""}{d?.avgDeliveryMinutes && d?.minOrderAmount ? " · " : ""}{d?.minOrderAmount ? `Min order ₹${d.minOrderAmount}` : ""}{d?.feePerKm ? `${d?.avgDeliveryMinutes || d?.minOrderAmount ? " · " : ""}Delivery ₹${d.feePerKm}/km` : ""}
          {d?.openNow === false ? " · Closed now" : d?.openNow === true ? " · Open" : ""}
        </div>
        <div className={`small ${tone}`} role="status" style={{ marginTop: 6, fontWeight: 700 }}>
          {!d ? "Checking delivery…" : d.deliverable === true && d.acceptingOrders ? `✅ ${d.message}${d.distanceKm != null ? ` · ${d.distanceKm} km` : ""}` : d.deliverable === true ? `⏸ ${d.message}` : `${d.deliverable === false ? "⛔ " : "ℹ️ "}${d.message}`}
          {(!addr || d?.deliverable === null) && <> <button type="button" className="link-btn" onClick={p.openPicker}>{addr ? "Update address" : "Choose address"}</button></>}
        </div>
      </div>
    </section>
  );
}
