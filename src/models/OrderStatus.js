const mongoose = require("mongoose");

const orderStatusSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    label: { type: String, required: true, trim: true },
    stageIndex: { type: Number, default: 0, min: 0, max: 3 },
    allowedTransitions: [{ type: String, uppercase: true, trim: true }],
    allowedTransitionsByFlow: { type: Map, of: [String], default: undefined },
    isInitial: { type: Boolean, default: false },
    isTerminal: { type: Boolean, default: false },
    isCancellation: { type: Boolean, default: false },
    workflowGroup: { type: String, trim: true, default: "PENDING" },
    tone: { type: String, trim: true, default: "neutral" },
    workflowAction: { type: String, trim: true, default: null },
    flowLabels: { type: Map, of: String, default: undefined },
    icon: { type: String, default: "status", trim: true },
    displayOrder: { type: Number, default: 0 },
    trackingSteps: [{
      flow: { type: String, enum: ["ORDER", "SITE_VISIT"], required: true },
      sequence: { type: Number, required: true, min: 0 },
      label: { type: String, required: true, trim: true },
      shortLabel: { type: String, trim: true },
    }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

orderStatusSchema.index({ isActive: 1, displayOrder: 1, code: 1 });

module.exports = mongoose.model("OrderStatus", orderStatusSchema);
