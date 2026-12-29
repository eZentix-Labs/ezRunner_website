import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePlatform } from "../lib/platform.jsx";
import { restaurantApi } from "../lib/api.js";
import { store } from "../lib/storage.js";
import { guestTokens } from "../ordering/services/guestTokens.js";
import { EmptyBox } from "../ui/States.jsx";
import { useI18n } from "../i18n/index.jsx";
import { STATUS_LABEL, formatOrderTime, ACTIVE_STATUSES } from "../ordering/utils/orderStatus.js";

/** Orders from every restaurant on this device. Each is read through ITS OWN restaurant's API client + token. */
export default function OrdersPage() {
  const p = usePlatform();
  const { t } = useI18n();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    Promise.all(p.orders.map(async (o) => {
      try {
        const api = restaurantApi(o.slug, { getToken: () => store(o.slug).get("token"), guestToken: guestTokens(o.slug).get });
        const x = await api.getOrder(o.id); return { ...o, status: x.status, total: x.total, createdAt: x.createdAt };
      } catch { return { ...o, status: null, createdAt: new Date(o.at).toISOString() }; }
    })).then((r) => alive && setRows(r));
    return () => { alive = false; };
  }, [p.orders]);
  return (
    <main className="ezr-main">
      <section className="ezr-sec"><div className="ezr-sec-h"><h2>{t("orders.title")}</h2></div>
        {!rows ? <p className="ezr-note" role="status">{t("state.loading")}</p> : rows.length === 0 ? <EmptyBox icon="orders" title={t("state.noOrders")} sub={t("state.noOrdersSub")}><Link className="ezr-btn" to="/">{t("state.findFood")}</Link></EmptyBox> : (
          <div className="ezr-list">{rows.map((o) => (
            <Link key={`${o.slug}${o.id}`} to={`/r/${o.slug}/order/${o.id}`} className="ezr-row ezr-order">
              <span><b>{o.name}</b><small>{formatOrderTime(o.createdAt)} · ₹{o.total}</small></span>
              <span className={`ezr-status${o.status && ACTIVE_STATUSES.includes(o.status) ? " live" : ""}`}>{o.status ? STATUS_LABEL[o.status] || o.status : t("orders.unavailable")}</span></Link>))}</div>)}
      </section>
    </main>
  );
}
