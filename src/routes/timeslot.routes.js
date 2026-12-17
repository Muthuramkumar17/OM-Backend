const express = require("express");
const auth = require("../middleware/auth.js");
const { createTimeSlot, getTimeSlots, getAvailableTimeSlots, getTimeSlotById, updateTimeSlot, deleteTimeSlot } = require("../controllers/timeslot.controller.js");



const router = express.Router();
router.post("/", auth, createTimeSlot);
router.get("/available", auth, getAvailableTimeSlots);
router.get("/", auth, getTimeSlots);
router.get("/:id", auth, getTimeSlotById);
router.put("/:id", auth, updateTimeSlot);
router.delete("/:id", auth, deleteTimeSlot);
module.exports = router;

