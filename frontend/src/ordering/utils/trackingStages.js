// Customer-facing stages, derived ONLY from real backend statuses: the restaurant's order status (PENDING_CONFIRMATION ... COMPLETED) and,
// when the owner can read it, the delivery job status (SEARCHING / ASSIGNED / AT_RESTAURANT / PICKED_UP / AT_CUSTOMER / DELIVERED).
// The backend has no separate "picked up" vs "on the way" state, so they are one stage: "Out for delivery" (PICKED_UP) and "arrived" (AT_CUSTOMER).
export const STAGES = [
  { key: "placed", label: "Order placed", icon: "🧾" },
  { key: "confirmed", label: "Restaurant confirmed", icon: "✅" },
  { key: "preparing", label: "Preparing your food", icon: "👨‍🍳" },
  { key: "ready", label: "Ready for delivery", icon: "📦" },
  { key: "assigned", label: "Rider assigned", icon: "🧑‍✈️" },
  { key: "out", label: "Out for delivery", icon: "🛵" },
  { key: "delivered", label: "Delivered", icon: "🏠" },
];
const RANK = { AWAITING_PAYMENT: -1, PENDING_CONFIRMATION: 0, CONFIRMED: 1, PREPARING: 2, READY: 3, DELIVERED: 6, COMPLETED: 6 };
const RIDER = ["ASSIGNED", "AT_RESTAURANT"], ON_THE_WAY = ["PICKED_UP", "AT_CUSTOMER"];

/** -> { index (0-6, -1 = awaiting payment), cancelled, riderAssigned } */
export function stageOf(order, delivery) {
  if (!order) return { index: -1, cancelled: false, riderAssigned: false };
  if (order.status === "CANCELLED" || delivery?.status === "CANCELLED") return { index: -1, cancelled: true, riderAssigned: false };
  let i = RANK[order.status] ?? 0;
  const d = delivery?.status;
  const riderAssigned = Boolean(delivery?.rider?.name) && [...RIDER, ...ON_THE_WAY].includes(d);
  if (riderAssigned && i === 3) i = 4;                 // food is ready AND a rider is assigned
  if (ON_THE_WAY.includes(d)) i = Math.max(i, 5);
  if (d === "DELIVERED") i = 6;
  return { index: i, cancelled: false, riderAssigned };
}
export const etaText = (profile) => (profile?.avgDeliveryTime ? `Usually about ${profile.avgDeliveryTime} min after the restaurant confirms` : null);
