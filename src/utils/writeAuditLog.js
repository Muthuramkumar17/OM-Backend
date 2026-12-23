const AuditLog = require("../models/AuditLog.js");

const writeAuditLog = async ({ req, entity, entityId, action, before = null, after = null }) => {
  if (!entityId) return;
  try {
    await AuditLog.create({
      entity,
      entityId,
      action,
      before,
      after,
      performedBy: req?.user?.userId || null,
      ip: req?.ip || null,
      userAgent: req?.get?.("user-agent") || null,
    });
  } catch (error) {
    console.error("Unable to write audit log:", error.message);
  }
};

module.exports = writeAuditLog;
