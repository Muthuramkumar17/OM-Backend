const ProductVariant = require("../models/ProductVariant.js");
const generateVariantKey = require("../utils/generateVariantKey.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const createProductVariant = async (req, res) => {
  try {
    return successResponse(
      res,
      await ProductVariant.create({
        ...req.body,
        variantKey: generateVariantKey(req.body.variantCombination),
        createdBy: req.user?.userId || null,
      }),
      "Variant created successfully",
      201,
    );
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(res, "A variant with this combination already exists.", 409);
    }
    return errorResponse(res, error.message);
  }
};
const getProductVariants = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await ProductVariant.find(req.query.productId ? { productId: req.query.productId } : {})
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate("productId", "productName")
      .populate("variantCombination.attributeId", "attributeName")
      .populate("variantCombination.valueId", "value")
      .lean();
    return successResponse(res, items, "Variants fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};
const getProductVariantById = async (req, res) => { try { const item = await ProductVariant.findById(req.params.id).lean(); if (!item) return errorResponse(res, "ProductVariant not found", 404); return successResponse(res, item, "Variant fetched successfully"); } catch (error) { return errorResponse(res, error.message); } };
const updateProductVariant = async (req, res) => { try { const item = await ProductVariant.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true }); if (!item) return errorResponse(res, "ProductVariant not found", 404); return successResponse(res, item, "Variant updated successfully"); } catch (error) { return errorResponse(res, error.message); } };
const deleteProductVariant = async (req, res) => { try { const item = await ProductVariant.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true }); if (!item) return errorResponse(res, "ProductVariant not found", 404); return successResponse(res, item, "Variant deleted successfully"); } catch (error) { return errorResponse(res, error.message); } };
module.exports = { createProductVariant, getProductVariants, getProductVariantById, updateProductVariant, deleteProductVariant };
