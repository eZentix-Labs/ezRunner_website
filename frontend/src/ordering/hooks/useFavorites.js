import { useState, useCallback, useEffect, useRef } from "react";
import { scopedKey } from "../../lib/storage.js";

export function useFavorites(slug) {
  const key = scopedKey(slug, "favorites");
  const [ids, setIds] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(key)) || []); } catch { return new Set(); } });
  const hydrated = useRef(false);
  useEffect(() => { if (!hydrated.current) { hydrated.current = true; return; } try { localStorage.setItem(key, JSON.stringify([...ids])); } catch { /* */ } }, [ids, key]);
  const toggle = useCallback((id) => setIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  return { ids, toggle, isFavorite: useCallback((id) => ids.has(id), [ids]), count: ids.size };
}
