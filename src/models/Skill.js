const mongoose = require("mongoose");

const skillSchema = new mongoose.Schema(
  {
    skillName: { type: String, trim: true, default: null },
    description: { type: String, trim: true, default: null },
    displayOrder: { type: Number, required: true, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("Skill", skillSchema);

