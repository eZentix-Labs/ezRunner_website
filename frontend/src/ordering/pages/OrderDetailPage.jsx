import { useEffect, useState } from "react";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useAppState } from "../context/AppState.jsx";
import { PAYMENT_LABEL, paymentPillClass, ACTIVE_STATUSES, formatOrderTime } from "../utils/orderStatus.js";
import { nameWithSize } from "../utils/menuDisplay.js";
import { STAGES, stageOf } from "../utils/trackingStages.js";
import { Loader, ErrorState } from "../components/StateViews.jsx";
import Button from "../components/ui/Button.jsx";
import LiveTracking from "../components/LiveTracking.jsx";
import { store } from "../../lib/storage.js";

const POLL_MS = 8000;

/** Order tracking for an order placed at THIS restaurant. Statuses come straight from its backend. */
export default function OrderDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { api, base, slug, restaurant, addLines } = useAppState();
  const fee = store(slug).getJson("fees", {})[id] || null; // ezRunner delivery fee recorded when the order was placed
  const [order, setOrder] = useState(null);
  const [delivery, setDelivery] = useState(null);
  const [error, setError] = useState(null);
  const [eta, setEta] = useState(null);
  const [paying, setPaying] = useState(false);
  const [payState, setPayState] = useState(null); // server-verified gateway state: PENDING | SUCCESS | FAILED
  const [sp] = useSearchParams();
  const returned = sp.get("payment") === "phonepe"; // the customer just came back from the PhonePe page

  useEffect(() => { let a = true; api.profile().then((d) => a && setEta(d?.data?.avgDeliveryTime || null)).catch(() => {}); return () => { a = false; }; }, [api]);
  useEffect(() => {
    let alive = true, timer;
    const tick = async () => {
      try {
        const o = await api.getOrder(id); if (!alive) return;
        setOrder(o); setError(null);
        api.getDelivery(id).then((d) => alive && setDelivery(d)).catch(() => {}); // owner-only; a guest simply has no rider details
        if (ACTIVE_STATUSES.includes(o.status)) timer = setTimeout(tick, POLL_MS);
      } catch (e) { if (!alive) return; setError(e.status === 401 ? "Please log in to view this order." : e.status === 404 || e.status === 403 ? "We couldn't find this order at this restaurant." : e.message); if (e.status === 0 || e.status >= 500) timer = setTimeout(tick, POLL_MS * 2); }
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [api, id]);

  // After paying (or while an online order waits for payment) ask the restaurant's backend — which queries PhonePe with a signed request — for the real state.
  const waitingPay = order && order.paymentMethod === "Online" && order.paymentStatus !== "PAID" && order.status !== "CANCELLED";
  useEffect(() => {
    if (!waitingPay || !restaurant.capabilities.onlinePayment) return undefined;
    let alive = true, n = 0, timer;
    const tick = async () => {
      try { const r = await api.paymentStatus(id); if (!alive) return; setPayState(r.paymentState || null); if (r.paymentState === "FAILED" || r.paymentStatus === "PAID") return; } catch { /* keep trying */ }
      if (alive && ++n < 45) timer = setTimeout(tick, returned || n < 3 ? 4000 : 10000);
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [api, id, waitingPay, returned]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !order) return <ErrorState message={error} />;
  if (!order) return <Loader label="Loading your order…" />;
  const { index, cancelled } = stageOf(order, delivery);
  const a = order.deliveryAddress;
  const awaitingPay = order.status === "AWAITING_PAYMENT";

  const reorder = async () => {
    try {
      const menu = await api.menu({}); const lines = [];
      for (const it of order.items || []) {
        const m = menu.find((x) => String(x._id) === String(it.menuItem || it.menuItemId)) || menu.find((x) => x.name === it.name);
        if (m && m.isAvailable !== false) lines.push([m, it.qty, it.notes || "", (it.addons || []).flatMap((ad) => Array(ad.qty || 1).fill(String(ad.addonId)))]);
      }
      if (!lines.length) return toast.error("These items aren't available right now.");
      if (lines.length < (order.items || []).length) toast("Some items are no longer available and were skipped.", { icon: "ℹ️" });
      addLines(lines); nav(`${base}/cart`);
    } catch (e) { toast.error(e.message); }
  };
  const payNow = async () => {
    setPaying(true);
    try { const r = await api.initiatePayment(order._id); if (r?.redirectUrl) window.location.href = r.redirectUrl; } catch (e) { toast.error(e.message); } finally { setPaying(false); }
  };

  return (
    <>
      <div className="page-h"><h2>Order #{order.orderId || order._id.slice(-6)}</h2><p>{restaurant.name} · {formatOrderTime(order.createdAt)}</p></div>

      <div className="card">
        {cancelled ? <p className="danger" style={{ margin: 0 }}><b>This order was cancelled.</b></p> : (
          <ol aria-label="Order progress" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {STAGES.map((s, i) => {
              const done = i < index || (i === index && index === 6), now = i === index && index < 6;
              return (
                <li key={s.key} aria-current={now ? "step" : undefined} style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 0", opacity: done || now ? 1 : 0.45 }}>
                  <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: "50%", display: "grid", placeItems: "center", background: done ? "var(--ok-tint)" : now ? "var(--brand-tint)" : "var(--surface-2)" }}>{done ? "✓" : s.icon}</span>
                  <span><b>{s.label}</b>{now && <span className="muted small" style={{ display: "block" }}>{i === 0 && awaitingPay ? "Waiting for payment" : "In progress"}</span>}</span>
                </li>);
            })}
          </ol>)}
        {awaitingPay && <div className="notice" role="status">Your order hasn't been sent to the restaurant yet — it is sent once payment is confirmed.</div>}
        {!cancelled && index < 6 && eta && <p className="muted small" style={{ margin: "8px 0 0" }}>⏱ Usually about {eta} min after the restaurant confirms.</p>}
        {delivery?.rider?.name && <p className="small" style={{ margin: "8px 0 0" }}>🛵 Delivery partner: <b>{delivery.rider.name}</b>{delivery.rider.phone ? <> · <a href={`tel:${delivery.rider.phone}`}>Call</a></> : null}</p>}
        {delivery?.otp && <p className="small" style={{ margin: "8px 0 0" }}>Share this code with the delivery partner on arrival: <b style={{ letterSpacing: 4, fontSize: 18 }}>{delivery.otp}</b></p>}
      </div>

      {order.orderType === "ONLINE" && !cancelled && order.status !== "AWAITING_PAYMENT" && <LiveTracking orderId={id} />}

      <div className="card">
        <div className="card-title">Delivering to</div>
        {a ? <><p style={{ margin: 0 }}><b>{a.contactName}</b>{a.contactPhone ? <span className="muted small"> · {a.contactPhone}</span> : null}</p><p className="muted small" style={{ margin: "2px 0 0" }}>{a.address}{a.landmark ? ` (near ${a.landmark})` : ""}</p></> : <p className="muted small">Address not available.</p>}
        <div className="card-title" style={{ marginTop: 12 }}>Restaurant</div>
        <p style={{ margin: 0 }}>{restaurant.name}</p>
        {(restaurant.contact?.phone) && <p className="small" style={{ margin: "2px 0 0" }}>Need help? <a href={`tel:${restaurant.contact.phone}`}>{restaurant.contact.phone}</a></p>}
      </div>

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div><div className="card-title">Payment</div>
            <span className={`status-pill ${paymentPillClass(order.paymentStatus)}`}>{PAYMENT_LABEL[order.paymentStatus] || order.paymentStatus} · {order.paymentMethod === "Cash" ? "Cash on delivery" : order.paymentMethod}</span></div>
          <div className="price lg">₹{order.paymentMethod === "Online" ? order.total : order.total + (fee?.fee || 0)}</div>
        </div>
        {order.paymentMethod === "Cash" && order.paymentStatus !== "PAID" && !cancelled && <p className="muted small" style={{ marginTop: 10 }}>💵 Please keep ₹{order.total + (fee?.fee || 0)} ready for the delivery partner.</p>}
        {order.paymentMethod === "Online" && order.paymentStatus === "PAID" && <p className="small ok" style={{ marginTop: 10 }}>✅ Payment received and confirmed.</p>}
        {waitingPay && restaurant.capabilities.onlinePayment && (<>
          {payState === "FAILED" && <div className="notice danger" role="alert">Your payment didn't go through. You haven't been charged for this order — you can try again.</div>}
          {payState !== "FAILED" && returned && <div className="notice" role="status">Confirming your payment with PhonePe… this page updates by itself.</div>}
          <Button style={{ marginTop: 12 }} onClick={payNow} disabled={paying}>{paying ? "Opening payment…" : payState === "FAILED" ? `Try again · ₹${order.total}` : `Pay ₹${order.total} with PhonePe`}</Button>
          <p className="muted tiny" style={{ marginTop: 8 }}>Marked paid only after PhonePe's confirmation reaches the restaurant — never from this page alone.</p>
        </>)}
        {order.paymentMethod === "Online" && fee?.fee > 0 && !cancelled && <p className="muted small" style={{ marginTop: 10 }}>💵 Delivery fee ₹{fee.fee} is paid in cash to the delivery partner.</p>}
      </div>

      <div className="card bill">
        {(order.items || []).map((it, i) => (<div key={i}><div className="row"><span className="muted">{nameWithSize(it.name, it.size)} ×{it.qty}</span><span>₹{it.price * it.qty}</span></div>
          {(it.addons || []).map((ad) => <div key={String(ad.addonId)} className="muted small" style={{ paddingLeft: 12 }}>+ {ad.qty > 1 ? `${ad.qty} x ` : ""}{ad.name} ₹{ad.price}</div>)}</div>))}
        <div className="sep" />
        <div className="row"><span className="muted">Subtotal</span><span>₹{order.subtotal}</span></div>
        {order.tax > 0 && <div className="row"><span className="muted">GST</span><span>₹{order.tax}</span></div>}
        {order.serviceCharge > 0 && <div className="row"><span className="muted">Service charge</span><span>₹{order.serviceCharge}</span></div>}
        {order.discount > 0 && <div className="row"><span className="muted">Discount</span><span className="ok">−₹{order.discount}</span></div>}
        {fee && <div className="row"><span className="muted">Delivery fee{fee.perKm ? ` (₹${fee.perKm}/km × ${fee.km} km)` : ""}</span><span>₹{fee.fee}</span></div>}
        <div className="row total"><span>{fee ? "Total to pay" : "Total"}</span><span>₹{order.total + (fee?.fee || 0)}</span></div>
        {fee && order.paymentMethod === "Online" && <div className="muted tiny" style={{ marginTop: 4 }}>₹{order.total} online + ₹{fee.fee} cash to the delivery partner</div>}
      </div>
      <Button variant="ghost" onClick={reorder}>↻ Reorder</Button>
      <p className="center" style={{ marginTop: 12 }}><Link to="/orders" className="link">All my orders</Link></p>
    </>
  );
}
