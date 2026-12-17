const mongoose = require("mongoose");

const productVariantSchema =
  new mongoose.Schema(
    {
      productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true,
      },

      variantCombination: [
        {
          attributeId: {
            type:
              mongoose.Schema.Types.ObjectId,
            ref: "ProductAttribute",
            required: true,
          },

          valueId: {
            type:
              mongoose.Schema.Types.ObjectId,
            ref: "ProductAttributeValue",
            required: true,
          },
        },
      ],

      variantKey: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      skillIds: [
        {
          type:
            mongoose.Schema.Types.ObjectId,
          ref: "Skill",
        },
      ],

      durationMinutes: {
        type: Number,
        required: true,
      },

      bufferMinutes: {
        type: Number,
        default: 0,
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

productVariantSchema.index({ productId: 1, isActive: 1 });

module.exports = mongoose.model(
  "ProductVariant",
  productVariantSchema
);