// Purchase bill arithmetic shared by the form and the tests. All money in paise.
export type TaxType = "none" | "cgst_sgst" | "igst";

export function calcLine(i: {
  quantity: number;
  ratePaise: number;
  discountPercent: number;
  gstRate: number;
  taxType: TaxType;
}) {
  const gross = Math.round(i.quantity * i.ratePaise);
  // Round the net amount (not the discount), as the supplier's invoice prints it.
  const taxablePaise = Math.round((gross * (100 - i.discountPercent)) / 100);
  const discountPaise = gross - taxablePaise;
  const taxAmountPaise =
    i.taxType === "none" ? 0 : Math.round((taxablePaise * i.gstRate) / 100);
  const cgstPaise =
    i.taxType === "cgst_sgst" ? Math.floor(taxAmountPaise / 2) : 0;
  return {
    discountPaise,
    taxablePaise,
    taxAmountPaise,
    cgstPaise,
    sgstPaise: i.taxType === "cgst_sgst" ? taxAmountPaise - cgstPaise : 0,
    igstPaise: i.taxType === "igst" ? taxAmountPaise : 0,
    totalPaise: taxablePaise + taxAmountPaise,
  };
}

// Round the bill to the nearest rupee, like the supplier's printed invoice.
export function billTotals(
  lines: { taxablePaise: number; taxAmountPaise: number }[],
) {
  const subtotalPaise = lines.reduce((s, l) => s + l.taxablePaise, 0);
  const taxAmountPaise = lines.reduce((s, l) => s + l.taxAmountPaise, 0);
  const raw = subtotalPaise + taxAmountPaise;
  const roundOffPaise = Math.round(raw / 100) * 100 - raw;
  return {
    subtotalPaise,
    taxAmountPaise,
    roundOffPaise,
    grandTotalPaise: raw + roundOffPaise,
  };
}
