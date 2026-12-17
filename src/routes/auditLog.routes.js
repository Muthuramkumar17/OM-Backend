const express = require("express");
const auth = require("../middleware/auth.js");
const { createAuditLog, getAuditLogs, getAuditLogById, updateAuditLog, deleteAuditLog } = require("../controllers/auditLog.controller.js");

const router = express.Router();
router.post("/", auth, createAuditLog);
router.get("/", auth, getAuditLogs);
router.get("/:id", auth, getAuditLogById);
router.put("/:id", auth, updateAuditLog);
router.delete("/:id", auth, deleteAuditLog);
module.exports = router;

