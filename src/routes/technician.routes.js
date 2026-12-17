const express = require("express");
const auth = require("../middleware/auth.js");
const { createTechnician, getTechnicians, getTechnicianById, updateTechnician, deleteTechnician } = require("../controllers/technician.controller.js");

const router = express.Router();
router.post("/", auth, createTechnician);
router.get("/", auth, getTechnicians);
router.get("/:id", auth, getTechnicianById);
router.put("/:id", auth, updateTechnician);
router.delete("/:id", auth, deleteTechnician);
module.exports = router;

