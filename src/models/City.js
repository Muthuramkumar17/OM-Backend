const mongoose = require("mongoose");

const citySchema = new mongoose.Schema(
  {
    cityName: {
      type: String,
      required: true,
      trim: true,
      match: [
        /^[\p{L}][\p{L}\s.'-]*$/u,
        "City name may contain letters and spaces only",
      ],
    },
    pincode: {
      type: String,
      trim: true,
      default: "",
      match: [/^$|^\d{6}$/, "Pincode must contain exactly 6 digits"],
    },
    districtId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "District",
      default: null,
    },
    stateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "State",
      required: true,
    },
    legacySourceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: undefined,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

citySchema.index(
  { districtId: 1, cityName: 1 },
  {
    unique: true,
    partialFilterExpression: { districtId: { $type: "objectId" } },
  },
);
citySchema.index({ stateId: 1, districtId: 1, cityName: 1 });
citySchema.index({ stateId: 1, isActive: 1, cityName: 1 });
citySchema.index(
  { legacySourceId: 1 },
  {
    unique: true,
    partialFilterExpression: { legacySourceId: { $type: "objectId" } },
  },
);

module.exports = mongoose.model("City", citySchema, "location_cities");
