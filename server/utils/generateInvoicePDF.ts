import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { Product } from "../models/Product";
import { getInvoiceBankDetails } from "../models/InvoiceBankDetails";

interface CustomerDetails {
  referenceCode?: string;
  fullName: string;
  mobileNumber: string;
  alternativeNumber?: string;
  email?: string;
  address?: string;
  city?: string;
  taluka?: string;
  district?: string;
  state?: string;
  pinCode?: string;
  referralSource?: string;
  isVerified?: boolean;
  registrationDate?: Date;
}

interface VehicleDetails {
  vehicleId?: string;
  vehicleNumber?: string;
  vehicleBrand?: string;
  vehicleModel?: string;
  customModel?: string;
  variant?: string;
  color?: string;
  yearOfPurchase?: number;
  vehiclePhoto?: string;
  isNewVehicle?: boolean;
  chassisNumber?: string;
  selectedParts?: string[];
  vehicleRegistrationDate?: Date;
}

interface InvoiceData {
  // Quotation mode: plain item list (qty, rate, amount), no GST split, no payments.
  quotation?: boolean;
  invoiceNumber: string;
  createdAt: Date;
  dueDate?: Date;
  customerDetails: CustomerDetails;
  vehicleDetails: VehicleDetails[];
  items: Array<{
    name: string;
    hsnNumber?: string | null;
    description?: string;
    quantity: number;
    unitPrice: number;
    total: number;
    productId?: string | null;
    isLabourCharge?: boolean;
    hasGst?: boolean;
    gstPercentage?: number;
    gstAmount?: number;
  }>;
  subtotal: number;
  discountType?: string;
  discountValue?: number;
  discountAmount?: number;
  taxRate?: number;
  taxAmount?: number;
  roundOff?: number;
  totalAmount: number;
  paidAmount?: number;
  dueAmount: number;
  notes?: string;
  terms?: string;
  salesPersonName?: string;
  labourName?: string;
}

const SELLER = {
  name: "MAULI CAR WORLD",
  lines: [
    "PLOT NO-14, OPP PROZONE MALL",
    "CIDCO N-1, CHHATRAPATI SAMBHAJINAGAR",
    "PIN-431001",
    "CONTACT-9422477272/8766039292",
    "EMAIL : MAULICARWORLD7272@GMAIL.COM",
  ],
};

// Edited by an Admin under Settings > Invoice bank details.
const bankLines = (bank: any) =>
  [
    `A/C HOLDER NAME: ${bank.accountHolder}`,
    `BANK NAME: ${bank.bankName}`,
    bank.accountNumber ? `A/C NO: ${bank.accountNumber}` : "",
    bank.branch ? `BRANCH: ${bank.branch}` : "",
    `IFSC CODE: ${bank.ifsc}`,
  ].filter(Boolean);

const STANDARD_TERMS = [
  "All goods once sold will not be taken back or exchanged.",
  "Advance payment is non-refundable.",
  "Fitting charges for the replacement item shall be borne by the customer.",
];

const ONES = [
  "", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
  "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN",
  "SEVENTEEN", "EIGHTEEN", "NINETEEN",
];
const TENS = [
  "", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY",
  "NINETY",
];

// Indian numbering: crore, lakh, thousand, hundred.
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
  const [size, name] = (
    [[1e7, "CRORE"], [1e5, "LAKH"], [1000, "THOUSAND"], [100, "HUNDRED"]] as const
  ).find(([value]) => n >= value)!;
  return [words(Math.floor(n / size)), name, words(n % size)].filter(Boolean).join(" ");
}

export function amountInWords(amount: number): string {
  const paise = Math.round(amount * 100);
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return `INR ${words(rupees) || "ZERO"} RUPEES${rest ? ` AND ${words(rest)} PAISE` : ""} ONLY.`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) =>
  Number.isInteger(round2(n)) ? String(round2(n)) : round2(n).toFixed(2);

type GstLine = { hsn: string; rate: number; total: number; gst: number };

// HSN-wise tax table. All maths in paise. The rows also drive the CGST/SGST lines
// on the bill, so the table and the totals always agree to the paisa.
export function hsnSummary(lines: GstLine[], subtotal: number) {
  const groups = new Map<string, { hsn: string; rate: number; taxable: number; tax: number }>();
  for (const l of lines) {
    const key = `${l.hsn}|${l.rate}`;
    const g = groups.get(key) ?? { hsn: l.hsn, rate: l.rate, taxable: 0, tax: 0 };
    g.taxable += Math.round((l.total - l.gst) * 100);
    g.tax += Math.round(l.gst * 100);
    groups.set(key, g);
  }
  const rows = Array.from(groups.values());
  const tax = rows.reduce((sum, r) => sum + r.tax, 0);
  // Rounding per row can drift a paisa from subtotal - tax; the last row absorbs it.
  if (rows.length) {
    const rest = rows.slice(0, -1).reduce((sum, r) => sum + r.taxable, 0);
    rows[rows.length - 1].taxable = Math.round(subtotal * 100) - tax - rest;
  }
  const withSplit = rows.map((r) => ({ ...r, cgst: Math.floor(r.tax / 2), sgst: r.tax - Math.floor(r.tax / 2) }));
  const cgst = withSplit.reduce((sum, r) => sum + r.cgst, 0);
  return { rows: withSplit, tax, cgst, sgst: tax - cgst };
}

// Callers that pass the saved invoice have productId but no HSN code.
async function hsnByProduct(items: InvoiceData["items"]) {
  const ids = items
    .filter((item) => !item.hsnNumber && /^[0-9a-f]{24}$/i.test(item.productId || ""))
    .map((item) => item.productId);
  if (!ids.length) return new Map<string, string>();
  const products: any[] = await Product.find({ _id: { $in: ids } })
    .select("hsnNumber")
    .lean();
  return new Map<string, string>(products.map((p) => [String(p._id), p.hsnNumber]));
}

function formatInvoiceDate(value?: Date): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return [
    String(date.getDate()).padStart(2, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    date.getFullYear(),
  ].join("/");
}

export async function generateInvoicePDF(
  invoiceData: InvoiceData,
): Promise<string> {
  const hsn = await hsnByProduct(invoiceData.items);
  const bank = await getInvoiceBankDetails();

  return new Promise((resolve, reject) => {
    try {
      const pdfDir = path.join(process.cwd(), "invoices");
      if (!fs.existsSync(pdfDir)) {
        fs.mkdirSync(pdfDir, { recursive: true });
      }

      const filename = `${invoiceData.quotation ? "quotation" : "invoice"}_${invoiceData.invoiceNumber.replace(/\//g, "_")}.pdf`;
      const filepath = path.join(pdfDir, filename);
      const logoPath = path.join(
        process.cwd(),
        "attached_assets",
        "image_1760164042662.png",
      );

      const doc = new PDFDocument({ size: "A4", margins: { top: 40, left: 40, right: 40, bottom: 20 } });
      const stream = fs.createWriteStream(filepath);
      stream.on("finish", () => resolve(filepath));
      stream.on("error", reject);
      doc.pipe(stream);

      const left = 40;
      const width = 515;
      const bottom = 815;
      let y = 40;

      const ensure = (height: number) => {
        if (y + height <= bottom) return false;
        doc.addPage();
        y = 40;
        return true;
      };

      type Cell = [text: string, width: number, align?: "left" | "center" | "right"];
      const rowHeight = (cells: Cell[]) =>
        Math.max(...cells.map(([text, w]) => doc.heightOfString(text || " ", { width: w - 6 }))) + 3;
      const row = (cells: Cell[], bold = false) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
        const height = rowHeight(cells);
        let x = left;
        for (const [text, w, align = "left"] of cells) {
          doc.rect(x, y, w, height).stroke();
          if (text) doc.text(text, x + 3, y + 2, { width: w - 6, align });
          x += w;
        }
        y += height;
      };
      const line = (text: string, x: number, w: number, bold = false) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
        const height = doc.heightOfString(text, { width: w });
        ensure(height);
        doc.text(text, x, y, { width: w });
        y += height + 1;
      };

      doc.lineWidth(0.6);
      const isQuote = !!invoiceData.quotation;
      row([[isQuote ? "QUOTATION" : "Tax Invoice", width, "center"]], true);

      // Seller block with logo
      const headerTop = y;
      y += 4;
      line(SELLER.name, left + 4, 300, true);
      SELLER.lines.forEach((text) => line(text, left + 4, 300));
      if (fs.existsSync(logoPath)) {
        doc.image(logoPath, left + width - 130, headerTop + 5, { fit: [120, 68] });
      }
      y = Math.max(y + 2, headerTop + 78); // room for the logo
      doc.rect(left, headerTop, width, y - headerTop).stroke();

      // Bill To on the left, vehicle beside it, so a long bill still fits one page
      const billTop = y;
      y += 4;
      const customer = invoiceData.customerDetails;
      const address = [customer.address, customer.city, customer.district, customer.pinCode]
        .filter(Boolean)
        .join(", ");
      let x = left + 4;
      const field = (label: string, value: unknown) => {
        if (value) line(`${label}: ${value}`, x, 250);
      };
      line(isQuote ? "TO:" : "BILL TO:", x, 250, true);
      line(customer.fullName, x, 250, true);
      field(isQuote ? "QUOTATION NO" : "INVOICE NO", invoiceData.invoiceNumber);
      field("DATE", formatInvoiceDate(invoiceData.createdAt));
      field(isQuote ? "VALID ON" : "DUE DATE", formatInvoiceDate(invoiceData.dueDate));
      field("MOBILE", customer.mobileNumber);
      field("ADDRESS", address);
      field(isQuote ? "SALESMAN" : "SALES PERSON", invoiceData.salesPersonName);
      field("LABOUR", invoiceData.labourName);
      const customerBottom = y;
      y = billTop + 4;
      x = left + 270;
      (invoiceData.vehicleDetails || []).forEach((vehicle) => {
        field("VEHICLE DETAILS", [vehicle.vehicleBrand, vehicle.vehicleModel].filter(Boolean).join("-"));
        field("NUMBER", vehicle.vehicleNumber);
        field("MODEL", vehicle.customModel);
        field("VARIANT", vehicle.variant);
        field("COLOUR", vehicle.color);
        field("YEAR", vehicle.yearOfPurchase);
        field("CHASSIS", vehicle.chassisNumber);
        if (vehicle.isNewVehicle != null) field("CONDITION", vehicle.isNewVehicle ? "NEW" : "USED");
      });
      y = Math.max(y, customerBottom);
      doc.rect(left, billTop, width, y - billTop).stroke();

      // Items
      const header = () =>
        row(
          isQuote
            ? [
                ["S.NO", 32, "center"],
                ["ITEM NAME & SERVICE", 297, "center"],
                ["QTY", 46, "center"],
                ["RATE", 70, "right"],
                ["AMOUNT", 70, "right"],
              ]
            : [
            ["S.NO", 32, "center"],
            ["DESCRIPTION OF GOODS", 207, "center"],
            ["HSN/SAC", 62, "center"],
            ["GST RATE", 48, "center"],
            ["QTY", 36, "center"],
            ["RATE", 60, "right"],
            ["AMOUNT", 70, "right"],
          ],
          true,
        );
      header();

      // A bill-total discount lowers the taxable value too, so scale each line's GST.
      const discount = isQuote ? 0 : invoiceData.discountAmount || 0;
      const keep = invoiceData.subtotal > 0 ? (invoiceData.subtotal - discount) / invoiceData.subtotal : 1;
      let gstBefore = 0;
      const lines: GstLine[] = [];
      const rates = new Set<number>();
      invoiceData.items.forEach((item, index) => {
        if (isQuote) {
          const cells: Cell[] = [
            [String(index + 1), 32, "center"],
            [[item.name, item.description].filter(Boolean).join("\n"), 297],
            [String(item.quantity), 46, "center"],
            [money(item.unitPrice), 70, "right"],
            [money(item.unitPrice * item.quantity), 70, "right"],
          ];
          doc.font("Helvetica").fontSize(8);
          if (ensure(rowHeight(cells))) header();
          row(cells);
          return;
        }
        // CRM prices include GST; the bill shows the taxable value and adds GST below.
        const gst = item.hasGst ? item.gstAmount || 0 : 0;
        gstBefore += gst;
        const amount = item.total - gst;
        const rate = item.hasGst ? item.gstPercentage ?? 18 : 0;
        const code = item.hsnNumber || hsn.get(item.productId || "") || "";
        lines.push({ hsn: code, rate, total: item.total * keep, gst: gst * keep });
        if (gst) rates.add(rate);
        const chargeOnly = item.isLabourCharge && item.quantity === 1;
        const cells: Cell[] = [
          [String(index + 1), 32, "center"],
          [[item.name, item.description].filter(Boolean).join("\n"), 207],
          [code, 62, "right"],
          [item.hasGst && !chargeOnly ? `${rate}%` : "", 48, "right"],
          [chargeOnly ? "" : String(item.quantity), 36, "center"],
          [chargeOnly ? "" : money(item.quantity ? amount / item.quantity : amount), 60, "right"],
          [money(amount), 70, "right"],
        ];
        doc.font("Helvetica").fontSize(8);
        if (ensure(rowHeight(cells))) header();
        row(cells);
      });

      // Totals. Older bills carry tax on top in taxAmount instead of per item.
      const summary = hsnSummary(lines, invoiceData.subtotal - discount);
      const taxOnTop = summary.tax ? 0 : invoiceData.taxAmount || 0;
      const gstTotal = summary.tax ? summary.tax / 100 : round2(taxOnTop);
      const cgst = summary.tax ? summary.cgst / 100 : round2(gstTotal / 2);
      const sgst = round2(gstTotal - cgst);
      const onlyRate = taxOnTop ? invoiceData.taxRate : rates.size === 1 ? Array.from(rates)[0] : 0;
      const half = onlyRate ? `@${onlyRate / 2}%` : "";
      const total = (label: string, value: string, bold = false) => {
        ensure(16);
        row([[label, 445, "right"], [value, 70, "right"]], bold);
      };
      if (isQuote) {
        total("TOTAL", money(invoiceData.subtotal), true);
      } else if (discount && !taxOnTop) {
        // Discount first, then GST on what is left, so the GST shown is the GST owed.
        total("TOTAL", money(invoiceData.subtotal - gstBefore), true);
      } else {
        total("TOTAL", money(invoiceData.subtotal - (taxOnTop ? 0 : gstTotal)), true);
        total(`CGST${half}`, money(cgst));
        total(`SGST${half}`, money(sgst));
      }
      if (invoiceData.discountAmount) {
        const percent =
          invoiceData.discountType === "percentage" && invoiceData.discountValue
            ? ` (${invoiceData.discountValue}%)`
            : "";
        const shown =
          discount && !taxOnTop && !isQuote
            ? invoiceData.subtotal - gstBefore - (invoiceData.subtotal - discount - gstTotal)
            : invoiceData.discountAmount;
        total(`DISCOUNT${percent}`, `-${money(shown)}`);
      }
      if (discount && !taxOnTop && !isQuote) {
        total("TAXABLE VALUE", money(invoiceData.subtotal - discount - gstTotal), true);
        total(`CGST${half}`, money(cgst));
        total(`SGST${half}`, money(sgst));
      }
      if (invoiceData.roundOff) total("ROUND OFF", money(invoiceData.roundOff));
      total("GRAND TOTAL", money(invoiceData.totalAmount), true);
      if (invoiceData.paidAmount && !isQuote) {
        total("AMOUNT RECEIVED", money(invoiceData.paidAmount));
        total("BALANCE DUE", money(invoiceData.dueAmount), true);
      }

      ensure(40);
      row([["AMOUNT CHARGEABLE (in words)", width]]);
      row([[amountInWords(invoiceData.totalAmount), width]], true);
      row([["E. & O.E", width, "right"]]);

      // HSN-wise tax summary, only when the bill actually carries GST.
      // shortcut: older bills with tax on top (taxAmount) have no per-item split, so no table.
      if (summary.tax && !isQuote) {
        const widths = [140, 80, 50, 65, 50, 65, 65];
        const head = () =>
          row(
            ["HSN/SAC", "Taxable Value", "CGST Rate", "CGST Amount", "SGST Rate", "SGST Amount", "Total Tax"].map(
              (text, i) => [text, widths[i], i ? "center" : "left"] as Cell,
            ),
            true,
          );
        y += 6;
        ensure(60);
        head();
        const half = (r: { rate: number }) => `${r.rate / 2}%`;
        for (const r of summary.rows) {
          const cells: Cell[] = [
            [r.hsn || "-", widths[0]],
            [money(r.taxable / 100), widths[1], "right"],
            [half(r), widths[2], "right"],
            [money(r.cgst / 100), widths[3], "right"],
            [half(r), widths[4], "right"],
            [money(r.sgst / 100), widths[5], "right"],
            [money(r.tax / 100), widths[6], "right"],
          ];
          doc.font("Helvetica").fontSize(8);
          if (ensure(rowHeight(cells))) head();
          row(cells);
        }
        const sum = (key: "taxable" | "cgst" | "sgst" | "tax") =>
          money(summary.rows.reduce((n, r) => n + r[key], 0) / 100);
        ensure(30);
        row(
          [
            ["Total", widths[0], "right"],
            [sum("taxable"), widths[1], "right"],
            ["", widths[2]],
            [sum("cgst"), widths[3], "right"],
            ["", widths[4]],
            [sum("sgst"), widths[5], "right"],
            [sum("tax"), widths[6], "right"],
          ],
          true,
        );
        row([[`Tax Amount (in words): ${amountInWords(summary.tax / 100)}`, width]], true);
      }

      if (invoiceData.notes) {
        y += 4;
        line(`Notes: ${invoiceData.notes}`, left + 4, width - 8);
      }

      // Terms on the left, bank details on the right, so the footer fits under a long bill.
      const terms = [...STANDARD_TERMS, ...(invoiceData.terms ? [invoiceData.terms] : [])];
      ensure(140);
      y += 6;
      doc.moveTo(left, y).lineTo(left + width, y).stroke();
      y += 5;
      const footTop = y;
      const rightX = left + 270;
      const rightW = width - 274;
      line("COMPANY'S BANK DETAILS", rightX, rightW, true);
      bankLines(bank).forEach((text) => line(text, rightX, rightW));
      const bankEnd = y;
      y = footTop;
      line("TERMS & CONDITIONS", left + 4, 255, true);
      terms.forEach((text, i) => line(`${i + 1}. ${text}`, left + 4, 255));
      y = Math.max(y, bankEnd) + 8;
      doc.font("Helvetica-Bold").text(`FOR ${SELLER.name}`, rightX, y, { width: rightW, align: "right" });
      doc.font("Helvetica").text("AUTHORISED SIGNATORY", rightX, y + 30, { width: rightW, align: "right" });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
