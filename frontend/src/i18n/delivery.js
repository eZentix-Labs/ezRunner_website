// The backend's delivery-status messages are English text with a stable `code`. Known codes are shown in the reader's language
// (with the real numbers from the response); anything else — e.g. a restaurant's own "payment unavailable" reason — is shown as sent.
export function deliveryMessage(t, d) {
  if (!d) return "";
  const key = `dlv.${d.code}`;
  const known = ["OK", "CLOSED", "ADDRESS_NEEDED", "PINCODE_NEEDED", "LOCATION_PIN_NEEDED", "PINCODE_NOT_SERVED", "OUTSIDE_RANGE", "DELIVERY_DISABLED", "NOT_CONFIGURED", "RESTAURANT_UNREACHABLE"].includes(d.code);
  if (!known) return d.message || "";
  const pin = /PIN code (\d{6})/.exec(d.message || "")?.[1];
  return t(key, { pin: pin || "", range: d.rangeKm ?? "", km: d.distanceKm ?? "" });
}
