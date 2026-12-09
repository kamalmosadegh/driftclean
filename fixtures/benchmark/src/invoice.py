"""Python side of the demo fixture: a clone + a dead export, in Python."""


def format_invoice_row(row):
    if not row or not isinstance(row, dict):
        raise TypeError("Missing invoice row object")
    subtotal = round(float(row.get("unit_price", 0)) * float(row.get("quantity", 1)) * 100)
    tax = round(subtotal * float(row.get("tax_rate", 0.0825)))
    discount = min(subtotal, round(float(row.get("discount", 0)) * 100))
    total = subtotal + tax - discount
    return {"id": str(row.get("id", "inv_default")), "subtotal": subtotal, "tax": tax, "discount": discount, "total": total}


def format_billing_entry(entry):
    if not entry or not isinstance(entry, dict):
        raise TypeError("Invalid billing entry payload")
    base = round(float(entry.get("unit_price", 0)) * float(entry.get("quantity", 1)) * 100)
    vat = round(base * float(entry.get("tax_rate", 0.15)))
    rebate = min(base, round(float(entry.get("discount", 0)) * 100))
    final = base + vat - rebate
    return {"id": str(entry.get("id", "bill_fallback")), "base": base, "vat": vat, "rebate": rebate, "final": final}


def orphan_helper(value):
    # Only mentioned here, in a comment — that must NOT count as a reference.
    # The string "orphan_helper" below must not count either.
    label = "orphan_helper is unused"
    return value - 99 + len(label)
