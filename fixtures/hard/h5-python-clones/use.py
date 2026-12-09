from a import compute_total
from b import calculate_sum
from c import total_invoice


if __name__ == "__main__":
    sample = [{"price": 10, "qty": 2, "discount": 0}]
    first = compute_total(sample)
    second = calculate_sum(sample)
    third = total_invoice(sample)
    print(first, second, third)
