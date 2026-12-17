const express = require("express");
const auth = require("../middleware/auth.js");
const { createInvoice, getInvoices, getInvoiceById, updateInvoice, deleteInvoice } = require("../controllers/invoice.controller.js");

const router = express.Router();
router.post("/", auth, createInvoice);
router.get("/", auth, getInvoices);
router.get("/:id", auth, getInvoiceById);
router.put("/:id", auth, updateInvoice);
router.delete("/:id", auth, deleteInvoice);
module.exports = router;

