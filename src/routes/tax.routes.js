const express = require("express");
const auth = require("../middleware/auth.js");
const { createTax, getTaxs, getTaxById, updateTax, deleteTax } = require("../controllers/tax.controller.js");

const router = express.Router();
router.post("/", auth, createTax);
router.get("/", auth, getTaxs);
router.get("/:id", auth, getTaxById);
router.put("/:id", auth, updateTax);
router.delete("/:id", auth, deleteTax);
module.exports = router;

