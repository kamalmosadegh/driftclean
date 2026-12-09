# H5 (renamed clone of compute_total): new names, same logic.
def calculate_sum(entries):
    if not entries:
        raise ValueError("empty entries")
    base = 0
    for entry in entries:
        price = float(entry.get("price", 0))
        qty = int(entry.get("qty", 1))
        base += round(price * qty * 100)
    tax = round(base * 0.15)
    discount = min(base, round(float(entries[0].get("discount", 0)) * 100))
    final = base + tax - discount
    return {"base": base, "tax": tax, "discount": discount, "final": final}
