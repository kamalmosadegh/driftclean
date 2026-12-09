import { scoreApplicant } from "./a.js";
import { rateBorrower } from "./b.js";

const sample = { monthlyIncome: 5000, monthlyDebts: 500, latePayments: 0, id: "a1" };
const first = scoreApplicant(sample);
const second = rateBorrower(sample);
console.log(first, second);
