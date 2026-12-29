import { useState } from "react";
import { Link } from "react-router-dom";
import { usePlatform, addressLine } from "../lib/platform.jsx";
import { AddressForm } from "./LocationPicker.jsx";
import { store } from "../lib/storage.js";
import Icon from "../ui/Icon.jsx";
import { useI18n } from "../i18n/index.jsx";

/** Device-level account: saved addresses + saved restaurants. Restaurant logins are separate on purpose (one per restaurant). */
export default function AccountPage() {
  const p = usePlatform();
  const { t } = useI18n();
  const [form, setForm] = useState(null);
  const [, bump] = useState(0);
  const slugs = [...new Set(p.orders.map((o) => o.slug))];
  const logins = slugs.map((slug) => ({ slug, name: p.orders.find((o) => o.slug === slug).name, user: store(slug).getJson("user") }));
  return (
    <main className="ezr-main">
      <section className="ezr-sec"><div className="ezr-sec-h"><h2>{t("account.addresses")}</h2></div>
        {p.addresses.map((a) => (
          <div key={a.id} className="ezr-row"><span><b>{a.label}{a.name ? ` · ${a.name}` : ""}</b><small>{addressLine(a)}</small></span>
            <span><button type="button" className="link-btn" onClick={() => setForm(a)}>{t("account.edit")}</button> · <button type="button" className="link-btn" onClick={() => p.remove(a.id)}>{t("account.delete")}</button></span></div>))}
        {p.addresses.length === 0 && !form && <p className="ezr-note">{t("account.noAddresses")}</p>}
        {form ? <div className="card"><AddressForm mode="full" initial={form} onCancel={() => setForm(null)} onSave={(a) => { p.upsert(a); setForm(null); }} /></div> : <button type="button" className="ezr-linkbtn" onClick={() => setForm({})}><Icon name="plus" style={{ width: 16, height: 16 }} /> {t("account.addAddress")}</button>}
        <p className="ezr-note">{t("account.deviceOnly")}</p>
      </section>
      <section className="ezr-sec"><div className="ezr-sec-h"><h2>{t("account.logins")}</h2></div>
        <p className="ezr-note" style={{ textAlign: "left" }}>{t("account.loginsNote")}</p>
        {logins.length === 0 && <p className="ezr-note">{t("account.loginAtCheckout")}</p>}
        {logins.map((l) => (<div key={l.slug} className="ezr-row"><span><b>{l.name}</b><small>{l.user ? `${l.user.name || t("account.loggedIn")} · ${l.user.phone || ""}` : t("account.notLoggedIn")}</small></span>
          {l.user ? <button type="button" className="link-btn" onClick={() => { store(l.slug).remove("token"); store(l.slug).remove("user"); bump((n) => n + 1); }}>{t("account.logout")}</button> : <Link className="link-btn" to={`/r/${l.slug}/login`}>{t("nav.login")}</Link>}</div>))}
      </section>
      <section className="ezr-sec"><div className="ezr-sec-h"><h2>{t("account.saved")}</h2></div>
        {p.saved.length === 0 ? <p className="ezr-note">{t("account.savedHint")}</p> : p.saved.map((s) => <div key={s} className="ezr-row"><Link to={`/r/${s}`}><b>{s}</b></Link><button type="button" className="link-btn" onClick={() => p.toggleSaved(s)}>{t("account.remove")}</button></div>)}
      </section>
    </main>
  );
}
