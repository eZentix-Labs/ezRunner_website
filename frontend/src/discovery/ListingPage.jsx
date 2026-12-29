import { useSearchParams } from "react-router-dom";
import Listing from "./Listing.jsx";
import { useI18n } from "../i18n/index.jsx";

export default function ListingPage() {
  const [sp] = useSearchParams();
  const { t } = useI18n();
  const c = sp.get("category") || "";
  return <main className="ezr-main"><Listing key={c} title={c ? t("sec.catRestaurants", { c }) : t("sec.restaurants")} presets={{ category: c }} /></main>;
}
