const User = require("../models/User.js");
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
  const filter = status === "active" ? { isActive: { $ne: false } } : status === "inactive" ? { isActive: false } : {};
  return successResponse(res, await User.find(filter).select("-password").populate("roleId", "roleName").sort({ createdAt: -1 }), "Users fetched successfully");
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
    const userData = user.toObject({ flattenMaps: true });
    delete userData.password;
    return successResponse(res, userData, "User updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};
const deleteUser = async (req, res) => { try { const item = await User.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true }).select("-password"); if (!item) return errorResponse(res, "User not found", 404); return successResponse(res, item, "User deleted successfully"); } catch (error) { return errorResponse(res, error.message); } };
module.exports = { createUser, getUsers, getUserById, updateUser, deleteUser };
