const express = require("express");
const auth = require("../middleware/auth.js");
const { getOrderStatuses, createOrderStatus, updateOrderStatus } = require("../controllers/orderStatus.controller.js");

const router = express.Router();
router.get("/", auth, getOrderStatuses);
router.post("/", auth, createOrderStatus);
router.put("/:id", auth, updateOrderStatus);
module.exports = router;
