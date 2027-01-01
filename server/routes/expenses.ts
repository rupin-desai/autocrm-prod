import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requirePermission, requireRole } from "../middleware";
import { listAccounts } from "../services/bankAccounts";
import { EXPENSE_CATEGORIES, Expense, PaymentAccount } from "../models/Expense";
import { resolveDateRange } from "../utils/dateRange";
import { handleRouteError, sessionUser } from "./helpers";

const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.coerce.number().positive("Amount must be more than 0"),
  date: z.coerce.date().optional(),
  account: z.string().trim().max(60).optional(),
  note: z.string().trim().max(300).optional(),
});
const accountSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  type: z.enum(["cash", "bank", "loan"]).default("bank"),
  openingBalance: z.coerce.number().min(0).default(0),
});

export function registerExpenseRoutes(app: Express) {
  app.get(
    "/api/expenses",
    requireAuth,
    requirePermission("expenses", "read"),
    async (req, res) => {
      try {
        const range = resolveDateRange(req.query as Record<string, string>);
        const items = await Expense.find({
          date: { $gte: range.from, $lte: range.to },
        })
          .sort({ date: -1 })
          .limit(500)
          .lean();
        const total =
          Math.round(
            items.reduce((n: number, e: any) => n + e.amount, 0) * 100,
          ) / 100;
        res.json({ items, total });
      } catch (error) {
        handleRouteError(res, error, "Failed to fetch expenses");
      }
    },
  );

  app.post(
    "/api/expenses",
    requireAuth,
    requirePermission("expenses", "create"),
    async (req, res) => {
      const parsed = expenseSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: parsed.error.errors[0].message });
      try {
        const user = sessionUser(req);
        res
          .status(201)
          .json(
            await Expense.create({
              ...parsed.data,
              createdBy: user.userId,
              createdByName: user.userName,
            }),
          );
      } catch (error) {
        handleRouteError(res, error, "Failed to save expense");
      }
    },
  );

  // A wrong entry is deleted by the Admin only.
  app.delete(
    "/api/expenses/:id",
    requireAuth,
    requireRole("Admin"),
    async (req, res) => {
      try {
        await Expense.findByIdAndDelete(req.params.id);
        res.json({ success: true });
      } catch (error) {
        handleRouteError(res, error, "Failed to delete expense");
      }
    },
  );

  app.get("/api/payment-accounts", requireAuth, async (_req, res) => {
    try {
      res.json(await listAccounts());
    } catch (error) {
      handleRouteError(res, error, "Failed to fetch payment accounts");
    }
  });

  app.post(
    "/api/payment-accounts",
    requireAuth,
    requireRole("Admin", "Manager"),
    async (req, res) => {
      const parsed = accountSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: parsed.error.errors[0].message });
      try {
        res.json(
          await PaymentAccount.findOneAndUpdate(
            { name: parsed.data.name },
            parsed.data,
            { new: true, upsert: true },
          ),
        );
      } catch (error) {
        handleRouteError(res, error, "Failed to save payment account");
      }
    },
  );

  app.delete(
    "/api/payment-accounts/:id",
    requireAuth,
    requireRole("Admin", "Manager"),
    async (req, res) => {
      try {
        await PaymentAccount.findByIdAndDelete(req.params.id);
        res.json({ success: true });
      } catch (error) {
        handleRouteError(res, error, "Failed to delete payment account");
      }
    },
  );
}
