# ezRunner architecture

```
Browser (React)  ──/api──▶  ezRunner backend (Express, BFF)  ──▶  Adapter(slug) ──▶ Restaurant A backend
 discovery + ordering           registry · validation · rate limits      └────────▶ Restaurant B backend
```
The browser talks **only** to the ezRunner backend. Restaurant API URLs live in server env vars and are never sent to the browser.

## Registry
`config/restaurants.json` (public metadata; unknown = `null`, never invented) + one env var per restaurant for its private API URL (`apiUrlEnv`). `registry.js` validates (slug rules, https in production, no embedded credentials) and skips misconfigured entries with a warning. `publicView()` is the only shape the browser sees. `config/restaurants.mock.json` = demo restaurants, loaded only with `ENABLE_MOCK_RESTAURANTS=true` (refused in production).

## Adapter pattern
`adapters/index.js` maps `adapter` → implementation. Canonical contract = the verified Zen OS contract (see audit); another backend gets its own adapter that maps into it. Implemented: `zenos` (Hotel KHOAI), `mock`. Methods: getProfile, getMenu/Categories/Structure/BestSellers, quote, placeOrder, getOrder, getMyOrders, validateTable, firebaseVerify. Adapters are built only from the registry entry chosen by the URL slug.

## Delivery serviceability (home delivery only)
`serviceability.js` decides per restaurant + address, never from proximity alone: (1) the restaurant's backend has delivery switched on and a payment method; (2) optional registry PIN-code list (`delivery.pincodes`); (3) restaurant coordinates + `deliveryRange` configured; (4) the customer's pin is within range; (5) opening hours (`openingTime/closingTime`, timezone from registry/profile, default Asia/Kolkata) decide "accepting orders". Unknown inputs give `deliverable: null` with a reason, never `true`. The restaurant's backend re-validates on every order. No delivery fee is added (the backend's pricing has none) and no restaurant rating is shown (none is shared).

## Discovery
`/api/restaurants` (filters: category, accepting, deliverable, max minutes, max price, sort), `/api/home` (categories, recommended dishes, offers = real discounted items, from cached menu digests), `/api/search` (dishes + restaurants). Address params are only `lat, lng, pincode`.

## Order data flow
cart (per-slug storage, one active restaurant) → `POST /api/r/:slug/orders/quote` (BFF validates address + serviceability, upstream prices it, minimum order shortfall returned) → `POST .../orders` (re-checks serviceability, open hours, payment method allowed by the restaurant, minimum order; upstream re-prices) → restaurant backend as `orderType: ONLINE` with `delivery{…}`. Tracking: `GET .../orders/:id` + `GET .../delivery/orders/:id` mapped to 6 customer stages (`trackingStages.js`).

## Isolation & security
- Slug in path → registry → adapter; query/header attempts to choose another backend are ignored (tested).
- Only `Authorization` and `x-guest-order-token` are forwarded upstream; upstream 5xx details hidden; profile whitelisted.
- Browser state namespaced `ezr:v1:<slug>:*` (cart, token, user, table, guest-order tokens, favorites); a separate Firebase app per restaurant; ordering tree remounts on `key={slug}`.
- helmet, CORS allow-list, 64 kb body limit, rate limits (global, quote, orders, auth, QR), ID regexes (no path injection), no secrets in frontend.

## Environment
See `.env.example` (backend) and `frontend/.env.example` (public only). Missing/invalid values are reported at start-up; production requires CORS origins and https upstreams.
