const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  method: { type: String, enum: ["card", "upi"], required: true },
  upiId: { type: String },
  cardNumber: { type: String },
  amount: { type: Number, required: true },
  status: { type: String, enum: ["success", "failure"], default: "failure" },
  idempotencyKey: { type: String, trim: true },
  createdAt: { type: Date, default: Date.now }
});

// Guarantee at most one successful Payment document per booking at the database layer
paymentSchema.index(
  { bookingId: 1 },
  { unique: true, partialFilterExpression: { status: "success" } }
);

// Prevent duplicate payment records for retried requests sharing an idempotency key
paymentSchema.index(
  { idempotencyKey: 1 },
  { unique: true, sparse: true }
);

paymentSchema.index({ bookingId: 1, createdAt: -1 });

module.exports = mongoose.model("Payment", paymentSchema);