import type { Express } from "express";
import { AdvancePayment } from "../models/AdvancePayment";
import { Expense, PaymentAccount } from "../models/Expense";
import { Invoice } from "../models/Invoice";
import { SupplierPayment } from "../models/SupplierPayment";
import { requireAuth } from "../middleware";
import { resolveDateRange } from "../utils/dateRange";
import { handleRouteError } from "./helpers";

// Cash and bank book built from the records staff already enter: invoice
// payments and advances (money in), expenses and supplier payments (money out).
// It needs no finance setup, so the dashboard moves as soon as data is entered.
// Purchase bills are NOT cash out: the supplier payment is, otherwise a bill
// would be counted twice.
// shortcut: reads all history up to the end date; move to aggregation past ~50k rows.
// Known limit: no transfers between accounts (e.g. cash deposited to the bank).

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const CASH = "Cash";
const UNASSIGNED = "Unassigned bank / UPI";

type Entry = { date: Date; account: string; source: string; text: string; amount: number }; // amount: + in, - out

export function registerMoneyBookRoutes(app: Express) {
  app.get("/api/dashboard/money", requireAuth, async (req, res) => {
    try {
      if (!["Admin", "Manager", "Cashier"].includes((req as any).session.userRole))
        return res.status(403).json({ error: "Money figures are only for the Admin, Manager and Cashier" });

      const range = resolveDateRange(req.query as Record<string, string>);
      const until = { $lte: range.to };
      const accounts: any[] = await PaymentAccount.find().lean();
      const byName = new Map(accounts.map((a) => [a.name.trim().toLowerCase(), a]));

      // Which account a payment belongs to: a named account, else the cash drawer, else "Unassigned".
      // Plain cash goes to the first cash-type account if one is set up (so its opening balance counts).
      const drawer: string = accounts.find((a) => a.type === "cash")?.name || CASH;
      const bucket = (name?: string, cashMode?: boolean) => {
        const hit = byName.get((name || "").trim().toLowerCase());
        if (hit) return hit.name as string;
        return cashMode ? drawer : UNASSIGNED;
      };

      const [invoices, advances, expenses, supplierPays] = await Promise.all([
        Invoice.find({ status: "approved", "payments.transactionDate": until })
          .select("invoiceNumber customerName payments")
          .lean(),
        AdvancePayment.find({ receivedDate: until, status: { $nin: ["cancelled", "refunded"] } })
          .select("customerName amount paymentMode account receivedDate")
          .lean(),
        Expense.find({ date: until }).select("category note amount account date").lean(),
        SupplierPayment.find({ paymentDate: until, status: { $in: ["recorded", "posted"] } })
          .select("amountPaise paymentMode account paymentDate transactionReference")
          .lean(),
      ]);

      const entries: Entry[] = [];
      for (const inv of invoices as any[])
        for (const p of inv.payments || []) {
          if (!p.transactionDate || p.transactionDate > range.to) continue;
          entries.push({
            date: p.transactionDate,
            account: bucket(p.accountNumber, p.paymentMode === "Cash"),
            source: "Invoice payment",
            text: `${inv.invoiceNumber || ""} ${inv.customerName || ""}`.trim(),
            amount: p.amount,
          });
        }
      for (const a of advances as any[])
        entries.push({
          date: a.receivedDate,
          account: bucket(a.account, a.paymentMode === "Cash"),
          source: "Advance",
          text: a.customerName || "",
          amount: a.amount,
        });
      // An expense has no payment mode: a blank account means the cash drawer.
      for (const e of expenses as any[])
        entries.push({
          date: e.date,
          account: !e.account?.trim() || e.account.trim().toLowerCase() === "cash" ? drawer : bucket(e.account),
          source: "Expense",
          text: [e.category, e.note].filter(Boolean).join(" · "),
          amount: -e.amount,
        });
      for (const s of supplierPays as any[])
        entries.push({
          date: s.paymentDate,
          account: bucket(s.account, s.paymentMode === "Cash"),
          source: "Supplier payment",
          text: s.transactionReference || "",
          amount: -(s.amountPaise || 0) / 100,
        });

      // Every named account is listed even when quiet; the cash drawer and
      // "Unassigned" only appear when something is in them.
      const rows = new Map<string, { name: string; type: string; base: number; before: number; in: number; out: number }>();
      const row = (name: string, type: string, base = 0) => {
        if (!rows.has(name)) rows.set(name, { name, type, base, before: 0, in: 0, out: 0 });
        return rows.get(name)!;
      };
      for (const a of accounts) row(a.name, a.type || "bank", a.openingBalance || 0);
      row(drawer, "cash"); // after the loop so a named cash account keeps its opening balance
      for (const e of entries) {
        const r = row(e.account, "bank"); // named accounts are already in `rows` with their real type
        if (e.date < range.from) r.before += e.amount;
        else if (e.amount >= 0) r.in += e.amount;
        else r.out -= e.amount;
      }

      const list = Array.from(rows.values())
        .filter((r) => r.name !== UNASSIGNED || r.in || r.out || r.before)
        .map((r) => {
          // A loan balance is what we owe: money spent from it adds, repayments reduce.
          const loan = r.type === "loan";
          const opening = loan ? r.base - r.before : r.base + r.before;
          const closing = loan ? opening + r.out - r.in : opening + r.in - r.out;
          return { name: r.name, type: r.type, opening: round2(opening), in: round2(r.in), out: round2(r.out), closing: round2(closing) };
        });

      const total = (type: string, k: "opening" | "in" | "out" | "closing") =>
        round2(list.filter((r) => r.type === type).reduce((n, r) => n + r[k], 0));
      const totals = (type: string) => ({
        opening: total(type, "opening"),
        in: total(type, "in"),
        out: total(type, "out"),
        closing: total(type, "closing"),
      });

      // Cash ledger for the selected window, with a running balance.
      const cashNames = new Set(list.filter((r) => r.type === "cash").map((r) => r.name));
      let balance = totals("cash").opening;
      const cashLedger = entries
        .filter((e) => cashNames.has(e.account) && e.date >= range.from)
        .sort((a, b) => +new Date(a.date) - +new Date(b.date))
        .map((e) => ({ ...e, amount: round2(e.amount), balance: (balance = round2(balance + e.amount)) }));

      res.json({
        range: { from: range.from, to: range.to, label: range.label },
        accounts: list,
        cash: totals("cash"),
        bank: totals("bank"),
        loan: { outstanding: totals("loan").closing },
        cashLedger,
      });
    } catch (error) {
      handleRouteError(res, error, "Failed to load cash and bank book");
    }
  });
}
