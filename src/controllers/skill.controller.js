const Skill = require("../models/Skill.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const createSkill = async (req, res) => {
  try {
    const displayOrder =
      req.body.displayOrder === undefined ||
      req.body.displayOrder === null ||
      req.body.displayOrder === ""
        ? await Skill.findOne({})
            .sort({ displayOrder: -1 })
            .select("displayOrder")
            .lean()
            .then((row) => Number(row?.displayOrder || 0) + 1)
        : Number(req.body.displayOrder);
    const item = await Skill.create({
      ...req.body,
      displayOrder,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "Skill created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getSkills = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = await Skill.find().sort({ createdAt: -1 }).limit(limit).lean();
    return successResponse(res, items, "Skills fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getSkillById = async (req, res) => {
  try {
    const item = await Skill.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "Skill not found", 404);
    return successResponse(res, item, "Skill fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateSkill = async (req, res) => {
  try {
    const item = await Skill.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "Skill not found", 404);
    return successResponse(res, item, "Skill updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteSkill = async (req, res) => {
  try {
    const item = await Skill.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "Skill not found", 404);
    return successResponse(res, item, "Skill deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createSkill, getSkills, getSkillById, updateSkill, deleteSkill };

