const Invoice = require("../models/Invoice.js");
const InvoiceConfiguration = require("../models/InvoiceConfiguration.js");
const Order = require("../models/Order.js");
const Product = require("../models/Product.js");
const ProductPricing = require("../models/ProductPricing.js");
const Tax = require("../models/Tax.js");
const generateCounter = require("../utils/generateCounter.js");
const { getApprovedSiteVisitQuote } = require("../utils/siteVisitQuote.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const roundMoney = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const addTaxSnapshotToInvoiceItems = async (payload = {}, existingOrder = null) => {
  const invoiceItems = Array.isArray(payload.invoiceItems) ? payload.invoiceItems : [];
  if (!payload.orderId || !invoiceItems.length) return invoiceItems;

  const order = existingOrder || await Order.findById(payload.orderId).select("items roundOffAmount").lean();
  if (!order?.items?.length) return invoiceItems;

  const variantIds = order.items.map((item) => item.variantId).filter(Boolean);
  const pricingRows = variantIds.length
    ? await ProductPricing.find({
      productVariantId: { $in: variantIds },
      isActive: { $ne: false },
    }).sort({ createdAt: -1 }).lean()
    : [];
  const pricingByVariant = new Map();
  pricingRows.forEach((pricing) => {
    const key = String(pricing.productVariantId);
    const current = pricingByVariant.get(key);
    if (!current || (!current.taxId && pricing.taxId)) pricingByVariant.set(key, pricing);
  });

  const productIds = order.items.map((item) => item.productId).filter(Boolean);
  const products = productIds.length
    ? await Product.find({ _id: { $in: productIds } }).select("taxId hsnSac").lean()
    : [];
  const productById = new Map(products.map((product) => [String(product._id), product]));

  const taxIds = [...new Set([
    ...pricingRows.map((pricing) => pricing.taxId),
    ...products.map((product) => product.taxId),
  ].filter(Boolean).map(String))];
  const taxes = taxIds.length
    ? await Tax.find({ _id: { $in: taxIds }, isActive: { $ne: false } }).lean()
    : [];
  const taxById = new Map(taxes.map((tax) => [String(tax._id), tax]));

  const orderItemByVariant = new Map(
    order.items
      .filter((orderItem) => orderItem.variantId)
      .map((orderItem) => [String(orderItem.variantId), orderItem]),
  );
  const orderItemByProduct = new Map(
    order.items
      .filter((orderItem) => orderItem.productId)
      .map((orderItem) => [String(orderItem.productId), orderItem]),
  );

  return invoiceItems.map((item, index) => {
    const orderItem = orderItemByVariant.get(String(item.variantId))
      || orderItemByProduct.get(String(item.productId))
      || order.items[index];
    const pricing = orderItem?.variantId
      ? pricingByVariant.get(String(orderItem.variantId))
      : null;
    const product = orderItem?.productId
      ? productById.get(String(orderItem.productId))
      : null;
    const tax = pricing?.taxId
      ? taxById.get(String(pricing.taxId))
      : product?.taxId
        ? taxById.get(String(product.taxId))
        : null;
    const cgstRate = Number(tax?.cgstRate ?? item.cgstRate ?? 0);
    const sgstRate = Number(tax?.sgstRate ?? item.sgstRate ?? 0);
    const taxableAmount = Number(item.taxableAmount || 0);
    const cgstAmount = roundMoney(taxableAmount * cgstRate / 100);
    const sgstAmount = roundMoney(taxableAmount * sgstRate / 100);

    return {
      ...item,
      productId: item.productId || orderItem?.productId || null,
      variantId: item.variantId || orderItem?.variantId || null,
      hsnSac: item.hsnSac || product?.hsnSac || "",
      cgstRate,
      sgstRate,
      cgstAmount,
      sgstAmount,
      taxAmount: roundMoney(cgstAmount + sgstAmount),
      lineTotal: roundMoney(taxableAmount + cgstAmount + sgstAmount),
    };
  });
};

// Rebuild the tax snapshot when reading older invoices that were saved before
// product-level GST rates were persisted on invoice items. This keeps preview
// and PDF output aligned with the current backend product pricing/tax setup.
const hydrateInvoiceTaxSnapshot = async (invoice) => {
  if (!invoice?.orderId || !Array.isArray(invoice.invoiceItems) || !invoice.invoiceItems.length) {
    return invoice;
  }

  const order = await Order.findById(invoice.orderId).select("items roundOffAmount").lean();
  if (!order?.items?.length) return invoice;

  const invoiceItems = await addTaxSnapshotToInvoiceItems(
    { orderId: invoice.orderId, invoiceItems: invoice.invoiceItems },
    order,
  );
  const taxAmount = roundMoney(
    invoiceItems.reduce((sum, item) => sum + Number(item.taxAmount || 0), 0),
  );
  const subtotal = Number(invoice.taxableAmount ?? invoice.subtotal ?? 0);
  const discount = Number(invoice.discount || 0);
  const roundOff = Number(invoice.roundOff ?? order.roundOffAmount ?? 0);
  const totalAmount = roundMoney(Math.max(0, subtotal - discount + taxAmount + roundOff));

  return {
    ...invoice,
    invoiceItems,
    taxAmount,
    totalAmount,
    balanceDue: Math.max(0, totalAmount - Number(invoice.amountPaid || 0)),
  };
};

const createInvoice = async (req, res) => {
  try {
    const order = req.body.orderId
      ? await Order.findById(req.body.orderId)
        .select("requiresSiteVisit siteVisitReport items roundOffAmount discountAmount totalAmount paidAmount amountReceived paymentStatus")
        .lean()
      : null;
    if (!order || String(order.paymentStatus || "").toUpperCase() !== "PAID") {
      return errorResponse(res, "Invoices can only be created for paid orders.", 400);
    }
    const isSiteVisitOrder = Boolean(order?.requiresSiteVisit);
    const quotedAmount = isSiteVisitOrder ? getApprovedSiteVisitQuote(order) : 0;

    // A Mosquito Net/site-visit order is not invoiceable until its quote has
    // been saved and synchronized with the order total.
    if (isSiteVisitOrder && quotedAmount <= 0) {
      return errorResponse(res, "Save a valid quoted amount greater than zero before generating an invoice.", 400);
    }

    const existingInvoice = isSiteVisitOrder
      ? await Invoice.findOne({ orderId: req.body.orderId, isActive: { $ne: false } })
        .sort({ createdAt: -1 })
      : null;
    if (existingInvoice && Number(existingInvoice.totalAmount || 0) > 0) {
      return successResponse(res, existingInvoice, "Invoice already exists");
    }

    let invoiceItems = await addTaxSnapshotToInvoiceItems(req.body, order);
    if (isSiteVisitOrder && invoiceItems.length) {
      const quantity = Number(order.items?.[0]?.quantity || invoiceItems[0].quantity || 1);
      invoiceItems = invoiceItems.map((item, index) => index === 0
        ? {
          ...item,
          quantity,
          unitPrice: roundMoney(quotedAmount / quantity),
          taxableAmount: quotedAmount,
           cgstAmount: roundMoney(quotedAmount * Number(item.cgstRate || 0) / 100),
           sgstAmount: roundMoney(quotedAmount * Number(item.sgstRate || 0) / 100),
           taxAmount: roundMoney(
             quotedAmount * (Number(item.cgstRate || 0) + Number(item.sgstRate || 0)) / 100,
           ),
           lineTotal: roundMoney(
             quotedAmount
             + quotedAmount * (Number(item.cgstRate || 0) + Number(item.sgstRate || 0)) / 100,
           ),
        }
        : item);
    }
    const subtotal = isSiteVisitOrder
      ? quotedAmount
      : Number(req.body.taxableAmount ?? req.body.subtotal ?? invoiceItems.reduce((sum, item) => sum + Number(item.taxableAmount || 0), 0));
    const discount = isSiteVisitOrder
      ? Number(order.discountAmount || 0)
      : Number(req.body.discount ?? order.discountAmount ?? 0);
    const taxAmount = roundMoney(invoiceItems.reduce((sum, item) => sum + Number(item.taxAmount || 0), 0));
    const roundOff = Number(req.body.roundOff ?? order?.roundOffAmount ?? 0);
    const totalAmount = roundMoney(Math.max(0, subtotal - discount + taxAmount + roundOff));
    if (isSiteVisitOrder && totalAmount <= 0) {
      return errorResponse(res, "The quoted amount must remain greater than zero after adjustments.", 400);
    }

    let invoiceNumber = existingInvoice?.invoiceNumber;
    if (!existingInvoice) {
      const configuration = await InvoiceConfiguration.findOne({ isActive: { $ne: false } }).sort({ createdAt: -1 }).lean();
      const invoicePrefix = configuration?.invoicePrefix || "INV";
      const invoiceStartNumber = Number(configuration?.invoiceStartNumber);
      const invoiceNumberLength = Number(configuration?.invoiceNumberLength);
      const generatedCode = await generateCounter(
        "invoice",
        invoicePrefix,
        Number.isFinite(invoiceStartNumber) && invoiceStartNumber > 1
          ? { initialSequenceValue: invoiceStartNumber - 1 }
          : {},
      );
      invoiceNumber = Number.isFinite(invoiceNumberLength) && invoiceNumberLength > 1
        ? `${invoicePrefix}-${generatedCode.split("-").pop().padStart(invoiceNumberLength, "0")}`
        : generatedCode;
    }
    const amountPaid = Number(req.body.amountPaid || 0);
    const invoicePayload = {
      ...req.body,
      invoiceItems,
      subtotal,
      discount,
      taxableAmount: subtotal,
      taxAmount,
      totalAmount,
      balanceDue: Math.max(0, totalAmount - amountPaid),
      invoiceNumber,
      createdBy: req.user?.userId || null,
    };

    // Repair a legacy zero-value site-visit invoice in place. This preserves
    // its invoice number and avoids creating a duplicate; valid invoices are
    // returned above and are never modified.
    if (existingInvoice) {
      const item = await Invoice.findByIdAndUpdate(
        existingInvoice._id,
        {
          ...invoicePayload,
          invoiceNumber: existingInvoice.invoiceNumber,
          createdBy: existingInvoice.createdBy || req.user?.userId || null,
          updatedBy: req.user?.userId || null,
        },
        { new: true, runValidators: true },
      );
      return successResponse(res, item, "Existing invoice updated with the saved quote");
    }

    const item = await Invoice.create(invoicePayload);
    return successResponse(res, item, "Invoice created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getInvoices = async (req, res) => {
  try {
    const filter = req.query.orderId ? { orderId: req.query.orderId } : {};
    if (req.query.orderId) {
      const requestedOrder = await Order.findById(req.query.orderId).select("paymentStatus").lean();
      if (String(requestedOrder?.paymentStatus || "").toUpperCase() !== "PAID") {
        return successResponse(res, [], "No invoice available for an unpaid order");
      }
    }
    const paidOrders = await Order.find({ paymentStatus: "PAID" }).select("_id").lean();
    filter.orderId = req.query.orderId
      ? filter.orderId
      : { $in: paidOrders.map((order) => order._id) };
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const items = await Invoice.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
    const orderIds = items.map((item) => item.orderId).filter(Boolean);
    const siteVisitOrderIds = orderIds.length
      ? new Set(
        (await Order.find({ _id: { $in: orderIds }, requiresSiteVisit: true }).select("_id").lean())
          .map((order) => String(order._id)),
      )
      : new Set();
    const visibleItems = items.filter(
      (item) => !(siteVisitOrderIds.has(String(item.orderId)) && Number(item.totalAmount || 0) <= 0),
    );
    const hydratedItems = await Promise.all(visibleItems.map(hydrateInvoiceTaxSnapshot));
    return successResponse(res, hydratedItems, "Invoices fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getInvoiceById = async (req, res) => {
  try {
    const item = await Invoice.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "Invoice not found", 404);
    if (item.orderId) {
      const order = await Order.findById(item.orderId).select("paymentStatus").lean();
      if (String(order?.paymentStatus || "").toUpperCase() !== "PAID") {
        return errorResponse(res, "Invoice preview is available only for paid orders.", 403);
      }
    }
    return successResponse(res, await hydrateInvoiceTaxSnapshot(item), "Invoice fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateInvoice = async (req, res) => {
  try {
    const item = await Invoice.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "Invoice not found", 404);
    return successResponse(res, item, "Invoice updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteInvoice = async (req, res) => {
  try {
    const item = await Invoice.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "Invoice not found", 404);
    return successResponse(res, item, "Invoice deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createInvoice, getInvoices, getInvoiceById, updateInvoice, deleteInvoice };

