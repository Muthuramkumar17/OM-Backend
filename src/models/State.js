const mongoose = require("mongoose");

const stateSchema = new mongoose.Schema(
  {
    stateName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: [
        /^[\p{L}][\p{L}\s.'-]*$/u,
        "State name may contain letters and spaces only",
      ],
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

stateSchema.index({ isActive: 1, stateName: 1 });

module.exports = mongoose.model("State", stateSchema, "location_states");
