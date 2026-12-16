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

      const filename = `invoice_${invoiceData.invoiceNumber.replace(/\//g, "_")}.pdf`;
      const filepath = path.join(pdfDir, filename);
      const logoPath = path.join(
        process.cwd(),
        "attached_assets",
        "image_1760164042662.png",
      );

      const doc = new PDFDocument({ size: "A4", margin: 40 });
      const stream = fs.createWriteStream(filepath);
      stream.on("finish", () => resolve(filepath));
      stream.on("error", reject);
      doc.pipe(stream);

      const left = 40;
      const width = 515;
      const bottom = 800;
      let y = 40;

      const ensure = (height: number) => {
        if (y + height <= bottom) return false;
        doc.addPage();
        y = 40;
        return true;
      };

      type Cell = [text: string, width: number, align?: "left" | "center" | "right"];
      const rowHeight = (cells: Cell[]) =>
        Math.max(...cells.map(([text, w]) => doc.heightOfString(text || " ", { width: w - 6 }))) + 5;
      const row = (cells: Cell[], bold = false) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5);
        const height = rowHeight(cells);
        let x = left;
        for (const [text, w, align = "left"] of cells) {
          doc.rect(x, y, w, height).stroke();
          if (text) doc.text(text, x + 3, y + 3.5, { width: w - 6, align });
          x += w;
        }
        y += height;
      };
      const line = (text: string, x: number, w: number, bold = false) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5);
        const height = doc.heightOfString(text, { width: w });
        ensure(height);
        doc.text(text, x, y, { width: w });
        y += height + 1.5;
      };

      doc.lineWidth(0.6);
      row([["Tax Invoice", width, "center"]], true);

      // Seller block with logo
      const headerTop = y;
      y += 4;
      line(SELLER.name, left + 4, 300, true);
      SELLER.lines.forEach((text) => line(text, left + 4, 300));
      if (fs.existsSync(logoPath)) {
        doc.image(logoPath, left + width - 130, headerTop + 5, { fit: [120, 68] });
      }
      y += 2;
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
      line("BILL TO:", x, 250, true);
      line(customer.fullName, x, 250, true);
      field("INVOICE NO", invoiceData.invoiceNumber);
      field("DATE", formatInvoiceDate(invoiceData.createdAt));
      field("DUE DATE", formatInvoiceDate(invoiceData.dueDate));
      field("MOBILE", customer.mobileNumber);
      field("ADDRESS", address);
      field("SALES PERSON", invoiceData.salesPersonName);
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
          [
            ["S.NO", 32, "center"],
            ["DESCRIPTION OF GOODS", 213, "center"],
            ["HSN/SAC", 62, "center"],
            ["GST RATE", 42, "center"],
            ["QTY", 36, "center"],
            ["RATE", 60, "right"],
            ["AMOUNT", 70, "right"],
          ],
          true,
        );
      header();

      let itemGst = 0;
      const rates = new Set<number>();
      invoiceData.items.forEach((item, index) => {
        // CRM prices include GST; the bill shows the taxable value and adds GST below.
        const gst = item.hasGst ? item.gstAmount || 0 : 0;
        const amount = item.total - gst;
        const rate = item.hasGst ? item.gstPercentage ?? 18 : 0;
        itemGst += gst;
        if (gst) rates.add(rate);
        const chargeOnly = item.isLabourCharge && item.quantity === 1;
        const cells: Cell[] = [
          [String(index + 1), 32, "center"],
          [[item.name, item.description].filter(Boolean).join("\n"), 213],
          [item.hsnNumber || hsn.get(item.productId || "") || "", 62, "right"],
          [item.hasGst && !chargeOnly ? `${rate}%` : "", 42, "right"],
          [chargeOnly ? "" : String(item.quantity), 36, "center"],
          [chargeOnly ? "" : money(item.quantity ? amount / item.quantity : amount), 60, "right"],
          [money(amount), 70, "right"],
        ];
        doc.font("Helvetica").fontSize(8.5);
        if (ensure(rowHeight(cells))) header();
        row(cells);
      });

      // Totals. Older bills carry tax on top in taxAmount instead of per item.
      const taxOnTop = itemGst ? 0 : invoiceData.taxAmount || 0;
      const gstTotal = round2(itemGst || taxOnTop);
      const cgst = round2(gstTotal / 2);
      const sgst = round2(gstTotal - cgst);
      const onlyRate = taxOnTop ? invoiceData.taxRate : rates.size === 1 ? Array.from(rates)[0] : 0;
      const half = onlyRate ? `@${onlyRate / 2}%` : "";
      const total = (label: string, value: string, bold = false) => {
        ensure(16);
        row([[label, 445, "right"], [value, 70, "right"]], bold);
      };
      total("TOTAL", money(invoiceData.subtotal - (taxOnTop ? 0 : gstTotal)), true);
      total(`CGST${half}`, money(cgst));
      total(`SGST${half}`, money(sgst));
      if (invoiceData.discountAmount) {
        const percent =
          invoiceData.discountType === "percentage" && invoiceData.discountValue
            ? ` (${invoiceData.discountValue}%)`
            : "";
        total(`DISCOUNT${percent}`, `-${money(invoiceData.discountAmount)}`);
      }
      if (invoiceData.roundOff) total("ROUND OFF", money(invoiceData.roundOff));
      total("GRAND TOTAL", money(invoiceData.totalAmount), true);
      if (invoiceData.paidAmount) {
        total("AMOUNT RECEIVED", money(invoiceData.paidAmount));
        total("BALANCE DUE", money(invoiceData.dueAmount), true);
      }

      ensure(40);
      row([["AMOUNT CHARGEABLE (in words)", width]]);
      row([[amountInWords(invoiceData.totalAmount), width]], true);
      row([["E. & O.E", width, "right"]]);

      if (invoiceData.notes) {
        y += 4;
        line(`Notes: ${invoiceData.notes}`, left + 4, width - 8);
      }

      // Bank details
      ensure(80);
      y += 6;
      line("COMPANY'S BANK DETAILS", left + 220, width - 224, true);
      bankLines(bank).forEach((text) => line(text, left + 220, width - 224));

      // Terms and signature
      const terms = [...STANDARD_TERMS, ...(invoiceData.terms ? [invoiceData.terms] : [])];
      ensure(90);
      y += 8;
      doc.moveTo(left, y).lineTo(left + width, y).stroke();
      y += 5;
      const termsTop = y;
      line("TERMS & CONDITIONS", left + 4, 330, true);
      terms.forEach((text, i) => line(`${i + 1}. ${text}`, left + 4, 330));
      doc.font("Helvetica-Bold").text(`FOR ${SELLER.name}`, left + 340, termsTop, {
        width: 171,
        align: "right",
      });
      y = Math.max(y, termsTop + 60);
      doc.font("Helvetica").text("AUTHORISED SIGNATORY", left + 340, y - 10, {
        width: 171,
        align: "right",
      });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
