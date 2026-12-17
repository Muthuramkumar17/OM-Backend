const mongoose = require("mongoose");

const modulePermissionSchema = new mongoose.Schema(
  {
    canView: { type: Boolean, default: false },
    canCreate: { type: Boolean, default: false },
    canUpdate: { type: Boolean, default: false },
    canDelete: { type: Boolean, default: false },
  },
  { _id: false }
);

const roleSchema = new mongoose.Schema(
  {
    roleName: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },

    description: {
      type: String,
      trim: true,
      default: null
    },

    canView: {
      type: Boolean,
      default: false
    },

    canCreate: {
      type: Boolean,
      default: false
    },

    canUpdate: {
      type: Boolean,
      default: false
    },

    canDelete: {
      type: Boolean,
      default: false
    },

    permissions: {
      type: Map,
      of: modulePermissionSchema,
      default: () => new Map(),
    },

    isActive: {
      type: Boolean,
      default: true
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

module.exports = mongoose.model("Role", roleSchema);