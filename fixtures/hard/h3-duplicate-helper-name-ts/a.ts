// H3: formatPrice defined here (rounds to nearest cent).
export function formatPrice(amount: number, currency: string) {
  const cents = Math.round(amount * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents - whole * 100;
  const padded = frac < 10 ? "0" + String(frac) : String(frac);
  return currency + " " + String(whole) + "." + padded;
}
