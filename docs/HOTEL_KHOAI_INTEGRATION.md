# Hotel KHOAI integration (audit, sandbox, admin steps)

Source audited read-only: `D:\Adds_cafe\Restaurant-Management-System\restaurant-server` (nothing there was changed).

## Backend facts
| Item | Finding |
|---|---|
| Start command | `node server.js` (`npm start`), port from `process.env.PORT` (default 5000) |
| API base / health | `/api`, `GET /api/health` -> `{status:"OK", mode:"single-restaurant"}` |
| Database | ONE MongoDB from `MONGO_URI`. Its own `.env` points at a **MongoDB Atlas cloud cluster** (`mongodb+srv`, db `kalpataru_resturent_db`) with `NODE_ENV=production`. Startup **writes** (menu sections/categories) and starts background jobs (auto-send to kitchen, cancel unpaid pay-first orders, delivery tick, scheduled offer pushes, PhonePe reconciliation). It cannot be proven not to be the production database, so **it must never be started with that `.env`**. |
| Transactions | Orders/stock/KOT use MongoDB transactions -> need a replica set (your local MongoDB on :27017 is standalone, so it can't be used either) |
| CORS | Browser origins from `CLIENT_URL`; ezRunner calls server-to-server (no Origin) so CORS is not involved |
| Auth | Customer: Firebase phone OTP in the browser -> `POST /api/auth/firebase-verify {firebaseToken,name}` -> restaurant JWT. The backend verifies the ID token with its own Firebase **service account** (`FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY`, server only) |
| Menu | `GET /api/menu`, `/menu/categories`, `/menu/structure`, `/menu/best-sellers` |
| Delivery order | `POST /api/orders/quote`, `POST /api/orders` with `orderType:"ONLINE"` + `delivery{address,landmark,latitude,longitude,contactName,contactPhone}`; backend requires login and checks the pin is within `deliveryRange` |
| Delivery tracking | `GET /api/delivery/orders/:orderId` (owner JWT), statuses SEARCHING/ASSIGNED/AT_RESTAURANT/PICKED_UP/AT_CUSTOMER/DELIVERED |
| Payment | `profile.deliveryPayment.methods` (COD = `Cash`, `Online` = PhonePe, only when PhonePe env is configured on that backend) |
| "Delivery eligibility API" | **None exists.** Eligibility = profile (`services.delivery`, lat/lng, `deliveryRange`, hours) checked by ezRunner + the backend re-checks on order |

## Running Hotel KHOAI safely on port 5001 (sandbox)
`powershell -File tools\khoai-sandbox\start.ps1` (data is deleted when the process stops).
- Runs the project's own `scripts/localSandbox.js` from an **empty working directory** (the original `.env` is never read), with `SANDBOX_PORT=5001` as a process variable.
- `MONGO_URI` is replaced by a throwaway **in-memory replica set on 127.0.0.1** before anything loads (the script refuses to start otherwise); Twilio/MSG91/PhonePe/Cloudinary are blanked; Firebase admin uses a dummy key (no SMS, no push, no payments).
- Cached binaries only; nothing is downloaded or written into the original folder.
- Seeded: "Zen Sandbox Cafe" (Park Street, Kolkata 22.5526, 88.3529), 6 km range, delivery ON, 3 dishes, a customer, an admin and a rider. Payment = Cash only (PhonePe unset).
- ezRunner's own `.env` points Hotel KHOAI at the **live** API (`https://zen-os-backend.onrender.com/api`). The e2e scripts never use `.env`: each starts a private ezRunner instance on :5101 whose Hotel KHOAI URL is forced to the sandbox, so tests cannot reach the live restaurant.
- Stop: end the node process on port 5001.
- Tests (run each on a FRESH sandbox: `tools\khoai-sandboxestart.ps1`): `node tests/khoai-sandbox.e2e.mjs` -> 51 checks; `node tests/khoai-tracking.e2e.mjs` -> 28 live-GPS checks. The delivery one covers incl. order -> confirm -> preparing -> ready -> rider assign -> pickup -> OTP hand-over -> delivered.

## Enabling delivery on the real restaurant (manual — not done by ezRunner)
In the Hotel KHOAI **Admin app**:
1. **Profile -> Address & location:** set Latitude/Longitude (button "use my location" or type) and **Delivery range (m)**.
2. **Profile -> Services & preferences:** switch **Delivery** ON.
3. **Profile -> Hours:** opening/closing time and **Avg delivery time**.
4. **Profile -> Pricing & charges:** **Min order amount** (ezRunner enforces it). The backend's own delivery-fee fields are NOT applied to order totals (ezRunner's Rs 25/km is separate — see CONNECTING_A_RESTAURANT.md).
5. **Delivery -> Settings -> Delivery payment methods:** tick **Cash on Delivery** and/or **Pay online (PhonePe)** and choose the default. Online appears only if PhonePe is configured on that backend.
6. **Employees:** create at least one rider (role "delivery") who goes online in the Delivery app, otherwise jobs stay "searching".
(Live profile read on 2026-12-29: delivery ON, 50 km range, both Cash and Online, hours 01:00-08:55, PhonePe configured.)

## Firebase
- ezRunner holds only the **public web config** (`apiKey, authDomain, projectId, appId, messagingSenderId`) in `RESTAURANT_HOTEL_KHOAI_FIREBASE_WEB_CONFIG` (JSON in ezRunner's `.env`, not committed) — the same public values the customer app ships.
- Service-account credentials (`FIREBASE_PRIVATE_KEY` etc.) stay on the restaurant's backend only; ezRunner never has them. The Firebase project is not modified.
- Add the ezRunner domain to that project's *Authorized domains* (localhost is allowed by default).
- Real OTP login cannot be tested against the sandbox (its Firebase key is a dummy). It works against the live backend, which holds the real service account; test it yourself with your own phone.

## Findings fixed in ezRunner
- The restaurant backend lets a guest read an order **without** a token ("soft check"). ezRunner now refuses order/delivery/payment-status reads without a credential (401).
- COD: the rider collects the restaurant's order total (Rs 462 in the test). The ezRunner delivery fee is separate cash (see the fee note) and is not part of the rider's collect amount until the backend supports a delivery charge.
