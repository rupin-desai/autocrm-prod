import type { Express } from "express";
import { requireAuth, requirePermission } from "../middleware";
import { Product } from "../models/Product";
import { Invoice } from "../models/Invoice";
import { PurchaseBill } from "../models/PurchaseBill";
import { WarehouseStock } from "../models/WarehouseStock";
import { Warehouse } from "../models/Warehouse";
import { Supplier } from "../models/Supplier";
import { handleRouteError } from "./helpers";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Stock query: one item with its stock, where it is kept, who supplied it at what rate,
// and which customers bought it at what rate. Bills are matched by the linked product,
// or by the same name for older bills.
export function registerStockQueryRoutes(app: Express) {
  app.get("/api/stock-query/:productId", requireAuth, requirePermission("inventory", "read"), async (req, res) => {
    try {
      const product: any = await Product.findById(req.params.productId).lean();
      if (!product) return res.status(404).json({ error: "Product not found" });
      const name = product.productName || product.name || "";
      const sameName = new RegExp(`^${escape(name)}$`, "i");
      const [stock, bills, invoices] = await Promise.all([
        WarehouseStock.find({ productId: product._id }).lean(),
        PurchaseBill.find({ status: { $ne: "cancelled" }, $or: [{ "lines.productId": product._id }, { "lines.description": sameName }] })
          .sort({ supplierInvoiceDate: -1 })
          .limit(100)
          .lean(),
        Invoice.find({ status: "approved", "items.productId": String(product._id) })
          .select("invoiceNumber createdAt customerDetails items")
          .sort({ createdAt: -1 })
          .limit(100)
          .lean(),
      ]);
      const [warehouses, suppliers]: any[] = await Promise.all([
        Warehouse.find({ _id: { $in: stock.map((s: any) => s.warehouseId) } }).select("warehouseName").lean(),
        Supplier.find({ _id: { $in: bills.map((b: any) => b.supplierId) } }).select("name phone mobileNumber").lean(),
      ]);
      const whName = new Map(warehouses.map((w: any) => [String(w._id), w.warehouseName]));
      const supName = new Map(suppliers.map((s: any) => [String(s._id), s]));
      res.json({
        product: {
          _id: product._id,
          name,
          brand: product.brand,
          stockQty: product.stockQty,
          godown: product.godown || "",
          sellingPrice: product.sellingPrice,
          purchaseRate: product.purchaseRate || 0,
        },
        locations: stock.map((s: any) => ({ warehouse: whName.get(String(s.warehouseId)) || "—", quantity: s.quantityOnHand })),
        purchases: bills.flatMap((b: any) =>
          (b.lines || [])
            .filter((l: any) => String(l.productId) === String(product._id) || sameName.test(l.description || ""))
            .map((l: any) => ({
              supplier: (supName.get(String(b.supplierId)) as any)?.name || "—",
              contact: (supName.get(String(b.supplierId)) as any)?.mobileNumber || (supName.get(String(b.supplierId)) as any)?.phone || "",
              billNumber: b.supplierInvoiceNumber,
              date: b.supplierInvoiceDate,
              quantity: l.quantity,
              rate: (l.ratePaise || 0) / 100,
            })),
        ),
        sales: invoices.flatMap((inv: any) =>
          (inv.items || [])
            .filter((i: any) => String(i.productId) === String(product._id))
            .map((i: any) => ({
              customer: inv.customerDetails?.fullName || "—",
              invoiceNumber: inv.invoiceNumber,
              date: inv.createdAt,
              quantity: i.quantity,
              rate: i.unitPrice,
            })),
        ),
      });
    } catch (error) {
      handleRouteError(res, error, "Failed to load the stock query");
    }
  });
}
