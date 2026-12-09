// Same job as formatInvoiceRow in invoice.ts — renamed identifiers, different tax rate.
export function formatBillingEntry(entryItem: any) {
  if (!entryItem || typeof entryItem !== "object") {
    throw new TypeError("Invalid billing entry payload");
  }
  const baseCents = Math.round(Number(entryItem.unitPrice || 0) * Number(entryItem.quantity || 1) * 100);
  const vatCents = Math.round(baseCents * Number(entryItem.taxRate || 0.15));
  const rebateCents = Math.min(baseCents, Math.round(Number(entryItem.discount || 0) * 100));
  const finalCents = baseCents + vatCents - rebateCents;
  return {
    id: String(entryItem.id || "bill_fallback"),
    baseCents,
    vatCents,
    rebateCents,
    finalCents,
  };
}

export function runConsumer() {
  return formatBillingEntry({ unitPrice: 10, quantity: 2 });
}
