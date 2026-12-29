import { useCenterActive } from "../hooks/useCenterActive.js";
import { useI18n } from "../../i18n/index.jsx";

/** Sticky category navigation for the menu: compact chips with dish counts ("All" first). Same selection behaviour as the
 * round tiles it complements (picking a chip narrows the menu to that section). */
export default function CategoryBar({ sections, total, active, onPick }) {
  const { t } = useI18n();
  const rowRef = useCenterActive(active);
  const chip = (name, label, n) => (
    <button key={name} type="button" className="catchip" aria-pressed={active === name} onClick={() => onPick(name)}>
      <span>{label}</span><span className="n">{n}</span>
    </button>
  );
  return (
    <nav className="catbar" aria-label={t("filter.categories")}>
      <div ref={rowRef} className="catbar-row">
        {chip("All", t("menu.allItems"), total)}
        {sections.map(([name, list]) => chip(name, name, list.length))}
      </div>
    </nav>
  );
}
