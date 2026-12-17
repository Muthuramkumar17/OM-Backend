const mongoose = require("mongoose");

const taxSchema = new mongoose.Schema(
  {
    state: { type: String, required: true, trim: true },
    city: { type: String, trim: true, default: null },
    cgstRate: { type: Number, required: true, min: 0 },
    sgstRate: { type: Number, required: true, min: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("Tax", taxSchema);

