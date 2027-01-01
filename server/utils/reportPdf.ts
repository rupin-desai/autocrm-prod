import PDFDocument from "pdfkit";

const inr = (paise = 0) => `Rs ${(Number(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

// A plain table of a finance report (ledger, register, day book...) for download or print.
// shortcut: first 2000 rows only; paginate if a report is ever longer than that.
export function reportPdf(res: any, title: string, subtitle: string, result: any) {
  const rows: any[] = (result?.rows || result?.items || []).slice(0, 2000);
  const doc = new PDFDocument({ size: "A4", margin: 36 });
  res.type("application/pdf");
  doc.pipe(res);
  doc.fontSize(15).text(title);
  doc.fontSize(9).fillColor("#555").text(subtitle);
  if (result?.ledgerName) doc.text(`Ledger: ${result.ledgerName}`);
  if (result?.openingPaise !== undefined) doc.text(`Opening balance: ${inr(result.openingPaise)}`);
  doc.fillColor("#000").moveDown(0.6);
  const cols = [
    { h: "Date", w: 58, v: (r: any) => (r.date ? new Date(r.date).toLocaleDateString("en-IN") : "") },
    { h: "Voucher", w: 110, v: (r: any) => r.voucherNumber || r.voucherType || "" },
    { h: "Particulars", w: 170, v: (r: any) => r.ledgerName || r.name || r.narration || r.referenceNumber || "" },
    { h: "Debit", w: 60, v: (r: any) => inr(r.debitPaise ?? r.totalDebitPaise) },
    { h: "Credit", w: 60, v: (r: any) => inr(r.creditPaise ?? r.totalCreditPaise) },
    { h: "Balance", w: 70, v: (r: any) => (r.runningBalancePaise !== undefined ? inr(r.runningBalancePaise) : "") },
  ];
  const line = (cells: string[], bold = false) => {
    if (doc.y > 770) doc.addPage();
    const y = doc.y;
    let x = 36;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
    cols.forEach((c, i) => {
      doc.text(cells[i], x, y, { width: c.w - 4, height: 11, ellipsis: true, lineBreak: false });
      x += c.w;
    });
    doc.y = y + 13;
  };
  line(cols.map((c) => c.h), true);
  for (const r of rows) line(cols.map((c) => String(c.v(r))));
  if (result?.closingPaise !== undefined) {
    doc.moveDown(0.5).font("Helvetica-Bold").fontSize(9).text(`Closing balance: ${inr(result.closingPaise)}`, 36);
  }
  doc.end();
}
