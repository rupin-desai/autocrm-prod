import test from "node:test";
import assert from "node:assert/strict";
import {
  gstLegs,
  invoiceStoredAmounts,
  roundInvoiceTotal,
} from "./salesIntegrationLogic";

test("maps stored product and service totals without recalculating GST", () => {
  const result = invoiceStoredAmounts({
    items: [
      { type: "product", total: 118, gstAmount: 0 },
      { type: "service", total: 236, gstAmount: 0 },
    ],
    discountAmount: 0,
    totalAmount: 354,
  });
  assert.deepEqual(result, {
    valid: true,
    totalPaise: 35400,
    gstPaise: 0,
    productPaise: 11800,
    servicePaise: 23600,
    roundOffPaise: 0,
  });
});
test("rejects missing or inconsistent stored GST values", () => {
  assert.equal(
    invoiceStoredAmounts({
      items: [{ type: "product", total: 100, gstAmount: 120 }],
      discountAmount: 0,
      totalAmount: 100,
    }).valid,
    false,
  );
  assert.equal(
    invoiceStoredAmounts({
      items: [{ type: "product", total: 100 }],
      discountAmount: 0,
      totalAmount: 100,
    }).valid,
    false,
  );
});
test("uses stored discount and total consistency without changing source values", () => {
  const result = invoiceStoredAmounts({
    items: [{ type: "product", total: 118, gstAmount: 0 }],
    discountAmount: 18,
    totalAmount: 100,
  });
  assert.equal(result.valid, true);
  assert.equal((result as any).totalPaise, 10000);
});
test("rounds bill to whole rupees and accepts the stored round-off", () => {
  assert.deepEqual(roundInvoiceTotal(63932.4), { totalAmount: 63932, roundOff: -0.4 });
  assert.deepEqual(roundInvoiceTotal(63932.5), { totalAmount: 63933, roundOff: 0.5 });
  assert.deepEqual(roundInvoiceTotal(63932.6), { totalAmount: 63933, roundOff: 0.4 });
  assert.deepEqual(roundInvoiceTotal(100), { totalAmount: 100, roundOff: 0 });
  const result = invoiceStoredAmounts({
    items: [{ type: "product", total: 63932.4, gstAmount: 0 }],
    discountAmount: 0,
    roundOff: -0.4,
    totalAmount: 63932,
  });
  assert.equal(result.valid, true);
  assert.equal((result as any).roundOffPaise, -40);
});

test("splits GST into CGST+SGST in the same state and IGST otherwise", () => {
  const sum = (legs: { paise: number }[]) => legs.reduce((n, l) => n + l.paise, 0);
  const same = gstLegs(45763, "Maharashtra", " maharashtra ");
  assert.deepEqual(same.map((l) => [l.ledgerField, l.paise]), [
    ["outputCgstLedgerId", 22882],
    ["outputSgstLedgerId", 22881],
  ]);
  assert.equal(sum(same), 45763);
  assert.equal(gstLegs(1000, "Maharashtra", null).length, 2); // customer state not recorded
  assert.deepEqual(gstLegs(1000, "Maharashtra", "Gujarat").map((l) => l.ledgerField), ["outputIgstLedgerId"]);
  assert.deepEqual(gstLegs(0, "Maharashtra", "Gujarat"), []);
});
