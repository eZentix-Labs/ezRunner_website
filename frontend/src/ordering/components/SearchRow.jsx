import { useState } from "react";
import Icon from "./ui/Icon.jsx";
import Sheet from "./ui/Sheet.jsx";
import Button from "./ui/Button.jsx";
import { VegDot } from "./ItemCard.jsx";
import { useI18n } from "../../i18n/index.jsx";

/** Search pill + veg/non-veg filter sheet (voice ordering from the original is not ported yet). */
export default function SearchRow({ search, onSearch, diet, onDiet, autoFocus }) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  return (
    <>
      <div className="search-row">
        <label className="search">
          <Icon name="search" />
          <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder={t("search.menuPlaceholder")} autoComplete="off" enterKeyHint="search" aria-label="Search menu" autoFocus={autoFocus} />
          {search && <button type="button" className="clear" onClick={() => onSearch("")} aria-label="Clear search">✕</button>}
        </label>
        <button type="button" className={`icon-btn${diet !== "all" ? " filter-on" : ""}`} onClick={() => setOpen(true)} aria-label={diet === "all" ? "Filters" : `Filters (${diet === "veg" ? "Veg only" : "Non-veg only"})`}><Icon name="filter" /></button>
      </div>
      {open && (
        <Sheet onClose={() => setOpen(false)} label="Filters">
          <h3>{t("menu.filters")}</h3>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={diet === "veg"} onClick={() => onDiet(diet === "veg" ? "all" : "veg")}><VegDot veg />{t("menu.vegOnly")}</button>
            <button type="button" className="chip" aria-pressed={diet === "nonveg"} onClick={() => onDiet(diet === "nonveg" ? "all" : "nonveg")}><VegDot veg={false} />{t("menu.nonVegOnly")}</button>
          </div>
          <Button style={{ marginTop: 18 }} onClick={() => setOpen(false)}>{t("menu.showResults")}</Button>
        </Sheet>
      )}
    </>
  );
}
