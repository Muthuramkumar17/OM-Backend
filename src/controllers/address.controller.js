const Address = require("../models/Address.js");

const { successResponse, errorResponse } = require("../utils/response.js");

const normalizeLocationFields = (fields) => ({
  ...fields,
  district:
    typeof fields.district === "string" && fields.district.trim()
      ? fields.district.trim()
      : null,
});

const makeAddressDefault = async (addressId, updatedBy) => {
  const address = await Address.findById(addressId);
  if (!address) return { error: "Address not found", statusCode: 404 };
  if (address.isActive === false) {
    return {
      error: "An inactive address cannot be set as the default.",
      statusCode: 400,
    };
  }

  await Address.updateMany(
    {
      customer: address.customer,
      _id: { $ne: address._id },
      isActive: { $ne: false },
      isDefault: true,
    },
    { $set: { isDefault: false, updatedBy } },
  );

  try {
    const updatedAddress = await Address.findOneAndUpdate(
      { _id: address._id, isActive: { $ne: false } },
      { $set: { isDefault: true, updatedBy } },
      { new: true, runValidators: true },
    );
    if (!updatedAddress) return { error: "Address not found", statusCode: 404 };
    return { address: updatedAddress };
  } catch (error) {
    if (error.code === 11000) {
      return {
        error:
          "Another default address was selected at the same time. Refresh and try again.",
        statusCode: 409,
      };
    }
    throw error;
  }
};

// Create Address
const createAddress = async (req, res) => {
  try {
    const { isDefault, ...addressFields } = req.body;
    const address = await Address.create({
      ...normalizeLocationFields(addressFields),
      isDefault: false,
      createdBy: req.user?.userId || null,
    });

    if (isDefault === true) {
      const result = await makeAddressDefault(
        address._id,
        req.user?.userId || null,
      );
      if (result.error)
        return errorResponse(res, result.error, result.statusCode);
      return successResponse(
        res,
        result.address,
        "Address created successfully",
        201,
      );
    }

    return successResponse(res, address, "Address created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Get All Addresses
const getAddresses = async (req, res) => {
  try {
    const filter = req.query.customer ? { customer: req.query.customer } : {};
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const addresses = await Address.find(filter)
      .populate("customer", "customerCode fullName mobile")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return successResponse(res, addresses, "Addresses fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Get Address By Id
const getAddressById = async (req, res) => {
  try {
    const address = await Address.findById(req.params.id).populate(
      "customer",
      "customerCode fullName mobile",
    ).lean();

    if (!address) {
      return errorResponse(res, "Address not found", 404);
    }

    return successResponse(res, address, "Address fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Update Address
const updateAddress = async (req, res) => {
  try {
    if (req.body.isDefault === true) {
      return errorResponse(
        res,
        "Use the default-address action to change a customer's default address.",
        400,
      );
    }
    const update = {
      ...normalizeLocationFields(req.body),
      updatedBy: req.user?.userId || null,
    };
    if (req.body.isActive === false) update.isDefault = false;
    const address = await Address.findByIdAndUpdate(req.params.id, update, {
      new: true,
      runValidators: true,
    });

    if (!address) {
      return errorResponse(res, "Address not found", 404);
    }

    return successResponse(res, address, "Address updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Set one active address as the customer's default.
const setDefaultAddress = async (req, res) => {
  try {
    const result = await makeAddressDefault(
      req.params.id,
      req.user?.userId || null,
    );
    if (result.error)
      return errorResponse(res, result.error, result.statusCode);
    return successResponse(
      res,
      result.address,
      "Default address updated successfully",
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

// Delete Address
const deleteAddress = async (req, res) => {
  try {
    const address = await Address.findByIdAndUpdate(
      req.params.id,
      {
        isActive: false,
        isDefault: false,
        updatedBy: req.user?.userId || null,
      },
      {
        new: true,
      },
    );

    if (!address) {
      return errorResponse(res, "Address not found", 404);
    }

    return successResponse(res, address, "Address deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = {
  createAddress,
  getAddresses,
  getAddressById,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
};
