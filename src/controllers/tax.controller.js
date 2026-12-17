const Tax = require("../models/Tax.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createTax = async (req, res) => {
  try {
    const item = await Tax.create({
      ...req.body,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "Tax created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getTaxs = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await Tax.find().sort({ createdAt: -1 }).limit(limit).lean();
    return successResponse(res, items, "Taxs fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getTaxById = async (req, res) => {
  try {
    const item = await Tax.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "Tax not found", 404);
    return successResponse(res, item, "Tax fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateTax = async (req, res) => {
  try {
    const item = await Tax.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "Tax not found", 404);
    return successResponse(res, item, "Tax updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteTax = async (req, res) => {
  try {
    const item = await Tax.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "Tax not found", 404);
    return successResponse(res, item, "Tax deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createTax, getTaxs, getTaxById, updateTax, deleteTax };

