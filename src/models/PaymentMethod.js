const mongoose = require("mongoose");

const paymentMethodSchema = new mongoose.Schema(
  {
    methodName: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: null },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("PaymentMethod", paymentMethodSchema);

