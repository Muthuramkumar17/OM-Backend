const User = require("../models/User.js");
const { invalidateAuthCache } = require("../services/authCache.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const ALLOWED_USER_FIELDS = ["name", "email", "roleId", "isActive"];

const pickUserFields = (body) => {
  const data = {};
  for (const field of ALLOWED_USER_FIELDS) {
    if (body[field] !== undefined) {
      data[field] = body[field];
    }
  }
  return data;
};

const createUser = async (req, res) => {
  try {
    const payload = pickUserFields(req.body);
    if (req.body.password !== undefined) {
      payload.password = req.body.password;
    }
    payload.createdBy = req.user?.userId || null;
    const created = await User.create(payload);
    const userData = created.toObject({ flattenMaps: true });
    delete userData.password;
    return successResponse(res, userData, "User created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};
const getUsers = async (req, res) => { try {
  const status = String(req.query.status || "all").toLowerCase();
  const search = String(req.query.search || "").trim();
  const filter = status === "active" ? { isActive: { $ne: false } } : status === "inactive" ? { isActive: false } : {};
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: escapedSearch, $options: "i" } },
      { email: { $regex: escapedSearch, $options: "i" } },
    ];
  }
  const hasPagination = req.query.page !== undefined || req.query.limit !== undefined || req.query.search !== undefined;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const userQuery = User.find(filter).select("-password").populate("roleId", "roleName").sort({ createdAt: -1 });
  if (hasPagination) userQuery.skip((page - 1) * limit).limit(limit);
  const [items, total] = await Promise.all([
    userQuery.lean(),
    hasPagination ? User.countDocuments(filter) : Promise.resolve(0),
  ]);
  if (!hasPagination) return successResponse(res, items, "Users fetched successfully");
  return res.status(200).json({ success: true, message: "Users fetched successfully", data: items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
} catch (error) { return errorResponse(res, error.message); } };
const getUserById = async (req, res) => { try { const item = await User.findById(req.params.id).select("-password"); if (!item) return errorResponse(res, "User not found", 404); return successResponse(res, item, "User fetched successfully"); } catch (error) { return errorResponse(res, error.message); } };
const updateUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return errorResponse(res, "User not found", 404);

    const updates = pickUserFields(req.body);
    Object.assign(user, updates);
    if (typeof req.body.password === "string" && req.body.password.length > 0) {
      user.password = req.body.password;
    }
    user.updatedBy = req.user?.userId || null;

    await user.save();
    invalidateAuthCache(user._id);
    const userData = user.toObject({ flattenMaps: true });
    delete userData.password;
    return successResponse(res, userData, "User updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};
const deleteUser = async (req, res) => { try { const item = await User.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true }).select("-password"); if (!item) return errorResponse(res, "User not found", 404); invalidateAuthCache(item._id); return successResponse(res, item, "User deleted successfully"); } catch (error) { return errorResponse(res, error.message); } };
module.exports = { createUser, getUsers, getUserById, updateUser, deleteUser };
