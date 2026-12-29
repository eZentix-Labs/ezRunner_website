# Existing system audit (read-only)

Source inspected: `D:\Adds_cafe\Restaurant-Management-System` (`customer/`, plus route/controller files of `restaurant-server/`). Nothing there was modified.

## Customer app (`customer/`)
React 18 + Vite, react-router, react-hot-toast, axios, socket.io-client, Firebase (phone auth + FCM). Hand-rolled CSS design system (`src/index.css`, CSS custom properties; "Warm Ivory & Terracotta"). No state library: `AppState` context composes `useCart`, `useAuth`, `useTableSession`, `useFavorites`, `useMenuFilters`, `useOrderEdit`, `useLocationGate`.

Pages: Home, Menu, Offers, Cart, Orders, OrderDetail, Help, Profile, Login, Favorites, Notifications, Track (delivery), Policy.

## Backend contract used by the customer app (single restaurant per backend)
| Purpose | Call |
|---|---|
| Profile (public, returns the WHOLE profile doc) | `GET /api/admin/restaurant/profile` → `{data}` (services, paymentOptions, phonePeEnabled, banners, latitude/longitude, dineInRange, …) |
| Menu | `GET /api/menu?search&vegOnly`, `/menu/categories`, `/menu/structure`, `/menu/best-sellers` |
| Quote / place | `POST /api/orders/quote`, `POST /api/orders` (items = `{menuItemId, qty, addonIds[], notes}`; `orderType` DINE_IN/TAKEAWAY/ONLINE; `tableNo`, `tableToken`, `guests`, `location`, `paymentMethod` Cash/Online, `couponCode`, `idempotencyKey`) |
| Read order | `GET /api/orders/:id` (JWT, or `x-guest-order-token`); `GET /api/orders/my` (JWT) |
| Table QR | `GET /api/admin/tables/:no/validate?token=` ; QR URL `/?table=N&t=TOKEN` |
| Login | Firebase phone OTP → `POST /api/auth/firebase-verify {firebaseToken,name}` → `{_id,name,phone,token}` |
| Payments | `POST /api/payments/phonepe/initiate`, `GET /api/payments/phonepe/status/:orderId` |
| Coupons / delivery / reviews / waiter calls / push | separate routes (not ported) |

Facts that shape ezRunner:
- **Ordering requires login** (the server refuses guest orders); guest tokens exist for viewing/cancelling.
- Server is authoritative for price/status/payment; client sends ids + qty only. Order status enum is a strict state machine.
- PhonePe redirects back to the restaurant's own `CLIENT_URL`, not to ezRunner → online payment is **not** enabled in ezRunner.
- Backend is single-restaurant (tenant headers were deliberately removed there), so each restaurant = its own base URL.
- Profile endpoint leaks internal fields (e.g. UPI id) → ezRunner whitelists fields.

## Not verified
Real field names for logo/address on the profile; Hotel KHOAI's live backend and Firebase web config (no credentials used; backend was not running during testing).
