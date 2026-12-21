const mongoose = require("mongoose");

const districtSchema = new mongoose.Schema(
  {
    districtName: {
      type: String,
      required: true,
      trim: true,
      match: [
        /^[\p{L}][\p{L}\s.'-]*$/u,
        "District name may contain letters and spaces only",
      ],
    },
    stateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "State",
      required: true,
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

districtSchema.index({ stateId: 1, districtName: 1 }, { unique: true });
districtSchema.index({ stateId: 1, isActive: 1, districtName: 1 });

module.exports = mongoose.model("District", districtSchema, "location_districts");
