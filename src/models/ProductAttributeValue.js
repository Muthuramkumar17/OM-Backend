const mongoose = require("mongoose");

const productAttributeValueSchema =
  new mongoose.Schema(
    {
      attributeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ProductAttribute",
        required: true,
      },

      value: {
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

productAttributeValueSchema.index({ attributeId: 1, isActive: 1, displayOrder: 1 });

module.exports = mongoose.model(
  "ProductAttributeValue",
  productAttributeValueSchema
);