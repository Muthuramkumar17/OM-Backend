const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    paymentNumber: { type: String, required: true, unique: true, trim: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", default: null },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
    paymentMethodId: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentMethod", default: null },
    paymentMethod: { type: String, trim: true, default: null },
    paymentType: { type: String, required: true, enum: ["ADVANCE", "PARTIAL", "FULL", "REFUND"] },
    amount: { type: Number, required: true, min: 0.01 },
    installmentNumber: { type: Number, required: true, min: 1 },
    refundAmount: { type: Number, default: 0 },
    pendingAmount: { type: Number, default: 0 },
    transactionReference: { type: String, default: null },
    status: { type: String, default: "PENDING" },
    paidAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

paymentSchema.index({ orderId: 1, createdAt: -1 });
paymentSchema.index({ customerId: 1, status: 1 });
paymentSchema.index({ isActive: 1, createdAt: -1 });

module.exports = mongoose.model("Payment", paymentSchema);
