import { LANGS, STRINGS } from "./strings.js";

export const KEY = "ezr.lang";
export const CODES = LANGS.map((l) => l.code);

/** Saved choice, else the browser's language when we support it, else English. */
export function detectLang(storage = typeof localStorage !== "undefined" ? localStorage : null, nav = typeof navigator !== "undefined" ? navigator : null) {
  try { const s = storage?.getItem(KEY); if (CODES.includes(s)) return s; } catch { /* storage off */ }
  const pref = String(nav?.language || "").slice(0, 2).toLowerCase();
  return CODES.includes(pref) ? pref : "en";
}

/** t(dict, lang, key, vars): the chosen language, falling back to English, then the key. {name} placeholders are filled from vars. */
export function translate(lang, key, vars) {
  const s = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`)) : s;
}
