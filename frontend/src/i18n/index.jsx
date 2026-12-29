import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LANGS } from "./strings.js";
import { KEY, CODES, detectLang, translate } from "./core.js";

const Ctx = createContext({ lang: "en", setLang() {}, t: (k, v) => translate("en", k, v), pick: (en) => en });

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => detectLang());
  const setLang = useCallback((l) => { if (!CODES.includes(l)) return; setLangState(l); try { localStorage.setItem(KEY, l); } catch { /* storage off */ } }, []);
  useEffect(() => { document.documentElement.lang = LANGS.find((l) => l.code === lang)?.htmlLang || "en"; }, [lang]);
  const value = useMemo(() => ({
    lang, setLang,
    t: (key, vars) => translate(lang, key, vars),
    /** A name that has a Bengali form in the restaurant's data: Bengali readers get it, everyone else the default. */
    pick: (en, bn) => (lang === "bn" && bn ? bn : en),
  }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);
export { LANGS };
