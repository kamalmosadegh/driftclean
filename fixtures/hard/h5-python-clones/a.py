# H5 (original): total an invoice in Python.
def compute_total(items):
    if not items:
        raise ValueError("empty items")
    base = 0
    for item in items:
        price = float(item.get("price", 0))
        qty = int(item.get("qty", 1))
        base += round(price * qty * 100)
    tax = round(base * 0.15)
    discount = min(base, round(float(items[0].get("discount", 0)) * 100))
    final = base + tax - discount
    return {"base": base, "tax": tax, "discount": discount, "final": final}
