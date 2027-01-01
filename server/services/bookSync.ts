// Keeps the finance books in step with what staff already enter: invoices, payments,
// advances, expenses and hand-entered receipts. It creates the ledgers, mappings and
// financial year it needs, so no manual setup or posting is required. Every posting is
// idempotent (one voucher per source record), so running it again is always safe.
import { Company } from "../models/Company";
import { AccountGroup } from "../models/AccountGroup";
import { LedgerAccount } from "../models/LedgerAccount";
import { FinancialYear } from "../models/FinancialYear";
import { AccountingPeriod } from "../models/AccountingPeriod";
import { SalesAccountingMapping } from "../models/SalesAccountingMapping";
import { SalesAccountingSource } from "../models/SalesAccountingSource";
import { Invoice } from "../models/Invoice";
import { AdvancePayment } from "../models/AdvancePayment";
import { Expense } from "../models/Expense";
import { MoneyReceipt } from "../models/MoneyReceipt";
import { RegistrationCustomer } from "../models/RegistrationCustomer";
import { User } from "../models/User";
import { DEFAULT_GROUPS, nextLedgerCode } from "../routes/accountingLedger";
import { createPeriods } from "../routes/accountingFoundation";
import { createAndPost, line } from "../routes/salesIntegration";
import { gstLegs, invoiceStoredAmounts } from "../salesIntegrationLogic";
import { rupeesToPaise } from "../accountingMoney";

const fail = (m: string): never => {
  throw new Error(m);
};
const paise = (rupees: number) => Math.round((Number(rupees) || 0) * 100);
const norm = (s?: string) => (s || "").trim().toLowerCase();

// [mapping field, ledger name, group code, ledger type]
const STANDARD: [string, string, string, string][] = [
  ["productSalesLedgerId", "Product Sales", "SA", "general"],
  ["serviceIncomeLedgerId", "Service Income", "SA", "general"],
  ["outputCgstLedgerId", "Output CGST", "DUTY", "general"],
  ["outputSgstLedgerId", "Output SGST", "DUTY", "general"],
  ["outputIgstLedgerId", "Output IGST", "DUTY", "general"],
  ["customerAdvancesLedgerId", "Customer Advances", "LL", "general"],
  ["cashLedgerId", "Cash in Hand", "CASH", "cash"],
  ["upiClearingLedgerId", "UPI Clearing", "BA", "bank"],
  ["cardClearingLedgerId", "Card Clearing", "BA", "bank"],
  ["netBankingClearingLedgerId", "Net Banking Clearing", "BA", "bank"],
  ["chequeClearingLedgerId", "Cheque Clearing", "BA", "bank"],
  ["roundOffLedgerId", "Round Off", "IE", "general"],
];
const CLEARING: Record<string, string> = {
  Cash: "cashLedgerId",
  UPI: "upiClearingLedgerId",
  Card: "cardClearingLedgerId",
  "Net Banking": "netBankingClearingLedgerId",
  Cheque: "chequeClearingLedgerId",
};
const EXPENSE_LEDGER: Record<string, string> = {
  "Shop rent": "Shop Rent",
  Salary: "Salary",
  "Electricity bill": "Electricity Expense",
  Other: "General Expenses",
};

type Setup = { companyId: any; userId: string; groups: Map<string, any>; map: any };
const ctxCache = new Map<string, Setup>();

async function ensureLedger(s: Setup, name: string, groupCode: string, ledgerType: string) {
  const hit: any = await LedgerAccount.findOne({
    companyId: s.companyId,
    name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    status: "active",
  }).lean();
  if (hit) return hit;
  const group = s.groups.get(groupCode) || fail(`Account group ${groupCode} is missing`);
  const created = await LedgerAccount.create({
    companyId: s.companyId,
    groupId: group._id,
    code: await nextLedgerCode(String(s.companyId)),
    name,
    ledgerType,
    createdBy: s.userId,
    updatedBy: s.userId,
  });
  return created.toObject();
}

async function ensureSetup(companyId: any, userId: string): Promise<Setup> {
  const key = String(companyId);
  const cached = ctxCache.get(key);
  if (cached) return cached;
  const existing: any[] = await AccountGroup.find({ companyId }).lean();
  const groups = new Map<string, any>(existing.map((g) => [g.code, g]));
  for (const def of DEFAULT_GROUPS as any[]) {
    if (groups.has(def.code)) continue;
    const parent = def.parentCode ? groups.get(def.parentCode) : null;
    if (def.parentCode && !parent) continue;
    const g = await AccountGroup.create({
      ...def,
      parentGroupId: parent?._id || null,
      companyId,
      isSystemGroup: true,
      createdBy: userId,
      updatedBy: userId,
    });
    groups.set(def.code, g.toObject());
  }
  const s: Setup = { companyId, userId, groups, map: {} };
  let map: any = await SalesAccountingMapping.findOne({ companyId }).lean();
  const set: any = {};
  for (const [field, name, group, type] of STANDARD)
    if (!map?.[field]) set[field] = (await ensureLedger(s, name, group, type))._id;
  if (!map) map = (await SalesAccountingMapping.create({ companyId, ...set, updatedBy: userId })).toObject();
  else if (Object.keys(set).length) {
    await SalesAccountingMapping.updateOne({ companyId }, { $set: set });
    map = { ...map, ...set };
  }
  s.map = map;
  ctxCache.set(key, s);
  return s;
}

// Financial year and month covering the date; the year (April to March) is created when missing.
async function periodFor(s: Setup, when: Date) {
  const d = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), when.getUTCDate()));
  let fy: any = await FinancialYear.findOne({ companyId: s.companyId, startDate: { $lte: d }, endDate: { $gte: d } });
  if (!fy) {
    const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
    const hasActive = await FinancialYear.exists({ companyId: s.companyId, status: "active" });
    fy = await FinancialYear.create({
      companyId: s.companyId,
      label: `FY ${y}-${String(y + 1).slice(2)}`,
      startDate: new Date(Date.UTC(y, 3, 1)),
      endDate: new Date(Date.UTC(y + 1, 2, 31)),
      status: hasActive ? "inactive" : "active",
      isCurrent: !hasActive,
      createdBy: s.userId,
      updatedBy: s.userId,
    });
    await createPeriods(String(s.companyId), fy);
  }
  if (fy.status === "closed") fail("The financial year for this date is closed");
  const period: any = await AccountingPeriod.findOne({ financialYearId: fy._id, startDate: { $lte: d }, endDate: { $gte: d } });
  if (!period) fail("No accounting period covers this date");
  if (period.status !== "open") fail("The accounting period for this date is locked or closed");
  return { date: d, data: { companyId: s.companyId, financialYearId: fy._id, accountingPeriodId: period._id, voucherDate: d } };
}

async function customerLedger(s: Setup, customerId: any) {
  const hit: any = await LedgerAccount.findOne({ companyId: s.companyId, customerId, ledgerType: "customer", status: "active" }).lean();
  if (hit) return hit;
  const c: any = await RegistrationCustomer.findById(customerId).select("fullName mobileNumber").lean();
  if (!c) fail("Customer not found");
  const group = s.groups.get("SD") || fail("Sundry Debtors group is missing");
  return (
    await LedgerAccount.create({
      companyId: s.companyId,
      groupId: group._id,
      code: await nextLedgerCode(String(s.companyId)),
      name: c.fullName,
      ledgerType: "customer",
      customerId,
      createdBy: s.userId,
      updatedBy: s.userId,
    })
  ).toObject();
}

// The bank or cash ledger the money moved through: the one staff picked by name, else the mode's clearing ledger.
async function settlement(s: Setup, accountName: string | undefined, mode: string) {
  let ledger: any = null;
  if (norm(accountName) && norm(accountName) !== "cash") {
    ledger = await LedgerAccount.findOne({ companyId: s.companyId, status: "active", ledgerType: { $in: ["bank", "cash"] } })
      .where("name").equals(new RegExp(`^${(accountName || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"))
      .lean();
  }
  if (!ledger) {
    const id = s.map[CLEARING[mode] || "cashLedgerId"] || s.map.cashLedgerId;
    ledger = await LedgerAccount.findById(id).lean();
  }
  if (!ledger) fail("Bank or cash ledger not found");
  const cash = ledger.ledgerType === "cash";
  return { ledger, paymentMode: cash ? "Cash" : mode === "UPI" ? "UPI" : mode === "Cheque" ? "Cheque" : "Bank Transfer" };
}

async function postInvoice(s: Setup, inv: any) {
  const a: any = invoiceStoredAmounts(inv);
  if (!a.valid) fail(a.reason);
  const [recv, company, customer, when] = await Promise.all([
    customerLedger(s, inv.customerId),
    Company.findById(s.companyId).select("state").lean() as Promise<any>,
    RegistrationCustomer.findById(inv.customerId).select("state").lean() as Promise<any>,
    periodFor(s, new Date(inv.createdAt)),
  ]);
  const lines: any[] = [line(recv._id, a.totalPaise, 0, "Customer receivable")];
  if (a.productPaise) lines.push(line(s.map.productSalesLedgerId, 0, a.productPaise, "Product sales"));
  // Labour lines go to the service ledger they were registered under, else Service Income.
  const byLedger = new Map<string, number>();
  for (const it of inv.items || []) {
    if (it.type !== "service") continue;
    const net = rupeesToPaise(Number(it.total).toFixed(2)) - rupeesToPaise(Number(it.gstAmount).toFixed(2));
    const named: any = await LedgerAccount.findOne({ companyId: s.companyId, showInRegistration: true, status: "active", name: new RegExp(`^${String(it.name || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }).select("_id").lean();
    const id = String(named?._id || s.map.serviceIncomeLedgerId);
    byLedger.set(id, (byLedger.get(id) || 0) + net);
  }
  for (const [id, p] of Array.from(byLedger)) if (p) lines.push(line(id, 0, p, "Service income"));
  for (const leg of gstLegs(a.gstPaise, company?.state, customer?.state)) lines.push(line(s.map[leg.ledgerField], 0, leg.paise, leg.label));
  const discount = paise(inv.discountAmount);
  if (discount) lines.push(line((await ensureLedger(s, "Discount Allowed", "IE", "general"))._id, discount, 0, "Discount allowed"));
  const ro = a.roundOffPaise;
  if (ro) lines.push(line(s.map.roundOffLedgerId, ro < 0 ? -ro : 0, ro > 0 ? ro : 0, "Round off"));
  const debit = a.totalPaise + discount + Math.max(-ro, 0);
  await createAndPost(fake(s), { ...when.data, narration: `Sales invoice ${inv.invoiceNumber}`, referenceNumber: inv.invoiceNumber }, "invoice", inv._id, debit, lines);
}

async function postReceiptLike(s: Setup, id: any, type: string, when: Date, accountName: string | undefined, mode: string, creditLedgerId: any, creditText: string, narration: string, reference: string, amountRupees: number) {
  const amount = paise(amountRupees);
  if (amount <= 0) fail("Amount is invalid");
  const [p, st] = await Promise.all([periodFor(s, when), settlement(s, accountName, mode)]);
  await createAndPost(fake(s), { ...p.data, voucherType: "receipt", paymentMode: st.paymentMode, narration, referenceNumber: reference }, type, id, amount, [
    line(st.ledger._id, amount, 0, "Received"),
    line(creditLedgerId, 0, amount, creditText),
  ]);
}

const fake = (s: Setup) => ({ session: { userId: s.userId } }) as any;

async function postPayment(s: Setup, inv: any, p: any) {
  const recv = await customerLedger(s, inv.customerId);
  await postReceiptLike(s, p._id, "invoice_payment", new Date(p.transactionDate || inv.createdAt), p.accountNumber, p.paymentMode, recv._id, "Customer receivable", `Receipt for ${inv.invoiceNumber}`, p.transactionId || String(p._id), p.amount);
}

// An advance is credited to the customer's own ledger, so the ledger shows what they have paid in advance.
async function postAdvance(s: Setup, a: any) {
  const recv = await customerLedger(s, a.customerId);
  await postReceiptLike(s, a._id, "customer_advance", new Date(a.receivedDate), a.account, a.paymentMode, recv._id, "Customer advance", `Customer advance ${a.customerName || ""}`.trim(), a.transactionId || String(a._id), a.amount);
}

async function postMoneyReceipt(s: Setup, r: any) {
  const un = await ensureLedger(s, "Unallocated Receipts", "LL", "general");
  await postReceiptLike(s, r._id, "money_receipt", new Date(r.date), r.account, r.paymentMode, un._id, "Unallocated receipt", `Receipt ${r.note || ""}`.trim(), String(r._id), r.amount);
}

async function postExpense(s: Setup, e: any) {
  const amount = paise(e.amount);
  const [p, st, head] = await Promise.all([
    periodFor(s, new Date(e.date)),
    settlement(s, e.account, "Cash"),
    ensureLedger(s, EXPENSE_LEDGER[e.category] || "General Expenses", "IE", "general"),
  ]);
  await createAndPost(fake(s), { ...p.data, voucherType: "payment", paymentMode: st.paymentMode, narration: `${e.category}${e.note ? " · " + e.note : ""}`, referenceNumber: String(e._id) }, "expense", e._id, amount, [
    line(head._id, amount, 0, e.category),
    line(st.ledger._id, 0, amount, "Paid"),
  ]);
}

export type SyncResult = { at: Date; posted: number; failed: { kind: string; ref: string; error: string }[]; skipped: number };
export let lastSync: SyncResult | null = null;
let running = false;
let again = false;

async function resolveCompanyId(userId: string) {
  const companies: any[] = await Company.find({ status: "active" }).select("_id").sort({ createdAt: 1 }).lean();
  if (companies.length === 1) return companies[0]._id;
  if (companies.length > 1) return null;
  return (await Company.create({ name: "Mauli Car World", legalName: "Mauli Car World", createdBy: userId })).toObject()._id;
}

export async function syncBooks(userId?: string): Promise<SyncResult> {
  if (running) {
    again = true;
    return lastSync || { at: new Date(), posted: 0, failed: [], skipped: 0 };
  }
  running = true;
  const result: SyncResult = { at: new Date(), posted: 0, failed: [], skipped: 0 };
  try {
    const uid = userId || String((await User.findOne({ role: "Admin" }).select("_id").lean() as any)?._id || "");
    if (!uid) fail("No admin user to post as");
    const now = new Date();
    const fyStart = new Date(Date.UTC(now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, 3, 1));
    const fallbackCompany = await resolveCompanyId(uid);
    const posted = async (type: string, ids: any[]) =>
      new Set((await SalesAccountingSource.find({ sourceType: type, sourceId: { $in: ids } }).select("sourceId").lean() as any[]).map((x) => String(x.sourceId)));
    const run = async (kind: string, ref: string, companyId: any, fn: (s: Setup) => Promise<void>) => {
      const cid = companyId || fallbackCompany;
      if (!cid) return void result.skipped++;
      try {
        await fn(await ensureSetup(cid, uid));
        result.posted++;
      } catch (e: any) {
        result.failed.push({ kind, ref, error: e?.message || "Posting failed" });
      }
    };
    ctxCache.clear();

    const invoices: any[] = await Invoice.find({ status: "approved", createdAt: { $gte: fyStart } }).sort({ createdAt: 1 }).limit(2000).lean();
    const done = await posted("invoice", invoices.map((i) => i._id));
    for (const inv of invoices) if (!done.has(String(inv._id))) await run("Invoice", inv.invoiceNumber, inv.companyId, (s) => postInvoice(s, inv));
    const pays = invoices.flatMap((i) => (i.payments || []).map((p: any) => ({ inv: i, p }))).filter(({ p }) => new Date(p.transactionDate || 0) >= fyStart && Number(p.amount) > 0);
    const donePay = await posted("invoice_payment", pays.map(({ p }) => p._id));
    for (const { inv, p } of pays) if (!donePay.has(String(p._id))) await run("Payment", inv.invoiceNumber, inv.companyId, (s) => postPayment(s, inv, p));

    const advances: any[] = await AdvancePayment.find({ receivedDate: { $gte: fyStart }, status: { $nin: ["cancelled", "refunded"] } }).lean();
    const doneAdv = await posted("customer_advance", advances.map((a) => a._id));
    for (const a of advances) if (!doneAdv.has(String(a._id))) await run("Advance", a.customerName || String(a._id), a.companyId, (s) => postAdvance(s, a));

    const expenses: any[] = await Expense.find({ date: { $gte: fyStart } }).lean();
    const doneExp = await posted("expense", expenses.map((e) => e._id));
    for (const e of expenses) if (!doneExp.has(String(e._id))) await run("Expense", e.category, null, (s) => postExpense(s, e));

    const receipts: any[] = await MoneyReceipt.find({ date: { $gte: fyStart } }).lean();
    const doneRec = await posted("money_receipt", receipts.map((r) => r._id));
    for (const r of receipts) if (!doneRec.has(String(r._id))) await run("Receipt", String(r._id), null, (s) => postMoneyReceipt(s, r));
  } catch (e: any) {
    result.failed.push({ kind: "Setup", ref: "", error: e?.message || "Sync failed" });
  } finally {
    running = false;
    lastSync = result;
  }
  if (again) {
    again = false;
    setTimeout(() => void syncBooks(userId), 500).unref();
  }
  return result;
}

// Called after a payment, expense or receipt is saved: batches bursts into one run.
let timer: NodeJS.Timeout | null = null;
export function triggerBookSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncBooks().catch(() => {}), 1500);
  timer.unref();
}
export function startBookSyncTimer() {
  setInterval(() => void syncBooks().catch(() => {}), 5 * 60_000).unref();
}
