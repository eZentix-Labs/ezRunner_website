import { createContext, useContext, useMemo, useState, useCallback, useEffect } from "react";
import toast from "react-hot-toast";
import { useCart } from "../hooks/useCart.js";
import { useAuth } from "../hooks/useAuth.js";
import { useFavorites } from "../hooks/useFavorites.js";
import { useMenuFilters } from "../hooks/useMenuFilters.js";
import { otherCartSlug } from "../hooks/cartGuard.js";
import SwitchCartSheet from "../components/SwitchCartSheet.jsx";
import { restaurantApi, discovery } from "../../lib/api.js";
import { scopedKey } from "../../lib/storage.js";
import { clearCartOf } from "../../lib/platform.jsx";
import { guestTokens } from "../services/guestTokens.js";

const Ctx = createContext(null);

/** Everything the ordering screens share — all of it scoped to ONE restaurant (`slug`). */
export function OrderingProvider({ restaurant, children }) {
  const slug = restaurant.slug;
  const auth = useAuth(slug);
  const cart = useCart({ storageKey: scopedKey(slug, "cart") });
  const favorites = useFavorites(slug);
  const filters = useMenuFilters();
  const tokens = useMemo(() => guestTokens(slug), [slug]);
  const api = useMemo(() => restaurantApi(slug, { getToken: auth.getToken, guestToken: tokens.get }), [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pending, setPending] = useState(null); // an add-to-cart waiting for the "replace cart?" answer
  const [otherName, setOtherName] = useState("");

  const doAdd = useCallback((lines) => { lines.forEach(([item, qty, notes, addonIds]) => cart.addItem(item, qty, notes, addonIds)); toast.success(lines.length === 1 ? `${lines[0][0].name} added to cart` : `${lines.length} items added to cart`); }, [cart]);
  /** Add lines with the single-restaurant rule: another restaurant's cart must be cleared first (with confirmation). */
  const addLines = useCallback((lines) => {
    const other = otherCartSlug(slug);
    if (!other) return doAdd(lines);
    discovery.restaurant(other).then((d) => setOtherName(d.restaurant.name)).catch(() => setOtherName(""));
    setPending({ other, lines });
  }, [slug, doAdd]);
  const addToCart = useCallback((item, qty = 1, notes = "", addonIds = []) => addLines([[item, qty, notes, addonIds]]), [addLines]);
  useEffect(() => { if (!pending) setOtherName(""); }, [pending]);
  const confirmSwitch = () => { clearCartOf(pending.other); const l = pending.lines; setPending(null); doAdd(l); };

  return (
    <Ctx.Provider value={{ restaurant, slug, base: `/r/${slug}`, api, cart, addToCart, addLines, auth, favorites, filters, tokens }}>
      {children}
      {pending && <SwitchCartSheet otherName={otherName} restaurantName={restaurant.name} onConfirm={confirmSwitch} onCancel={() => setPending(null)} />}
    </Ctx.Provider>
  );
}

export const useAppState = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAppState must be used inside <OrderingProvider>");
  return c;
};
