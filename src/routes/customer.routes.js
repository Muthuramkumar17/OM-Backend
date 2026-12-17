const express = require("express");

const auth = require("../middleware/auth.js");

const {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
} = require("../controllers/customer.controller.js");

const router = express.Router();

router.post(
  "/",
  auth,
  createCustomer
);

router.get(
  "/",
  auth,
  getCustomers
);

router.get(
  "/:id",
  auth,
  getCustomerById
);

router.put(
  "/:id",
  auth,
  updateCustomer
);

router.delete(
  "/:id",
  auth,
  deleteCustomer
);

module.exports = router;