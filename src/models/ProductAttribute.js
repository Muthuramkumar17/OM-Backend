const mongoose = require("mongoose");

const productAttributeSchema =
  new mongoose.Schema(
    {
      productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true,
      },

      attributeName: {
        type: String,
        required: true,
        trim: true,
      },

      displayOrder: {
        type: Number,
        default: 0,
      },

      isRequired: {
        type: Boolean,
        default: false,
      },

      isActive: {
        type: Boolean,
        default: true,
      },

      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    }
  );

productAttributeSchema.index({ productId: 1, isActive: 1, displayOrder: 1 });

module.exports = mongoose.model(
  "ProductAttribute",
  productAttributeSchema
);