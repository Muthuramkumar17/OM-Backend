const AuditLog = require("../models/AuditLog.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createAuditLog = async (req, res) => {
  try {
    const item = await AuditLog.create({
      ...req.body,
      performedBy: req.user?.userId || req.body.performedBy || null,
    });
    return successResponse(res, item, "AuditLog created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

 
const getAuditLogs = async (req, res) => {
  try {
    const filter = { isActive: { $ne: false } };
    if (req.query.entity) filter.entity = { $regex: String(req.query.entity).trim(), $options: "i" };
    if (req.query.entityId) filter.entityId = req.query.entityId;
    if (req.query.action) filter.action = String(req.query.action).trim().toUpperCase();
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(`${req.query.from}T00:00:00.000Z`);
      if (req.query.to) filter.createdAt.$lt = new Date(`${req.query.to}T00:00:00.000Z`);
      if (req.query.to) filter.createdAt.$lt.setUTCDate(filter.createdAt.$lt.getUTCDate() + 1);
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    let query = AuditLog.find(filter);
    if (req.query.performedBy) {
      const userPattern = String(req.query.performedBy).trim();
      const users = await require("../models/User.js").find({
        $or: [
          { name: { $regex: userPattern, $options: "i" } },
          { email: { $regex: userPattern, $options: "i" } },
        ],
      }).select("_id").lean();
      filter.performedBy = { $in: users.map((user) => user._id) };
      query = AuditLog.find(filter);
    }
    const [items, total] = await Promise.all([
      query
      .populate("performedBy", "name email")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
      AuditLog.countDocuments(filter),
    ]);
    return successResponse(res, items, "AuditLogs fetched successfully", 200, {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getAuditLogById = async (req, res) => {
  try {
    const item = await AuditLog.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "AuditLog not found", 404);
    return successResponse(res, item, "AuditLog fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateAuditLog = async (req, res) => {
  try {
    const item = await AuditLog.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedBy: req.user?.userId || null },
      { new: true, runValidators: true },
    );
    if (!item) return errorResponse(res, "AuditLog not found", 404);
    return successResponse(res, item, "AuditLog updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteAuditLog = async (req, res) => {
  try {
    const item = await AuditLog.findByIdAndUpdate(
      req.params.id,
      { isActive: false, updatedBy: req.user?.userId || null },
      { new: true },
    );
    if (!item) return errorResponse(res, "AuditLog not found", 404);
    return successResponse(res, item, "AuditLog deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = {
  createAuditLog,
  getAuditLogs,
  getAuditLogById,
  updateAuditLog,
  deleteAuditLog,
};
