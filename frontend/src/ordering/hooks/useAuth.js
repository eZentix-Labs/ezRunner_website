import { useState, useCallback } from "react";
import { store } from "../../lib/storage.js";

/** This restaurant's customer login. Token + profile live under THIS restaurant's storage namespace only. */
export function useAuth(slug) {
  const s = store(slug);
  const [user, setUser] = useState(() => s.getJson("user"));
  const login = useCallback((data) => {
    s.set("token", data.token);
    const u = { _id: data._id, name: data.name, phone: data.phone };
    s.setJson("user", u); setUser(u);
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const logout = useCallback(() => { s.remove("token"); s.remove("user"); setUser(null); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return { user, isLoggedIn: !!user, login, logout, getToken: () => s.get("token") };
}
