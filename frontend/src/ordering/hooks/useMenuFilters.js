import { useState } from "react";
export function useMenuFilters() {
  const [search, setSearch] = useState("");
  const [diet, setDiet] = useState("all");
  const [category, setCategory] = useState("All");
  return { search, setSearch, diet, setDiet, category, setCategory, reset: () => { setSearch(""); setDiet("all"); setCategory("All"); } };
}
