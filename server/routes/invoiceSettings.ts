import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware";
import {
  InvoiceBankDetails,
  getInvoiceBankDetails,
} from "../models/InvoiceBankDetails";
import { logActivity } from "../utils/activityLogger";
import { handleRouteError, sessionUser } from "./helpers";

const text = z.string().trim().max(120);
const bankSchema = z.object({
  accountHolder: text.min(1, "Account holder name is required"),
  bankName: text.min(1, "Bank name is required"),
  accountNumber: z
    .string()
    .trim()
    .regex(/^(\d{6,20})?$/, "Account number must be 6 to 20 digits"),
  branch: text,
  ifsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC code must look like ABCD0123456"),
});

// Admin only: this decides which account customers are told to pay into.
export function registerInvoiceSettingsRoutes(app: Express) {
  app.get(
    "/api/settings/invoice-bank",
    requireAuth,
    requireRole("Admin"),
    async (_req, res) => {
      try {
        res.json(await getInvoiceBankDetails());
      } catch (error) {
        handleRouteError(res, error, "Failed to fetch bank details");
      }
    },
  );

  app.put(
    "/api/settings/invoice-bank",
    requireAuth,
    requireRole("Admin"),
    async (req, res) => {
      const parsed = bankSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.errors[0].message });
      }
      try {
        const saved = await InvoiceBankDetails.findByIdAndUpdate(
          "invoice",
          parsed.data,
          { new: true, upsert: true, setDefaultsOnInsert: true },
        ).lean();
        await logActivity({
          ...sessionUser(req),
          action: "update",
          resource: "other",
          resourceId: "invoice-bank",
          description: `Changed invoice bank details (account ending ${parsed.data.accountNumber.slice(-4) || "none"})`,
          ipAddress: req.ip,
        });
        res.json(saved);
      } catch (error) {
        handleRouteError(res, error, "Failed to save bank details");
      }
    },
  );
}
