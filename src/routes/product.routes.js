const express = require("express");
const auth = require("../middleware/auth.js");
const uploadProductImage = require("../middleware/uploadProductImage.js");
const { createProduct, getProducts, getCatalogOptions, getProductOptions, getProductById, getProductImage, updateProduct, deleteProduct } = require("../controllers/product.controller.js");
const router = express.Router();
// Image URLs are consumed by browser <img> tags, which cannot attach the
// Bearer token used by the Axios client. Keep product data and mutations
// protected while allowing the stored product image to render directly.
router.get("/:id/image/:imageId", getProductImage);
router.post("/", auth, uploadProductImage, createProduct);
router.get("/catalog-options", auth, getCatalogOptions);
router.get("/", auth, getProducts);
router.get("/:id/options", auth, getProductOptions);
router.get("/:id", auth, getProductById);
router.put("/:id", auth, uploadProductImage, updateProduct);
router.delete("/:id", auth, deleteProduct);
module.exports = router;
