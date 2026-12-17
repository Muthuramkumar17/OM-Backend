const express = require("express");
const auth = require("../middleware/auth.js");
const { createTechnicianAllocation, getTechnicianAllocations, getTechnicianAllocationById, updateTechnicianAllocation, deleteTechnicianAllocation } = require("../controllers/technicianAllocation.controller.js");

const router = express.Router();
router.post("/", auth, createTechnicianAllocation);
router.get("/", auth, getTechnicianAllocations);
router.get("/:id", auth, getTechnicianAllocationById);
router.put("/:id", auth, updateTechnicianAllocation);
router.delete("/:id", auth, deleteTechnicianAllocation);
module.exports = router;

