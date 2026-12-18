const Payment = require("../models/Payment.js");
const Order = require("../models/Order.js");
const AuditLog = require("../models/AuditLog.js");
const generateCounter = require("../utils/generateCounter.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const {
  getOrderPaidAmount,
  isSiteVisitOrder,
} = require("../utils/orderPaymentState.js");
const { getApprovedSiteVisitQuote } = require("../utils/siteVisitQuote.js");
const { getSiteVisitFinancials, applySiteVisitFinancials } = require("../utils/siteVisitFinancials.js");
const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const payableTotal = (order) => Math.max(
  0,
  Math.round((
    Number(order.totalAmount || 0) -
    Number(order.discountAmount || 0) +
    Number(order.roundOffAmount || 0)
  ) * 100) / 100,
);

const updateOrderAdjustments = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return errorResponse(res, "Order not found", 404);
    if (isSiteVisitOrder(order)) {
      const financials = await getSiteVisitFinancials(order);
      Object.assign(order, applySiteVisitFinancials(order.toObject(), financials));
    }
    if (
      String(order.status || "").toUpperCase() === "CANCELLED" ||
      String(order.paymentStatus || "").toUpperCase() === "PAID"
    ) {
      return errorResponse(res, "Payment adjustments are unavailable for cancelled or fully paid orders.", 400);
    }
    if (isSiteVisitOrder(order) && !getApprovedSiteVisitQuote(order)) {
      return errorResponse(res, "Save an approved site-visit quote before changing payment adjustments.", 400);
    }

    const discountAmount = Number(req.body.discountAmount || 0);
    const previousDiscountAmount = Number(order.discountAmount || 0);
    if (!Number.isFinite(discountAmount) || discountAmount < 0) {
      return errorResponse(res, "Discount must be zero or a positive amount.", 400);
    }
    const paymentRows = await Payment.find({ orderId: order._id }).select("amount").lean();
    const paidAmount = money(getOrderPaidAmount(order, paymentRows));
    if (paidAmount >= payableTotal(order)) {
      return errorResponse(res, "Payment adjustments are unavailable after full payment.", 400);
    }
    const maximumDiscount = Math.max(0, money(Number(order.totalAmount || 0) - paidAmount));
    if (discountAmount > maximumDiscount) {
      return errorResponse(res, `Discount cannot exceed the remaining payable balance of ${maximumDiscount.toFixed(2)}.`, 400);
    }
    const beforeRoundOff = Math.round((Number(order.totalAmount || 0) - discountAmount) * 100) / 100;
    const adjustedTotal = Math.max(0, Math.round(beforeRoundOff));
    const roundOffAmount = Math.round((adjustedTotal - beforeRoundOff) * 100) / 100;
    if (adjustedTotal < paidAmount) {
      return errorResponse(res, "The adjusted total cannot be below the amount already paid.", 400);
    }

    order.discountAmount = discountAmount;
    order.roundOffAmount = roundOffAmount;
    order.paidAmount = paidAmount;
    order.amountReceived = paidAmount;
    order.balanceAmount = Math.max(0, adjustedTotal - paidAmount);
    order.paymentStatus = paidAmount >= adjustedTotal ? "PAID" : paidAmount > 0 ? "PENDING" : "UNPAID";
    order.updatedBy = req.user?.userId || null;
    await order.save();
    await AuditLog.create({
      entity: "Order",
      entityId: order._id,
      action: "UPDATE",
      before: { discountAmount: previousDiscountAmount },
      after: { discountAmount, action: "DISCOUNT_UPDATED" },
      performedBy: req.user?.userId || null,
      ip: req.ip,
      userAgent: req.get("user-agent") || null,
    });
    return successResponse(res, order, "Payment adjustments updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const createPayment = async (req, res) => {
  try {
    const { orderId, amount, paymentMethod, transactionReference, notes } = req.body;
    if (!orderId || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return errorResponse(res, "A valid order and positive payment amount are required.", 400);
    const order = await Order.findById(orderId);
    if (!order) return errorResponse(res, "Order not found", 404);
    if (isSiteVisitOrder(order)) {
      const financials = await getSiteVisitFinancials(order);
      Object.assign(order, applySiteVisitFinancials(order.toObject(), financials));
    }
    if (String(order.status || "").toUpperCase() === "CANCELLED") {
      return errorResponse(res, "Payments cannot be recorded for a cancelled order.", 400);
    }
    const isSiteVisit = isSiteVisitOrder(order);
    if (isSiteVisit && !getApprovedSiteVisitQuote(order)) {
      return errorResponse(res, "Save an approved site-visit quote before recording a payment.", 400);
    }
    const existingPayments = await Payment.find({ orderId }).select("amount").lean();
    const paidAmount = money(getOrderPaidAmount(order, existingPayments));
    const received = money(amount);
    const balance = Math.max(0, payableTotal(order) - paidAmount);
    if (received > balance) return errorResponse(res, "Payment cannot exceed the outstanding balance.", 400);
    const installmentNumber = existingPayments.length + 1;
    const nextPaid = money(paidAmount + received);
    const isPaid = nextPaid >= payableTotal(order);
    const generatedCode = await generateCounter("payment", "PAY");
    const item = await Payment.create({
      orderId, customerId: order.customerId, paymentMethod: paymentMethod || "CASH", paymentType: isPaid ? "FULL" : installmentNumber === 1 ? "ADVANCE" : "PARTIAL", amount: received, installmentNumber, transactionReference: transactionReference || null, notes: notes || null, status: "PAID", paidAt: new Date(),
      paymentNumber: generatedCode,
      createdBy: req.user?.userId || null,
    });
    const paymentUpdate = {
      paymentMethod: paymentMethod || order.paymentMethod || null,
      paymentStatus: isPaid ? "PAID" : "PENDING",
      amountReceived: nextPaid,
      paidAmount: nextPaid,
      balanceAmount: Math.max(0, payableTotal(order) - nextPaid),
      transactionRef: transactionReference || order.transactionRef || null,
      updatedBy: req.user?.userId || null,
    };
    await Order.findByIdAndUpdate(orderId, paymentUpdate);
    await AuditLog.create({
      entity: "Order",
      entityId: order._id,
      action: "UPDATE",
      before: { paidAmount, balanceAmount: balance },
      after: { paidAmount: nextPaid, balanceAmount: paymentUpdate.balanceAmount, paymentId: item._id, action: "PAYMENT_COLLECTED" },
      performedBy: req.user?.userId || null,
      ip: req.ip,
      userAgent: req.get("user-agent") || null,
    });
    return successResponse(res, item, "Payment created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getPayments = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const items = await Payment.find(req.query.orderId ? { orderId: req.query.orderId } : {}).sort({ createdAt: 1 }).skip((page - 1) * limit).limit(limit).lean();
    return successResponse(res, items, "Payments fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getPaymentById = async (req, res) => {
  try {
    const item = await Payment.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "Payment not found", 404);
    return successResponse(res, item, "Payment fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updatePayment = async (req, res) => {
  try {
    const existing = await Payment.findById(req.params.id);
    if (!existing) return errorResponse(res, "Payment not found", 404);
    const order = await Order.findById(existing.orderId);
    if (!order) return errorResponse(res, "Payment order was not found", 404);
    if (isSiteVisitOrder(order) && !getApprovedSiteVisitQuote(order)) {
      return errorResponse(res, "An approved site-visit quote is required before updating a payment.", 400);
    }

    const editableFields = ["paymentMethod", "transactionReference", "notes"];
    const unsupportedField = Object.keys(req.body || {}).find((field) => !editableFields.includes(field));
    if (unsupportedField) {
      return errorResponse(res, "Recorded payment amounts and order links cannot be changed.", 400);
    }
    const updates = Object.fromEntries(
      editableFields
        .filter((field) => req.body[field] !== undefined)
        .map((field) => [field, req.body[field]]),
    );
    updates.updatedBy = req.user?.userId || null;
    const item = await Payment.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    return successResponse(res, item, "Payment updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deletePayment = async (req, res) => {
  try {
    const item = await Payment.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "Payment not found", 404);
    return successResponse(res, item, "Payment deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createPayment, updateOrderAdjustments, getPayments, getPaymentById, updatePayment, deletePayment };

