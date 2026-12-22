import type { Express } from "express";
import { z } from "zod";
import {
  requireAuth,
  requirePermission,
  requireRole,
} from "../middleware";
import { Notification } from "../models/Notification";
import { Product } from "../models/Product";
import { ServiceVisit } from "../models/ServiceVisit";
import {
  DEFAULT_SERVICE_PRICES,
  ServicePrice,
} from "../models/ServicePrice";
import { handleRouteError } from "./helpers";

const priceSchema = z.object({
  name: z.string().trim().min(1, "Service name is required").max(80),
  amount: z.coerce.number().min(0, "Amount cannot be negative"),
});

export function registerServiceExtrasRoutes(app: Express) {
  // Every signed-in user can pick a service; seeds the client's list on first use.
  app.get("/api/service-prices", requireAuth, async (_req, res) => {
    try {
      if ((await ServicePrice.estimatedDocumentCount()) === 0) {
        await ServicePrice.insertMany(DEFAULT_SERVICE_PRICES, { ordered: false }).catch(() => {});
      }
      res.json(await ServicePrice.find().sort({ name: 1 }).lean());
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch service prices");
    }
  });

  // Adding an existing name updates its amount.
  app.post("/api/service-prices", requireAuth, requireRole("Admin", "Manager"), async (req, res) => {
    const parsed = priceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }
    try {
      const saved = await ServicePrice.findOneAndUpdate(
        { name: parsed.data.name },
        parsed.data,
        { new: true, upsert: true },
      );
      res.json(saved);
    } catch (error) {
      handleRouteError(res, error, "Failed to save service price");
    }
  });

  app.delete("/api/service-prices/:id", requireAuth, requireRole("Admin", "Manager"), async (req, res) => {
    try {
      await ServicePrice.findByIdAndDelete(req.params.id);
      res.json({ success: true });
    } catch (error) {
      handleRouteError(res, error, "Failed to delete service price");
    }
  });

  /**
   * Cashier / counter scan: scanning a part's barcode marks it checked on the job.
   * A barcode that is not on the job is an add-on: it is added, and labour is told.
   */
  // Labour cannot tick their own parts: only counter / sales / management scan.
  app.post("/api/service-visits/:id/scan", requireAuth, requireRole("Admin", "Manager", "Sales Executive", "Cashier"), async (req, res) => {
    try {
      const code = String(req.body?.barcode || "").trim();
      if (!code) return res.status(400).json({ error: "Barcode is required" });

      const visit: any = await ServiceVisit.findById(req.params.id);
      if (!visit) return res.status(404).json({ error: "Service visit not found" });
      if (visit.status === "completed") {
        return res.status(400).json({ error: "This job is already completed" });
      }
      const product: any = await Product.findOne({ barcode: code });
      if (!product) return res.status(404).json({ error: `No product with barcode ${code}` });

      const line = visit.partsUsed.find((p: any) => String(p.productId) === String(product._id) && !p.scanned);
      let addOn = false;
      if (line) {
        line.scanned = true;
      } else {
        addOn = true;
        visit.partsUsed.push({
          productId: product._id,
          name: product.productName,
          quantity: 1,
          price: Number(product.sellingPrice || 0),
          scanned: true,
        });
        await Notification.create({
          message: `Add-on item scanned for ${visit.vehicleReg}: ${product.productName}`,
          type: "info",
          targetRole: "Service Staff",
          relatedId: visit._id,
          link: "/visits",
        });
      }
      // The cashier's scan request is answered once every catalogue part is checked.
      if (!visit.partsUsed.some((p: any) => p.productId && !p.scanned)) visit.scanRequested = false;
      await visit.save();
      res.json({ addOn, product: product.productName, visit });
    } catch (error) {
      handleRouteError(res, error, "Failed to scan item");
    }
  });

  // Salesman added items while the job is in progress: ask the cashier to scan them.
  app.post("/api/service-visits/:id/request-scan", requireAuth, requireRole("Admin", "Manager", "Sales Executive", "Cashier"), async (req, res) => {
    try {
      const visit: any = await ServiceVisit.findById(req.params.id);
      if (!visit) return res.status(404).json({ error: "Service visit not found" });
      if (visit.status === "completed") {
        return res.status(400).json({ error: "This job is already completed" });
      }
      visit.scanRequested = true;
      await visit.save();
      await visit.populate("customerId");
      await visit.populate("handlerIds");
      await Notification.create({
        message: `${visit.vehicleReg}: new items were added, please scan them`,
        type: "info",
        targetRole: "Cashier",
        relatedId: visit._id,
        link: "/visits",
      });
      res.json(visit);
    } catch (error) {
      handleRouteError(res, error, "Failed to request scan");
    }
  });
}
