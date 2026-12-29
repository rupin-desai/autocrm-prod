import test from "node:test";
import assert from "node:assert/strict";
import { validatePurchaseBillTotals } from "./purchaseAccountingLogic";

test("validates integer-paise purchase totals without recalculating GST", () => {
  assert.equal(
    validatePurchaseBillTotals({
      lines: [
        {
          taxablePaise: 10000,
          taxAmountPaise: 0,
          taxType: "none",
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
        },
      ],
      subtotalPaise: 10000,
      taxAmountPaise: 0,
      grandTotalPaise: 10000,
    }).valid,
    true,
  );
});
test("blocks ambiguous stored GST classification", () => {
  const result = validatePurchaseBillTotals({
    lines: [
      {
        taxablePaise: 10000,
        taxAmountPaise: 1800,
        taxType: "ambiguous",
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
      },
    ],
    subtotalPaise: 10000,
    taxAmountPaise: 1800,
    grandTotalPaise: 11800,
  });
  assert.equal(result.valid, false);
});
test("rejects inconsistent purchase totals", () => {
  assert.equal(
    validatePurchaseBillTotals({
      lines: [{ taxablePaise: 10000, taxAmountPaise: 0, taxType: "none" }],
      subtotalPaise: 9000,
      taxAmountPaise: 0,
      grandTotalPaise: 9000,
    }).valid,
    false,
  );
});

// The client's sample invoice (FNF Autocare 6530): 4 lines at % discount, IGST 18%,
// freight with its own GST, rounded to the rupee.
test("sample supplier invoice: discount %, IGST, freight and round-off add up", async () => {
  const { calcLine, billTotals } = await import("../shared/purchaseBillMath");
  const mk = (q: number, rate: number, disc: number) =>
    calcLine({
      quantity: q,
      ratePaise: rate * 100,
      discountPercent: disc,
      gstRate: 18,
      taxType: "igst",
    });
  const lines = [
    mk(18, 2250, 58),
    mk(15, 1645, 69.5),
    mk(10, 2095, 69.5),
    mk(15, 1645, 69.5),
  ];
  assert.equal(lines[0].taxablePaise, 1701000);
  const freight = calcLine({
    quantity: 1,
    ratePaise: 11000,
    discountPercent: 0,
    gstRate: 18,
    taxType: "igst",
  });
  assert.equal(freight.taxAmountPaise, 1980);
  const all = [...lines, freight];
  const t = billTotals(all);
  assert.equal(t.subtotalPaise, 3856151); // 38,561.51 taxable incl. freight
  assert.equal(t.grandTotalPaise, 4550300); // ₹45,503.00 as printed
  assert.equal(t.roundOffPaise, 41);
  const result = validatePurchaseBillTotals({
    lines: all.map((l) => ({ ...l, taxType: "igst" })),
    subtotalPaise: t.subtotalPaise,
    taxAmountPaise: t.taxAmountPaise,
    roundOffPaise: t.roundOffPaise,
    grandTotalPaise: t.grandTotalPaise,
  });
  assert.equal(result.valid, true);
});
test("CGST/SGST split keeps the odd paisa and a wrong round-off is rejected", async () => {
  const { calcLine } = await import("../shared/purchaseBillMath");
  const l = calcLine({
    quantity: 1,
    ratePaise: 10001,
    discountPercent: 0,
    gstRate: 18,
    taxType: "cgst_sgst",
  });
  assert.equal(l.cgstPaise + l.sgstPaise, l.taxAmountPaise);
  const bad = validatePurchaseBillTotals({
    lines: [
      {
        taxablePaise: 10000,
        taxAmountPaise: 0,
        taxType: "none",
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
      },
    ],
    subtotalPaise: 10000,
    taxAmountPaise: 0,
    roundOffPaise: 0,
    grandTotalPaise: 10040,
  });
  assert.equal(bad.valid, false);
});
