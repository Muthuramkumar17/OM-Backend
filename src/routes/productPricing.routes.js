const express = require("express");
const auth = require("../middleware/auth.js");
const { createProductPricing, getProductPricings, getProductPricingById, updateProductPricing, deleteProductPricing } = require("../controllers/productPricing.controller.js");

const router = express.Router();
router.post("/", auth, createProductPricing);
router.get("/", auth, getProductPricings);
router.get("/:id", auth, getProductPricingById);
router.put("/:id", auth, updateProductPricing);
router.delete("/:id", auth, deleteProductPricing);
module.exports = router;

