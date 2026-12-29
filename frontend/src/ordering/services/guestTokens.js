import { store } from "../../lib/storage.js";
// A guest order's proof-of-ownership token, per restaurant (never shared across restaurants).
export const guestTokens = (slug) => {
  const s = store(slug);
  const read = () => s.getJson("guestOrders", {});
  return {
    save: (id, token) => { if (id && token) s.setJson("guestOrders", { ...read(), [id]: token }); },
    get: (id) => read()[id] || null,
  };
};
export const newIdempotencyKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
