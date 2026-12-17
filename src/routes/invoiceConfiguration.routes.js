const express = require("express");
const auth = require("../middleware/auth.js");
const {
  getInvoiceConfiguration,
  upsertInvoiceConfiguration,
} = require("../controllers/invoiceConfiguration.controller.js");

const router = express.Router();
router.get("/", auth, getInvoiceConfiguration);
router.put("/", auth, upsertInvoiceConfiguration);

module.exports = router;
