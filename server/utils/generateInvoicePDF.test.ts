// Run: npx tsx server/utils/generateInvoicePDF.test.ts
import assert from "node:assert/strict";
import { amountInWords } from "./generateInvoicePDF";

assert.equal(amountInWords(0), "INR ZERO RUPEES ONLY.");
assert.equal(amountInWords(63932), "INR SIXTY THREE THOUSAND NINE HUNDRED THIRTY TWO RUPEES ONLY.");
assert.equal(amountInWords(2580000), "INR TWENTY FIVE LAKH EIGHTY THOUSAND RUPEES ONLY.");
assert.equal(amountInWords(10000101.5), "INR ONE CRORE ONE HUNDRED ONE RUPEES AND FIFTY PAISE ONLY.");
console.log("amountInWords ok");
