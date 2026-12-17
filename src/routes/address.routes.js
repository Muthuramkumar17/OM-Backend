const express = require("express");

const auth = require("../middleware/auth.js");

const {
  createAddress,
  getAddresses,
  getAddressById,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
} = require("../controllers/address.controller.js");

const router = express.Router();

router.post(
  "/",
  auth,
  createAddress
);

router.get(
  "/",
  auth,
  getAddresses
);

router.get(
  "/:id",
  auth,
  getAddressById
);

router.put(
  "/:id/default",
  auth,
  setDefaultAddress
);

router.put(
  "/:id",
  auth,
  updateAddress
);

router.delete(
  "/:id",
  auth,
  deleteAddress
);

module.exports = router;