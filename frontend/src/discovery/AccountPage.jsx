import { useState } from "react";
import { Link } from "react-router-dom";
import { usePlatform, addressLine } from "../lib/platform.jsx";
import { AddressForm } from "./LocationPicker.jsx";
import { store } from "../lib/storage.js";

/** Device-level account: saved addresses + saved restaurants. Restaurant logins are separate on purpose (one per restaurant). */
export default function AccountPage() {
  const p = usePlatform();
  const [form, setForm] = useState(null);
  const [, bump] = useState(0);
  const slugs = [...new Set(p.orders.map((o) => o.slug))];
  const logins = slugs.map((slug) => ({ slug, name: p.orders.find((o) => o.slug === slug).name, user: store(slug).getJson("user") }));
  return (
    <main className="ezr-main">
      <section className="ezr-sec"><h2>Saved addresses</h2>
        {p.addresses.map((a) => (
          <div key={a.id} className="ezr-row"><span><b>{a.label}{a.name ? ` · ${a.name}` : ""}</b><small>{addressLine(a)}</small></span>
            <span><button type="button" className="link-btn" onClick={() => setForm(a)}>Edit</button> · <button type="button" className="link-btn" onClick={() => p.remove(a.id)}>Delete</button></span></div>))}
        {p.addresses.length === 0 && !form && <p className="ezr-note">No saved addresses yet.</p>}
        {form ? <div className="card"><AddressForm mode="full" initial={form} onCancel={() => setForm(null)} onSave={(a) => { p.upsert(a); setForm(null); }} /></div> : <button type="button" className="ezr-linkbtn" onClick={() => setForm({})}>+ Add address</button>}
        <p className="ezr-note">Addresses are saved on this device only.</p>
      </section>
      <section className="ezr-sec"><h2>Restaurant logins</h2>
        <p className="ezr-note" style={{ textAlign: "left" }}>Each restaurant keeps its own customer account, so you log in separately at each one — logging in at one never signs you in at another.</p>
        {logins.length === 0 && <p className="ezr-note">You'll be asked to log in at checkout if the restaurant requires it.</p>}
        {logins.map((l) => (<div key={l.slug} className="ezr-row"><span><b>{l.name}</b><small>{l.user ? `${l.user.name || "Logged in"} · ${l.user.phone || ""}` : "Not logged in"}</small></span>
          {l.user ? <button type="button" className="link-btn" onClick={() => { store(l.slug).remove("token"); store(l.slug).remove("user"); bump((n) => n + 1); }}>Log out</button> : <Link className="link-btn" to={`/r/${l.slug}/login`}>Log in</Link>}</div>))}
      </section>
      <section className="ezr-sec"><h2>Saved restaurants</h2>
        {p.saved.length === 0 ? <p className="ezr-note">Tap ♥ on a restaurant to save it.</p> : p.saved.map((s) => <div key={s} className="ezr-row"><Link to={`/r/${s}`}><b>{s}</b></Link><button type="button" className="link-btn" onClick={() => p.toggleSaved(s)}>Remove</button></div>)}
      </section>
    </main>
  );
}
