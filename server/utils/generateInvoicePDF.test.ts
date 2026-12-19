// Run: npx tsx server/utils/generateInvoicePDF.test.ts
import assert from "node:assert/strict";
import { amountInWords, hsnSummary } from "./generateInvoicePDF";

assert.equal(amountInWords(0), "INR ZERO RUPEES ONLY.");
assert.equal(amountInWords(63932), "INR SIXTY THREE THOUSAND NINE HUNDRED THIRTY TWO RUPEES ONLY.");
assert.equal(amountInWords(2580000), "INR TWENTY FIVE LAKH EIGHTY THOUSAND RUPEES ONLY.");
assert.equal(amountInWords(10000101.5), "INR ONE CRORE ONE HUNDRED ONE RUPEES AND FIFTY PAISE ONLY.");
console.log("amountInWords ok");

// The client's sample bill: GST-inclusive lines, 18% on goods and services.
const sample = [
  ["87089900", 14500], ["", 850], ["87089900", 2500], ["", 400], ["87089900", 11000], ["39194515", 200],
  ["4545741", 380], ["18745412", 550], ["87089900", 1450], ["8708899", 1200], ["85185542", 16800],
  ["88554411", 1050], ["", 850], ["87089900", 500], ["", 1450], ["", 500],
].map(([hsn, base]) => ({ hsn: String(hsn), rate: 18, total: Number(base) * 1.18, gst: Number(base) * 0.18 }));
const subtotal = sample.reduce((n, l) => n + l.total, 0);
const s = hsnSummary(sample, subtotal);
const row = (hsn: string) => s.rows.find((r) => r.hsn === hsn)!;
assert.equal(s.rows.length, 8);
assert.equal(row("87089900").taxable, 2995000); // 14500 + 2500 + 11000 + 1450 + 500
assert.equal(row("").taxable, 405000); // 850 + 400 + 850 + 1450 + 500: fitting, cleaning, washing share one row
assert.equal(s.tax, 975240);
assert.equal(s.cgst, 487620);
assert.equal(s.sgst, 487620);
assert.equal(s.rows.reduce((n, r) => n + r.taxable + r.tax, 0), Math.round(subtotal * 100));
// An odd paisa goes to SGST so CGST + SGST is always the whole tax.
const odd = hsnSummary([{ hsn: "1", rate: 18, total: 1.18 * 0.5, gst: 0.09 + 0.005 }], 0.59);
assert.equal(odd.cgst + odd.sgst, odd.tax);
assert.deepEqual(hsnSummary([{ hsn: "", rate: 0, total: 100, gst: 0 }], 100).tax, 0);
console.log("hsnSummary ok");
