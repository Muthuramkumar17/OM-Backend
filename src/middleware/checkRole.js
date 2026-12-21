const RESOURCE_MODULES = new Map([
  ["/api/roles", "ROLES"],
  ["/api/users", "USERS"],
  ["/api/customers", "CUSTOMERS"],
  ["/api/addresses", "CUSTOMER_ADDRESSES"],
  ["/api/states", "SETTINGS"],
  ["/api/products", "PRODUCTS"],
  ["/api/product-attributes", "PRODUCT_ATTRIBUTES"],
  ["/api/product-attribute-values", "PRODUCT_ATTRIBUTES"],
  ["/api/product-variants", "PRODUCT_VARIANTS"],
  ["/api/product-pricings", "PRICING"],
  ["/api/orders", "ORDERS"],
  ["/api/order-statuses", "ORDERS"],
  ["/api/payment-methods", "PAYMENTS"],
  ["/api/taxes", "PRICING"],
  ["/api/invoices", "INVOICES"],
  ["/api/invoice-configuration", "INVOICES"],
  ["/api/payments", "PAYMENTS"],
  ["/api/skills", "TECHNICIANS"],
  ["/api/time-slots", "SCHEDULING"],
  ["/api/technicians", "TECHNICIANS"],
  ["/api/technician-allocations", "TECHNICIAN_ALLOCATION"],
  ["/api/audit-logs", "AUDIT_LOGS"],
  ["/api/services", "SUBSCRIPTIONS"],
  ["/api/service-attributes", "SUBSCRIPTIONS"],
  ["/api/service-attribute-values", "SUBSCRIPTIONS"],
  ["/api/service-pricings", "SUBSCRIPTIONS"],
  ["/api/service-schedules", "SUBSCRIPTIONS"],
  ["/api/service-variants", "SUBSCRIPTIONS"],
  ["/api/subscriptions", "SUBSCRIPTIONS"],
  ["/api/subscription-attributes", "SUBSCRIPTIONS"],
  ["/api/subscription-attribute-values", "SUBSCRIPTIONS"],
  ["/api/subscription-pricings", "SUBSCRIPTIONS"],
  ["/api/subscription-variants", "SUBSCRIPTIONS"],
]);

const METHOD_ACTIONS = {
  GET: "canView",
  HEAD: "canView",
  OPTIONS: "canView",
  POST: "canCreate",
  PUT: "canUpdate",
  PATCH: "canUpdate",
  DELETE: "canDelete",
};

const permissionFor = (role, module) => {
  const permissions = role?.permissions;
  return permissions instanceof Map
    ? permissions.get(module)
    : permissions?.[module];
};

const hasPermission = (role, module, action) =>
  permissionFor(role, module)?.[action] === true;

const getRequirements = (req) => {
  const path = req.path || "";
  const methodAction = METHOD_ACTIONS[req.method];

  if (req.baseUrl === "/api/auth" && path === "/profile") return [];
  if (req.baseUrl === "/api/auth" && path === "/register") {
    return [{ module: "USERS", action: methodAction }];
  }
  if (req.baseUrl === "/api/order-statuses" && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return [{ module: "SETTINGS", action: methodAction }];
  }
  if (req.baseUrl === "/api/taxes" && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return [{ module: "SETTINGS", action: methodAction }];
  }

  if (req.baseUrl === "/api/orders") {
    if (req.method === "PUT" && /^\/[^/]+$/.test(path) && req.body?.refundStatus !== undefined) {
      return [
        { module: "ORDERS", action: methodAction },
        { module: "REFUNDS", action: methodAction },
      ];
    }
    if (path.endsWith("/site-visit-quote")) {
      return [{ module: "QUOTATIONS", action: methodAction }];
    }
    if (path.endsWith("/assign-technician")) {
      return [
        { module: "TECHNICIAN_ALLOCATION", action: methodAction },
        { module: "TECHNICIANS", action: "canView" },
      ];
    }
    if (path.includes("/fulfillment-groups/")) {
      const groupModule =
        String(req.body?.groupType || "").toUpperCase() === "SITE_VISIT"
          ? "SITE_VISITS"
          : "INSTALLATIONS";
      const requirements = [{ module: groupModule, action: methodAction }];
      if (req.body?.technicianId !== undefined) {
        requirements.push({
          module: "TECHNICIAN_ALLOCATION",
          action: methodAction,
        });
        requirements.push({ module: "TECHNICIANS", action: "canView" });
      }
      return requirements;
    }
  }

  if (req.baseUrl === "/api/technician-allocations" && req.method === "POST") {
    return [
      { module: "TECHNICIAN_ALLOCATION", action: methodAction },
      { module: "TECHNICIANS", action: "canView" },
    ];
  }

  const module = RESOURCE_MODULES.get(req.baseUrl);
  return module && methodAction ? [{ module, action: methodAction }] : null;
};

const authorizeRequest = (req, role) => {
  const requirements = getRequirements(req);
  return Boolean(
    requirements &&
      requirements.every(({ module, action }) =>
        hasPermission(role, module, action),
      ),
  );
};

module.exports = { authorizeRequest, hasPermission };
