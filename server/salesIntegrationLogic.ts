import { rupeesToPaise } from "./accountingMoney";

// Bill rounds to whole rupees: paise below 50 go down, 50 and above go up.
export function roundInvoiceTotal(raw: number) {
  const rawPaise = Math.round(raw * 100);
  const totalPaise = Math.round(rawPaise / 100) * 100;
  return { totalAmount: totalPaise / 100, roundOff: (totalPaise - rawPaise) / 100 };
}

export function invoiceStoredAmounts(invoice: any) {
  // Recalculate accounting values from invoice lines instead of trusting
  // denormalized totals stored on the invoice document.
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  if (!items.length)
    return { valid: false, reason: "Invoice has no line items" } as const;
  let total = 0;
  let gst = 0;
  let product = 0;
  let service = 0;
  for (const item of items) {
    if (
      typeof item.total !== "number" ||
      item.total < 0 ||
      typeof item.gstAmount !== "number" ||
      item.gstAmount < 0 ||
      item.gstAmount > item.total
    )
      return {
        valid: false,
        reason:
          "Invoice contains missing or inconsistent stored item totals/GST values",
      } as const;
    const itemTotal = rupeesToPaise(item.total.toFixed(2));
    const itemGst = rupeesToPaise(item.gstAmount.toFixed(2));
    const net = itemTotal - itemGst;
    total += itemTotal;
    gst += itemGst;
    if (item.type === "product") product += net;
    else if (item.type === "service") service += net;
    else
      return {
        valid: false,
        reason: "Invoice contains an unsupported item type",
      } as const;
  }
  const invoiceTotal = rupeesToPaise(
    Number(invoice.totalAmount || 0).toFixed(2),
  );
  // Round-off can be negative, which rupeesToPaise rejects.
  const roundOffPaise = Math.round(Number(invoice.roundOff || 0) * 100);
  // The persisted invoice total must equal line totals after discount and
  // round-off; otherwise the invoice is unsafe to post into accounting.
  if (
    total -
      rupeesToPaise(Number(invoice.discountAmount || 0).toFixed(2)) +
      roundOffPaise !==
    invoiceTotal
  )
    return {
      valid: false,
      reason: "Stored item totals, discount and invoice total are inconsistent",
    } as const;
  return {
    valid: true,
    totalPaise: invoiceTotal,
    gstPaise: gst,
    productPaise: product,
    servicePaise: service,
    roundOffPaise,
  } as const;
}

// Splits an invoice's GST into ledger legs. Same state (or customer state not
// recorded): half CGST, half SGST, with any odd paisa on CGST. Different state: IGST.
export function gstLegs(gstPaise: number, companyState?: string, customerState?: string | null) {
  if (gstPaise <= 0) return [];
  const norm = (v?: string | null) => (v || "").trim().toLowerCase();
  const interState = norm(companyState) && norm(customerState) && norm(companyState) !== norm(customerState);
  if (interState)
    return [{ ledgerField: "outputIgstLedgerId", label: "Output IGST", paise: gstPaise }];
  const sgst = Math.floor(gstPaise / 2);
  return [
    { ledgerField: "outputCgstLedgerId", label: "Output CGST", paise: gstPaise - sgst },
    { ledgerField: "outputSgstLedgerId", label: "Output SGST", paise: sgst },
  ];
}
