const express = require("express");
const auth = require("../middleware/auth.js");
const { createProductAttributeValue, getProductAttributeValues, getProductAttributeValueById, updateProductAttributeValue, deleteProductAttributeValue } = require("../controllers/productAttributeValue.controller.js");

const router = express.Router();
router.post("/", auth, createProductAttributeValue);
router.get("/", auth, getProductAttributeValues);
router.get("/:id", auth, getProductAttributeValueById);
router.put("/:id", auth, updateProductAttributeValue);
router.delete("/:id", auth, deleteProductAttributeValue);
module.exports = router;

