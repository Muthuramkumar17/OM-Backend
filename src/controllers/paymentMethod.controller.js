const PaymentMethod = require("../models/PaymentMethod.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createPaymentMethod = async (req, res) => {
  try {
    const item = await PaymentMethod.create({
      ...req.body,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "PaymentMethod created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getPaymentMethods = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await PaymentMethod.find().sort({ createdAt: -1 }).limit(limit).lean();
    return successResponse(res, items, "PaymentMethods fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getPaymentMethodById = async (req, res) => {
  try {
    const item = await PaymentMethod.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "PaymentMethod not found", 404);
    return successResponse(res, item, "PaymentMethod fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updatePaymentMethod = async (req, res) => {
  try {
    const item = await PaymentMethod.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "PaymentMethod not found", 404);
    return successResponse(res, item, "PaymentMethod updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deletePaymentMethod = async (req, res) => {
  try {
    const item = await PaymentMethod.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "PaymentMethod not found", 404);
    return successResponse(res, item, "PaymentMethod deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createPaymentMethod, getPaymentMethods, getPaymentMethodById, updatePaymentMethod, deletePaymentMethod };

