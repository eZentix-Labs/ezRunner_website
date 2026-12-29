// Device-level (NOT per-restaurant) state: saved delivery addresses, the selected one, saved restaurants, order index.
// Nothing here is a credential. Restaurant logins/carts/tokens stay in per-restaurant namespaces (lib/storage.js).
import { createContext, useContext, useState, useCallback, useMemo, useEffect } from "react";

const K = { addresses: "ezr:v1:addresses", selected: "ezr:v1:addressSelected", saved: "ezr:v1:savedRestaurants", orders: "ezr:v1:orderIndex" };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off */ } };
const uid = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const LABELS = ["Home", "Work", "Other"];
export const emptyAddress = () => ({ id: null, label: "Home", name: "", phone: "", house: "", street: "", area: "", landmark: "", city: "", state: "", pincode: "", instructions: "", lat: null, lng: null });
/** Full enough to place an order (the server re-validates every field). */
export const addressProblem = (a) => {
  if (!a) return "Choose a delivery address";
  if ((a.name || "").trim().length < 2) return "Enter the receiver's name";
  if (!/^\+?\d{10,15}$/.test(String(a.phone || "").replace(/[\s-]/g, ""))) return "Enter a valid phone number";
  if (!(a.house || "").trim()) return "Enter house / flat number";
  if ((a.area || "").trim().length < 2 && (a.street || "").trim().length < 2) return "Enter street or area";
  if ((a.city || "").trim().length < 2) return "Enter city";
  if ((a.state || "").trim().length < 2) return "Enter state";
  if (!/^\d{6}$/.test(String(a.pincode || ""))) return "Enter a valid 6-digit PIN code";
  if (!Number.isFinite(a.lat) || !Number.isFinite(a.lng)) return "Pin your location on this address";
  return null;
};
export const addressLine = (a) => [a.house, a.street, a.area, a.city].filter(Boolean).join(", ") + (a.pincode ? ` - ${a.pincode}` : "");

const Ctx = createContext(null);
export function PlatformProvider({ children }) {
  const [addresses, setAddresses] = useState(() => read(K.addresses, []));
  const [selectedId, setSelectedId] = useState(() => read(K.selected, null));
  const [saved, setSaved] = useState(() => read(K.saved, []));
  const [orders, setOrders] = useState(() => read(K.orders, []));
  const [picker, setPicker] = useState(false);
  useEffect(() => write(K.addresses, addresses), [addresses]);
  useEffect(() => write(K.selected, selectedId), [selectedId]);
  useEffect(() => write(K.saved, saved), [saved]);
  useEffect(() => write(K.orders, orders), [orders]);

  const selected = useMemo(() => addresses.find((a) => a.id === selectedId) || null, [addresses, selectedId]);
  const upsert = useCallback((a) => { const id = a.id || uid(); setAddresses((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? { ...a, id } : x)) : [...l, { ...a, id }])); setSelectedId(id); return id; }, []);
  const remove = useCallback((id) => { setAddresses((l) => l.filter((a) => a.id !== id)); setSelectedId((s) => (s === id ? null : s)); }, []);
  const toggleSaved = useCallback((slug) => setSaved((l) => (l.includes(slug) ? l.filter((s) => s !== slug) : [...l, slug])), []);
  const recordOrder = useCallback((slug, id, name, total) => setOrders((l) => [{ slug, id, name, total, at: Date.now() }, ...l.filter((o) => !(o.slug === slug && o.id === id))].slice(0, 100)), []);

  // What the browser sends for availability: coordinates + PIN only.
  const loc = selected ? { lat: selected.lat ?? undefined, lng: selected.lng ?? undefined, pincode: selected.pincode || undefined } : null;
  const value = { addresses, selected, select: setSelectedId, upsert, remove, loc, saved, toggleSaved, orders, recordOrder, picker, openPicker: () => setPicker(true), closePicker: () => setPicker(false) };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const usePlatform = () => { const c = useContext(Ctx); if (!c) throw new Error("usePlatform outside PlatformProvider"); return c; };

/** The one restaurant whose cart currently has items (a customer has a single active cart). */
export function activeCart() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const m = /^ezr:v1:([a-z0-9-]+):cart$/.exec(localStorage.key(i));
      if (!m) continue;
      const lines = JSON.parse(localStorage.getItem(localStorage.key(i)));
      if (Array.isArray(lines) && lines.length) return { slug: m[1], count: lines.reduce((s, l) => s + (l.qty || 0), 0) };
    }
  } catch { /* */ }
  return null;
}
export const clearCartOf = (slug) => { try { localStorage.removeItem(`ezr:v1:${slug}:cart`); } catch { /* */ } };
