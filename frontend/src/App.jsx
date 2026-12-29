import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { PlatformProvider, usePlatform } from "./lib/platform.jsx";
import PlatformShell from "./discovery/PlatformShell.jsx";
import HomePage from "./discovery/HomePage.jsx";
import ListingPage from "./discovery/ListingPage.jsx";
import SearchPage from "./discovery/SearchPage.jsx";
import OrdersPage from "./discovery/OrdersPage.jsx";
import AccountPage from "./discovery/AccountPage.jsx";
import LocationPicker from "./discovery/LocationPicker.jsx";
import { I18nProvider, useI18n } from "./i18n/index.jsx";

// The restaurant ordering experience loads on demand.
const OrderingApp = lazy(() => import("./ordering/OrderingApp.jsx"));

// key={slug}: a different restaurant remounts the whole ordering tree, so no state can leak between restaurants.
function RestaurantRoute() {
  const { slug } = useParams();
  const p = usePlatform();
  const { t } = useI18n();
  return (
    <>
      <Suspense fallback={<div className="ezr-boot" role="status">{t("state.openRest")}</div>}><OrderingApp key={slug} slug={slug} /></Suspense>
      {p.picker && <LocationPicker />}
    </>
  );
}

// A restaurant's payment gateway returns the customer to <its CLIENT_URL>/order/<id>?payment=phonepe (no restaurant name in it).
// If that URL points at ezRunner, find which restaurant the order belongs to from this device's own order list.
function PaymentReturn() {
  const { id } = useParams();
  const { search } = useLocation();
  const p = usePlatform();
  const o = p.orders.find((x) => x.id === id);
  return o ? <Navigate to={`/r/${o.slug}/order/${id}${search}`} replace /> : <Navigate to="/orders" replace />;
}

export default function App() {
  return (
    <I18nProvider><PlatformProvider>
      <BrowserRouter>
        <Toaster position="top-center" toastOptions={{ duration: 2500 }} />
        <Routes>
          <Route element={<PlatformShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/restaurants" element={<ListingPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/account" element={<AccountPage />} />
          </Route>
          <Route path="/order/:id" element={<PaymentReturn />} />
          <Route path="/r/:slug/*" element={<RestaurantRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </PlatformProvider></I18nProvider>
  );
}
