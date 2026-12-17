const express = require("express");
const auth = require("../middleware/auth.js");
const { createPayment, updateOrderAdjustments, getPayments, getPaymentById, updatePayment, deletePayment } = require("../controllers/payment.controller.js");

const router = express.Router();
router.post("/", auth, createPayment);
router.put("/order/:orderId/adjustments", auth, updateOrderAdjustments);
router.get("/", auth, getPayments);
router.get("/:id", auth, getPaymentById);
router.put("/:id", auth, updatePayment);
router.delete("/:id", auth, deletePayment);
module.exports = router;

