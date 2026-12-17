const mongoose = require("mongoose");

const technicianAllocationSchema = new mongoose.Schema(
  {
    technicianId: { type: mongoose.Schema.Types.ObjectId, ref: "Technician", required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    serviceTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: "Service" },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription" },
    allocatedDate: { type: Date, required: true },
    startDateTime: { type: Date },
    endDateTime: { type: Date },
    status: { type: String, default: null },
    remarks: { type: String, trim: true, default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

technicianAllocationSchema.index({ technicianId: 1, allocatedDate: 1, isActive: 1 });
technicianAllocationSchema.index({ orderId: 1, isActive: 1 });

module.exports = mongoose.model("TechnicianAllocation", technicianAllocationSchema);

