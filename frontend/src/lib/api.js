// Tiny fetch client. The browser only ever talks to the ezRunner backend (/api);
// restaurant backends are reached server-side through the adapter layer.
export const API_BASE = (import.meta.env.VITE_EZRUNNER_API_URL || "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

async function request(path, { method = "GET", query, body, headers } = {}) {
  const url = new URL(API_BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  let res;
  try { res = await fetch(url, { method, headers: { ...(body && { "content-type": "application/json" }), ...headers }, body: body && JSON.stringify(body) }); }
  catch { throw new ApiError(0, "Can't reach ezRunner — check your connection", "NETWORK"); }
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { /* */ }
  if (!res.ok) throw new ApiError(res.status, data?.message || "Something went wrong", data?.code);
  return data;
}

/** Delivery location as query params (never sends name/phone/house — only what availability needs). */
export const locQuery = (a) => (a ? { lat: a.lat, lng: a.lng, pincode: a.pincode } : {});

export const discovery = {
  home: (a) => request("/api/home", { query: locQuery(a) }),
  list: (a, query) => request("/api/restaurants", { query: { ...locQuery(a), ...query } }),
  search: (a, q) => request("/api/search", { query: { ...locQuery(a), q } }),
  filters: () => request("/api/filters"),
  restaurant: (slug, a) => request(`/api/restaurants/${encodeURIComponent(slug)}`, { query: locQuery(a) }),
};

/** Restaurant-scoped API. `getToken` / `guestToken` are bound to THAT restaurant's own storage namespace. */
export function restaurantApi(slug, { getToken, guestToken } = {}) {
  const p = (path) => `/api/r/${encodeURIComponent(slug)}${path}`;
  const auth = (extra = {}) => { const t = getToken?.(); return { ...(t && { authorization: `Bearer ${t}` }), ...extra }; };
  const owner = (id) => auth(guestToken?.(id) ? { "x-guest-order-token": guestToken(id) } : {});
  return {
    profile: () => request(p("/profile"), { headers: auth() }),
    menu: (query) => request(p("/menu"), { query, headers: auth() }),
    categories: () => request(p("/menu/categories"), { headers: auth() }),
    structure: () => request(p("/menu/structure"), { headers: auth() }),
    bestSellers: () => request(p("/menu/best-sellers"), { headers: auth() }),
    deliveryCheck: (address) => request(p("/delivery/check"), { method: "POST", body: { address } }),
    quote: (body) => request(p("/orders/quote"), { method: "POST", body, headers: auth() }),
    placeOrder: (body) => request(p("/orders"), { method: "POST", body, headers: auth() }),
    myOrders: () => request(p("/orders/my"), { headers: auth() }),
    getOrder: (id) => request(p(`/orders/${encodeURIComponent(id)}`), { headers: owner(id) }),
    getDelivery: (id) => request(p(`/delivery/orders/${encodeURIComponent(id)}`), { headers: owner(id) }),
    deliveryRoute: (id) => request(p(`/delivery/orders/${encodeURIComponent(id)}/route`), { headers: owner(id) }),
    trackingAuth: (id) => ({ slug, orderId: id, token: getToken?.() || undefined, guestToken: guestToken?.(id) || undefined }),
    initiatePayment: (orderId) => request(p("/payments/initiate"), { method: "POST", body: { orderId }, headers: owner(orderId) }),
    paymentStatus: (id) => request(p(`/payments/status/${encodeURIComponent(id)}`), { headers: owner(id) }),
    firebaseVerify: (firebaseToken, name) => request(p("/auth/firebase-verify"), { method: "POST", body: { firebaseToken, name } }),
  };
}
