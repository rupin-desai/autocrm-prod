import mongoose from "mongoose";

// Fixed-price fitting / labour services (seat cover fitting, interior cleaning...).
const servicePriceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

export const ServicePrice =
  mongoose.models.ServicePrice ||
  mongoose.model("ServicePrice", servicePriceSchema);

// Starting list from the client; Admin edits it in Settings afterwards.
export const DEFAULT_SERVICE_PRICES = [
  { name: "Android installation", amount: 750 },
  { name: "Interior cleaning - small car", amount: 2500 },
  { name: "Interior cleaning - big car", amount: 3500 },
  { name: "Coating", amount: 4000 },
  { name: "Washing", amount: 500 },
  { name: "Steering cover fitting", amount: 100 },
  { name: "Seat cover fitting", amount: 1200 },
];
