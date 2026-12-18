const Role = require("../models/Role.js");
const { invalidateAuthCache } = require("../services/authCache.js");

const { successResponse, errorResponse } = require("../utils/response.js");

// Create Role
const createRole = async (req, res) => {
  try {
    const { roleName, description, permissions } = req.body;

    const existingRole = await Role.findOne({
      roleName,
    });

    if (existingRole) {
      return errorResponse(res, "Role already exists", 400);
    }

    const role = await Role.create({
      roleName,
      description,
      permissions,
    });

    return successResponse(res, role, "Role created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Get All Roles
const getRoles = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const roles = await Role.find().sort({ createdAt: -1 }).limit(limit).lean();

    return successResponse(res, roles, "Roles fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Get Role By Id
const getRoleById = async (req, res) => {
  try {
    const role = await Role.findById(req.params.id).lean();

    if (!role) {
      return errorResponse(res, "Role not found", 404);
    }

    return successResponse(res, role, "Role fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Update Role
const updateRole = async (req, res) => {
  try {
    const allowedFields = ["roleName", "description", "permissions"];
    const updates = Object.fromEntries(
      Object.entries(req.body || {}).filter(([key]) =>
        allowedFields.includes(key),
      ),
    );
    const role = await Role.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: "after",
      runValidators: true,
    });

    if (!role) {
      return errorResponse(res, "Role not found", 404);
    }

    invalidateAuthCache();

    return successResponse(res, role, "Role updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Delete Role
const deleteRole = async (req, res) => {
  try {
    const role = await Role.findByIdAndDelete(req.params.id);

    if (!role) {
      return errorResponse(res, "Role not found", 404);
    }

    invalidateAuthCache();

    return successResponse(res, role, "Role deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = {
  createRole,
  getRoles,
  getRoleById,
  updateRole,
  deleteRole,
};
