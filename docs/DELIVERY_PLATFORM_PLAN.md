# Plan: ezRunner as a home-delivery-only platform

## Findings (read-only audit of the Zen OS backend)
- Delivery order = `orderType: "ONLINE"` + `delivery {address, landmark, latitude, longitude, contactName, contactPhone}`. The backend REQUIRES a GPS pin and checks distance ≤ `deliveryRange` (metres) from the restaurant's `latitude/longitude`. It has **no PIN-code serviceability**, and `services.delivery` is **false by default**.
- Profile has `avgDeliveryTime`, `minOrderAmount`, `deliveryBaseFee`, `deliveryFeePerKm`, `freeDeliveryAbove`, `openingTime/closingTime` — but the order pricing (`utils/pricing.js`) does **not** apply a delivery fee or enforce a minimum order. ezRunner therefore never adds a delivery charge to the total (it would not match what the restaurant bills); it enforces the configured minimum itself and documents the gap.
- Delivery payment: `profile.deliveryPayment.methods` (COD = `Cash`, `Online` via PhonePe). Online redirects back to that restaurant's `CLIENT_URL`, not ezRunner.
- Delivery tracking: `GET /api/delivery/orders/:orderId` (owner JWT) and `GET /api/delivery/track/:token`. Real statuses SEARCHING → ASSIGNED → AT_RESTAURANT → PICKED_UP → AT_CUSTOMER → DELIVERED. Rider GPS exists only while a rider is assigned.
- No restaurant rating, no per-restaurant delivery fee in orders, no restaurant geocoder.

## Changes
1. Remove DINE_IN/TAKEAWAY/table/QR-table everywhere (backend validation, registry, UI).
2. Serviceability engine (BFF): delivery enabled → registry PIN-code list (optional) → restaurant coordinates+range → customer pin → open hours → backend re-validates on order.
3. Delivery-only order input (full address, pin required), minimum-order check, payment methods from the restaurant's own config.
4. Discovery: delivery location, `/api/home` (cards + dishes + categories + offers from real menus), search food/restaurants, filters/sorting; sections only where data really exists (no fake ratings).
5. Single-restaurant cart with a switch confirmation; saved addresses (Home/Work/Other, device-local); recently ordered.
6. Order tracking with 6 customer stages mapped from real order + delivery statuses; reorder.
7. Mock restaurants A/B get delivery behaviour (zones, payment, status lifecycle) for tests.
8. Diagnostics for "wrong server on the URL" (non-API responses) — e.g. port 5000 taken by another project.
