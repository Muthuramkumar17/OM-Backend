const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const { formatTextPlugin } = require("./utils/response.js");

mongoose.plugin(formatTextPlugin);

const roleRoutes = require("./routes/role.routes.js");
const authRoutes = require("./routes/auth.routes.js");
const userRoutes = require("./routes/user.routes.js");
const customerRoutes = require("./routes/customer.routes.js");
const addressRoutes = require("./routes/address.routes.js");
const stateRoutes = require("./routes/state.routes.js");
const productRoutes = require("./routes/product.routes.js");
const productAttributeRoutes = require("./routes/productAttribute.routes.js");
const productAttributeValueRoutes = require("./routes/productAttributeValue.routes.js");
const productVariantRoutes = require("./routes/productVariant.routes.js");
const productPricingRoutes = require("./routes/productPricing.routes.js");
const orderRoutes = require("./routes/order.routes.js");
const orderStatusRoutes = require("./routes/orderStatus.routes.js");
const paymentMethodRoutes = require("./routes/paymentMethod.routes.js");
const taxRoutes = require("./routes/tax.routes.js");
const invoiceRoutes = require("./routes/invoice.routes.js");
const invoiceConfigurationRoutes = require("./routes/invoiceConfiguration.routes.js");
const paymentRoutes = require("./routes/payment.routes.js");
const skillRoutes = require("./routes/skill.routes.js");
const timeSlotRoutes = require("./routes/timeslot.routes.js");
const technicianRoutes = require("./routes/technician.routes.js");
const technicianAllocationRoutes = require("./routes/technicianAllocation.routes.js");
const auditLogRoutes = require("./routes/auditLog.routes.js");

const app = express();

app.use(
  cors({
    origin: [
      "https://om-frontend.deep-cleaning-frontend.workers.dev",
      "http://localhost:5173",
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

app.use(express.json());

// Backend Status
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "MKPL Backend Running",
  });
});

// Role Routes
app.use("/api/roles", roleRoutes);

// Authentication Routes
app.use("/api/auth", authRoutes);

// User Routes
app.use("/api/users", userRoutes);

// Customer Routes
app.use("/api/customers", customerRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/states", stateRoutes);

// Product Routes
app.use("/api/products", productRoutes);
app.use("/api/product-attributes", productAttributeRoutes);
app.use("/api/product-attribute-values", productAttributeValueRoutes);
app.use("/api/product-variants", productVariantRoutes);
app.use("/api/product-pricings", productPricingRoutes);

// Order Routes
app.use("/api/orders", orderRoutes);
app.use("/api/order-statuses", orderStatusRoutes);

// Payment Method Routes
app.use("/api/payment-methods", paymentMethodRoutes);

// Tax Routes
app.use("/api/taxes", taxRoutes);

// Invoice Routes
app.use("/api/invoices", invoiceRoutes);
app.use("/api/invoice-configuration", invoiceConfigurationRoutes);

// Payment Routes
app.use("/api/payments", paymentRoutes);

// Technician Routes
app.use("/api/skills", skillRoutes);

// Scheduling Routes
app.use("/api/time-slots", timeSlotRoutes);

// Technician Management Routes
app.use("/api/technicians", technicianRoutes);
app.use("/api/technician-allocations", technicianAllocationRoutes);

// Audit Log Routes
app.use("/api/audit-logs", auditLogRoutes);

module.exports = app;
