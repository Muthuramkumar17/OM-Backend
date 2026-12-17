const mongoose = require("mongoose");

const technicianSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    technicianCode: { type: String, trim: true, unique: true, sparse: true },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    skillIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Skill" }],
      validate: {
        validator: (value) => Array.isArray(value) && value.length > 0,
        message: "Assign at least one skill to the technician.",
      },
    },
    isAvailable: { type: Boolean, default: true },
    workingHours: {
    startTime: { type: String, default: null },
    endTime: { type: String, default: null },
  },
    dailyCapacity: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

technicianSchema.index({ userId: 1, isActive: 1 });
technicianSchema.index({ isActive: 1, isAvailable: 1 });

module.exports = mongoose.model("Technician", technicianSchema);

