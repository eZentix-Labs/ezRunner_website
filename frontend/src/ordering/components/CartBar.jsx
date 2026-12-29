import { useNavigate } from "react-router-dom";
import { useAppState } from "../context/AppState.jsx";
import Icon from "./ui/Icon.jsx";
import { useI18n } from "../../i18n/index.jsx";

export default function CartBar() {
  const nav = useNavigate();
  const { cart, base } = useAppState();
  const { t } = useI18n();
  if (cart.itemCount === 0) return null;
  return (
    <div className="cartbar">
      <button type="button" className="cartbar-btn" onClick={() => nav(`${base}/cart`)}>
        <span style={{ minWidth: 0 }}><b>{t(cart.itemCount === 1 ? "menu.item" : "menu.items", { n: cart.itemCount })}</b><small>₹{cart.subtotal} + taxes</small></span>
        <span className="cartbar-cta">{t("cart.view")} <Icon name="chevron" /></span>
      </button>
    </div>
  );
}
