const jwt = require("jsonwebtoken");
const User = require("../models/User.js");
const Technician = require("../models/Technician.js");
const { authorizeRequest, hasPermission } = require("./checkRole.js");
const { getCachedAuth, setCachedAuth } = require("../services/authCache.js");

const {
  errorResponse,
} = require("../utils/response.js");

const auth = async (req, res, next) => {
  try {
    const authHeader =
      req.headers.authorization;

    if (!authHeader) {
      return errorResponse(
        res,
        "Access denied. Token missing.",
        401
      );
    }

    const token = authHeader.startsWith(
      "Bearer "
    )
      ? authHeader.split(" ")[1]
      : authHeader;

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    let authState = getCachedAuth(decoded.userId);
    if (!authState) {
      const [user, technician] = await Promise.all([
        User.findById(decoded.userId)
          .select("isActive roleId")
          .populate("roleId")
          .lean(),
        Technician.findOne({
          userId: decoded.userId,
          isActive: { $ne: false },
        })
          .select("_id")
          .lean(),
      ]);
      authState = setCachedAuth(decoded.userId, { user, technician });
    }

    const { user, technician } = authState;

    if (
      !user ||
      user.isActive === false ||
      !user.roleId ||
      user.roleId.isActive === false
    ) {
      return errorResponse(res, "Account is inactive or unavailable.", 401);
    }

    req.user = {
      userId: user._id,
      roleId: user.roleId._id,
      technicianId: technician?._id || null,
    };
    req.role = user.roleId;
    req.technicianId = technician?._id || null;
    req.isTechnician = Boolean(
      (technician &&
        !hasPermission(user.roleId, "TECHNICIAN_ALLOCATION", "canView")) ||
        (hasPermission(user.roleId, "VISITS", "canView") &&
          !hasPermission(user.roleId, "CUSTOMERS", "canView") &&
          !hasPermission(user.roleId, "TECHNICIANS", "canView")),
    );

    if (!authorizeRequest(req, user.roleId)) {
      return errorResponse(res, "You do not have permission to perform this action.", 403);
    }

    next();
  } catch (error) {
    return errorResponse(
      res,
      "Invalid or expired token",
      401
    );
  }
};

module.exports = auth;
