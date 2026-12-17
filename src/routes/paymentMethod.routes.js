const express = require("express");
const auth = require("../middleware/auth.js");
const { createPaymentMethod, getPaymentMethods, getPaymentMethodById, updatePaymentMethod, deletePaymentMethod } = require("../controllers/paymentMethod.controller.js");

const router = express.Router();
router.post("/", auth, createPaymentMethod);
router.get("/", auth, getPaymentMethods);
router.get("/:id", auth, getPaymentMethodById);
router.put("/:id", auth, updatePaymentMethod);
router.delete("/:id", auth, deletePaymentMethod);
module.exports = router;

