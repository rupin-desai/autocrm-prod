import mongoose from "mongoose";

// Shop running costs entered by the cashier. Stock and parts bought are NOT here:
// they come from purchase bills, so nothing is counted twice.
export const EXPENSE_CATEGORIES = ["Shop rent", "Salary", "Electricity bill", "Other"] as const;

const expenseSchema = new mongoose.Schema(
  {
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: Date, required: true, default: Date.now },
    account: { type: String, trim: true }, // which cash/bank/UPI account it was paid from
    note: { type: String, trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String },
  },
  { timestamps: true },
);
expenseSchema.index({ date: -1 });

export const Expense = mongoose.models.Expense || mongoose.model("Expense", expenseSchema);

// Where money is received or paid from (Google Pay, a bank account, Paytm...).
// Use short labels like "Google Pay ••1493": never full account numbers.
const paymentAccountSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    // cash = the drawer, bank = bank/UPI/wallet, loan = money we owe (opening = amount owed).
    type: { type: String, enum: ["cash", "bank", "loan"], default: "bank" },
    openingBalance: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const PaymentAccount =
  mongoose.models.PaymentAccount || mongoose.model("PaymentAccount", paymentAccountSchema);
