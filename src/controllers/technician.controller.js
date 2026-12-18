const crypto = require("crypto");
const Technician = require("../models/Technician.js");
const User = require("../models/User.js");
const Role = require("../models/Role.js");
const { invalidateAuthCache } = require("../services/authCache.js");
const generateCounter = require("../utils/generateCounter.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createTemporaryPassword = () => `Tech@${crypto.randomBytes(5).toString("base64url")}`;

const resolveTechnicianUser = async ({ email, name, currentUserId, actorId, requestedPassword }) => {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail) throw new Error("Email is required to create the technician login.");

  if (currentUserId) {
    const currentUser = await User.findById(currentUserId);
    if (currentUser && currentUser.email === normalizedEmail) {
      if (requestedPassword) {
        currentUser.password = requestedPassword;
        await currentUser.save();
      }
      return { user: currentUser, temporaryPassword: requestedPassword || null };
    }
  }

  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    if (requestedPassword) {
      existingUser.password = requestedPassword;
      await existingUser.save();
    }
    return { user: existingUser, temporaryPassword: requestedPassword || null };
  }

  const technicianRole = await Role.findOne({ roleName: /^Technician$/i });
  if (!technicianRole) throw new Error("Technician role is not configured.");

  const temporaryPassword = requestedPassword || createTemporaryPassword();
  const user = await User.create({
    name: String(name || "").trim(),
    email: normalizedEmail,
    password: temporaryPassword,
    roleId: technicianRole._id,
    createdBy: actorId || null,
  });
  return { user, temporaryPassword };
};

const createTechnician = async (req, res) => {
  try {
    if (!Array.isArray(req.body.skillIds) || req.body.skillIds.length === 0) {
      return errorResponse(res, "Assign at least one skill to the technician.", 400);
    }
    const { temporaryPassword, user } = await resolveTechnicianUser({
      email: req.body.email,
      name: req.body.name,
      requestedPassword: req.body.temporaryPassword,
      actorId: req.user?.userId,
    });
    const { temporaryPassword: _ignoredPassword, ...technicianBody } = req.body;
    const generatedCode = await generateCounter("technician", "TECH");
    const item = await Technician.create({
      ...technicianBody,
      userId: user._id,
      technicianCode: generatedCode,
      createdBy: req.user?.userId || null,
    });
    invalidateAuthCache(user._id);
    return successResponse(res, { technician: item, temporaryPassword }, "Technician created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getTechnicians = async (req, res) => {
  try {
    const status = String(req.query.status || "all").toLowerCase();
    const statusFilter = status === "active" ? { isActive: { $ne: false } } : status === "inactive" ? { isActive: false } : {};
    const filter = req.isTechnician
      ? { userId: req.user?.userId, isActive: { $ne: false }, ...statusFilter }
      : statusFilter;
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await Technician.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    return successResponse(res, items, "Technicians fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getTechnicianById = async (req, res) => {
  try {
    const item = await Technician.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "Technician not found", 404);
    if (
      req.isTechnician &&
      String(item.userId || "") !== String(req.user?.userId || "")
    ) {
      return errorResponse(res, "Technician not found", 404);
    }
    return successResponse(res, item, "Technician fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateTechnician = async (req, res) => {
  try {
    if (req.body.skillIds !== undefined && (!Array.isArray(req.body.skillIds) || req.body.skillIds.length === 0)) {
      return errorResponse(res, "Assign at least one skill to the technician.", 400);
    }
    const existing = await Technician.findById(req.params.id);
    if (!existing) return errorResponse(res, "Technician not found", 404);
    const { temporaryPassword, user } = await resolveTechnicianUser({
      email: req.body.email || existing.email,
      name: req.body.name || existing.name,
      currentUserId: existing.userId,
      requestedPassword: req.body.temporaryPassword,
      actorId: req.user?.userId,
    });
    const { temporaryPassword: _ignoredPassword, ...technicianBody } = req.body;
    const item = await Technician.findByIdAndUpdate(req.params.id, { ...technicianBody, userId: user._id, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    invalidateAuthCache(existing.userId);
    invalidateAuthCache(user._id);
    return successResponse(res, { technician: item, temporaryPassword }, "Technician updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteTechnician = async (req, res) => {
  try {
    const item = await Technician.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "Technician not found", 404);
    invalidateAuthCache(item.userId);
    return successResponse(res, item, "Technician deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createTechnician, getTechnicians, getTechnicianById, updateTechnician, deleteTechnician };

