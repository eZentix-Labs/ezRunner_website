import Icon from "./Icon.jsx";
import { useI18n } from "../i18n/index.jsx";

export function SkeletonCards({ n = 3, label }) {
  const { t } = useI18n();
  return (
    <div className="ezr-skelgrid" role="status" aria-label={label || t("state.loading")}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="ezr-skelcard"><div className="skel a" /><div className="b"><i className="skel" style={{ width: "62%" }} /><i className="skel" style={{ width: "86%" }} /><i className="skel" style={{ width: "44%" }} /></div></div>
      ))}
    </div>
  );
}

export function EmptyBox({ icon = "plate", title, sub, children }) {
  return <div className="ezr-empty"><div className="ic"><Icon name={icon} /></div><h3>{title}</h3>{sub && <p>{sub}</p>}{children}</div>;
}

export function ErrorBox({ message, onRetry }) {
  const { t } = useI18n();
  return (
    <div className="ezr-empty err" role="alert"><div className="ic"><Icon name="wifioff" /></div><h3>{message || t("state.error")}</h3>
      {onRetry && <button type="button" className="ezr-btn" onClick={onRetry}><Icon name="refresh" />{t("state.retry")}</button>}</div>
  );
}
