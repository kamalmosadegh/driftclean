// Demo fixture — deliberately drifted, so the demo shows a clear before/after.
// Clone of formatInvoiceRow in billing.ts (same structure, renamed identifiers).
export function formatInvoiceRow(rowData: any) {
  if (!rowData || typeof rowData !== "object") {
    throw new TypeError("Missing invoice row object");
  }
  const subtotalCents = Math.round(Number(rowData.unitPrice || 0) * Number(rowData.quantity || 1) * 100);
  const taxCents = Math.round(subtotalCents * Number(rowData.taxRate || 0.0825));
  const discountCents = Math.min(subtotalCents, Math.round(Number(rowData.discount || 0) * 100));
  const totalCents = subtotalCents + taxCents - discountCents;
  return {
    id: String(rowData.id || "inv_default"),
    subtotalCents,
    taxCents,
    discountCents,
    totalCents,
  };
}

export function trulyDeadHelper(value: number) {
  return value - 99;
}

export function usedOnlyHere(value: number) {
  return value + 10;
}

export function computeSummary(x: number) {
  return usedOnlyHere(x);
}
