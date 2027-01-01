import type { Express } from "express";
import { z } from "zod";
import { AdvancePayment } from "../models/AdvancePayment";
import { Expense } from "../models/Expense";
import { Invoice } from "../models/Invoice";
import { SupplierPayment } from "../models/SupplierPayment";
import { MoneyReceipt } from "../models/MoneyReceipt";
import { AccountingVoucher } from "../models/AccountingVoucher";
import { LedgerAccount } from "../models/LedgerAccount";
import { listAccounts } from "../services/bankAccounts";
import { requireAuth, requireRole } from "../middleware";
import { resolveDateRange } from "../utils/dateRange";
import { handleRouteError, sessionUser } from "./helpers";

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

type Entry = {
  id?: string;
  date: Date;
  account: string;
  source: string;
  text: string;
  amount: number;
  mode?: string;
}; // amount: + in, - out
const receiptSchema = z.object({
  amount: z.coerce.number().positive("Amount must be more than 0"),
  date: z.coerce.date().optional(),
  paymentMode: z
    .enum(["UPI", "Cash", "Card", "Net Banking", "Cheque"])
    .default("UPI"),
  account: z
    .string()
    .trim()
    .min(1, "Choose the account the money came into")
    .max(60),
  note: z.string().trim().max(300).optional(),
});

export function registerMoneyBookRoutes(app: Express) {
  // Hand-entered receipts (UPI money that has no invoice yet).
  app.post(
    "/api/money-receipts",
    requireAuth,
    requireRole("Admin", "Manager", "Cashier"),
    async (req, res) => {
      const parsed = receiptSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: parsed.error.errors[0].message });
      try {
        const user = sessionUser(req);
        res.status(201).json(
          await MoneyReceipt.create({
            ...parsed.data,
            createdBy: user.userId,
            createdByName: user.userName,
          }),
        );
      } catch (error) {
        handleRouteError(res, error, "Failed to save receipt");
      }
    },
  );
  // A wrong entry is deleted by the Admin only.
  app.delete(
    "/api/money-receipts/:id",
    requireAuth,
    requireRole("Admin"),
    async (req, res) => {
      try {
        await MoneyReceipt.findByIdAndDelete(req.params.id);
        res.json({ success: true });
      } catch (error) {
        handleRouteError(res, error, "Failed to delete receipt");
      }
    },
  );

  app.get("/api/dashboard/money", requireAuth, async (req, res) => {
    try {
      if (
        !["Admin", "Manager", "Cashier"].includes((req as any).session.userRole)
      )
        return res.status(403).json({
          error: "Money figures are only for the Admin, Manager and Cashier",
        });

      const range = resolveDateRange(req.query as Record<string, string>);
      const until = { $lte: range.to };
      const accounts: any[] = await listAccounts();
      const byName = new Map(
        accounts.map((a) => [a.name.trim().toLowerCase(), a]),
      );

      // Which account a payment belongs to: a named account, else the cash drawer, else "Unassigned".
      // Plain cash goes to the first cash-type account if one is set up (so its opening balance counts).
      const drawer: string =
        accounts.find((a) => a.type === "cash")?.name || CASH;
      const bucket = (name?: string, cashMode?: boolean) => {
        const hit = byName.get((name || "").trim().toLowerCase());
        if (hit) return hit.name as string;
        return cashMode ? drawer : UNASSIGNED;
      };

      const [
        invoices,
        advances,
        expenses,
        supplierPays,
        receipts,
        vouchers,
        periodInvoices,
      ] = await Promise.all([
        Invoice.find({
          status: "approved",
          "payments.transactionDate": until,
        })
          .select("invoiceNumber customerName payments")
          .lean(),
        AdvancePayment.find({
          receivedDate: until,
          status: { $nin: ["cancelled", "refunded"] },
        })
          .select("customerName amount paymentMode account receivedDate")
          .lean(),
        Expense.find({ date: until })
          .select("category note amount account date")
          .lean(),
        SupplierPayment.find({
          paymentDate: until,
          status: { $in: ["recorded", "posted"] },
        })
          .select(
            "amountPaise paymentMode account paymentDate transactionReference",
          )
          .lean(),
        MoneyReceipt.find({ date: until })
          .select("amount paymentMode account note date")
          .lean(),
        // Receipt and payment vouchers typed in by hand in Finance (not the ones the CRM posts itself).
        AccountingVoucher.find({
          voucherType: { $in: ["receipt", "payment"] },
          status: "posted",
          voucherDate: until,
          $or: [
            { sourceType: { $exists: false } },
            { sourceType: "" },
            { sourceType: null },
          ],
        })
          .select("voucherType voucherDate narration lines paymentMode")
          .lean(),
        Invoice.find({
          status: "approved",
          createdAt: { $gte: range.from, $lte: range.to },
        })
          .select("totalAmount dueAmount")
          .lean(),
      ]);
      const voucherLedgers = new Map<string, any>(
        (
          (await LedgerAccount.find({
            _id: {
              $in: (vouchers as any[]).flatMap((v) =>
                v.lines.map((l: any) => l.ledgerAccountId),
              ),
            },
            ledgerType: { $in: ["bank", "cash"] },
          })
            .select("name ledgerType")
            .lean()) as any[]
        ).map((l) => [String(l._id), l]),
      );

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
            mode: p.paymentMode,
          });
        }
      for (const a of advances as any[])
        entries.push({
          date: a.receivedDate,
          account: bucket(a.account, a.paymentMode === "Cash"),
          source: "Advance",
          text: a.customerName || "",
          amount: a.amount,
          mode: a.paymentMode,
        });
      for (const r of receipts as any[])
        entries.push({
          id: String(r._id),
          date: r.date,
          account: bucket(r.account, r.paymentMode === "Cash"),
          source: "Manual entry",
          text: r.note || "",
          amount: r.amount,
          mode: r.paymentMode,
        });
      for (const v of vouchers as any[])
        for (const l of v.lines) {
          const led = voucherLedgers.get(String(l.ledgerAccountId));
          if (!led) continue;
          const cash = led.ledgerType === "cash";
          entries.push({
            date: v.voucherDate,
            account: led.name,
            source:
              v.voucherType === "receipt"
                ? "Receipt voucher"
                : "Payment voucher",
            text: v.narration || "",
            amount: ((l.debitPaise || 0) - (l.creditPaise || 0)) / 100,
            mode: cash
              ? "Cash"
              : v.paymentMode === "UPI"
                ? "UPI"
                : "Bank Transfer",
          });
        }
      // An expense has no payment mode: a blank account means the cash drawer.
      for (const e of expenses as any[])
        entries.push({
          date: e.date,
          account:
            !e.account?.trim() || e.account.trim().toLowerCase() === "cash"
              ? drawer
              : bucket(e.account),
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
      const rows = new Map<
        string,
        {
          name: string;
          type: string;
          base: number;
          before: number;
          in: number;
          out: number;
        }
      >();
      const row = (name: string, type: string, base = 0) => {
        if (!rows.has(name))
          rows.set(name, { name, type, base, before: 0, in: 0, out: 0 });
        return rows.get(name)!;
      };
      for (const a of accounts)
        row(a.name, a.type || "bank", a.openingBalance || 0);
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
          const closing = loan
            ? opening + r.out - r.in
            : opening + r.in - r.out;
          return {
            name: r.name,
            type: r.type,
            opening: round2(opening),
            in: round2(r.in),
            out: round2(r.out),
            closing: round2(closing),
          };
        });

      const total = (type: string, k: "opening" | "in" | "out" | "closing") =>
        round2(
          list.filter((r) => r.type === type).reduce((n, r) => n + r[k], 0),
        );
      const totals = (type: string) => ({
        opening: total(type, "opening"),
        in: total(type, "in"),
        out: total(type, "out"),
        closing: total(type, "closing"),
      });

      // Cash ledger for the selected window, with a running balance.
      const cashNames = new Set(
        list.filter((r) => r.type === "cash").map((r) => r.name),
      );
      let balance = totals("cash").opening;
      const cashLedger = entries
        .filter((e) => cashNames.has(e.account) && e.date >= range.from)
        .sort((a, b) => +new Date(a.date) - +new Date(b.date))
        .map((e) => ({
          ...e,
          amount: round2(e.amount),
          balance: (balance = round2(balance + e.amount)),
        }));

      // Money received in the window, by payment mode, plus the UPI split by account.
      const received = entries.filter(
        (e) => e.amount > 0 && e.date >= range.from,
      );
      const sumMode = (m: string) =>
        round2(
          received
            .filter((e) => e.mode === m)
            .reduce((n, e) => n + e.amount, 0),
        );
      const bankSet = new Set(list.filter((r) => r.type === "bank").map((r) => r.name));
      const upiEntries = received.filter((e) => bankSet.has(e.account));
      const upiByAccount = new Map<string, number>();
      for (const e of upiEntries)
        upiByAccount.set(
          e.account,
          (upiByAccount.get(e.account) || 0) + e.amount,
        );
      const modes = {
        upi: sumMode("UPI"),
        cash: sumMode("Cash"),
        card: sumMode("Card"),
        other: 0,
      };
      modes.other = round2(
        received.reduce((n, e) => n + e.amount, 0) -
          modes.upi -
          modes.cash -
          modes.card,
      );

      // The owner's overview: sales, what reached each bank account, what is still unpaid and
      // the expenses. Cash is what is left: it is worked out, not typed in.
      const bankNames = new Set(
        list.filter((r) => r.type === "bank").map((r) => r.name),
      );
      const bankIn = new Map<string, number>();
      for (const e of received)
        if (bankNames.has(e.account) && e.source !== "Advance")
          bankIn.set(e.account, (bankIn.get(e.account) || 0) + e.amount);
      const banks = Array.from(bankIn, ([name, amount]) => ({
        name,
        amount: round2(amount),
      })).filter((b) => b.amount);
      const totalSales = round2(
        (periodInvoices as any[]).reduce((n, i) => n + (i.totalAmount || 0), 0),
      );
      const pending = round2(
        (periodInvoices as any[]).reduce((n, i) => n + (i.dueAmount || 0), 0),
      );
      const expenseTotal = round2(
        (expenses as any[])
          .filter((e) => e.date >= range.from)
          .reduce((n, e) => n + e.amount, 0),
      );
      const bankTotal = round2(banks.reduce((n, b) => n + b.amount, 0));
      const overview = {
        totalSales,
        banks,
        bankTotal,
        pending,
        expenses: expenseTotal,
        cash: round2(totalSales - bankTotal - pending - expenseTotal),
      };

      res.json({
        overview,
        range: { from: range.from, to: range.to, label: range.label },
        accounts: list,
        cash: totals("cash"),
        bank: totals("bank"),
        loan: { outstanding: totals("loan").closing },
        cashLedger,
        modes,
        upi: {
          total: round2(upiEntries.reduce((n, e) => n + e.amount, 0)),
          byAccount: Array.from(upiByAccount, ([account, amount]) => ({
            account,
            amount: round2(amount),
          })),
          history: upiEntries
            .sort((a, b) => +new Date(b.date) - +new Date(a.date))
            .map((e) => ({
              id: e.id,
              date: e.date,
              account: e.account,
              source: e.source,
              text: e.text,
              amount: round2(e.amount),
            })),
        },
      });
    } catch (error) {
      handleRouteError(res, error, "Failed to load cash and bank book");
    }
  });
}
