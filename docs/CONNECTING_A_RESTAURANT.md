# Connecting the next restaurant

**Same API shape as Hotel KHOAI (Zen OS backend):**
1. Add an entry to `config/restaurants.json` (copy Hotel KHOAI; unique `id` = `slug`; set `apiUrlEnv`, e.g. `RESTAURANT_RESTAURANT_B_API_URL`; fill only facts you know: address, city, area, coordinates, cuisines, orderTypes, logo under `frontend/public/restaurants/<slug>/`).
2. Set that env var in `.env` (https in production) and restart the backend.
3. Set `auth.firebase` to that restaurant's **public** Firebase web config (`apiKey, authDomain, projectId, appId, messagingSenderId`) and add the ezRunner domain to that Firebase project's authorized domains. Or set `capabilities.guestOrdering: true` if its backend accepts guest orders.
4. Optional `theme`: CSS variables (e.g. `--brand`, `--accent-primary`).

**Different API:** write `backend/src/adapters/<name>.js` returning the canonical shapes (see `zenos.js`), register it in `adapters/index.js`, use `"adapter": "<name>"`. Add tests like `test/isolation.test.js`. Send me the API details and I'll write it.

## Hotel KHOAI status
- Registered, adapter `zenos`, URL from `RESTAURANT_HOTEL_KHOAI_API_URL` (local default in `.env` = `http://localhost:5000/api`; **not verified live**).
- Needed before real orders: its backend reachable; Firebase web config in the registry + ezRunner domain authorized (guest ordering is refused by that backend). Address/coordinates unknown until supplied.
- Not ported: online payment (PhonePe returns to the restaurant's own site), delivery, coupons, offers page, notifications/push, reviews, waiter call, voice order, order editing/cancel.

## Delivery requirements for a Zen OS restaurant (checked by `npm --prefix backend run check`)
- In its Admin → Profile: **Delivery service ON**, restaurant latitude/longitude, delivery range, a delivery payment method (COD and/or Online), opening hours, average delivery time, minimum order.
- Optional in `config/restaurants.json`: `delivery.pincodes` (restrict to PIN codes), `delivery.timezone`.
- Hotel KHOAI is connected to its live backend `https://zen-os-backend.onrender.com/api` (profile read verified: delivery ON, 50 km range, hours 01:00-08:55, PhonePe configured). Firebase web config comes from `RESTAURANT_HOTEL_KHOAI_FIREBASE_WEB_CONFIG` in `.env` (copied from the customer app's public config). The ezRunner domain must be in that Firebase project's *Authorized domains* (`localhost` is allowed by default).
- **Delivery fee** = `delivery.feePerKm` (25) x straight-line km from the restaurant to the pinned address, computed on the server and shown in the quote. The restaurant backend has no field for it, so: the fee is written into the order's notes for the restaurant, it is collected **in cash on delivery** together with the order total, and online payment is blocked on orders with a fee. The restaurant's own order total / rider COD amount / PhonePe amount do NOT include it until the backend supports a delivery charge.

## Online payment (PhonePe) — how it works for a Zen OS restaurant
- Payment options shown to the customer = exactly `profile.deliveryPayment.methods` of that restaurant (Cash only / Online only / both), re-read every ~10 s and re-enforced on order placement. Enable per restaurant with `capabilities.onlinePayment: true` in `config/restaurants.json` (done for Hotel KHOAI).
- Online flow: order placed as `Online` → restaurant backend creates it `AWAITING_PAYMENT` (not visible to its kitchen) → ezRunner calls its `/payments/phonepe/initiate` → customer is redirected to PhonePe's hosted page → PhonePe confirms to the restaurant's backend (signed callback) → only then does the order go to the restaurant. ezRunner never marks anything paid; its order page polls `/payments/phonepe/status/:id` (a signed PhonePe query done by the restaurant backend) and shows PAID/FAILED from that. Merchant credentials stay in the restaurant's backend only.
- **Return URL:** the restaurant backend sends the customer back to `<its CLIENT_URL>/order/<orderId>?payment=phonepe`. ezRunner serves `/order/:id` and forwards it to the right restaurant (using this device's order list). For the customer to land back on ezRunner after paying, that restaurant's `CLIENT_URL` env var must be ezRunner's public URL — a production setting on the restaurant's side that I have not touched. Until then the customer returns to the restaurant's own site; payment still completes and the ezRunner order page shows it as paid.
- The ₹25/km delivery fee is never part of the online amount; it is paid in cash to the delivery partner (stated at checkout and on the order).
