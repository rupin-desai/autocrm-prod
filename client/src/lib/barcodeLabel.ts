import JsBarcode from "jsbarcode";
import logo from "@assets/mauli-logo-2026.png";

// Label roll size. Change here once the printer from Phase 0 is confirmed (e.g. 80 x 50).
const LABEL_WIDTH_MM = 58;
const LABEL_HEIGHT_MM = 40;

type LabelProduct = {
  barcode?: string;
  productId?: string; // the shop's own product code
  productName?: string;
  name?: string;
  mrp?: number;
  sellingPrice?: number;
};

const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const rupees = (n: unknown) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

// The item code under the bars is the product's barcode: staff can type their own (e.g. LKZZ0015500) in the product form.
export function labelsHtml(products: LabelProduct[]) {
  const labels = products
    .filter((p) => p.barcode)
    .map((p) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      JsBarcode(svg, p.barcode!, { format: "CODE128", displayValue: false, margin: 0, height: 60, width: 2 });
      svg.setAttribute("preserveAspectRatio", "none");
      const code = String(p.productId || "").trim();
      return `<div class="label">
        ${code ? `<div class="pcode">${esc(code)}</div>` : ""}
        <div class="top"><img src="${logo}" alt=""><div class="name${code ? " coded" : ""}">${esc(p.productName || p.name)}</div></div>
        <div class="bottom">
          <div class="prices">
            ${Number(p.mrp) > 0 ? `<div class="tag">MRP</div><div class="amt">${rupees(p.mrp)}</div>` : ""}
            <div class="tag">PRICE</div><div class="amt">${rupees(p.sellingPrice)}</div>
          </div>
          <div class="bars">${svg.outerHTML}<div class="code">${esc(p.barcode)}</div></div>
        </div>
      </div>`;
    });
  if (!labels.length) return "";

  return `<!doctype html><html><head><style>
    @page { size: ${LABEL_WIDTH_MM}mm ${LABEL_HEIGHT_MM}mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; }
    body { font-family: Arial, sans-serif; color: #000; }
    .label { position: relative; width: ${LABEL_WIDTH_MM}mm; height: ${LABEL_HEIGHT_MM}mm; padding: 1.5mm 2mm; overflow: hidden;
      display: flex; flex-direction: column; gap: 1.5mm; page-break-after: always; }
    .top { display: flex; align-items: center; gap: 2mm; height: 14mm; border-bottom: 0.2mm solid #000; padding-bottom: 1mm; }
    .top img { height: 12mm; width: auto; flex: none; }
    .name { font-size: 9pt; font-weight: bold; line-height: 1.15; text-align: center; flex: 1;
      display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    /* Product code sits in the top-right corner; coded names leave room for it. */
    .pcode { position: absolute; top: 0.6mm; right: 1.5mm; font-size: 6.5pt; font-weight: bold; font-family: monospace; max-width: 24mm; overflow: hidden; white-space: nowrap; }
    .name.coded { padding-top: 2.2mm; font-size: 8pt; }
    .bottom { display: flex; gap: 2mm; flex: 1; min-height: 0; }
    .prices { width: 19mm; flex: none; border: 0.3mm solid #000; border-radius: 1mm; padding: 0.5mm; text-align: center; display: flex; flex-direction: column; justify-content: center; }
    .tag { background: #000; color: #fff; font-size: 6pt; font-weight: bold; padding: 0.2mm 0; }
    .amt { font-size: 10.5pt; font-weight: bold; margin-bottom: 0.6mm; white-space: nowrap; }
    .bars { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; }
    /* ~2mm quiet zone each side so scanners lock on */
    svg { width: 29mm; height: 13.5mm; }
    .code { font-size: 8pt; font-weight: bold; font-family: monospace; margin-top: 2mm; white-space: nowrap; }
  </style></head><body>${labels.join("")}</body></html>`;
}

// shortcut: browser print works with any printer that has a driver; switch to ZPL/ESC-POS only if the chosen printer cannot take a custom page size.
export async function printLabels(products: LabelProduct[]) {
  const html = labelsHtml(products);
  if (!html) return;

  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  // Printing before the logo has loaded gives a label without it.
  await Promise.all(Array.from(doc.images).map((img) => img.decode().catch(() => {})));

  const win = frame.contentWindow!;
  win.onafterprint = () => frame.remove();
  win.focus();
  win.print();
}
