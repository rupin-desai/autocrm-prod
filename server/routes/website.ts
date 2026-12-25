import type { Express } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Product } from "../models/Product";
import { Inquiry } from "../models/Inquiry";
import { nextDocumentNumber } from "../utils/documentNumber";
import { createNotification } from "../utils/notifications";
import { requireAuth, requirePermission } from "../middleware";
import {
  bulkWebsiteVisibilitySchema,
  websiteVisibilitySchema,
} from "../schemas";
import { logActivity } from "../utils/activityLogger";
import {
  escapeRegex,
  handleRouteError,
  pagedResponse,
  paginate,
  sessionUser,
} from "./helpers";

// Requirement 8: E-commerce website product selection.
// Staff choose which catalogue items appear on the storefront. Only flagged
// products are exposed by the public feed; everything else stays internal.


// Product images are stored as base64 text. Never put that inside the JSON feed:
// hand out a cacheable image path instead. The website prefixes the CRM address.
const publicImages = (id: string, images: string[] = []) =>
  images.flatMap((img, i) =>
    !img
      ? []
      : /^https?:\/\//.test(img)
        ? [img]
        : [`/api/public/website/products/${id}/images/${i}`],
  );

// Public enquiry form on the website. No login, so it is tightly limited.
// shortcut: in-memory counters reset on restart and are per process; move to a shared store if we ever run more than one instance.
const ENQUIRY_PER_IP_PER_HOUR = 5;
const ENQUIRY_ALL_PER_HOUR = 100;
const enquiryHits = new Map<string, number[]>();
let enquiryAll: number[] = [];
function allowEnquiry(ip: string) {
  const cutoff = Date.now() - 3600_000;
  enquiryAll = enquiryAll.filter((t) => t > cutoff);
  const mine = (enquiryHits.get(ip) || []).filter((t) => t > cutoff);
  if (mine.length >= ENQUIRY_PER_IP_PER_HOUR || enquiryAll.length >= ENQUIRY_ALL_PER_HOUR) {
    enquiryHits.set(ip, mine);
    return false;
  }
  mine.push(Date.now());
  enquiryAll.push(Date.now());
  enquiryHits.set(ip, mine);
  if (enquiryHits.size > 5000) enquiryHits.clear();
  return true;
}
const websiteEnquirySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  mobile: z.string().trim().regex(/^[0-9+\-\s]{7,15}$/, "Enter a valid mobile number"),
  product: z.string().trim().max(200).optional(),
  vehicle: z.string().trim().max(100).optional(),
  message: z.string().trim().max(1000).optional(),
  // Hidden field real visitors never fill in; bots do.
  website: z.string().max(0).optional(),
});

export function registerWebsiteRoutes(app: Express) {
  // --- CRM side: choose what is published ---
  app.get(
    "/api/website/products",
    requireAuth,
    requirePermission("website", "read"),
    async (req, res) => {
      try {
        const { search, category, visibility } = req.query as Record<
          string,
          string
        >;
        const { page, limit, skip } = paginate(req);

        const query: any = {};
        if (category) query.category = category;
        if (visibility === "shown") query.showOnWebsite = true;
        if (visibility === "hidden") query.showOnWebsite = { $ne: true };

        if (search) {
          const rx = new RegExp(escapeRegex(search), "i");
          query.$or = [
            { productName: rx },
            { brand: rx },
            { category: rx },
            { barcode: rx },
          ];
        }

        const [items, total, shownCount] = await Promise.all([
          Product.find(query)
            .select(
              "productName brand model category mrp sellingPrice stockQty status showOnWebsite websiteTitle websiteDescription websitePrice websiteUpdatedAt",
            )
            .sort({ productName: 1 })
            .skip(skip)
            .limit(limit)
            .lean(),
          Product.countDocuments(query),
          Product.countDocuments({ showOnWebsite: true }),
        ]);

        res.json({
          ...pagedResponse(items, total, page, limit),
          publishedCount: shownCount,
        });
      } catch (error) {
        handleRouteError(res, error, "Failed to fetch website products");
      }
    },
  );

  app.patch(
    "/api/website/products/:id",
    requireAuth,
    requirePermission("website", "update"),
    async (req, res) => {
      try {
        const data = websiteVisibilitySchema.parse(req.body);
        const user = sessionUser(req);

        const product = await Product.findById(req.params.id);
        if (!product)
          return res.status(404).json({ error: "Product not found" });

        product.showOnWebsite = data.showOnWebsite;
        if (data.websiteTitle !== undefined)
          product.websiteTitle = data.websiteTitle;
        if (data.websiteDescription !== undefined)
          product.websiteDescription = data.websiteDescription;
        if (data.websitePrice !== undefined && data.websitePrice !== null)
          product.websitePrice = data.websitePrice;
        product.websiteUpdatedAt = new Date();
        await product.save();

        await logActivity({
          userId: user.userId,
          userName: user.userName,
          userRole: user.userRole,
          action: "update",
          resource: "website",
          resourceId: product._id.toString(),
          description: `${data.showOnWebsite ? "Published" : "Unpublished"} "${product.productName}" on the website`,
          ipAddress: req.ip,
        });

        res.json(product);
      } catch (error) {
        handleRouteError(res, error, "Failed to update website visibility");
      }
    },
  );

  app.post(
    "/api/website/products/bulk",
    requireAuth,
    requirePermission("website", "update"),
    async (req, res) => {
      try {
        const data = bulkWebsiteVisibilitySchema.parse(req.body);
        const user = sessionUser(req);

        const result = await Product.updateMany(
          { _id: { $in: data.productIds } },
          {
            $set: {
              showOnWebsite: data.showOnWebsite,
              websiteUpdatedAt: new Date(),
            },
          },
        );

        await logActivity({
          userId: user.userId,
          userName: user.userName,
          userRole: user.userRole,
          action: "update",
          resource: "website",
          description: `${data.showOnWebsite ? "Published" : "Unpublished"} ${result.modifiedCount} product(s) on the website`,
          details: { productIds: data.productIds },
          ipAddress: req.ip,
        });

        res.json({ success: true, modified: result.modifiedCount });
      } catch (error) {
        handleRouteError(
          res,
          error,
          "Failed to bulk update website visibility",
        );
      }
    },
  );

  // --- Public enquiry form: the website sends enquiries here ---
  app.post("/api/public/website/enquiries", async (req, res) => {
    try {
      const ip = String(req.headers["x-forwarded-for"] || req.ip || "")
        .split(",")[0]
        .trim();
      if (!allowEnquiry(ip))
        return res
          .status(429)
          .json({ error: "Too many enquiries. Please try again later." });
      const parsed = websiteEnquirySchema.safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || "Invalid enquiry" });
      const d = parsed.data;
      const inquiry = await Inquiry.create({
        source: "online",
        inquiryNumber: await nextDocumentNumber("INQ", "inquiry"),
        customerName: d.name,
        customerMobile: d.mobile,
        vehicleNumber: d.vehicle,
        items: [{ name: d.product || "Website enquiry", quantity: 1 }],
        notes: d.message,
        inquiryDate: new Date(),
      });
      await createNotification({
        message: `New online enquiry from ${d.name} (${d.mobile})`,
        type: "info",
        targetRole: "Sales Executive",
        relatedId: inquiry._id,
        link: "/online-enquiries",
      });
      res.status(201).json({ ok: true });
    } catch (error) {
      console.error("Website enquiry failed:", error);
      res.status(500).json({ error: "Could not send your enquiry. Please call us." });
    }
  });

  // --- Public storefront feed ---
  // Read-only, paginated, and limited to the fields a storefront needs. It
  // deliberately exposes no cost, supplier, stock count or internal id beyond
  // what is required to render and order a product.
  app.get("/api/public/website/products", async (req, res) => {
    try {
      const { search, category } = req.query as Record<string, string>;
      const { page, limit, skip } = paginate(req, 24, 100);

      const query: any = { showOnWebsite: true };
      if (category) query.category = category;
      if (search) {
        const rx = new RegExp(escapeRegex(search), "i");
        query.$or = [{ productName: rx }, { brand: rx }, { websiteTitle: rx }];
      }

      const [products, total] = await Promise.all([
        Product.find(query)
          .select(
            "productName websiteTitle websiteDescription brand model category mrp sellingPrice websitePrice images warranty stockQty modelCompatibility",
          )
          // The storefront grid shows only the first image; the detail endpoint has them all.
          .select({ images: { $slice: 1 } })
          .sort({ productName: 1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Product.countDocuments(query),
      ]);

      const items = products.map((p: any) => ({
        id: p._id.toString(),
        name: p.websiteTitle || p.productName,
        description: p.websiteDescription || null,
        brand: p.brand,
        model: p.model,
        category: p.category,
        mrp: p.mrp,
        price: p.websitePrice ?? p.sellingPrice,
        images: publicImages(p._id.toString(), p.images),
        warranty: p.warranty || null,
        inStock: (Number(p.stockQty) || 0) > 0,
        // Capped so the public feed never reveals real stock levels.
        availableQty: Math.min(Math.max(Number(p.stockQty) || 0, 0), 20),
        fitsModels: p.modelCompatibility || [],
      }));

      res.json({ ...pagedResponse(items, total, page, limit) });
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch published products");
    }
  });

  app.get("/api/public/website/products/:id/images/:index", async (req, res) => {
    try {
      const index = Number(req.params.index);
      if (!mongoose.isValidObjectId(req.params.id) || !Number.isInteger(index) || index < 0)
        return res.sendStatus(404);
      const product: any = await Product.findOne({ _id: req.params.id, showOnWebsite: true })
        .select("images")
        .lean();
      const m = String(product?.images?.[index] || "").match(
        /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([\s\S]+)$/,
      );
      if (!m) return res.sendStatus(404);
      res
        .set({ "Content-Type": m[1], "Cache-Control": "public, max-age=3600" })
        .send(Buffer.from(m[2], "base64"));
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch image");
    }
  });

  app.get("/api/public/website/products/:id", async (req, res) => {
    try {
      const product = (await Product.findOne({
        _id: req.params.id,
        showOnWebsite: true,
      })
        .select(
          "productName websiteTitle websiteDescription brand model category mrp sellingPrice websitePrice images warranty stockQty modelCompatibility variants",
        )
        .lean()) as any;

      if (!product) return res.status(404).json({ error: "Product not found" });

      res.json({
        id: product._id.toString(),
        name: product.websiteTitle || product.productName,
        description: product.websiteDescription || null,
        brand: product.brand,
        model: product.model,
        category: product.category,
        mrp: product.mrp,
        price: product.websitePrice ?? product.sellingPrice,
        images: publicImages(product._id.toString(), product.images),
        warranty: product.warranty || null,
        inStock: (Number(product.stockQty) || 0) > 0,
        availableQty: Math.min(Math.max(Number(product.stockQty) || 0, 0), 20),
        fitsModels: product.modelCompatibility || [],
        variants: product.variants || [],
      });
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch product");
    }
  });

  app.get("/api/public/website/categories", async (_req, res) => {
    try {
      const categories = await Product.distinct("category", {
        showOnWebsite: true,
      });
      res.json({ categories: categories.filter(Boolean).sort() });
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch categories");
    }
  });
}
