const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    productCode: {
      type: String,
      unique: true,
      trim: true,
    },

    productName: {
      type: String,
      required: true,
      trim: true,
    },

    hsnSac: {
      type: String,
      default: "",
      trim: true,
      validate: {
        validator: (value) =>
          value === "" || /^(?:[0-9]{4}|[0-9]{6}|[0-9]{8})$/.test(value),
        message: "HSN/SAC must contain 4, 6, or 8 digits",
      },
    },
    taxId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tax",
      default: null,
    },

    description: {
      type: String,
      default: null,
      trim: true,
    },

    requiresSiteVisit: {
      type: Boolean,
      default: false,
    },

    imageUrl: {
      type: String,
      default: null,
    },

    imageFileId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    imageContentType: {
      type: String,
      enum: ["image/jpeg", "image/png", "image/webp", null],
      default: null,
    },

    displayOrder: {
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

productSchema.index({ isActive: 1, displayOrder: 1 });

module.exports = mongoose.model(
  "Product",
  productSchema
);
