const mongoose = require("mongoose");
const Product = require("../models/Product.js");
const ProductAttribute = require("../models/ProductAttribute.js");
const ProductAttributeValue = require("../models/ProductAttributeValue.js");
const ProductVariant = require("../models/ProductVariant.js");
const ProductPricing = require("../models/ProductPricing.js");
const Tax = require("../models/Tax.js");
const generateCounter = require("../utils/generateCounter.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const {
  deleteProductImage,
  findProductImage,
  openProductImage,
  uploadProductImage,
} = require("../utils/productImageStorage.js");

const productImageUrl = (productId, fileId) =>
  `/api/products/${productId}/image/${fileId}`;

const validationErrors = (error) =>
  error?.name === "ValidationError"
    ? Object.entries(error.errors || {}).map(([field, item]) => ({
        field,
        message: item.message,
      }))
    : [];

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createProduct = async (req, res) => {
  let imageFileId = null;
  try {
    const productName = String(req.body.productName || "").trim();
    const existingProduct = await Product.findOne({
      productName: { $regex: `^${escapeRegex(productName)}$`, $options: "i" },
    }).lean();
    if (existingProduct) {
      return errorResponse(
        res,
        "Product already exists",
        409,
        [{
          field: "productName",
          message: "A product with this name already exists.",
        }],
      );
    }
    const displayOrder =
      req.body.displayOrder === undefined ||
      req.body.displayOrder === null ||
      req.body.displayOrder === ""
        ? await Product.findOne({})
            .sort({ displayOrder: -1 })
            .select("displayOrder")
            .lean()
            .then((row) => Number(row?.displayOrder || 0) + 1)
        : Number(req.body.displayOrder);
    if (req.file) imageFileId = await uploadProductImage(req.file);
    const item = new Product({
      ...req.body,
      displayOrder,
      productCode: await generateCounter("product", "PROD"),
      imageFileId,
      imageContentType: req.file?.mimetype || null,
      createdBy: req.user?.userId || null,
    });
    if (imageFileId) item.imageUrl = productImageUrl(item._id, imageFileId);
    await item.save();
    return successResponse(res, item, "Product created successfully", 201);
  } catch (error) {
    if (imageFileId) {
      try {
        await deleteProductImage(imageFileId);
      } catch (cleanupError) {
        console.error("Failed to remove an unlinked product image:", cleanupError.message);
      }
    }
    const errors = validationErrors(error);
    return errorResponse(
      res,
      errors.length ? "Validation failed" : error.message,
      errors.length ? 400 : 500,
      errors.length ? errors : null,
    );
  }
};
const getProducts = async (req, res) => { try { const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200)); return successResponse(res, await Product.find().sort({ displayOrder: 1 }).limit(limit).lean(), "Products fetched successfully"); } catch (error) { return errorResponse(res, error.message); } };

const getCatalogOptions = async (req, res) => {
  try {
    const [products, attributes, values, variants, pricings, taxes] = await Promise.all([
      Product.find({ isActive: { $ne: false } }).sort({ displayOrder: 1 }).lean(),
      ProductAttribute.find({ isActive: { $ne: false } }).sort({ displayOrder: 1, createdAt: 1 }).lean(),
      ProductAttributeValue.find({ isActive: { $ne: false } }).sort({ displayOrder: 1, createdAt: 1 }).lean(),
      ProductVariant.find({ isActive: { $ne: false } }).lean(),
      ProductPricing.find({ isActive: { $ne: false } }).sort({ createdAt: -1 }).lean(),
      Tax.find({ isActive: { $ne: false } }).lean(),
    ]);

    const taxById = new Map(taxes.map((t) => [String(t._id), t]));
    const pricingByVariant = new Map();
    for (const p of pricings) {
      const key = String(p.productVariantId);
      const current = pricingByVariant.get(key);
      if (!current || (!current.taxId && p.taxId)) pricingByVariant.set(key, p);
    }

    const valuesByAttr = new Map();
    for (const v of values) {
      const key = String(v.attributeId);
      if (!valuesByAttr.has(key)) valuesByAttr.set(key, []);
      valuesByAttr.get(key).push(v);
    }

    const attrsByProduct = new Map();
    for (const a of attributes) {
      const key = String(a.productId);
      if (!attrsByProduct.has(key)) attrsByProduct.set(key, []);
      attrsByProduct.get(key).push({ ...a, values: valuesByAttr.get(String(a._id)) || [] });
    }

    const variantsByProduct = new Map();
    for (const v of variants) {
      const key = String(v.productId);
      if (!variantsByProduct.has(key)) variantsByProduct.set(key, []);
      const pricing = pricingByVariant.get(String(v._id));
      const tax = pricing?.taxId ? taxById.get(String(pricing.taxId)) : null;
      const cgstRate = Number(tax?.cgstRate || 0);
      const sgstRate = Number(tax?.sgstRate || 0);
      variantsByProduct.get(key).push({
        ...v,
        unitPrice: Number(pricing?.price || 0),
        cgstRate,
        sgstRate,
        taxRate: cgstRate + sgstRate,
      });
    }

    const optionsByProduct = {};
    for (const prod of products) {
      const pid = String(prod._id);
      optionsByProduct[pid] = {
        attributes: attrsByProduct.get(pid) || [],
        variants: variantsByProduct.get(pid) || [],
      };
    }

    return successResponse(res, { products, optionsByProduct }, "Catalog options fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getProductOptions = async (req, res) => {
  try {
    const productId = req.params.id;
    const [attributes, variants] = await Promise.all([
      ProductAttribute.find({ productId, isActive: { $ne: false } }).sort({ displayOrder: 1, createdAt: 1 }).lean(),
      ProductVariant.find({ productId, isActive: { $ne: false } }).lean(),
    ]);
    const attrIds = attributes.map((a) => a._id);
    const variantIds = variants.map((v) => v._id);
    const [values, pricings, taxes] = await Promise.all([
      attrIds.length ? ProductAttributeValue.find({ attributeId: { $in: attrIds }, isActive: { $ne: false } }).sort({ displayOrder: 1, createdAt: 1 }).lean() : [],
      variantIds.length ? ProductPricing.find({ productVariantId: { $in: variantIds }, isActive: { $ne: false } }).sort({ createdAt: -1 }).lean() : [],
      Tax.find({ isActive: { $ne: false } }).lean(),
    ]);

    const taxById = new Map(taxes.map((t) => [String(t._id), t]));
    const pricingByVariant = new Map();
    for (const p of pricings) {
      const key = String(p.productVariantId);
      const current = pricingByVariant.get(key);
      if (!current || (!current.taxId && p.taxId)) pricingByVariant.set(key, p);
    }

    const valuesByAttr = new Map();
    for (const v of values) {
      const key = String(v.attributeId);
      if (!valuesByAttr.has(key)) valuesByAttr.set(key, []);
      valuesByAttr.get(key).push(v);
    }

    return successResponse(res, {
      attributes: attributes.map((a) => ({ ...a, values: valuesByAttr.get(String(a._id)) || [] })),
      variants: variants.map((v) => {
        const pricing = pricingByVariant.get(String(v._id));
        const tax = pricing?.taxId ? taxById.get(String(pricing.taxId)) : null;
        const cgstRate = Number(tax?.cgstRate || 0);
        const sgstRate = Number(tax?.sgstRate || 0);
        return {
          ...v,
          unitPrice: Number(pricing?.price || 0),
          cgstRate,
          sgstRate,
          taxRate: cgstRate + sgstRate,
        };
      }),
    }, "Product options fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getProductById = async (req, res) => { try { const item = await Product.findById(req.params.id).lean(); if (!item) return errorResponse(res, "Product not found", 404); return successResponse(res, item, "Product fetched successfully"); } catch (error) { return errorResponse(res, error.message); } };

const getProductImage = async (req, res) => {
  try {
    const { id, imageId } = req.params;
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(imageId)) {
      return errorResponse(res, "Product image not found.", 404);
    }

    const product = await Product.findById(id).select("imageFileId imageContentType").lean();
    if (!product?.imageFileId || String(product.imageFileId) !== imageId) {
      return errorResponse(res, "Product image not found.", 404);
    }

    const file = await findProductImage(imageId);
    if (!file) return errorResponse(res, "Product image not found.", 404);

    res.set("Content-Type", product.imageContentType || file.metadata?.contentType || "application/octet-stream");
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    const stream = openProductImage(imageId);
    stream.on("error", (error) => {
      if (res.headersSent) {
        console.error("Failed while streaming a product image:", error.message);
        res.destroy(error);
        return;
      }
      errorResponse(res, "Unable to load product image.", 500);
    });
    return stream.pipe(res);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateProduct = async (req, res) => {
  let uploadedImageId = null;
  try {
    const item = await Product.findById(req.params.id);
    if (!item) return errorResponse(res, "Product not found", 404);

    if (req.body.productName !== undefined) {
      const productName = String(req.body.productName || "").trim();
      const existingProduct = await Product.findOne({
        _id: { $ne: req.params.id },
        productName: {
          $regex: `^${escapeRegex(productName)}$`,
          $options: "i",
        },
      }).lean();
      if (existingProduct) {
        return errorResponse(
          res,
          "Product already exists",
          409,
          [{
            field: "productName",
            message: "A product with this name already exists.",
          }],
        );
      }
    }

    const previousImageId = item.imageFileId;
    const fields = { ...req.body };
    delete fields.imageFileId;
    delete fields.imageContentType;
    item.set({ ...fields, updatedBy: req.user?.userId || null });

    if (req.file) {
      uploadedImageId = await uploadProductImage(req.file);
      item.imageFileId = uploadedImageId;
      item.imageContentType = req.file.mimetype;
      item.imageUrl = productImageUrl(item._id, uploadedImageId);
    }

    await item.save();

    if (uploadedImageId && previousImageId) {
      try {
        await deleteProductImage(previousImageId);
      } catch (cleanupError) {
        console.error("Failed to remove a replaced product image:", cleanupError.message);
      }
    }

    return successResponse(res, item, "Product updated successfully");
  } catch (error) {
    if (uploadedImageId) {
      try {
        await deleteProductImage(uploadedImageId);
      } catch (cleanupError) {
        console.error("Failed to remove an unlinked product image:", cleanupError.message);
      }
    }
    const errors = validationErrors(error);
    return errorResponse(
      res,
      errors.length ? "Validation failed" : error.message,
      errors.length ? 400 : 500,
      errors.length ? errors : null,
    );
  }
};
const deleteProduct = async (req, res) => { try { const item = await Product.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true }); if (!item) return errorResponse(res, "Product not found", 404); return successResponse(res, item, "Product deleted successfully"); } catch (error) { return errorResponse(res, error.message); } };
module.exports = { createProduct, getProducts, getCatalogOptions, getProductOptions, getProductById, getProductImage, updateProduct, deleteProduct };
