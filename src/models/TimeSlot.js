const mongoose = require("mongoose");

const timeSlotSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, preserveCase: true },
    // Groups related time windows into selectable shifts (for example, Day or Night).
    // Existing records without this field remain in the backward-compatible General shift.
    shift: { type: String, trim: true, default: "General" },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

timeSlotSchema.index({ isActive: 1, shift: 1, startTime: 1 });

module.exports = mongoose.model("TimeSlot", timeSlotSchema);

