const TechnicianAllocation = require("../models/TechnicianAllocation.js");
const Technician = require("../models/Technician.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createTechnicianAllocation = async (req, res) => {
  try {
    const { technicianId } = req.body;
    if (!technicianId) return errorResponse(res, "Technician is required", 400);
    const technician = await Technician.findById(technicianId).lean();
    if (!technician || technician.isActive === false) {
      return errorResponse(res, "Technician was not found or is inactive", 400);
    }
    if (technician.isAvailable === false) {
      return errorResponse(res, `${technician.name} is currently unavailable and cannot be assigned`, 400);
    }
    const item = await TechnicianAllocation.create({
      ...req.body,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "TechnicianAllocation created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getTechnicianAllocations = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await TechnicianAllocation.find().sort({ createdAt: -1 }).limit(limit).lean();
    return successResponse(res, items, "TechnicianAllocations fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getTechnicianAllocationById = async (req, res) => {
  try {
    const item = await TechnicianAllocation.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "TechnicianAllocation not found", 404);
    return successResponse(res, item, "TechnicianAllocation fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateTechnicianAllocation = async (req, res) => {
  try {
    const item = await TechnicianAllocation.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "TechnicianAllocation not found", 404);
    return successResponse(res, item, "TechnicianAllocation updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteTechnicianAllocation = async (req, res) => {
  try {
    const item = await TechnicianAllocation.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "TechnicianAllocation not found", 404);
    return successResponse(res, item, "TechnicianAllocation deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createTechnicianAllocation, getTechnicianAllocations, getTechnicianAllocationById, updateTechnicianAllocation, deleteTechnicianAllocation };

