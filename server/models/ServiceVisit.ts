import mongoose from "mongoose";

const serviceVisitSchema = new mongoose.Schema(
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
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RegistrationCustomer",
      required: true,
    },
    vehicleReg: { type: String, required: true },
    status: {
      type: String,
      enum: ["inquired", "charges", "ready", "working", "waiting", "completed"],
      default: "inquired",
    },
    // Salesman added items mid-job and asked the cashier to scan them.
    scanRequested: { type: Boolean, default: false },
    handlerIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    notes: String,
    // Total labour amount: the sum of `services` charges when services are set.
    fittingCharge: { type: Number, default: 0, min: 0 },
    // Work the labour must do, each with its own charge. Workers see names only.
    services: [
      {
        name: { type: String, required: true, trim: true },
        charge: { type: Number, default: 0, min: 0 },
      },
    ],
    // Parts planned for / fitted on this job. productId is optional so parts
    // quoted or inquired about outside the catalogue can still be tracked.
    partsUsed: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: String,
        quantity: { type: Number, default: 1, min: 1 },
        price: { type: Number, default: 0, min: 0 },
        // Barcode-checked at the counter before it is fitted.
        scanned: { type: Boolean, default: false },
      },
    ],
    // Where the parts list came from, so the job can be traced end to end.
    partsSource: {
      type: String,
      enum: ["quotation", "inquiry", "vehicle", "manual"],
    },
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: "Quotation" },
    inquiryId: { type: mongoose.Schema.Types.ObjectId, ref: "Inquiry" },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice" },
    stageTimestamps: {
      inquired: Date,
      charges: Date,
      ready: Date,
      working: Date,
      waiting: Date,
      completed: Date,
    },
    totalAmount: { type: Number, default: 0 },
    beforeImages: [{ type: String }],
    afterImages: [{ type: String }],
    invoiceNumber: { type: String },
    invoiceDate: { type: Date },
  },
  { timestamps: true },
);

serviceVisitSchema.pre("save", function (next) {
  if (!this.stageTimestamps) {
    this.stageTimestamps = {};
  }
  if (!this.stageTimestamps.inquired) {
    this.stageTimestamps.inquired = new Date();
  }
  if (this.isModified("status") && this.status) {
    (this.stageTimestamps as any)[this.status] = new Date();
  }
  next();
});

export const ServiceVisit =
  mongoose.models.ServiceVisit ||
  mongoose.model("ServiceVisit", serviceVisitSchema);
