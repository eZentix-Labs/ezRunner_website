import { MenuSkeleton } from "./ui/Skeleton.jsx";
import Button from "./ui/Button.jsx";
import Icon from "./ui/Icon.jsx";
import { useI18n } from "../../i18n/index.jsx";

export function Loader({ label, skeleton = false }) {
  const { t } = useI18n();
  if (skeleton) return <MenuSkeleton />;
  return (
    <div className="empty" role="status">
      <div className="spinner" />
      <p>{label || t("state.loading")}</p>
    </div>
  );
}

export function EmptyState({ icon = "plate", title = "Nothing here", sub, action }) {
  return (
    <div className="empty">
      <div className="big" aria-hidden="true"><Icon name={icon} /></div>
      <h4>{title}</h4>
      {sub && <p className="small">{sub}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  const { t } = useI18n();
  return (
    <div className="empty" role="alert">
      <div className="big" aria-hidden="true"><Icon name="wifioff" /></div>
      <h4>{message || t("state.error")}</h4>
      <p className="small">Check your connection and try again.</p>
      {onRetry && <Button variant="ghost" onClick={onRetry}>{t("state.retry")}</Button>}
    </div>
  );
}
