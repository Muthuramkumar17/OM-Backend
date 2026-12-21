const express = require("express");
const auth = require("../middleware/auth.js");
const {
  createState,
  getStates,
  getStateById,
  updateState,
  deleteState,
} = require("../controllers/state.controller.js");

const router = express.Router();

router.post("/", auth, createState);
router.get("/", auth, getStates);
router.get("/:id", auth, getStateById);
router.put("/:id", auth, updateState);
router.delete("/:id", auth, deleteState);

module.exports = router;
