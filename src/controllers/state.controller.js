const mongoose = require("mongoose");
const State = require("../models/State.js");
const District = require("../models/District.js");
const City = require("../models/City.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const cleanText = (value) => String(value || "").trim();

const resolveState = async ({ stateId, stateName, actorId }) => {
  const name = cleanText(stateName);
  if (name) {
    return State.findOneAndUpdate(
      { stateName: name },
      {
        $setOnInsert: {
          stateName: name,
          createdBy: actorId || null,
        },
        $set: { isActive: true, updatedBy: actorId || null },
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
      },
    );
  }

  if (stateId) {
    const state = await State.findById(stateId);
    if (!state || state.isActive === false) throw new Error("State not found.");
    return state;
  }
  throw new Error("State is required.");
};

const resolveDistrict = async ({ districtId, districtName, stateId, actorId }) => {
  const name = cleanText(districtName);
  if (name) {
    return District.findOneAndUpdate(
      { stateId, districtName: name },
      {
        $setOnInsert: {
          stateId,
          districtName: name,
          createdBy: actorId || null,
        },
        $set: { isActive: true, updatedBy: actorId || null },
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
      },
    );
  }

  if (districtId) {
    const district = await District.findById(districtId);
    if (!district || district.isActive === false)
      throw new Error("District not found.");
    if (String(district.stateId) !== String(stateId))
      throw new Error("District does not belong to the selected state.");
    return district;
  }
  throw new Error("District is required.");
};

const serializeCity = (city) => ({
  ...city,
  districtName: city.districtId?.districtName || "",
  districtId: city.districtId?._id || city.districtId || null,
  stateName: city.stateId?.stateName || "",
  stateId: city.stateId?._id || city.stateId || null,
});

const populateCity = (query) =>
  query
    .populate("districtId", "districtName stateId isActive")
    .populate("stateId", "stateName isActive");

const createState = async (req, res) => {
  try {
    const cityName = cleanText(req.body.cityName);
    if (!cityName) throw new Error("City is required.");
    const pincode = cleanText(req.body.pincode);
    if (pincode && !/^\d{6}$/.test(pincode))
      throw new Error("Pincode must contain exactly 6 digits.");

    const state = await resolveState({
      stateId: req.body.stateId,
      stateName: req.body.stateName,
      actorId: req.user?.userId,
    });
    const district = await resolveDistrict({
      districtId: req.body.districtId,
      districtName: req.body.districtName,
      stateId: state._id,
      actorId: req.user?.userId,
    });
    const city = await City.create({
      cityName,
      districtId: district._id,
      stateId: state._id,
      pincode,
      createdBy: req.user?.userId || null,
    });
    const populated = await populateCity(City.findById(city._id)).lean();
    return successResponse(
      res,
      serializeCity(populated),
      "City created successfully",
      201,
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getStates = async (req, res) => {
  try {
    const limit = Math.min(
      1000,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 200),
    );

    if (req.query.scope === "options") {
      const [states, districts, cities] = await Promise.all([
        State.find({ isActive: { $ne: false } })
          .sort({ stateName: 1 })
          .limit(limit)
          .lean(),
        District.find({ isActive: { $ne: false } })
          .sort({ districtName: 1 })
          .limit(limit)
          .lean(),
        populateCity(
          City.find({ isActive: { $ne: false } })
            .sort({ cityName: 1 })
            .limit(limit),
        ).lean(),
      ]);
      const stateById = new Map(
        states.map((state) => [String(state._id), state]),
      );
      return successResponse(
        res,
        {
          states,
          districts: districts.map((district) => ({
            ...district,
            stateName:
              stateById.get(String(district.stateId))?.stateName || "",
          })),
          cities: cities.map(serializeCity),
        },
        "Location options fetched successfully",
      );
    }

    const cities = await populateCity(
      City.find()
        .sort({ stateId: 1, districtId: 1, cityName: 1 })
        .limit(limit),
    ).lean();
    return successResponse(
      res,
      cities.map(serializeCity),
      "Cities fetched successfully",
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getStateById = async (req, res) => {
  try {
    const city = await populateCity(City.findById(req.params.id)).lean();
    if (!city) return errorResponse(res, "City not found", 404);
    return successResponse(
      res,
      serializeCity(city),
      "City fetched successfully",
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateState = async (req, res) => {
  try {
    const city = await City.findById(req.params.id);
    if (!city) return errorResponse(res, "City not found", 404);

    const state = await resolveState({
      stateId: req.body.stateId || city.stateId,
      stateName: req.body.stateName,
      actorId: req.user?.userId,
    });
    const district = await resolveDistrict({
      districtId: req.body.districtId,
      districtName: req.body.districtName,
      stateId: state._id,
      actorId: req.user?.userId,
    });

    city.cityName = cleanText(req.body.cityName) || city.cityName;
    const pincode = cleanText(req.body.pincode);
    if (pincode && !/^\d{6}$/.test(pincode))
      throw new Error("Pincode must contain exactly 6 digits.");
    city.pincode = pincode;
    city.stateId = state._id;
    city.districtId = district._id;
    city.updatedBy = req.user?.userId || null;
    await city.save();

    const populated = await populateCity(City.findById(city._id)).lean();
    return successResponse(
      res,
      serializeCity(populated),
      "City updated successfully",
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteState = async (req, res) => {
  try {
    const city = await City.findByIdAndUpdate(
      req.params.id,
      { isActive: false, updatedBy: req.user?.userId || null },
      { new: true },
    );
    if (!city) return errorResponse(res, "City not found", 404);
    return successResponse(res, city, "City deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const migrateLegacyLocationCatalog = async () => {
  const cityIndexes = await City.collection.indexes();
  const legacyIndex = cityIndexes.find(
    (index) => index.name === "legacySourceId_1",
  );
  if (legacyIndex && !legacyIndex.partialFilterExpression) {
    await City.collection.dropIndex("legacySourceId_1");
  }
  await City.createIndexes();

  const legacyRows = await mongoose.connection.db
    .collection("states")
    .find({ cityName: { $exists: true }, stateName: { $exists: true } })
    .toArray();

  for (const row of legacyRows) {
    const cityName = cleanText(row.cityName);
    const stateName = cleanText(row.stateName);
    if (!cityName || !stateName) continue;

    const state = await State.findOneAndUpdate(
      { stateName },
      {
        $setOnInsert: {
          stateName,
          createdBy: row.createdBy || null,
        },
        $set: {
          isActive: row.isActive !== false,
          updatedBy: row.updatedBy || null,
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
      },
    );

    let city = await City.findOne({ legacySourceId: row._id });
    if (!city) {
      city = await City.findOne({
        stateId: state._id,
        districtId: null,
        cityName,
      });
    }
    if (city) {
      city.legacySourceId = row._id;
      city.isActive = row.isActive !== false;
      city.updatedBy = row.updatedBy || null;
      await city.save();
    } else {
      await City.create({
        cityName,
        districtId: null,
        stateId: state._id,
        legacySourceId: row._id,
        isActive: row.isActive !== false,
        createdBy: row.createdBy || null,
      });
    }
  }
};

module.exports = {
  createState,
  getStates,
  getStateById,
  updateState,
  deleteState,
  migrateLegacyLocationCatalog,
};
