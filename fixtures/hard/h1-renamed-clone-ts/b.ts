// H1: same logic as computeOrderTotal, renamed identifiers/params.
export function calculateBasketSum(basket: any) {
  if (!basket || typeof basket !== "object") {
    throw new TypeError("Invalid basket payload");
  }
  const baseCents = Math.round(Number(basket.unitPrice || 0) * Number(basket.quantity || 1) * 100);
  const vatCents = Math.round(baseCents * Number(basket.taxRate || 0.15));
  const rebateCents = Math.min(baseCents, Math.round(Number(basket.discount || 0) * 100));
  const finalCents = baseCents + vatCents - rebateCents;
  return {
    id: String(basket.id || "order_fallback"),
    baseCents,
    vatCents,
    rebateCents,
    finalCents,
  };
}
