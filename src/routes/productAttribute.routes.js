const express = require("express");
const auth = require("../middleware/auth.js");
const { createProductAttribute, getProductAttributes, getProductAttributeById, updateProductAttribute, deleteProductAttribute } = require("../controllers/productAttribute.controller.js");
const router = express.Router();
router.post("/", auth, createProductAttribute); router.get("/", auth, getProductAttributes); router.get("/:id", auth, getProductAttributeById); router.put("/:id", auth, updateProductAttribute); router.delete("/:id", auth, deleteProductAttribute);
module.exports = router;
