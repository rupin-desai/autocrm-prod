import type { Express } from "express";
import { requireAuth, requireRole } from "../middleware";
import { LedgerAccount } from "../models/LedgerAccount";
import { lastSync, syncBooks } from "../services/bookSync";
import { handleRouteError, sessionUser } from "./helpers";

export function registerBookSyncRoutes(app: Express) {
  // Posts everything not yet in the books and says what could not be posted, and why.
  app.post("/api/accounting/sync", requireAuth, requireRole("Admin", "Manager"), async (req, res) => {
    try {
      res.json(await syncBooks(sessionUser(req).userId));
    } catch (error) {
      handleRouteError(res, error, "Failed to sync the books");
    }
  });
  app.get("/api/accounting/sync-status", requireAuth, requireRole("Admin", "Manager"), (_req, res) => {
    res.json(lastSync);
  });
  // Service ledgers for Register Customer. Names only: the price is typed per customer.
  app.get("/api/service-ledgers", requireAuth, async (_req, res) => {
    try {
      res.json(
        await LedgerAccount.find({ showInRegistration: true, status: "active" })
          .select("name alias gstRate")
          .sort({ name: 1 })
          .lean(),
      );
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch service ledgers");
    }
  });
}
