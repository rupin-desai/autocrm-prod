import mongoose from "mongoose";
import { nextFyNumber } from "../utils/documentNumber";

const invoiceItemSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["product", "service"], required: true },
    productId: { type: String },
    name: { type: String, required: true },
    description: { type: String },
    isLabourCharge: { type: Boolean, default: false },
    quantity: { type: Number, default: 1 },
    unitPrice: { type: Number, required: true },
    total: { type: Number, required: true },
    hasGst: { type: Boolean, default: false },
    gstPercentage: { type: Number, default: 18 },
    gstAmount: { type: Number, default: 0 },
    warrantyId: { type: mongoose.Schema.Types.ObjectId, ref: "Warranty" },
    hasWarranty: { type: Boolean, default: false },
    warrantyCards: [
      {
        url: { type: String },
        filename: { type: String },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { _id: false },
);

const paymentEntrySchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    paymentMode: {
      type: String,
      enum: ["UPI", "Cash", "Card", "Net Banking", "Cheque"],
      required: true,
    },
    transactionId: { type: String },
    // Account / UPI ID the money landed in, so staff can verify it.
    accountNumber: { type: String },
    // How it was paid: Google Pay, Paytm, PhonePe, NEFT, RTGS, IMPS or anything staff write.
    transactionType: { type: String, trim: true },
    transactionDate: { type: Date, default: Date.now },
    notes: { type: String },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { _id: true, timestamps: true },
);

const customerDetailsSchema = new mongoose.Schema(
  {
    referenceCode: { type: String },
    fullName: { type: String, required: true },
    mobileNumber: { type: String, required: true },
    alternativeNumber: { type: String },
    email: { type: String },
    address: { type: String },
    city: { type: String },
    taluka: { type: String },
    district: { type: String },
    state: { type: String },
    pinCode: { type: String },
    referralSource: { type: String },
    isVerified: { type: Boolean },
    registrationDate: { type: Date },
  },
  { _id: false },
);

const vehicleDetailsSchema = new mongoose.Schema(
  {
    vehicleId: { type: String },
    vehicleNumber: { type: String },
    vehicleBrand: { type: String },
    vehicleModel: { type: String },
    customModel: { type: String },
    variant: { type: String },
    color: { type: String },
    yearOfPurchase: { type: Number },
    vehiclePhoto: { type: String },
    isNewVehicle: { type: Boolean },
    chassisNumber: { type: String },
    selectedParts: [{ type: String }],
    vehicleRegistrationDate: { type: Date },
  },
  { _id: false },
);

const invoiceSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      index: true,
    },
    ownershipStatus: {
      type: String,
      enum: ["verified", "unverified", "conflict"],
      default: "unverified",
      index: true,
    },
    invoiceNumber: { type: String, unique: true },

    // Related entities (for reference)
    serviceVisitId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ServiceVisit",
    },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RegistrationCustomer",
      required: true,
    },

    // Full customer details embedded in invoice
    customerDetails: { type: customerDetailsSchema, required: true },

    // Vehicle details (can be single or multiple)
    vehicleDetails: [vehicleDetailsSchema],

    // Items
    items: [invoiceItemSchema],

    // Pricing
    subtotal: { type: Number, required: true },
    discountType: {
      type: String,
      enum: ["percentage", "fixed", "none"],
      default: "none",
    },
    discountValue: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    couponCode: { type: String },
    couponId: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon" },

    // Tax
    taxRate: { type: Number, default: 18 }, // GST percentage
    taxAmount: { type: Number, required: true },

    // Whole-rupee rounding applied to the total (e.g. -0.40); default 0 for old bills.
    roundOff: { type: Number, default: 0 },

    // Total
    totalAmount: { type: Number, required: true },

    // Payment
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partial", "paid"],
      default: "unpaid",
    },
    paymentMethod: {
      type: String,
      enum: ["UPI", "Cash", "Card", "Net Banking", "Cheque"],
    },
    paidAmount: { type: Number, default: 0 },
    dueAmount: { type: Number, required: true },
    payments: [paymentEntrySchema],
    stockAdjusted: { type: Boolean, default: false },
    stockAdjustedAt: { type: Date },
    stockReversed: { type: Boolean, default: false },
    stockReversedAt: { type: Date },

    // Approval workflow
    status: {
      type: String,
      enum: ["draft", "pending_approval", "approved", "rejected", "cancelled"],
      default: "draft",
    },
    approvalStatus: {
      approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      approvedAt: { type: Date },
      rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      rejectedAt: { type: Date },
      rejectionReason: { type: String },
    },

    // Staff
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    salesExecutiveId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
    // Printed under Bill To; names are snapshots like customerDetails.
    salesPersonName: { type: String },
    labourName: { type: String },

    // Notifications
    notificationsSent: {
      email: { type: Boolean, default: false },
      whatsapp: { type: Boolean, default: false },
      emailSentAt: { type: Date },
      whatsappSentAt: { type: Date },
    },

    // PDF
    pdfPath: { type: String },
    pdfAccessToken: { type: String },
    pdfTokenExpiry: { type: Date },

    // Additional
    notes: { type: String },
    terms: { type: String },
    dueDate: { type: Date },
    walkInBilling: { type: Boolean, default: false },
    skipOtpReason: { type: String },
  },
  { timestamps: true },
);

// Auto-generate invoice number on save (BILL-MCW/001/26-27, atomic counter)
invoiceSchema.pre("save", async function (next) {
  if (!this.invoiceNumber) {
    this.invoiceNumber = await nextFyNumber("BILL-MCW/", "invoice");
  }
  next();
});

export const Invoice =
  mongoose.models.Invoice || mongoose.model("Invoice", invoiceSchema);
