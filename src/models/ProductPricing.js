const mongoose = require("mongoose");

const productPricingSchema = new mongoose.Schema(
  {
    productVariantId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    taxId: { type: mongoose.Schema.Types.ObjectId, ref: "Tax" },
    price: { type: Number, required: true, min: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

productPricingSchema.index({ productVariantId: 1, isActive: 1 });

module.exports = mongoose.model("ProductPricing", productPricingSchema);

