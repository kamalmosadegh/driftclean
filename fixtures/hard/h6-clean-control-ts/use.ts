import { parseIsoDate } from "./dates.js";
import { formatMoney } from "./money.js";
import { isValidEmail } from "./email.js";

const date = parseIsoDate("2026-11-29");
const money = formatMoney(12.34, "$");
const valid = isValidEmail("a@example.com");
console.log(date, money, valid);
