import { computeOrderTotal } from "./a.js";
import { calculateBasketSum } from "./b.js";

const sample = { unitPrice: 10, quantity: 2, taxRate: 0.15, discount: 0, id: "o1" };
const first = computeOrderTotal(sample);
const second = calculateBasketSum(sample);
console.log(first, second);
