// The customer's live channel to the ezRunner Tracking Service (Socket.IO namespace /tracking).
// States: connecting -> live | offline (auto-reconnect with back-off, last known data kept by the UI) | denied (not this customer's order) | ended (delivery finished).
import { io as realIo } from "socket.io-client";

export function connectTracking({ url, auth, ioImpl = realIo, onState = () => {}, onSnapshot = () => {}, onLocation = () => {}, onUpstream = () => {}, onEnded = () => {} }) {
  let state = "connecting", closed = false;
  const set = (s) => { if (state === s || closed) return; state = s; onState(s); };
  const socket = ioImpl(`${url}/tracking`, { auth, transports: ["websocket"], reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 15000, timeout: 10000 });
  onState(state);
  socket.on("connect", () => set("live"));
  socket.on("disconnect", (reason) => {
    if (state === "ended") return;
    set("offline");
    if (reason === "io server disconnect" && !closed) setTimeout(() => { if (!closed && state !== "ended" && !socket.connected) socket.connect(); }, 1000); // server-initiated close: reconnect manually
  });
  socket.on("connect_error", (e) => {
    if (e?.data?.code === "UNAUTHORIZED" || e?.data?.code === "RESTAURANT_NOT_FOUND") { set("denied"); socket.close(); return; }   // retrying can't help
    set("offline");
  });
  socket.on("snapshot", (p) => onSnapshot(p));
  socket.on("location", (p) => onLocation(p));
  socket.on("upstream", (p) => onUpstream(p));
  socket.on("ended", (p) => { set("ended"); onEnded(p); socket.close(); });   // tracking stops for good: no reconnect
  return { close: () => { closed = true; socket.close(); }, get state() { return state; } };
}
