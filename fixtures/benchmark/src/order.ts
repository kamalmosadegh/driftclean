// Third copy, in a third file — makes this a DRIFT-01 multi-file clone group.
export function formatOrderLine(orderItem: any) {
  if (!orderItem || typeof orderItem !== "object") {
    throw new TypeError("Missing order line object");
  }
  const subtotalCents = Math.round(Number(orderItem.unitPrice || 0) * Number(orderItem.quantity || 1) * 100);
  const taxCents = Math.round(subtotalCents * Number(orderItem.taxRate || 0.0825));
  const discountCents = Math.min(subtotalCents, Math.round(Number(orderItem.discount || 0) * 100));
  const totalCents = subtotalCents + taxCents - discountCents;
  return {
    id: String(orderItem.id || "inv_default"),
    subtotalCents,
    taxCents,
    discountCents,
    totalCents,
  };
}
