import { useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { useI18n, LANGS } from "../i18n/index.jsx";

/** English / বাংলা / हिन्दी. Saved on this device; the whole interface (and Bengali restaurant names, when supplied) follows it. */
export default function LangSwitch({ className = "" }) {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const cur = LANGS.find((l) => l.code === lang) || LANGS[0];
  return (
    <div className={`ezr-lang ${className}`} ref={ref}>
      <button type="button" className="ezr-pill ezr-lang-btn" aria-haspopup="menu" aria-expanded={open} aria-label={`${t("nav.language")}: ${cur.label}`} onClick={() => setOpen((o) => !o)}>
        <Icon name="globe" /><span className="lbl">{cur.label}</span>
      </button>
      {open && (
        <div className="ezr-lang-menu" role="menu" aria-label={t("nav.language")}>
          {LANGS.map((l) => (
            <button key={l.code} type="button" role="menuitemradio" aria-checked={l.code === lang} lang={l.htmlLang} onClick={() => { setLang(l.code); setOpen(false); }}>
              <span>{l.label}</span>{l.code === lang && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
