const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
    label: { type: String, enum: ["HOME", "OFFICE", "BILLING", "SERVICE"], default: "HOME" },
    apartmentName: { type: String, trim: true, default: null },
    landmark: { type: String, trim: true, default: null },
    doorNo: { type: String, required: true, trim: true, default: null },
    street: { type: String, required: true, trim: true, default: null, match: [/^(?=.*\p{L})[\p{L}\d\s.'-]+$/u, "Street must contain at least one letter"] },
    area: { type: String, required: true, trim: true, match: [/^(?=.*\p{L})[\p{L}\d\s.'-]+$/u, "Area must contain at least one letter"] },
    city: { type: String, required: true, trim: true, match: [/^[\p{L}][\p{L}\s.'-]*$/u, "City may contain letters and spaces only"] },
    district: { type: String, required: true, trim: true, match: [/^[\p{L}][\p{L}\s.'-]*$/u, "District may contain letters and spaces only"] },
    state: { type: String, required: true, trim: true, match: [/^[\p{L}][\p{L}\s.'-]*$/u, "State may contain letters and spaces only"] },
    pincode: { type: String, required: true, trim: true, default: null, match: [/^\d{6}$/, "Pincode must contain exactly 6 digits"] },
    isActive: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false }
);

// Ensure only one active default address per customer
addressSchema.index({ customer: 1 });
addressSchema.index(
  { customer: 1, isDefault: 1 },
  {
    unique: true,
    partialFilterExpression: { isDefault: true, isActive: true },
  }
);

module.exports = mongoose.model("Address", addressSchema);
