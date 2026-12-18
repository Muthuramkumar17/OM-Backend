const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, trim: true },
    checkoutGroupId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    checkoutSubmissionId: { type: String, trim: true, default: undefined },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
    addressId: { type: mongoose.Schema.Types.ObjectId, ref: "Address", required: true },
    preferredDeliveryDate: { type: Date, default: null },
    preferredTimeSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimeSlot" },
    preferredStartTime: { type: String, default: null },
    preferredEndTime: { type: String, default: null },
    requiresSiteVisit: { type: Boolean, default: false },
    siteVisitDate: { type: Date, default: null },
    siteVisitTimeSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimeSlot" },
    siteVisitStartTime: { type: String, default: null },
    siteVisitEndTime: { type: String, default: null },
    siteVisitStatus: { type: String, default: null },
    siteVisitReport: {
      notes: { type: String, default: null },
      measurements: { type: mongoose.Schema.Types.Mixed, default: null },
      quotedAmount: { type: Number, default: null },
    },
    installationDate: { type: Date, default: null },
    installationTimeSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimeSlot" },
    installationStartTime: { type: String, default: null },
    installationEndTime: { type: String, default: null },
    fulfillmentGroups: [{
      key: { type: String, required: true, trim: true },
      type: { type: String, enum: ["DELIVERY", "SITE_VISIT"], required: true },
      date: { type: Date, required: true },
      timeSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimeSlot", required: true },
      startTime: { type: String, default: null, trim: true },
      endTime: { type: String, default: null, trim: true },
      technicianId: { type: mongoose.Schema.Types.ObjectId, ref: "Technician", default: null },
      status: { type: String, default: "SCHEDULED" },
      statusHistory: [{
        status: { type: String, trim: true },
        changedAt: { type: Date, default: Date.now },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        note: { type: String, default: null },
        reason: { type: String, default: null },
        source: { type: String, enum: ["UI", "API", "SYSTEM"], default: "API" },
      }],
    }],
    items: [{
      productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
      variantId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
      scheduleGroupKey: { type: String, trim: true },
      quantity: { type: Number, required: true, min: 1 },
      unitPrice: { type: Number, required: true, min: 0 },
      taxAmount: { type: Number, default: 0, min: 0 },
      totalAmount: { type: Number, required: true, min: 0 },
      pricePending: { type: Boolean, default: false },
    }],
    subtotal: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    roundOffAmount: { type: Number, default: 0 },
    paymentMethod: { type: String, default: null },
    paymentStatus: { type: String, enum: ["UNPAID", "PENDING", "PAID"], default: "PENDING" },
    refundStatus: { type: String, enum: ["PENDING", "PROCESSED"], default: "PENDING" },
    amountReceived: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    balanceAmount: { type: Number, default: 0 },
    transactionRef: { type: String, default: null },
    notes: { type: String, default: null },
    technicianId: { type: mongoose.Schema.Types.ObjectId, ref: "Technician", default: null },
    status: { type: String, default: null },
    statusHistory: [{
      status: { type: String },
      changedAt: { type: Date, default: Date.now },
      changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      note: { type: String, default: null },
      reason: { type: String, default: null },
      source: { type: String, enum: ["UI", "API", "SYSTEM"], default: "API" },
    }],
    deliveredAt: { type: Date, default: null },
    cancelReason: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    workflowVersion: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ technicianId: 1, status: 1 });
orderSchema.index({ isActive: 1, createdAt: -1 });
orderSchema.index({ preferredDeliveryDate: 1 });
orderSchema.index({ siteVisitDate: 1 });
orderSchema.index({ installationDate: 1 });
orderSchema.index({ "fulfillmentGroups.date": 1 });
orderSchema.index(
  { createdBy: 1, checkoutSubmissionId: 1 },
  { unique: true, partialFilterExpression: { checkoutSubmissionId: { $type: "string" } } },
);

module.exports = mongoose.model("Order", orderSchema);
