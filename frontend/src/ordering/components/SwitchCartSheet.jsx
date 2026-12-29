import Sheet from "./ui/Sheet.jsx";
import Button from "./ui/Button.jsx";

export default function SwitchCartSheet({ otherName, restaurantName, onConfirm, onCancel }) {
  return (
    <Sheet onClose={onCancel} label="Replace cart?">
      <h3>Replace cart items?</h3>
      <p className="muted" style={{ margin: "8px 0 16px" }}>Your cart contains items from another restaurant{otherName ? ` (${otherName})` : ""}. Would you like to clear your existing cart and add items from {restaurantName}?</p>
      <Button onClick={onConfirm}>Clear cart & add</Button>
      <Button variant="ghost" style={{ marginTop: 8 }} onClick={onCancel}>Keep my current cart</Button>
    </Sheet>
  );
}
