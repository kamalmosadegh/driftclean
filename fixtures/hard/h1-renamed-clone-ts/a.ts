// H1: same logic, new names. Identifiers are normalised by the parser,
// so a pure rename should be an exact structural clone.
export function computeOrderTotal(order: any) {
  if (!order || typeof order !== "object") {
    throw new TypeError("Invalid order payload");
  }
  const baseCents = Math.round(Number(order.unitPrice || 0) * Number(order.quantity || 1) * 100);
  const vatCents = Math.round(baseCents * Number(order.taxRate || 0.15));
  const rebateCents = Math.min(baseCents, Math.round(Number(order.discount || 0) * 100));
  const finalCents = baseCents + vatCents - rebateCents;
  return {
    id: String(order.id || "order_fallback"),
    baseCents,
    vatCents,
    rebateCents,
    finalCents,
  };
}
