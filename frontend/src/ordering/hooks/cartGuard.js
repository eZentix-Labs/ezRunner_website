import { activeCart } from "../../lib/platform.jsx";
/** A cart belongs to ONE restaurant. Returns the OTHER restaurant's slug if it still holds items, else null. */
export const otherCartSlug = (slug) => { const c = activeCart(); return c && c.slug !== slug ? c.slug : null; };
