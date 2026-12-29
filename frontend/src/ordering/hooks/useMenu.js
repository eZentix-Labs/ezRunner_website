import { useEffect, useState, useCallback, useMemo } from "react";
import { SIGNATURE_LABEL } from "../utils/menuDisplay.js";

// Highlight tabs shown before the menu sections (same behaviour as the Zen OS customer app).
export const SPECIAL_TABS = [
  { name: SIGNATURE_LABEL, icon: "chef", test: (it) => it.isChefsPick === true },
  { name: "Popular", icon: "flame", test: (it) => it.isMostPopular === true || (it.categoryList || []).includes("Most Ordered") },
];
const specialTab = (name) => SPECIAL_TABS.find((t) => t.name === name) || null;
export const isSpecialTab = (name) => Boolean(specialTab(name));

export const isImageUrl = (s) => typeof s === "string" && /^(https?:\/\/|data:image\/|blob:|\/)/i.test(s);
export const isOutOfStock = (it) => Boolean(it.stockTracked && !it.stockAvailable);
export const discountPct = (it) => {
  const op = Number(it.originalPrice) || 0, p = Number(it.price) || 0;
  return op > p ? Math.round((1 - p / op) * 100) : 0;
};
export const rankItems = (list) =>
  [...list].sort((a, b) => (isOutOfStock(a) - isOutOfStock(b)) || ((Number(b.rating) || 0) - (Number(a.rating) || 0)) || (!!b.image - !!a.image));

const REFRESH_MS = 60 * 1000; // timed menu windows open/close during the day

/** Menu for ONE restaurant. State is per-mount (the whole tree is keyed by slug), so nothing is shared across restaurants. */
export function useMenu(api, { search = "", diet = "all" } = {}) {
  const [debounced, setDebounced] = useState(search.trim());
  useEffect(() => { const id = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(id); }, [search]);

  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [categories, setCategories] = useState([]);
  const [structure, setStructure] = useState([]);

  const load = useCallback(() => {
    let stale = false;
    setError(null);
    api.categories().then((d) => { if (!stale) setCategories(Array.isArray(d) ? d : []); }).catch(() => {});
    api.structure().then((d) => { if (!stale) setStructure(Array.isArray(d?.sections) ? d.sections : []); }).catch(() => {});
    api.menu({ search: debounced || undefined, vegOnly: diet === "veg" ? "true" : undefined })
      .then((d) => { if (!stale) setItems(Array.isArray(d) ? d : []); })
      .catch((e) => { if (!stale) setError(e.message || "Couldn't load the menu"); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [api, debounced, diet]);

  useEffect(() => load(), [load]);
  useEffect(() => {
    let cancel = null;
    const refresh = () => { if (document.visibilityState === "visible") { cancel?.(); cancel = load(); } };
    const id = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", refresh); cancel?.(); };
  }, [load]);

  const visible = useMemo(() => (items ? (diet === "nonveg" ? items.filter((it) => it.tag === "Non Veg") : items) : null), [items, diet]);

  const grouped = useMemo(() => {
    if (!visible) return [];
    const map = new Map();
    for (const it of visible) { const c = it.category || "Other"; if (!map.has(c)) map.set(c, []); map.get(c).push(it); }
    const configured = new Map(structure.map((s, i) => [s.name, i]));
    const saved = new Map(categories.map((c, i) => [c.category, i]));
    const rank = (n) => configured.get(n) ?? 1e3 + (saved.get(n) ?? 1e3);
    const sections = [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
    const specials = SPECIAL_TABS.map((t) => [t.name, visible.filter(t.test)]).filter(([, list]) => list.length);
    return [...specials, ...sections];
  }, [visible, categories, structure]);

  const categoryIcon = useCallback((name) => specialTab(name)?.icon || categories.find((x) => x.category === name)?.icon || "plate", [categories]);
  const categoryImage = useCallback((name) => {
    if (specialTab(name)) return "";
    const c = categories.find((x) => x.category === name);
    if (c?.kind === "SMART") return isImageUrl(c.categoryImageUrl) ? c.categoryImageUrl : "";
    const inCat = (items || []).filter((m) => (m.categoryList || [m.category]).includes(name));
    return [c?.categoryImageUrl, c?.categoryImage, ...inCat.map((m) => m.categoryImage), ...inCat.map((m) => m.image)].find(isImageUrl) || "";
  }, [categories, items]);
  const subcategoriesFor = useCallback((section, list) => {
    if (specialTab(section)) return [];
    const counts = new Map();
    for (const it of list || []) { const s = String(it.subcategory || "").trim(); if (s) counts.set(s, (counts.get(s) || 0) + 1); }
    const order = structure.find((s) => s.name === section)?.subcategories?.map((s) => s.name) || [];
    const rank = (n) => { const i = order.indexOf(n); return i === -1 ? 1e6 : i; };
    return [...counts.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([name, count]) => ({ name, count }));
  }, [structure]);

  return { items: visible, grouped, loading, error, reload: load, categoryImage, categoryIcon, subcategoriesFor };
}
