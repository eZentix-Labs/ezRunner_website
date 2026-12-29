import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { usePlatform } from "../lib/platform.jsx";
import { discovery } from "../lib/api.js";
import { OrderingProvider, useAppState } from "./context/AppState.jsx";
import Topbar from "./components/Topbar.jsx";
import BottomNav from "./components/BottomNav.jsx";
import CartBar from "./components/CartBar.jsx";
import { Loader, ErrorState } from "./components/StateViews.jsx";
import HomePage from "./pages/HomePage.jsx";
import MenuPage from "./pages/MenuPage.jsx";
import CartPage from "./pages/CartPage.jsx";
import OrderDetailPage from "./pages/OrderDetailPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";

function Shell() {
  const { pathname } = useLocation();
  const { cart, restaurant, base } = useAppState();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { const prev = document.title; document.title = `${restaurant.name} · ezRunner`; return () => { document.title = prev; }; }, [restaurant.name]);
  const isLogin = pathname.endsWith("/login");
  const showCartBar = !isLogin && cart.itemCount > 0 && [base, `${base}/menu`].includes(pathname.replace(/\/$/, ""));
  return (
    <div className={`app${showCartBar ? " has-cart" : ""}`} style={restaurant.theme}>
      {!isLogin && <Topbar />}
      <main className="view">
        <Routes>
          <Route index element={<HomePage />} />
          <Route path="menu" element={<MenuPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="order/:id" element={<OrderDetailPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="*" element={<Navigate to="" replace />} />
        </Routes>
      </main>
      {showCartBar && <CartBar />}
      {!isLogin && <BottomNav />}
    </div>
  );
}

/** One restaurant's ordering experience. Mounted with key={slug} (see App.jsx), so a different
 * restaurant is a brand-new tree: separate cart, session, menu and API client. */
export default function OrderingApp({ slug }) {
  const { loc } = usePlatform();
  const [state, setState] = useState({ loading: true, restaurant: null, error: null });
  useEffect(() => {
    let alive = true;
    discovery.restaurant(slug, loc)
      .then((d) => alive && setState({ loading: false, restaurant: d.restaurant, error: null }))
      .catch((e) => alive && setState({ loading: false, restaurant: null, error: e }));
    return () => { alive = false; };
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state.loading) return <div className="app"><Loader label="Opening restaurant…" /></div>;
  if (state.error) {
    return (
      <div className="app"><ErrorState message={state.error.status === 404 ? "We couldn't find that restaurant" : state.error.message} />
        <p className="center"><a className="btn btn-primary" style={{ display: "inline-flex", width: "auto", padding: "0 22px" }} href="/">See all restaurants</a></p></div>
    );
  }
  return <OrderingProvider restaurant={state.restaurant}><Shell /></OrderingProvider>;
}
