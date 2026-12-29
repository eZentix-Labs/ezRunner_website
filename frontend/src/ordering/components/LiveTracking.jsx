import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useAppState } from "../context/AppState.jsx";
import { API_BASE } from "../../lib/api.js";
import { createMapsLoader } from "../../lib/googleMapsLoader.js";
import { connectTracking } from "../../lib/trackingClient.js";
import { toMapIcon } from "../../lib/mapMarkers.js";
import { decodePolyline, toLatLng, lerpPoint, glideMs, ageSeconds, isStale, agoText, etaText, shouldRefreshRoute, boundsOf, insideBounds, haversineMeters } from "../../lib/trackingMath.js";

const mapsLoader = createMapsLoader({ key: import.meta.env.VITE_GOOGLE_MAPS_API_KEY });
const MAPS_MESSAGE = {
  NO_KEY: "The map isn't configured yet, so you're seeing live status without a map.",
  AUTH_FAILURE: "Google Maps rejected the request, so the map can't be shown. Live status below is still real-time.",
  SCRIPT_ERROR: "Couldn't load Google Maps (network problem?). Live status below is still real-time.",
  TIMEOUT: "Google Maps is taking too long to load. Live status below is still real-time.",
};

/** Google Map with the restaurant, the customer's pin and — only when a real fix exists — the rider. Moves the rider marker by gliding
 * between REAL consecutive fixes; it never moves without a new fix, and never invents a position. */
function TrackingMap({ maps, restaurantPt, customerPt, rider, routePath }) {
  const el = useRef(null), st = useRef({});
  const [userMoved, setUserMoved] = useState(false);

  useEffect(() => {                                   // create the map once
    const center = customerPt || restaurantPt || { lat: 20.59, lng: 78.96 };
    const map = new maps.Map(el.current, { center, zoom: 14, disableDefaultUI: true, zoomControl: true, gestureHandling: "greedy", clickableIcons: false });
    st.current.map = map;
    map.addListener("dragstart", () => setUserMoved(true));
    return () => { st.current.raf && cancelAnimationFrame(st.current.raf); st.current = {}; };
  }, [maps]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {                                   // static markers
    const s = st.current;
    const put = (key, pt, icon, title) => { if (!pt) { s[key]?.setMap(null); s[key] = null; return; } if (!s[key]) s[key] = new maps.Marker({ map: s.map, position: pt, icon: toMapIcon(maps, icon), title }); else s[key].setPosition(pt); };
    put("rest", restaurantPt, "restaurant", "Restaurant"); put("cust", customerPt, "customer", "Delivery address");
  }, [maps, restaurantPt?.lat, restaurantPt?.lng, customerPt?.lat, customerPt?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {                                   // rider marker: appears with the first real fix, glides between real fixes
    const s = st.current;
    if (!rider) { s.rider?.setMap(null); s.rider = null; s.prev = null; return; }
    const to = { lat: rider.lat, lng: rider.lng };
    if (!s.rider) { s.rider = new maps.Marker({ map: s.map, position: to, icon: toMapIcon(maps, "rider"), title: "Delivery partner", zIndex: 10 }); s.prev = { pt: to, at: rider.at }; return; }
    const from = s.prev.pt, dur = glideMs(s.prev.at, rider.at), t0 = performance.now();
    s.raf && cancelAnimationFrame(s.raf);
    const step = (t) => { const k = (t - t0) / dur; s.rider.setPosition(lerpPoint(from, to, k)); if (k < 1) s.raf = requestAnimationFrame(step); };
    s.raf = requestAnimationFrame(step); s.prev = { pt: to, at: rider.at };
  }, [maps, rider?.lat, rider?.lng, rider?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {                                   // route line (real Routes API geometry only)
    const s = st.current; s.line?.setMap(null); s.line = null;
    if (routePath?.length) s.line = new maps.Polyline({ map: s.map, path: routePath, strokeColor: "#1B4FD8", strokeOpacity: 0.85, strokeWeight: 5 });
  }, [maps, routePath]);

  useEffect(() => {                                   // viewport: fit what's relevant; don't fight the user once they pan
    const s = st.current; if (!s.map) return;
    const pts = [restaurantPt, customerPt, rider && { lat: rider.lat, lng: rider.lng }].filter(Boolean), b = boundsOf(pts);
    if (!b) return;
    const view = s.map.getBounds?.(), cur = view && { south: view.getSouthWest().lat(), west: view.getSouthWest().lng(), north: view.getNorthEast().lat(), east: view.getNorthEast().lng() };
    const riderOut = rider && cur && !insideBounds(cur, { lat: rider.lat, lng: rider.lng });
    const fitKey = `${!!restaurantPt}${!!customerPt}${!!rider}`, changed = s.fitKey !== fitKey;     // a marker appeared/disappeared
    if (changed || (!userMoved && riderOut)) { s.fitKey = fitKey; s.map.fitBounds(new maps.LatLngBounds({ lat: b.south, lng: b.west }, { lat: b.north, lng: b.east }), 56); }
  }, [maps, userMoved, restaurantPt?.lat, customerPt?.lat, !!rider, rider && Math.round(rider.lat * 2000), rider && Math.round(rider.lng * 2000)]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: "relative" }}>
      <div ref={el} role="application" aria-label="Live delivery map" style={{ height: "min(55vh, 380px)", borderRadius: 16, overflow: "hidden", background: "var(--surface-2)" }} />
      {userMoved && <button type="button" className="btn btn-ghost btn-sm" style={{ position: "absolute", right: 10, bottom: 10, background: "var(--surface)" }} onClick={() => setUserMoved(false)}>Recenter</button>}
    </div>
  );
}

export default function LiveTracking({ orderId }) {
  const { api, slug } = useAppState();
  const [conn, setConn] = useState("connecting");
  const [view, setView] = useState(null);
  const [meta, setMeta] = useState({ staleSeconds: 90 });
  const [fix, setFix] = useState(null);               // { lat,lng,at, serverNow, receivedAt, heading }
  const [upstream, setUpstream] = useState(true);
  const [ended, setEnded] = useState(null);
  const [maps, setMaps] = useState(null);
  const [mapsErr, setMapsErr] = useState(null);
  const [route, setRoute] = useState(null);
  const [tick, setTick] = useState(Date.now());
  const lastRoute = useRef(null);

  const takeFix = useCallback((loc, serverNow) => { const p = toLatLng(loc); if (!p) return; setFix({ ...p, at: loc.at, heading: loc.heading, serverNow, receivedAt: Date.now() }); }, []);

  useEffect(() => {
    const c = connectTracking({
      url: API_BASE || window.location.origin, auth: api.trackingAuth(orderId),
      onState: setConn, onUpstream: (p) => setUpstream(p.live),
      onSnapshot: ({ view: v, serverNow, staleSeconds }) => { setView(v); setMeta({ staleSeconds }); v.rider?.location ? takeFix(v.rider.location, serverNow) : setFix(null); },
      onLocation: ({ location, serverNow }) => takeFix(location, serverNow),
      onEnded: (p) => { setEnded(p.status); setFix(null); setRoute(null); },
    });
    return () => c.close();
  }, [api, orderId, takeFix]);

  useEffect(() => { const id = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { let a = true; mapsLoader.load().then((m) => a && setMaps(m)).catch((e) => a && setMapsErr(e.code || "SCRIPT_ERROR")); return () => { a = false; }; }, []);

  // Route + Google ETA from the rider's real position (server-side Routes API call; re-requested only when the rider moved or time passed).
  useEffect(() => {
    if (!fix || ended || view?.ended) return;
    if (!shouldRefreshRoute(lastRoute.current, fix, Date.now())) return;
    lastRoute.current = { point: { lat: fix.lat, lng: fix.lng }, at: Date.now() };
    api.deliveryRoute(orderId).then((r) => setRoute(r)).catch(() => setRoute({ available: false, reason: "ROUTES_API_ERROR" }));
  }, [fix?.lat, fix?.lng, fix?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const routePath = useMemo(() => (route?.available && route.polyline ? decodePolyline(route.polyline) : null), [route]);
  const restaurantPt = toLatLng(view?.restaurant), customerPt = toLatLng(view?.destination);
  const age = fix ? ageSeconds(fix.at, { serverNow: fix.serverNow, receivedAt: fix.receivedAt }, tick) : null;
  const stale = age != null && isStale(age, meta.staleSeconds);
  const eta = route?.available ? etaText(route.durationSec, tick) : null;
  const meters = fix && customerPt ? Math.round(haversineMeters({ lat: fix.lat, lng: fix.lng }, customerPt)) : null;

  const notice = conn === "denied" ? "Live tracking is available to the person who placed this order. Please log in to this restaurant to see it."
    : ended === "DELIVERED" || view?.status === "DELIVERED" ? "Delivered. Live tracking has ended."
    : ended ? "This delivery has ended, so live tracking has stopped."
    : view?.pending || !view ? (conn === "offline" ? "Reconnecting to live tracking…" : "Waiting for the restaurant to accept your order. Live tracking starts once a delivery partner is assigned.")
    : !view.rider ? "Looking for a delivery partner. Your rider will appear on the map as soon as one is assigned."
    : !fix ? `${view.rider.name || "Your rider"} is assigned. Waiting for their first location update — we only show real GPS locations.`
    : null;
  const showMapArea = view && !view.pending && !ended && !view.ended && conn !== "denied";
  const live = fix && !stale && conn === "live" && upstream;

  if (conn === "denied") return <div className="card"><div className="card-title">Live tracking</div><p className="muted small" style={{ margin: 0 }}>{notice}</p></div>;
  return (
    <div className="card" aria-label="Live delivery tracking">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div className="card-title" style={{ margin: 0 }}>Live tracking</div>
        {live && <span className="status-pill st-ok" role="status">● Live</span>}
      </div>
      {showMapArea && maps && restaurantPt && customerPt && <div style={{ marginTop: 10 }}><TrackingMap maps={maps} restaurantPt={restaurantPt} customerPt={customerPt} rider={fix} routePath={routePath} /></div>}
      {showMapArea && !maps && mapsErr && <p className="notice" role="status" style={{ marginTop: 10 }}>{MAPS_MESSAGE[mapsErr] || MAPS_MESSAGE.SCRIPT_ERROR}</p>}
      {showMapArea && !maps && !mapsErr && <p className="muted small" role="status" style={{ marginTop: 10 }}>Loading map…</p>}
      {notice && <p className="notice" role="status" style={{ marginTop: 10 }}>{notice}</p>}
      {view?.rider && !ended && (
        <div style={{ marginTop: 10 }}>
          <p style={{ margin: 0 }}>🛵 <b>{view.rider.name || "Delivery partner"}</b>{view.rider.phone ? <> · <a href={`tel:${view.rider.phone}`}>Call</a></> : null}</p>
          {fix && (
            <p className="small" style={{ margin: "4px 0 0", color: stale || conn !== "live" || !upstream ? "var(--danger)" : "var(--text-2)" }} role="status">
              {stale || conn !== "live" || !upstream
                ? `${conn !== "live" ? "You're offline — " : !upstream ? "Live updates are interrupted — " : ""}showing the last known location, updated ${agoText(age)}.`
                : `Location updated ${agoText(age)}.`}
            </p>)}
          {eta && !stale && <p style={{ margin: "4px 0 0" }}>⏱ Arriving in about <b>{eta.mins} min</b> <span className="muted small">({eta.arrival.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, Google estimate)</span></p>}
          {fix && !eta && meters != null && <p className="muted small" style={{ margin: "4px 0 0" }}>About {meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`} away in a straight line{route && !route.available && route.reason === "ROUTES_NOT_CONFIGURED" ? " (road route and arrival time need Google Routes, which isn't configured)" : ""}.</p>}
        </div>)}
    </div>
  );
}
