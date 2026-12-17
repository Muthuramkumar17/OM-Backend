const mongoose = require("mongoose");

const counterSchema = new mongoose.Schema(
  {
    module: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },

    sequenceValue: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

module.exports = mongoose.model("Counter", counterSchema);