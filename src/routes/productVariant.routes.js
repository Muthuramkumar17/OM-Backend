const express = require("express");
const auth = require("../middleware/auth.js");
const { createProductVariant, getProductVariants, getProductVariantById, updateProductVariant, deleteProductVariant } = require("../controllers/productVariant.controller.js");
const router = express.Router();
router.post("/", auth, createProductVariant); router.get("/", auth, getProductVariants); router.get("/:id", auth, getProductVariantById); router.put("/:id", auth, updateProductVariant); router.delete("/:id", auth, deleteProductVariant);
module.exports = router;
