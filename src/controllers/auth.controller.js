const jwt = require("jsonwebtoken");

const User = require("../models/User.js");
const Technician = require("../models/Technician.js");

const {
  successResponse,
  errorResponse,
} = require("../utils/response.js");

const register = async (req, res) => {
  try {
    const {
      email,
      password,
      roleId,
    } = req.body;

    const existingUser = await User.findOne({
      email,
    });

    if (existingUser) {
      return errorResponse(
        res,
        "User already exists",
        400
      );
    }

    const user = await User.create({
      email,
      password,
      roleId,
    });

    const userData = user.toObject({ flattenMaps: true });
    delete userData.password;

    return successResponse(
      res,
      userData,
      "User registered successfully",
      201
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

const login = async (req, res) => {
  try {
    const {
      email,
      password,
    } = req.body;

    const user = await User.findOne({
      email,
    })
      .select("+password")
      .populate("roleId");

    if (!user) {
      return errorResponse(
        res,
        "Invalid credentials",
        401
      );
    }

    const isMatch =
      await user.comparePassword(
        password
      );

    if (!isMatch) {
      return errorResponse(
        res,
        "Invalid credentials",
        401
      );
    }
    if (
      user.isActive === false ||
      !user.roleId ||
      user.roleId.isActive === false
    ) {
      return errorResponse(res, "Account is inactive or unavailable.", 401);
    }

    const now = new Date();
    const [, technician] = await Promise.all([
      User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } }),
      Technician.findOne({
        userId: user._id,
        isActive: { $ne: false },
      })
        .select("_id")
        .lean(),
    ]);
    user.lastLoginAt = now;

    const token = jwt.sign(
      {
        userId: user._id,
        roleId: user.roleId?._id,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );
    const userData = user.toObject({ flattenMaps: true });
    if (user.roleId?.toObject) {
      userData.roleId = user.roleId.toObject({ flattenMaps: true });
    }
    delete userData.password;

    return successResponse(
      res,
      {
        token,
        user: {
          ...userData,
          technicianId: technician?._id || null,
        },
      },
      "Login successful"
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

const getProfile = async (
  req,
  res
) => {
  try {
    const user = await User.findById(req.user.userId)
      .select("-password")
      .lean();

    if (!user) {
      return errorResponse(res, "User not found", 404);
    }

    return successResponse(
      res,
      {
        ...user,
        roleId: req.role || user.roleId,
        technicianId: req.technicianId ?? req.user?.technicianId ?? null,
      },
      "Profile fetched successfully"
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

module.exports = {
  register,
  login,
  getProfile,
};