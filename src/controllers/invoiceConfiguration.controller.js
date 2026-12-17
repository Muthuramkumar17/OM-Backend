const InvoiceConfiguration = require("../models/InvoiceConfiguration.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const editableFields = [
  "companyName",
  "companyAddress",
  "gstin",
  "pan",
  "cinNumber",
  "stateName",
  "stateCode",
  "logo",
  "companyPhone",
  "alternatePhone",
  "email",
  "website",
  "bankName",
  "accountHolderName",
  "accountNumber",
  "ifscCode",
  "branch",
  "upiId",
  "signature",
  "signatureImage",
  "authorizedSignatoryName",
  "authorizedSignatoryDesignation",
  "declarationText",
  "termsAndConditions",
  "footerText",
  "invoicePrefix",
  "invoiceStartNumber",
  "invoiceNumberLength",
  "bankDetails",
  "contactInformation",
  "invoiceSettings",
  "displaySettings",
  "isActive",
];

const pickConfiguration = (body = {}) => Object.fromEntries(
  editableFields
    .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
    .map((field) => [field, body[field]]),
);

const getInvoiceConfiguration = async (req, res) => {
  try {
    const configuration = await InvoiceConfiguration.findOne({ isActive: { $ne: false } })
      .sort({ createdAt: -1 })
      .lean();
    return successResponse(res, configuration, "Invoice configuration fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const upsertInvoiceConfiguration = async (req, res) => {
  try {
    const configuration = await InvoiceConfiguration.findOneAndUpdate(
      { isActive: { $ne: false } },
      {
        $set: {
          ...pickConfiguration(req.body),
          updatedBy: req.user?.userId || null,
        },
        $setOnInsert: { createdBy: req.user?.userId || null },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    return successResponse(res, configuration, "Invoice configuration saved successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = { getInvoiceConfiguration, upsertInvoiceConfiguration };
