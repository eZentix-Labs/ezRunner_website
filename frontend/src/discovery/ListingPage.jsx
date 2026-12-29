import { useSearchParams } from "react-router-dom";
import Listing from "./Listing.jsx";

export default function ListingPage() {
  const [sp] = useSearchParams();
  const c = sp.get("category") || "";
  return <main className="ezr-main"><Listing key={c} title={c ? `${c} restaurants` : "Restaurants"} presets={{ category: c }} /></main>;
}
