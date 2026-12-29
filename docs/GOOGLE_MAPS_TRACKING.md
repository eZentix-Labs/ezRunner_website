# Live delivery tracking (Google Maps)

## What the customer sees
On the order page of a home-delivery order: an interactive Google Map with the restaurant pin, the customer's delivery pin and - **only when the restaurant's backend has a real rider with a real GPS fix** - the rider. The rider marker glides between two real consecutive fixes; it never moves on its own and is never shown before a rider is assigned and has reported a location. Also shown: order/delivery stage, rider name + call link (from the backend), last-update time ("updated 20s ago"), route line and Google arrival-time estimate (when the Routes key is configured), and clear messages for: no rider yet, rider assigned but no GPS yet, offline/reconnecting, stale location (> `TRACK_STALE_SECONDS`), upstream interruption, tracking ended, map not configured / Google error (live status still shown, no map).

## Architecture (all verified against the Hotel KHOAI code, read-only)
```
Rider app (Android foreground service, GPS every ~10 s, disk queue, batch upload every ~15 s)
   -> POST /api/delivery/me/locations   [restaurant backend: rider JWT, role check, only while the rider has an ACTIVE job,
                                          validation of coordinates / timestamps, stores lastLocation, returns tracking:false when idle]
   -> restaurant backend socket room for that delivery (event delivery:location_updated), joined with the delivery's SIGNED tracking token
   -> ezRunner Tracking Service (backend/src/tracking): subscribes server-side per delivery, validates + orders + plausibility-filters fixes,
        authorizes every customer socket against the restaurant backend (owner JWT / guest token), relays to that order's room only
   -> Socket.IO namespace /tracking -> customer's browser -> Google Map
```
* **Rider GPS API: already exists** in the restaurant backend (location batches, assignment, online status, order-to-rider mapping via DeliveryJob, timestamps, `lastLocation`). **The rider app already reports GPS** (see below). **No change to the original project is needed.** ezRunner deliberately exposes **no** rider-location endpoint.
* Rider app compatibility (`delivery-app`, React Native, Android): `LocationTrackingService` is a foreground service of type location with a persistent notification (transparent to the rider), `ACCESS_FINE_LOCATION` requested in the app, **no background-location permission** (foreground service only; the OS keeps it alive while the notification shows). Starts only for an active delivery and stops when the server answers `tracking:false`. Points are queued on disk and uploaded in batches, so network drops lose nothing. iOS: the repo has an `ios/` folder but only the Android service is implemented - **iOS riders are not covered**.
* Customer channel security: the socket is admitted only after the restaurant backend confirms the caller owns the order; rooms are keyed by restaurant + order; the client cannot choose rooms or send coordinates (no handler exists); OTP and tracking tokens never travel on the channel; upstream events for another job are dropped; connections per IP are capped; after DELIVERED/FAILED/CANCELLED (or link expiry) the service sends `ended`, closes the upstream subscription and disconnects.
* Route/ETA: `GET /api/r/:slug/delivery/orders/:id/route` (owner-authorized, rate-limited, cached ~25 s, only called when a real rider fix exists, Routes API `TWO_WHEELER` + `TRAFFIC_AWARE`) using the **server** key. No key or Google error -> `available:false` + reason; nothing is estimated or drawn.
* Stages: placed -> restaurant confirmed -> preparing -> ready for delivery -> rider assigned -> out for delivery (backend `PICKED_UP`; `AT_CUSTOMER` = "arrived") -> delivered. The backend has no separate "picked up" and "on the way" states, so they are one stage.

## Known backend defect (original project, not modified)
`sanitizeLocationBatch` spreads a Mongoose document (`{...previous}`), so its speed check **between requests** never triggers (a 200 km jump 1.5 s later was accepted; within one batch it is rejected). ezRunner therefore filters physically impossible jumps (> 70 m/s) itself, on live events and on snapshots. Recommended fix in the restaurant backend: use `previous.toObject()`.

## Google Cloud setup
1. Create/choose a Google Cloud project and **enable billing** (Maps Platform requires it; unbilled keys show "development purposes only"/fail with `AUTH_FAILURE`).
2. **APIs & Services -> Library**: enable **Maps JavaScript API** and **Routes API** (Geocoding API is *not* used; address pins come from the device GPS). 
3. Create **two** API keys (Credentials):
   * **Browser key** -> `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env`. *Application restriction:* Websites (HTTP referrers) - e.g. `https://ezrunner.example.com/*` (and `http://localhost:5200/*` for development). *API restriction:* Maps JavaScript API only.
   * **Server key** -> `GOOGLE_MAPS_SERVER_API_KEY` in `backend/.env`/hosting secrets. *Application restriction:* IP addresses (your server's outbound IPs). *API restriction:* Routes API only.
   Never use an unrestricted key; never commit keys.
4. **Billing -> Budgets & alerts**: set a monthly budget with alerts (e.g. 50/90/100 %); in **APIs & Services -> Quotas** set daily caps for Routes API (compute routes) and Maps JavaScript map loads; watch **Metrics** weekly.
5. Cost control built in: route requests only for real rider positions, re-requested only after >100 m or 45 s, cached 25 s server-side.

## Run / test
* Dev: add the browser key to `frontend/.env`, optionally the server key to `.env`, restart; open an order that is out for delivery.
* `npm test` - backend (47) + frontend (18) automated tests (mock coordinates only).
* `node tests/khoai-tracking.e2e.mjs` - real rider GPS through the real Hotel KHOAI backend code (isolated sandbox), see `docs/HOTEL_KHOAI_INTEGRATION.md`.
* Production reminder: serve ezRunner behind one origin (or set `VITE_EZRUNNER_API_URL` and `CORS_ORIGINS`) and make sure your proxy forwards WebSockets for `/socket.io`.
