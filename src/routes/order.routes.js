const express = require("express");
const auth = require("../middleware/auth.js");
const {
  createOrder,
  createOrderCheckout,
  createOrderDraftPayment,
  getOrders,
  getOrderById,
  updateOrder,
  updateSiteVisitQuote,
  assignTechnician,
  updateFulfillmentGroup,
  deleteOrder,
  getOrderSummary,
} = require("../controllers/order.controller.js");
const { getOrderWorkflow } = require("../controllers/orderWorkflow.controller.js");

const router = express.Router();
router.post("/checkout", auth, (req, res) => createOrderCheckout(req, res, Boolean(req.body?.draftPaymentOnly)));
router.post("/draft-checkout", auth, createOrderDraftPayment);
router.post("/", auth, createOrder);
router.get("/", auth, getOrders);
router.get("/summary", auth, getOrderSummary);
router.get("/:id", auth, getOrderById);
router.get("/:id/workflow", auth, getOrderWorkflow);
router.put("/:id/fulfillment-groups/:groupKey", auth, updateFulfillmentGroup);
router.put("/:id/site-visit-quote", auth, updateSiteVisitQuote);
router.put("/:id/assign-technician", auth, assignTechnician);
router.put("/:id", auth, updateOrder);
router.delete("/:id", auth, deleteOrder);
module.exports = router;

