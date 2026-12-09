// H6 (clean control): format money, distinct job from parseIsoDate.
export function formatMoney(amount: number, symbol: string) {
  const cents = Math.round(amount * 100);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = abs - whole * 100;
  const padded = frac < 10 ? "0" + String(frac) : String(frac);
  return sign + symbol + String(whole) + "." + padded;
}
