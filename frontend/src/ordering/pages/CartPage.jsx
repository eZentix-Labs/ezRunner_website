import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import { useAppState } from "../context/AppState.jsx";
import { usePlatform, addressProblem, addressLine } from "../../lib/platform.jsx";
import { AddressForm } from "../../discovery/LocationPicker.jsx";
import CartLine, { toOrderLine } from "../components/CartLine.jsx";
import { EmptyState } from "../components/StateViews.jsx";
import Button from "../components/ui/Button.jsx";
import { newIdempotencyKey } from "../services/guestTokens.js";
import { store } from "../../lib/storage.js";
import { keyOf } from "../utils/menuDisplay.js";

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const METHOD = { Cash: ["💵", "Cash on delivery", "Pay the delivery partner when your order arrives."], Online: ["📲", "Pay online (PhonePe)", "Pay securely with PhonePe. Your order is sent to the restaurant once the payment is confirmed."] };

/** Delivery checkout. Totals, delivery rules, minimum order and payment options all come from the restaurant's backend (via ezRunner), never from this page. */
export default function CartPage() {
  const nav = useNavigate();
  const { api, base, slug, restaurant, cart, auth, tokens } = useAppState();
  const p = usePlatform();
  const addr = p.selected;
  const problem = addressProblem(addr);
  const [editing, setEditing] = useState(false);
  const [quote, setQuote] = useState(null);
  const [qState, setQState] = useState("idle"); // idle | loading | ok | blocked | error
  const [qErr, setQErr] = useState(null);
  const [method, setMethod] = useState(null);
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);

  const lines = cart.cart.map(toOrderLine);
  const sig = JSON.stringify([lines, addr && [addr.id, addr.lat, addr.lng, addr.pincode]]);
  const idemKey = useMemo(() => newIdempotencyKey(), [sig, method]); // eslint-disable-line react-hooks/exhaustive-deps — a changed cart/address is a new attempt; a retry of the same one reuses the key

  useEffect(() => {
    if (cart.itemCount === 0) return undefined;
    let live = true; setQState("loading"); setQErr(null);
    const h = setTimeout(() => {
      api.quote({ items: lines, address: addr || undefined })
        .then((d) => { if (!live) return; setQuote(d); setQState("ok"); })
        .catch((e) => { if (!live) return; setQErr(e); setQState(e.status === 0 || e.status >= 500 ? "error" : "blocked"); });
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [sig, api]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = quote?.delivery;
  const fee0 = quote?.deliveryFee || 0;
  const payable = quote ? (quote.payableTotal ?? quote.total) : null;
  const online = method === "Online";
  const noFeeYet = d?.feePerKm && quote?.deliveryFee == null; // fee needs the distance, i.e. a pinned address
  const methods = (d?.paymentMethods?.length ? d.paymentMethods : ["Cash"]).filter((m) => m === "Cash" || (m === "Online" && restaurant.capabilities.onlinePayment));
  useEffect(() => { if (!methods.includes(method)) setMethod(methods[0] || null); }, [methods.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const needsLogin = !restaurant.capabilities.guestOrdering && !auth.isLoggedIn;
  const blocker = problem ? problem
    : qState === "loading" ? "Checking delivery and prices…"
    : qState === "blocked" ? qErr.message
    : qState === "error" ? "We couldn't reach the restaurant — please try again in a moment"
    : d && d.deliverable !== true ? d.message
    : d && !d.acceptingOrders ? `${restaurant.name} is closed right now`
    : d?.minOrderShortfall > 0 ? `Add ${rupees(d.minOrderShortfall)} more to reach the ₹${d.minOrderAmount} minimum order`
    : !method ? "No payment method is available" : null;

  const place = async () => {
    if (needsLogin) { nav(`${base}/login`, { state: { from: `${base}/cart` } }); return; }
    if (blocker || placingRef.current) return;
    placingRef.current = true; setPlacing(true);
    try {
      const order = await api.placeOrder({ items: cart.cart.map((c) => ({ ...toOrderLine(c), notes: c.notes })), address: addr, paymentMethod: method, idempotencyKey: idemKey });
      if (order.guestAccessToken) tokens.save(order._id, order.guestAccessToken);
      const fee = quote?.deliveryFee || 0, payable = quote?.payableTotal ?? order.total;
      if (fee) { const s = store(slug); s.setJson("fees", { ...s.getJson("fees", {}), [order._id]: { fee, perKm: d?.feePerKm, km: d?.distanceKm } }); }
      p.recordOrder(slug, order._id, restaurant.name, payable);
      cart.clearCart();
      if (order.status === "AWAITING_PAYMENT" || method === "Online") {
        try { const pay = await api.initiatePayment(order._id); if (pay?.redirectUrl) { window.location.href = pay.redirectUrl; return; } }
        catch (e) { toast.error(`${e.message} — you can retry payment from your order page.`); }
      } else toast.success(`Order ${order.orderId || ""} placed!`);
      nav(`${base}/order/${order._id}`, { replace: true });
    } catch (e) {
      if (e.status === 401) { auth.logout(); toast.error("Your login expired — please log in again."); nav(`${base}/login`, { state: { from: `${base}/cart` } }); }
      else toast.error(e.message || "Couldn't place your order. Please try again.");
    } finally { placingRef.current = false; setPlacing(false); }
  };

  if (cart.itemCount === 0) return <EmptyState icon="🛒" title="Your cart is empty" sub="Add something tasty from the menu" action={<Link to={`${base}/menu`} className="btn btn-primary">Browse menu</Link>} />;

  return (
    <>
      <div className="page-h"><h2>Your cart</h2><p>from {restaurant.name}</p></div>

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div className="card-title" style={{ margin: 0 }}>Deliver to</div>
          <button type="button" className="link-btn small" onClick={p.openPicker}>{addr ? "Change" : "Choose"}</button>
        </div>
        {addr && !editing ? (
          <>
            <p style={{ margin: "6px 0 0" }}><b>{addr.label}{addr.name ? ` · ${addr.name}` : ""}</b>{addr.phone ? <span className="muted small"> · {addr.phone}</span> : null}</p>
            <p className="muted small" style={{ margin: "2px 0 0" }}>{addressLine(addr)}</p>
            {problem && <p className="small danger" style={{ margin: "8px 0 0" }}>{problem}. <button type="button" className="link-btn" onClick={() => setEditing(true)}>Complete address</button></p>}
            {!problem && <button type="button" className="link-btn small" style={{ marginTop: 6 }} onClick={() => setEditing(true)}>Edit address</button>}
          </>
        ) : editing ? (
          <div style={{ marginTop: 8 }}><AddressForm mode="full" initial={addr || {}} submitLabel="Save & use this address" onCancel={() => setEditing(false)} onSave={(a) => { p.upsert(a); setEditing(false); }} /></div>
        ) : <p className="muted small" style={{ margin: "6px 0 0" }}>Choose where to deliver this order.</p>}
      </div>

      <div className="card">{cart.cart.map((line) => <CartLine key={keyOf(line)} line={line} cart={cart} />)}</div>

      <div className="card bill" aria-busy={qState === "loading"}>
        {!quote ? <p className="muted small" style={{ margin: 0 }}>{qState === "error" ? "Couldn't calculate your total right now." : qState === "blocked" ? qErr?.message : "Calculating your total…"}</p> : (
          <>
            <div className="row"><span className="muted">Item total</span><span>{rupees(quote.subtotal)}</span></div>
            {quote.discount > 0 && <div className="row"><span className="muted">Discount</span><span className="ok">−{rupees(quote.discount)}</span></div>}
            {quote.tax > 0 && <div className="row"><span className="muted">GST{quote.gstRate ? ` (${quote.gstRate}%)` : ""}</span><span>{rupees(quote.tax)}</span></div>}
            {quote.serviceCharge > 0 && <div className="row"><span className="muted">Service charge</span><span>{rupees(quote.serviceCharge)}</span></div>}
            {quote.deliveryFee != null && <div className="row"><span className="muted">Delivery fee{d?.feePerKm ? ` (₹${d.feePerKm}/km × ${d.distanceKm} km)` : ""}</span><span>{rupees(quote.deliveryFee)}</span></div>}
            <div className={`row total${qState === "loading" ? " stale" : ""}`}><span>Total payable</span><span>{rupees(payable)}</span></div>
            {online && fee0 > 0 && (<>
              <div className="row"><span>Pay now online (PhonePe)</span><span><b>{rupees(quote.total)}</b></span></div>
              <div className="row"><span>Pay in cash to the delivery partner</span><span><b>{rupees(fee0)}</b></span></div>
            </>)}
            {!online && fee0 > 0 && <p className="muted tiny" style={{ margin: "6px 0 0" }}>Delivery fee is paid in cash on delivery, together with the order total.</p>}
            {online && fee0 > 0 && <p className="muted tiny" style={{ margin: "6px 0 0" }}>The delivery fee isn't part of the online payment — it's paid in cash to the delivery partner.</p>}
            {noFeeYet && <p className="muted tiny" style={{ margin: "6px 0 0" }}>Delivery fee: ₹{d.feePerKm}/km — shown once your address is set.</p>}
            <p className="muted tiny" style={{ margin: "6px 0 0" }}>Amount confirmed by {restaurant.name}.{d?.avgDeliveryMinutes ? ` Usually delivers in about ${d.avgDeliveryMinutes} min.` : ""}</p>
          </>)}
      </div>

      <div role="radiogroup" aria-label="Payment method">
        {methods.map((m) => (
          <button key={m} type="button" role="radio" className="opt" aria-checked={method === m} onClick={() => setMethod(m)}>
            <span className="ic">{METHOD[m][0]}</span><span><b>{METHOD[m][1]}</b><span className="muted small">{METHOD[m][2]}</span></span>
          </button>))}
      </div>

      {blocker && <div className="notice" role="status">{blocker}</div>}
      <Button style={{ marginTop: 8 }} onClick={place} disabled={needsLogin ? false : Boolean(blocker) || placing}>
        {needsLogin ? "Log in to place order" : placing ? "Placing order…" : online ? `Pay${quote ? ` ${rupees(quote.total)}` : ""} online & place order` : `Place order${quote ? ` · ${rupees(payable)}` : ""}`}
      </Button>
      <p className="muted small center" style={{ marginTop: 10 }}>Your order goes to {restaurant.name} only.</p>
    </>
  );
}
