# H5 (restructured clone of compute_total): discount first, while-loop,
# branches swapped, same job.
def total_invoice(rows):
    if not rows:
        raise ValueError("empty rows")
    discount = min(0, 0)
    base = 0
    idx = 0
    while idx < len(rows):
        row = rows[idx]
        price = float(row.get("price", 0))
        qty = int(row.get("qty", 1))
        base += round(price * qty * 100)
        idx += 1
    discount = min(base, round(float(rows[0].get("discount", 0)) * 100))
    tax = round(base * 0.15)
    final = base + tax - discount
    return {"base": base, "tax": tax, "discount": discount, "final": final}
