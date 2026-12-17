const ProductPricing = require("../models/ProductPricing.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createProductPricing = async (req, res) => {
  try {
    const item = await ProductPricing.create({
      ...req.body,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "ProductPricing created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getProductPricings = async (req, res) => {
  try {
    const showInactive = String(req.query.includeInactive).toLowerCase() === "true";
    const filter = { isActive: showInactive ? false : true };
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await ProductPricing.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate({
        path: "productVariantId",
        populate: [
          { path: "productId", select: "productName" },
          { path: "variantCombination.attributeId", select: "attributeName" },
          { path: "variantCombination.valueId", select: "value" },
        ],
      })
      .lean();

    const rows = items.map((row) => {
      const variant = row.productVariantId;
      const attributes = (variant?.variantCombination || [])
        .map(({ attributeId, valueId }) => {
          const attribute = attributeId?.attributeName;
          const value = valueId?.value;
          if (attribute && value) return `${attribute}: ${value}`;
          return attribute || value;
        })
        .filter(Boolean);

      row.productVariantDisplay = [
        variant?.productId?.productName,
        ...attributes,
      ].filter(Boolean).join(" · ") || "Product variant unavailable";

      return row;
    });

    return successResponse(res, rows, "ProductPricings fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getProductPricingById = async (req, res) => {
  try {
    const item = await ProductPricing.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "ProductPricing not found", 404);
    return successResponse(res, item, "ProductPricing fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateProductPricing = async (req, res) => {
  try {
    const item = await ProductPricing.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "ProductPricing not found", 404);
    return successResponse(res, item, "ProductPricing updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteProductPricing = async (req, res) => {
  try {
    const item = await ProductPricing.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "ProductPricing not found", 404);
    return successResponse(res, item, "ProductPricing deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createProductPricing, getProductPricings, getProductPricingById, updateProductPricing, deleteProductPricing };

