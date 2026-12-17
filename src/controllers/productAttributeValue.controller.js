const ProductAttributeValue = require("../models/ProductAttributeValue.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createProductAttributeValue = async (req, res) => {
  try {
    const item = await ProductAttributeValue.create({
      ...req.body,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "ProductAttributeValue created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getProductAttributeValues = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await ProductAttributeValue.find()
      .populate("attributeId", "attributeName")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return successResponse(res, items, "ProductAttributeValues fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getProductAttributeValueById = async (req, res) => {
  try {
    const item = await ProductAttributeValue.findById(req.params.id)
      .populate("attributeId", "attributeName")
      .lean();
    if (!item) return errorResponse(res, "ProductAttributeValue not found", 404);
    return successResponse(res, item, "ProductAttributeValue fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateProductAttributeValue = async (req, res) => {
  try {
    const item = await ProductAttributeValue.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "ProductAttributeValue not found", 404);
    return successResponse(res, item, "ProductAttributeValue updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteProductAttributeValue = async (req, res) => {
  try {
    const item = await ProductAttributeValue.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "ProductAttributeValue not found", 404);
    return successResponse(res, item, "ProductAttributeValue deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createProductAttributeValue, getProductAttributeValues, getProductAttributeValueById, updateProductAttributeValue, deleteProductAttributeValue };

