import mongoose from "mongoose";

// Money received outside an invoice, entered by hand (e.g. a UPI payment seen on the phone).
// It lands in the named payment account and shows on the dashboard and Finance → UPI Accounts.
const moneyReceiptSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, default: Date.now },
    amount: { type: Number, required: true, min: 0.01 },
    paymentMode: {
      type: String,
      enum: ["UPI", "Cash", "Card", "Net Banking", "Cheque"],
      default: "UPI",
    },
    account: { type: String, required: true, trim: true },
    note: { type: String, trim: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    createdByName: { type: String },
  },
  { timestamps: true },
);
moneyReceiptSchema.index({ date: -1 });

export const MoneyReceipt =
  mongoose.models.MoneyReceipt ||
  mongoose.model("MoneyReceipt", moneyReceiptSchema);
