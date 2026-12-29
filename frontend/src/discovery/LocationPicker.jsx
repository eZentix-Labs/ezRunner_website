import { useState } from "react";
import toast from "react-hot-toast";
import Sheet from "../ordering/components/ui/Sheet.jsx";
import Button from "../ordering/components/ui/Button.jsx";
import Icon from "../ui/Icon.jsx";
import { useI18n } from "../i18n/index.jsx";
import { usePlatform, emptyAddress, addressProblem, addressLine, LABELS } from "../lib/platform.jsx";

// Defined at module level so inputs keep focus while typing.
const F = ({ a, set, k, label, ...rest }) => <label className="field"><span>{label}</span><input value={a[k] || ""} onChange={set(k)} {...rest} /></label>;

/** Address form. mode "quick" = pin + PIN code (enough to browse); "full" = everything checkout needs. */
export function AddressForm({ initial, mode = "full", onSave, onCancel, submitLabel = "Save address" }) {
  const [a, setA] = useState(() => ({ ...emptyAddress(), ...initial }));
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setA((x) => ({ ...x, [k]: e.target.value }));
  const pin = () => {
    if (!navigator.geolocation) return setErr("This browser can't share your location.");
    setLocating(true); setErr("");
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setA((x) => ({ ...x, lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) })); },
      (e) => { setLocating(false); setErr(e.code === 1 ? "Location permission was denied. Allow it in your browser settings to pin this address." : "Couldn't get your location — try again near a window."); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  const problem = mode === "quick"
    ? (!Number.isFinite(a.lat) ? "Pin your location first" : !/^\d{6}$/.test(a.pincode) ? "Enter a valid 6-digit PIN code" : null)
    : addressProblem(a);
  const submit = (e) => { e.preventDefault(); if (problem) { setErr(problem); return; } onSave({ ...a, phone: String(a.phone || "").replace(/[^\d+]/g, ""), pincode: String(a.pincode).trim() }); };
  return (
    <form onSubmit={submit} noValidate>
      <button type="button" className="btn btn-ghost" onClick={pin} disabled={locating} style={{ marginBottom: 6 }}>
        <Icon name="pin" style={{ width: 18, height: 18 }} />{locating ? "Getting your location…" : Number.isFinite(a.lat) ? "Location pinned — update" : "Pin my current location"}
      </button>
      {!Number.isFinite(a.lat) && <p className="muted small" style={{ margin: "0 0 8px" }}>The pin is how we (and the restaurant) check delivery distance and guide the rider.</p>}
      {mode === "full" && (<>
        <div className="chips" role="radiogroup" aria-label="Address type" style={{ margin: "8px 0" }}>
          {LABELS.map((l) => <button key={l} type="button" className="chip" aria-pressed={a.label === l} onClick={() => setA((x) => ({ ...x, label: l }))}>{l}</button>)}
        </div>
        <F a={a} set={set} k="name" label="Receiver's name" autoComplete="name" maxLength={60} />
        <F a={a} set={set} k="phone" label="Phone number" inputMode="tel" autoComplete="tel" maxLength={16} />
        <F a={a} set={set} k="house" label="House / flat number" maxLength={80} />
        <F a={a} set={set} k="street" label="Street" maxLength={120} />
        <F a={a} set={set} k="area" label="Area / locality" maxLength={80} />
        <F a={a} set={set} k="landmark" label="Landmark (optional)" maxLength={120} />
        <F a={a} set={set} k="city" label="City" autoComplete="address-level2" maxLength={60} />
        <F a={a} set={set} k="state" label="State" autoComplete="address-level1" maxLength={60} />
      </>)}
      <F a={a} set={set} k="pincode" label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} />
      {mode === "full" && <label className="field"><span>Delivery instructions (optional)</span><textarea rows={2} value={a.instructions || ""} onChange={set("instructions")} maxLength={200} placeholder="e.g. ring the bell twice" /></label>}
      {err && <p className="small danger" role="alert">{err}</p>}
      <Button type="submit" style={{ marginTop: 8 }}>{submitLabel}</Button>
      {onCancel && <button type="button" className="link-btn" style={{ display: "block", margin: "12px auto 0" }} onClick={onCancel}>Cancel</button>}
    </form>
  );
}

export default function LocationPicker() {
  const p = usePlatform();
  const { t } = useI18n();
  const [view, setView] = useState(p.addresses.length ? "list" : "choose"); // list | choose | quick | full
  const [editing, setEditing] = useState(null);
  const done = (id) => { p.select(id); p.closePicker(); };
  return (
    <Sheet onClose={p.closePicker} label="Delivery location">
      <h3>{t("loc.set")}</h3>
      <p className="muted small" style={{ margin: "2px 0 12px" }}>We show restaurants that actually deliver to this address.</p>
      {view === "list" && (<>
        {p.addresses.map((a) => (
          <div key={a.id} className={`opt${p.selected?.id === a.id ? " is-on" : ""}`} role="button" tabIndex={0} onClick={() => done(a.id)} onKeyDown={(e) => e.key === "Enter" && done(a.id)} style={{ margin: "8px 0" }}>
            <span className="ic"><Icon name={a.label === "Home" ? "home" : a.label === "Work" ? "store" : "pin"} /></span>
            <span style={{ minWidth: 0, flex: 1 }}><b>{a.label}{a.name ? ` · ${a.name}` : ""}</b><span className="muted small" style={{ display: "block" }}>{addressLine(a)}</span></span>
            <button type="button" className="link-btn small" onClick={(e) => { e.stopPropagation(); setEditing(a); setView("full"); }}>Edit</button>
          </div>))}
        <Button variant="ghost" onClick={() => { setEditing(null); setView("choose"); }}><Icon name="plus" style={{ width: 18, height: 18 }} /> Add a new address</Button>
      </>)}
      {view === "choose" && (<>
        <Button onClick={() => { setEditing(null); setView("quick"); }}><Icon name="pin" style={{ width: 18, height: 18 }} /> Use my current location</Button>
        <Button variant="ghost" style={{ marginTop: 8 }} onClick={() => { setEditing(null); setView("full"); }}>Enter an address manually</Button>
        {p.addresses.length > 0 && <button type="button" className="link-btn" style={{ display: "block", margin: "12px auto 0" }} onClick={() => setView("list")}>← Saved addresses</button>}
      </>)}
      {view === "quick" && <AddressForm mode="quick" initial={{ label: "Other" }} submitLabel="Confirm location" onCancel={() => setView("choose")} onSave={(a) => { const id = p.upsert({ ...a, label: "Other", area: a.area || "Current location" }); toast.success("Location set"); done(id); }} />}
      {view === "full" && <AddressForm mode="full" initial={editing || {}} onCancel={() => setView(p.addresses.length ? "list" : "choose")} onSave={(a) => { const id = p.upsert(a); toast.success("Address saved"); done(id); }} />}
    </Sheet>
  );
}
