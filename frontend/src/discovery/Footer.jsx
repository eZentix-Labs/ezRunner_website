import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { discovery } from "../lib/api.js";
import Icon from "../ui/Icon.jsx";
import { useI18n } from "../i18n/index.jsx";

/** Footer + support. Contact details are the restaurants' own (from their profile) — ezRunner publishes no support number of its own here. */
export default function Footer() {
  const { t, pick } = useI18n();
  const [list, setList] = useState([]);
  useEffect(() => { let alive = true; discovery.list(null, {}).then((d) => alive && setList(d.restaurants || [])).catch(() => {}); return () => { alive = false; }; }, []);
  const withContact = list.filter((r) => r.contact?.phone || r.contact?.email);
  return (
    <footer className="ezr-foot">
      <div className="ezr-wrap">
        <div className="ezr-foot-grid">
          <div>
            <Link to="/" className="ezr-brand"><img src="/logo/logo.png" alt="" width="42" height="42" /><span>ez<b>Runner</b></span></Link>
            <p>{t("foot.about")}</p>
          </div>
          <div>
            <h4>{t("foot.explore")}</h4>
            <ul>
              <li><Link to="/restaurants">{t("sec.all")}</Link></li>
              <li><Link to="/orders">{t("foot.yourOrders")}</Link></li>
              <li><Link to="/account">{t("foot.account")}</Link></li>
            </ul>
          </div>
          <div>
            <h4>{t("foot.help")}</h4>
            <p style={{ marginTop: 0 }}>{t("foot.helpSub")}</p>
            <ul style={{ marginTop: 12 }}>
              {withContact.length === 0 && <li>{t("foot.noContact")}</li>}
              {withContact.map((r) => (
                <li key={r.slug}>
                  <b style={{ color: "#fff" }}>{pick(r.name, r.nameBn)}</b>
                  {r.contact.phone && <div className="contact"><Icon name="phone" /><a href={`tel:${r.contact.phone}`}>{r.contact.phone}</a></div>}
                  {r.contact.email && <div className="contact"><Icon name="mail" /><a href={`mailto:${r.contact.email}`}>{r.contact.email}</a></div>}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="legal">{t("foot.rights", { y: new Date().getFullYear() })}</div>
      </div>
    </footer>
  );
}
