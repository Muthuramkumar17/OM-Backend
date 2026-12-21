const Customer = require("../models/Customer.js");
const Address = require("../models/Address.js");

const generateCounter = require("../utils/generateCounter.js");

const {
  successResponse,
  errorResponse,
} = require("../utils/response.js");

// Create Customer
const createCustomer = async (req, res) => {
  try {
    const {
      fullName,
      mobile,
      alternateMobile,
      email,
      notes,
    } = req.body;

    const customerCode =
      await generateCounter(
        "customer",
        "CUS"
      );

    const customer =
      await Customer.create({
        customerCode,
        fullName,
        mobile,
        alternateMobile,
        email,
        notes,
        createdBy:
          req.user?.userId || null,
      });

    return successResponse(
      res,
      customer,
      "Customer created successfully",
      201
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

// Get All Customers
const getCustomers = async (
  req,
  res
) => {
  try {
    const search = String(req.query.search || "").trim();
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filter = {};
    if (search) {
      filter.$or = [
        { fullName: { $regex: escapedSearch, $options: "i" } },
        { mobile: { $regex: escapedSearch, $options: "i" } },
        { alternateMobile: { $regex: escapedSearch, $options: "i" } },
        { email: { $regex: escapedSearch, $options: "i" } },
      ];
    }
    if (req.query.isActive === "true") {
      filter.isActive = { $ne: false };
    } else if (req.query.isActive === "false") {
      filter.isActive = false;
    }
    const hasPagination = req.query.page !== undefined || req.query.search !== undefined;
    const requestedPage = Number(req.query.page);
    const requestedLimit = Number(req.query.limit);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 500)
      : 20;

    const effectiveLimit = hasPagination
      ? limit
      : Number.isSafeInteger(requestedLimit) && requestedLimit > 0
        ? Math.min(requestedLimit, 1000)
        : 50;

    const customerQuery = Customer.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * effectiveLimit)
      .limit(effectiveLimit)
      .lean();

    const [customers, total] = await Promise.all([
      customerQuery,
      hasPagination ? Customer.countDocuments(filter) : Promise.resolve(0),
    ]);
    const addresses = customers.length
      ? await Address.find({
          customer: { $in: customers.map((customer) => customer._id) },
          isActive: { $ne: false },
        })
          .select("customer city area district state createdAt")
          .sort({ createdAt: -1 })
          .lean()
      : [];
    const locationByCustomer = new Map();
    addresses.forEach((address) => {
      const customerId = String(address.customer);
      if (!locationByCustomer.has(customerId)) {
        locationByCustomer.set(customerId, address);
      }
    });
    const populatedCustomers = customers.map((customer) => {
      const address = locationByCustomer.get(String(customer._id));
      return {
        ...customer,
        city: address?.city || address?.area || "",
        district: address?.district || "",
        state: address?.state || "",
      };
    });
    if (!hasPagination) {
      return successResponse(
        res,
        populatedCustomers,
        "Customers fetched successfully"
      );
    }

    return res.status(200).json({
      success: true,
      message: "Customers fetched successfully",
      data: populatedCustomers,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

// Get Customer By Id
const getCustomerById = async (
  req,
  res
) => {
  try {
    const customer =
      await Customer.findById(
        req.params.id
      ).lean();

    if (!customer) {
      return errorResponse(
        res,
        "Customer not found",
        404
      );
    }

    return successResponse(
      res,
      customer,
      "Customer fetched successfully"
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

// Update Customer
const updateCustomer = async (
  req,
  res
) => {
  try {
    const customer =
      await Customer.findByIdAndUpdate(
        req.params.id,
        {
          ...req.body,
          updatedBy:
            req.user?.userId || null,
        },
        {
          new: true,
          runValidators: true,
        }
      );

    if (!customer) {
      return errorResponse(
        res,
        "Customer not found",
        404
      );
    }

    return successResponse(
      res,
      customer,
      "Customer updated successfully"
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

// Delete Customer
const deleteCustomer = async (
  req,
  res
) => {
  try {
    const customer =
      await Customer.findByIdAndUpdate(
        req.params.id,
        {
          isActive: false,
          updatedBy:
            req.user?.userId || null,
        },
        { new: true }
      );

    if (!customer) {
      return errorResponse(
        res,
        "Customer not found",
        404
      );
    }

    return successResponse(
      res,
      customer,
      "Customer deleted successfully"
    );
  } catch (error) {
    return errorResponse(
      res,
      error.message
    );
  }
};

module.exports = {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
};