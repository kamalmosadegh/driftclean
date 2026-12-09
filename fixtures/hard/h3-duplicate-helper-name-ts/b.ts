// H3: formatPrice defined again, same name + same signature, different body
// (truncates instead of rounding, different separator and layout).
export function formatPrice(amount: number, currency: string) {
  const truncated = Math.floor(amount * 100) / 100;
  const parts = String(truncated).split(".");
  const whole = parts[0];
  const frac = parts.length > 1 ? parts[1] : "0";
  const padded = frac.length === 1 ? frac + "0" : frac;
  return String(whole) + "." + padded + " " + currency;
}
