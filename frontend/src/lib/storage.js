// Every piece of per-restaurant browser state lives under its own key namespace:
//   ezr:v1:<slug>:<name>
// so one restaurant's cart, login token and guest-order tokens can never be read
// by (or leak into) another restaurant's session.
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
export const scopedKey = (slug, name) => {
  if (!SLUG_RE.test(slug || "")) throw new Error("Invalid restaurant slug");
  return `ezr:v1:${slug}:${name}`;
};
export const store = (slug) => ({
  get: (name) => { try { return localStorage.getItem(scopedKey(slug, name)); } catch { return null; } },
  set: (name, v) => { try { localStorage.setItem(scopedKey(slug, name), v); } catch { /* storage off */ } },
  remove: (name) => { try { localStorage.removeItem(scopedKey(slug, name)); } catch { /* */ } },
  getJson: (name, fallback = null) => { try { return JSON.parse(localStorage.getItem(scopedKey(slug, name))) ?? fallback; } catch { return fallback; } },
  setJson: (name, v) => { try { localStorage.setItem(scopedKey(slug, name), JSON.stringify(v)); } catch { /* */ } },
});
