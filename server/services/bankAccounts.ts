import { LedgerAccount } from "../models/LedgerAccount";
import { PaymentAccount } from "../models/Expense";

// Bank and cash accounts are Finance ledgers. Payment accounts made before that stay
// listed (by name) until an Admin removes them, so old entries keep their account.
export async function listAccounts() {
  const ledgers: any[] = await LedgerAccount.find({ ledgerType: { $in: ["bank", "cash"] }, status: "active" })
    .select("name ledgerType openingBalancePaise openingBalanceType")
    .sort({ ledgerType: 1, name: 1 }) // "bank" sorts before "cash"; cash is moved first below
    .lean();
  ledgers.sort((a, b) => Number(b.ledgerType === "cash") - Number(a.ledgerType === "cash"));
  const fromLedgers = ledgers.map((l) => ({
    _id: l._id,
    name: l.name as string,
    type: l.ledgerType === "cash" ? "cash" : "bank",
    openingBalance: (l.openingBalanceType === "credit" ? -1 : l.openingBalanceType === "debit" ? 1 : 0) * ((l.openingBalancePaise || 0) / 100),
    ledger: true,
  }));
  const names = new Set(fromLedgers.map((a) => a.name.trim().toLowerCase()));
  const legacy: any[] = (await PaymentAccount.find().sort({ name: 1 }).lean()).filter((a: any) => !names.has(a.name.trim().toLowerCase()));
  return [...fromLedgers, ...legacy] as any[];
}
