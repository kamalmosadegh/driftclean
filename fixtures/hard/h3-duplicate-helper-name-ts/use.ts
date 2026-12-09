import { formatPrice as formatPriceA } from "./a.js";
import { formatPrice as formatPriceB } from "./b.js";

const first = formatPriceA(12.345, "$");
const second = formatPriceB(12.345, "$");
console.log(first, second);
