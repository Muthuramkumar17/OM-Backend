const express = require("express");
const auth = require("../middleware/auth.js");

const {
  createRole,
  getRoles,
  getRoleById,
  updateRole,
  deleteRole
} = require("../controllers/role.controller.js");

const router = express.Router();

router.post("/", auth, createRole);

router.get("/", auth, getRoles);

router.get("/:id", auth, getRoleById);

router.put("/:id", auth, updateRole);

router.delete("/:id", auth, deleteRole);

module.exports = router;