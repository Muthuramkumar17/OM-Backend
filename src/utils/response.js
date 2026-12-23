const successResponse = (
  res,
  data = null,
  message = "Success",
  statusCode = 200,
  meta = null,
) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    ...(meta ? { meta } : {}),
  });
};

const errorResponse = (
  res,
  message = "Something went wrong",
  statusCode = 500,
  errors = null
) => {
  return res.status(statusCode).json({
    success: false,
    message,
    errors
  });
};

const FORMAT_TEXT_FIELDS = new Set([
  "fullName",
  "name",
  "notes",
  "apartmentName",
  "landmark",
  "doorNo",
  "street",
  "area",
  "city",
  "district",
  "state",
  "description",
  "productName",
  "bankName",
  "accountHolderName",
  "branch",
  "authorizedSignatoryName",
  "authorizedSignatoryDesignation",
  "declarationText",
  "termsAndConditions",
  "footerText",
  "companyName",
  "stateName",
  "districtName",
  "cityName",
  "roleName",
  "skillName",
  "attributeName",
  "variantCombination",
  "label",
  "shortLabel",
  "shift",
  "serviceName",
  "subscriptionName",
  "customerName",
  "technicianName",
  "remarks",
  "reason",
  "cancelReason",
  "note",
  "address",
  "title",
  "message",
  "invoiceDescription",
  "variantDescription",
  "line1",
  "line2",
]);

const formatWords = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_match, separator, letter) =>
      `${separator}${letter.toUpperCase()}`,
    );

const formatTextObject = (object, schema, path = "") => {
  if (!object || typeof object !== "object") return object;
  Object.entries(object).forEach(([key, value]) => {
    if (key.startsWith("$")) {
      formatTextObject(value, schema, path);
      return;
    }
    const fieldPath = path ? `${path}.${key}` : key;
    const schemaPath = schema?.path(fieldPath);
    const preserveCase =
      schemaPath?.options?.preserveCase || schemaPath?.options?.enum;
    if (
      FORMAT_TEXT_FIELDS.has(key) &&
      typeof value === "string" &&
      !preserveCase
    ) {
      object[key] = formatWords(value);
    } else if (Array.isArray(value)) {
      value.forEach((item) => formatTextObject(item, schema, fieldPath));
    } else if (value && typeof value === "object") {
      formatTextObject(value, schema, fieldPath);
    }
  });
  return object;
};

const formatTextPlugin = (schema) => {
  schema.pre("save", function formatTextBeforeSave() {
    const formatted = formatTextObject(this.toObject(), schema);
    this.set(formatted);
  });
  schema.pre("findOneAndUpdate", function formatTextBeforeUpdate() {
    this.setUpdate(formatTextObject(this.getUpdate(), schema));
  });
};

module.exports = {
  successResponse,
  errorResponse,
  formatTextPlugin,
};
