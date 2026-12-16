import mongoose from "mongoose";

// One document: the bank account printed on every bill.
const invoiceBankDetailsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "invoice" },
    accountHolder: { type: String, default: "MAULI CAR WORLD" },
    bankName: {
      type: String,
      default: "SHREE CHHATRAPATI RAJARSHI SHAHU URBAN CO-OP. BANK LTD., BEED",
    },
    accountNumber: { type: String, default: "" },
    branch: { type: String, default: "JALNA ROAD, CHHATRAPATI SAMBHAJINAGAR" },
    ifsc: { type: String, default: "CRUB0000008" },
  },
  { timestamps: true },
);

export const InvoiceBankDetails =
  mongoose.models.InvoiceBankDetails ||
  mongoose.model("InvoiceBankDetails", invoiceBankDetailsSchema);

export async function getInvoiceBankDetails(): Promise<any> {
  return (
    (await InvoiceBankDetails.findById("invoice").lean()) ??
    new InvoiceBankDetails().toObject()
  );
}
