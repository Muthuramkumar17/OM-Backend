const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema(
  {
    customerCode: { type: String, unique: true, trim: true },
    fullName: {
      type: String,
      required: true,
      trim: true,
      match: [/^[^\d\s][\p{L}\s.'-]*$/u, "Full name may contain letters, spaces, apostrophes, and hyphens only"],
    },
    mobile: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{10}$/, "Mobile number must contain exactly 10 digits"],
    },
    alternateMobile: {
      type: String,
      trim: true,
      default: null,
      validate: {
        validator: (value) => value == null || value === "" || /^\d{10}$/.test(value),
        message: "Alternate mobile number must contain exactly 10 digits",
      },
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
      validate: {
        validator: (value) => value == null || value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value),
        message: "Please provide a valid email address",
      },
    },
    notes: { type: String, trim: true, default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

customerSchema.index({ isActive: 1, createdAt: -1 });
customerSchema.index({ mobile: 1, isActive: 1 });

module.exports = mongoose.model("Customer", customerSchema);
