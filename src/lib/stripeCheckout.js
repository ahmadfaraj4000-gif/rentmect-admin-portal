export function isStripeCheckout(value) {
  return typeof value === 'string' && /^https:\/\/checkout\.stripe\.com\/[^\s]+$/i.test(value);
}
