const mongoose = require("mongoose");
const Order = require("../models/Order.js");
const Address = require("../models/Address.js");
const Customer = require("../models/Customer.js");
const Product = require("../models/Product.js");
const ProductAttribute = require("../models/ProductAttribute.js");
const ProductVariant = require("../models/ProductVariant.js");
const ProductPricing = require("../models/ProductPricing.js");
const Tax = require("../models/Tax.js");
const TimeSlot = require("../models/TimeSlot.js");
const Technician = require("../models/Technician.js");
const OrderStatus = require("../models/OrderStatus.js");
const Payment = require("../models/Payment.js");
const { hasPermission } = require("../middleware/checkRole.js");
const { ensureDefaultOrderStatuses } = require("./orderStatus.controller.js");
const generateCounter = require("../utils/generateCounter.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const {
  createLegacySiteVisitGroup,
  findFulfillmentGroup,
  shouldMirrorFulfillmentStatus,
} = require("../utils/fulfillmentGroupLookup.js");
const { applySiteVisitQuote, getApprovedSiteVisitQuote } = require("../utils/siteVisitQuote.js");
const {
  getOrderPaidAmount,
  getSequentialWorkflowError,
  hasOutstandingOrderPayment,
  isSiteVisitOrder,
} = require("../utils/orderPaymentState.js");
const { getSiteVisitPaymentStatus } = require("../utils/siteVisitPaymentState.js");
const { getWorkflowSnapshot } = require("../services/orderWorkflow.service.js");
const {
  groupOrderBuckets,
  allocateCheckoutPayment,
  isValidPartialPayment,
  hasStandaloneSiteVisitConflict,
} = require("../utils/checkoutOrderGroups.js");
const {
  ORDER_DURATION_MINUTES,
  collectBookedIntervals,
  dateKey,
  getOrderScheduleType,
  getConflictingBookings,
  isValidOrderInterval,
} = require("../utils/orderSchedule.js");

const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const getReferenceId = (value) => value?._id || value?.id || value || null;

const addTaxSnapshotToOrderItems = async (order) => {
  if (!order?.items?.length) return order;

  const variantIds = order.items
    .map((item) => getReferenceId(item.variantId))
    .filter(Boolean);
  const productIds = order.items
    .map((item) => getReferenceId(item.productId))
    .filter(Boolean);

  const pricingRows = await ProductPricing.find({
    productVariantId: { $in: variantIds },
    isActive: { $ne: false },
  }).sort({ createdAt: -1 }).lean();
  const pricingByVariant = new Map();
  pricingRows.forEach((pricing) => {
    const key = String(pricing.productVariantId);
    const current = pricingByVariant.get(key);
    if (!current || (!current.taxId && pricing.taxId)) pricingByVariant.set(key, pricing);
  });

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

  return {
    ...order,
    items: order.items.map((item) => {
      const variantId = getReferenceId(item.variantId);
      const pricing = variantId ? pricingByVariant.get(String(variantId)) : null;
      const product = productById.get(String(getReferenceId(item.productId)));
      const tax = pricing?.taxId
        ? taxById.get(String(pricing.taxId))
        : product?.taxId
          ? taxById.get(String(product.taxId))
          : null;
      const cgstRate = Number(tax?.cgstRate || 0);
      const sgstRate = Number(tax?.sgstRate || 0);
      const taxAmount = Number(item.taxAmount || 0);
      const lineTotal = Number(item.totalAmount || 0);
      const taxableAmount = Math.max(0, lineTotal - taxAmount);
      const cgstAmount = money(taxableAmount * cgstRate / 100);
      const sgstAmount = money(taxableAmount * sgstRate / 100);

      return {
        ...item,
        hsnSac: item.hsnSac || product?.hsnSac || item.productId?.hsnSac || "",
        cgstRate,
        sgstRate,
        cgstAmount,
        sgstAmount,
        taxableAmount,
      };
    }),
  };
};
const checkoutError = (message) => Object.assign(new Error(message), { statusCode: 400 });
const normalizeGroupKey = (value) => String(value || "").trim().toUpperCase();
const getPayableTotal = (order) => Math.max(
  0,
  money(
    Number(order?.totalAmount || 0) -
    Number(order?.discountAmount || 0) +
    Number(order?.roundOffAmount || 0),
  ),
);
const getAllowedTransitions = (status, flow) => {
  const configured = status?.allowedTransitionsByFlow instanceof Map
    ? status.allowedTransitionsByFlow.get(flow)
    : status?.allowedTransitionsByFlow?.[flow];
  return Array.isArray(configured) ? configured : status?.allowedTransitions || [];
};
const getFulfillmentStatus = (order, group) => {
  const storedStatus = String(group.status || "").toUpperCase();
  if (storedStatus && storedStatus !== "SCHEDULED") return storedStatus;
  if (group.type === "SITE_VISIT") {
    const siteVisitStatus = String(order.siteVisitStatus || "").toUpperCase();
    if (["PENDING", "SCHEDULED"].includes(siteVisitStatus)) return "SITE_VISIT_PENDING";
    if (siteVisitStatus) return siteVisitStatus;
    return order.status || "SITE_VISIT_PENDING";
  }
  return order.status || "PENDING";
};

const getOverallFulfillmentStatus = (order) => {
  const statuses = order.fulfillmentGroups.map((group) => getFulfillmentStatus(order, group));
  const activeStatuses = statuses.filter((status) => status !== "CANCELLED");
  if (!activeStatuses.length) return "CANCELLED";
  if (activeStatuses.every((status) => status === "COMPLETED")) return "COMPLETED";
  const stage = {
    DRAFT: 0,
    PENDING: 1,
    SITE_VISIT_PENDING: 2,
    QUOTED: 3,
    ASSIGNED: 4,
    IN_PROGRESS: 5,
    COMPLETED: 6,
  };
  return activeStatuses.reduce((earliest, status) =>
    (stage[status] ?? stage.PENDING) < (stage[earliest] ?? stage.PENDING) ? status : earliest,
  );
};

const reconcileOrderPaymentState = async (order, payments = null) => {
  const isSiteVisit = isSiteVisitOrder(order);
  const paidRows = payments || await Payment.find({ orderId: order._id }).lean();
  const paidAmount = money(getOrderPaidAmount(order, paidRows));
  const payableTotal = getPayableTotal(order);
  const hasQuote = !isSiteVisit || Boolean(getApprovedSiteVisitQuote(order));
  const nextPaymentStatus = hasQuote && payableTotal > 0
    ? isSiteVisit
      ? getSiteVisitPaymentStatus({
        paidAmount,
        totalAmount: payableTotal,
        currentStatus: order.paymentStatus,
      })
      : paidAmount >= payableTotal
        ? "PAID"
        : paidAmount > 0
          ? "PENDING"
          : "UNPAID"
    : paidAmount > 0
      ? "PENDING"
      : "UNPAID";
  const updates = {
    paymentStatus: nextPaymentStatus,
    amountReceived: paidAmount,
    paidAmount,
    balanceAmount: Math.max(0, payableTotal - paidAmount),
  };
  const legacyPaymentPending = (value) => String(value || "").toUpperCase() === "PAYMENT_PENDING";

  if (isSiteVisit) {
    if (legacyPaymentPending(order.status)) updates.status = "QUOTED";
    if (legacyPaymentPending(order.siteVisitStatus)) updates.siteVisitStatus = "QUOTED";
    if (Array.isArray(order.fulfillmentGroups)) {
      const groups = order.fulfillmentGroups.map((group) => {
        if (!legacyPaymentPending(group.status)) return group;
        const plainGroup = typeof group.toObject === "function" ? group.toObject() : { ...group };
        return { ...plainGroup, status: "QUOTED" };
      });
      if (groups.some((group, index) => group !== order.fulfillmentGroups[index])) {
        updates.fulfillmentGroups = groups;
      }
    }
  } else if (legacyPaymentPending(order.status)) {
    const activeGroups = (order.fulfillmentGroups || []).filter(
      (group) => String(group.status || "").toUpperCase() !== "CANCELLED",
    );
    const fulfillmentIsComplete = Boolean(order.deliveredAt) || (
      activeGroups.length > 0 &&
      activeGroups.every((group) => String(group.status || "").toUpperCase() === "COMPLETED")
    );
    updates.status = fulfillmentIsComplete ? "COMPLETED" : "PENDING";
  }

  const changed = Object.entries(updates).some(([field, value]) => {
    if (field === "fulfillmentGroups") return true;
    if (field === "amountReceived" || field === "paidAmount" || field === "balanceAmount") {
      return money(order[field] || 0) !== money(value);
    }
    return order[field] !== value;
  });
  if (changed) {
    await Order.findByIdAndUpdate(order._id, { $set: updates });
    if (typeof order.set === "function") order.set(updates);
    else Object.assign(order, updates);
  }

  const result = typeof order.toObject === "function" ? order.toObject() : order;
  const displayStatus = String(result.status || "").toUpperCase() === "COMPLETED" && hasOutstandingOrderPayment(order, paidRows)
    ? "PAYMENT_PENDING"
    : String(result.status || "").toUpperCase();
  return { ...result, paidAmount, displayStatus };
};

const resolveRefundStatus = (order) => {
  const savedStatus = String(order?.refundStatus || "").toUpperCase();
  if (savedStatus) return savedStatus;
  const paidAmount = Number(order?.paidAmount ?? order?.amountReceived ?? 0);
  return String(order?.status || "").toUpperCase() === "CANCELLED" && paidAmount > 0
    ? "PENDING"
    : null;
};

const getOrderScopeFilter = (req) => {
  if (!req.isTechnician) return {};
  if (!req.technicianId) return { _id: null };
  return {
    $or: [
      { technicianId: req.technicianId },
      { "fulfillmentGroups.technicianId": req.technicianId },
    ],
  };
};

const isAssignedToTechnician = (order, technicianId) => {
  const id = String(technicianId || "");
  return Boolean(
    id &&
      (String(order?.technicianId?._id || order?.technicianId || "") === id ||
        order?.fulfillmentGroups?.some(
          (group) => String(group.technicianId?._id || group.technicianId || "") === id,
        )),
  );
};

const scopeOrderToTechnician = (order, technicianId) => {
  const allGroups = order.fulfillmentGroups || [];
  const fulfillmentGroups = allGroups.filter(
    (group) => String(group.technicianId?._id || group.technicianId || "") === String(technicianId),
  );
  const groupKeys = new Set(fulfillmentGroups.map((group) => String(group.key || group.type)));
  const items = (order.items || []).filter(
    (item) =>
      groupKeys.has(String(item.scheduleGroupKey || "")) ||
      (allGroups.length <= 1 && !item.scheduleGroupKey),
  );
  const scopedOrder = {
    ...order,
    fulfillmentGroups,
    items,
    statusHistory: [],
    technicianId: fulfillmentGroups.length ? technicianId : order.technicianId,
  };
  const isLegacySiteVisit = allGroups.length === 0 && order.requiresSiteVisit;
  if (!isLegacySiteVisit && !fulfillmentGroups.some((group) => group.type === "SITE_VISIT")) {
    delete scopedOrder.siteVisitDate;
    delete scopedOrder.siteVisitTimeSlotId;
    delete scopedOrder.siteVisitStartTime;
    delete scopedOrder.siteVisitEndTime;
    delete scopedOrder.siteVisitStatus;
    delete scopedOrder.siteVisitReport;
  }
  if (!isLegacySiteVisit && !fulfillmentGroups.some((group) => group.type === "DELIVERY")) {
    delete scopedOrder.preferredDeliveryDate;
    delete scopedOrder.preferredTimeSlotId;
    delete scopedOrder.preferredStartTime;
    delete scopedOrder.preferredEndTime;
    delete scopedOrder.installationDate;
    delete scopedOrder.installationTimeSlotId;
    delete scopedOrder.installationStartTime;
    delete scopedOrder.installationEndTime;
  }
  return scopedOrder;
};

const redactOrderForPermissions = (order, req) => {
  const result = { ...order };
  delete result.checkoutSubmissionId;
  const canReadPayments = hasPermission(req.role, "PAYMENTS", "canView");
  const canReadCustomers = hasPermission(req.role, "CUSTOMERS", "canView");
  const canReadAddresses = hasPermission(req.role, "CUSTOMER_ADDRESSES", "canView");
  const canReadProducts = hasPermission(req.role, "PRODUCTS", "canView");
  const canReadTechnicians = hasPermission(req.role, "TECHNICIANS", "canView");
  const canReadQuotes = hasPermission(req.role, "QUOTATIONS", "canView");

  if (!canReadCustomers && !req.isTechnician) delete result.customerId;
  if (
    req.isTechnician &&
    result.customerId &&
    typeof result.customerId === "object"
  ) {
    result.customerId = {
      _id: result.customerId._id,
      fullName: result.customerId.fullName,
      mobile: result.customerId.mobile,
    };
  }
  if (!canReadAddresses && !req.isTechnician) delete result.addressId;
  if (!canReadTechnicians && !req.isTechnician) {
    delete result.technicianId;
    result.fulfillmentGroups = (result.fulfillmentGroups || []).map((group) => {
      const safeGroup = { ...group };
      delete safeGroup.technicianId;
      return safeGroup;
    });
  }
  if (!canReadProducts && !req.isTechnician) {
    result.items = (result.items || []).map((item) => {
      const safeItem = { ...item };
      delete safeItem.productId;
      delete safeItem.variantId;
      return safeItem;
    });
  }
  if (!canReadQuotes && result.siteVisitReport) {
    const { quotedAmount, ...safeReport } = result.siteVisitReport;
    result.siteVisitReport = safeReport;
  }
  if (!canReadPayments) {
    [
      "subtotal",
      "taxAmount",
      "totalAmount",
      "discountAmount",
      "roundOffAmount",
      "paymentMethod",
      "paymentStatus",
      "refundStatus",
      "amountReceived",
      "paidAmount",
      "balanceAmount",
      "transactionRef",
      "payments",
    ].forEach((field) => delete result[field]);
    result.items = (result.items || []).map((item) => {
      const safeItem = { ...item };
      delete safeItem.unitPrice;
      delete safeItem.taxAmount;
      delete safeItem.totalAmount;
      return safeItem;
    });
    if (result.workflow) {
      result.workflow = redactWorkflowFinancials(result.workflow, canReadQuotes);
    }
    result.fulfillmentGroups = (result.fulfillmentGroups || []).map((group) => {
      if (!group.workflow) return group;
      return { ...group, workflow: redactWorkflowFinancials(group.workflow, canReadQuotes) };
    });
  }
  if (!canReadQuotes) {
    result.workflow = redactWorkflowQuoteAmount(result.workflow);
    result.fulfillmentGroups = (result.fulfillmentGroups || []).map((group) => ({
      ...group,
      workflow: redactWorkflowQuoteAmount(group.workflow),
    }));
  }
  return result;
};

const redactWorkflowFinancials = (workflow, canReadQuotes) => {
  const safeWorkflow = { ...workflow };
  delete safeWorkflow.payment;
  return redactWorkflowQuoteAmount(safeWorkflow, canReadQuotes);
};

const redactWorkflowQuoteAmount = (workflow, canReadQuotes = false) => {
  if (!workflow?.siteVisitQuote || canReadQuotes) return workflow;
  const safeWorkflow = { ...workflow, siteVisitQuote: { ...workflow.siteVisitQuote } };
  delete safeWorkflow.siteVisitQuote.amount;
  return safeWorkflow;
};

const getOrdersForScheduleDate = async (date, session, excludedOrderId) => {
  const day = dateKey(date);
  if (!day) throw checkoutError("A valid schedule date is required.");
  const startOfDay = new Date(`${day}T00:00:00.000Z`);
  const endOfDay = new Date(`${day}T23:59:59.999Z`);
  const query = {
    status: { $ne: "CANCELLED" },
    $or: [
      { preferredDeliveryDate: { $gte: startOfDay, $lte: endOfDay } },
      { siteVisitDate: { $gte: startOfDay, $lte: endOfDay } },
      { installationDate: { $gte: startOfDay, $lte: endOfDay } },
      { "fulfillmentGroups.date": { $gte: startOfDay, $lte: endOfDay } },
    ],
  };
  if (excludedOrderId) query._id = { $ne: excludedOrderId };

  let request = Order.find(query)
    .select("preferredDeliveryDate preferredTimeSlotId preferredStartTime preferredEndTime siteVisitDate siteVisitTimeSlotId siteVisitStartTime siteVisitEndTime installationDate installationTimeSlotId installationStartTime installationEndTime fulfillmentGroups")
    .lean();
  if (session) request = request.session(session);
  return request;
};

const assertScheduleAvailable = async ({ date, timeSlotId, startTime, endTime, session, excludedOrderId }) => {
  const orders = await getOrdersForScheduleDate(date, session, excludedOrderId);
  const bookings = collectBookedIntervals(orders, dateKey(date));
  if (getConflictingBookings(bookings, timeSlotId, startTime, endTime).length) {
    throw checkoutError("The selected time slot has just been booked. Choose another slot.");
  }
};

const createOrderCheckout = async (req, res, draftPaymentOnly = false) => {
  const { customer: customerInput, address: addressInput, items } = req.body;
  const scheduleGroups = req.body.scheduleGroups;
  const checkoutSubmissionId = String(req.body.checkoutSubmissionId || "").trim();
  const requestedPaymentStatus = String(req.body.paymentStatus || "UNPAID").trim().toUpperCase();
  if (
    !customerInput ||
    !addressInput ||
    !Array.isArray(items) ||
    !items.length ||
    !Array.isArray(scheduleGroups) ||
    (!draftPaymentOnly && !scheduleGroups.length)
  ) {
    return errorResponse(res, "Customer, address, products, and schedules are required.", 400);
  }
  if (
    draftPaymentOnly &&
    (
      scheduleGroups.length ||
      requestedPaymentStatus !== "PARTIAL" ||
      !String(req.body.paymentMethod || "").trim() ||
      !/^[A-Za-z0-9._:-]{16,128}$/.test(checkoutSubmissionId)
    )
  ) {
    return errorResponse(res, "A valid partial-payment submission is required.", 400);
  }
  if (draftPaymentOnly) {
    const submissionFilter = {
      createdBy: req.user?.userId || null,
      checkoutSubmissionId,
    };
    const existingDraft = await Order.findOne(submissionFilter).lean();
    if (existingDraft) {
      return successResponse(
        res,
        {
          checkoutGroupId: existingDraft.checkoutGroupId,
          orders: [redactOrderForPermissions(existingDraft, req)],
        },
        "Partial payment was already submitted",
      );
    }
  }

  const session = await mongoose.startSession();
  let createdOrders = [];
  let checkoutGroupId;
  try {
    await ensureDefaultOrderStatuses();
    await session.withTransaction(async () => {
      createdOrders = [];
      checkoutGroupId = new mongoose.Types.ObjectId();
      let customer;
      if (customerInput.customerId) {
        if (!mongoose.isValidObjectId(customerInput.customerId)) throw checkoutError("Invalid customer.");
        customer = await Customer.findById(customerInput.customerId).session(session);
        if (!customer || customer.isActive === false) throw checkoutError("Customer was not found or is inactive.");
      } else {
        const customerCode = await generateCounter("customer", "CUS", { session });
        [customer] = await Customer.create([{
          fullName: customerInput.fullName,
          mobile: customerInput.mobile,
          alternateMobile: customerInput.alternateMobile,
          email: customerInput.email,
          notes: customerInput.notes,
          customerCode,
          createdBy: req.user?.userId || null,
        }], { session });
      }

      let address;
      if (addressInput.addressId) {
        if (!mongoose.isValidObjectId(addressInput.addressId)) throw checkoutError("Invalid address.");
        address = await Address.findOne({
          _id: addressInput.addressId,
          customer: customer._id,
          isActive: { $ne: false },
        }).session(session);
        if (!address) throw checkoutError("Address does not belong to this customer or is inactive.");
      } else {
        [address] = await Address.create([{
          ...addressInput,
          customer: customer._id,
          createdBy: req.user?.userId || null,
        }], { session });
      }

      const timeSlotIds = [];
      const technicianIds = [];
      if (req.body.technicianId) {
        if (!mongoose.isValidObjectId(req.body.technicianId)) {
          throw checkoutError("Invalid technician.");
        }
        technicianIds.push(req.body.technicianId);
      }
      for (const group of scheduleGroups) {
        if (!group?.key || !["DELIVERY", "SITE_VISIT"].includes(group.type)) {
          throw checkoutError("Each schedule must have a unique key and a valid type.");
        }
        const technicianId = group.technicianId || req.body.technicianId || null;
        if (technicianId) {
          if (!mongoose.isValidObjectId(technicianId)) throw checkoutError("Invalid technician.");
          technicianIds.push(technicianId);
        }
        if (!mongoose.isValidObjectId(group.timeSlotId)) {
          throw checkoutError("Each schedule requires a valid date and time slot.");
        }
        timeSlotIds.push(group.timeSlotId);
      }

      const productIds = [];
      const variantIds = [];
      for (const inputItem of items) {
        const quantity = Number(inputItem.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
          throw checkoutError("Product quantity must be an integer between 1 and 10.");
        }
        if (
          !mongoose.isValidObjectId(inputItem.productId) ||
          (inputItem.variantId && !mongoose.isValidObjectId(inputItem.variantId))
        ) {
          throw checkoutError("Each product requires a valid product and, when selected, a valid variant.");
        }
        productIds.push(inputItem.productId);
        if (inputItem.variantId) variantIds.push(inputItem.variantId);
      }

      const [timeSlots, products, variants, technicians, orderStatuses, pricings] = await Promise.all([
        timeSlotIds.length
          ? TimeSlot.find({ _id: { $in: timeSlotIds }, isActive: { $ne: false } }).session(session).lean()
          : [],
        productIds.length
          ? Product.find({ _id: { $in: productIds }, isActive: { $ne: false } }).session(session).lean()
          : [],
        variantIds.length
          ? ProductVariant.find({ _id: { $in: variantIds }, isActive: { $ne: false } }).session(session).lean()
          : [],
        technicianIds.length
          ? Technician.find({ _id: { $in: technicianIds } }).session(session).lean()
          : [],
        OrderStatus.find({
          code: { $in: ["DRAFT", "SITE_VISIT_PENDING", "ASSIGNED", "PENDING"] },
          isActive: { $ne: false },
        }).session(session).lean(),
        variantIds.length
          ? ProductPricing.find({ productVariantId: { $in: variantIds }, isActive: { $ne: false } })
              .sort({ createdAt: -1 })
              .session(session)
              .lean()
          : [],
      ]);

      const taxIds = [...new Set(pricings.map((p) => p.taxId).filter(Boolean).map(String))];
      const taxes = taxIds.length
        ? await Tax.find({ _id: { $in: taxIds }, isActive: { $ne: false } }).session(session).lean()
        : [];

      const timeSlotById = new Map(timeSlots.map((t) => [String(t._id), t]));
      const productById = new Map(products.map((p) => [String(p._id), p]));
      const variantById = new Map(variants.map((v) => [String(v._id), v]));
      const technicianById = new Map(technicians.map((t) => [String(t._id), t]));
      const statusByCode = new Map(orderStatuses.map((s) => [s.code, s]));
      const pricingByVariantId = new Map();
      for (const p of pricings) {
        const key = String(p.productVariantId);
        const current = pricingByVariantId.get(key);
        if (!current || (!current.taxId && p.taxId)) pricingByVariantId.set(key, p);
      }
      const taxById = new Map(taxes.map((t) => [String(t._id), t]));

      const groupsByKey = new Map();
      for (const group of scheduleGroups) {
        if (groupsByKey.has(group.key)) {
          throw checkoutError("Each schedule must have a unique key and a valid type.");
        }
        const technicianId = group.technicianId || req.body.technicianId || null;
        const groupDateKey = dateKey(group.date);
        if (!groupDateKey) {
          throw checkoutError("Each schedule requires a valid date and time slot.");
        }
        const timeSlot = timeSlotById.get(String(group.timeSlotId));
        if (!timeSlot) throw checkoutError("A selected time slot is no longer available.");
        if (!isValidOrderInterval(timeSlot, group.startTime, group.endTime)) {
          throw checkoutError(`Each order schedule must be a ${ORDER_DURATION_MINUTES}-minute interval within its configured time window.`);
        }
        const scheduleDate = new Date(`${groupDateKey}T00:00:00.000Z`);
        await assertScheduleAvailable({
          date: scheduleDate,
          timeSlotId: timeSlot._id,
          startTime: group.startTime,
          endTime: group.endTime,
          session,
        });
        groupsByKey.set(group.key, {
          key: group.key,
          type: group.type,
          date: scheduleDate,
          timeSlotId: timeSlot._id,
          startTime: group.startTime,
          endTime: group.endTime,
          technicianId,
          status: "SCHEDULED",
        });
      }

      const orderItems = [];
      const selectedProducts = [];
      const requiredSkillIdsByGroup = new Map();

      for (const inputItem of items) {
        const quantity = Number(inputItem.quantity);
        const product = productById.get(String(inputItem.productId));
        if (!product) throw checkoutError("A selected product or variant is unavailable.");
        selectedProducts.push(product);
        if (product.requiresSiteVisit && quantity !== 1) {
          throw checkoutError("A product that requires a site visit must have a quantity of 1.");
        }

        const rawVariant = inputItem.variantId ? variantById.get(String(inputItem.variantId)) : null;
        const variant = rawVariant && String(rawVariant.productId) === String(inputItem.productId) ? rawVariant : null;
        if (inputItem.variantId && !variant) {
          throw checkoutError("A selected product or variant is unavailable.");
        }
        if (!variant) {
          const [hasActiveAttributes, hasActiveVariants] = await Promise.all([
            ProductAttribute.exists({ productId: product._id, isActive: { $ne: false } }).session(session),
            ProductVariant.exists({ productId: product._id, isActive: { $ne: false } }).session(session),
          ]);
          if (!product.requiresSiteVisit || hasActiveAttributes || hasActiveVariants) {
            throw checkoutError("Select an active variant for this product.");
          }
        }
        const expectedGroupType = product.requiresSiteVisit ? "SITE_VISIT" : "DELIVERY";
        const scheduleGroupKey = draftPaymentOnly
          ? expectedGroupType
          : inputItem.scheduleGroupKey;
        if (draftPaymentOnly) {
          if (product.requiresSiteVisit) {
            throw checkoutError("Site-visit products cannot take payment before a quote is approved.");
          }
          groupsByKey.set(scheduleGroupKey, { key: scheduleGroupKey, type: expectedGroupType });
        } else {
          const group = groupsByKey.get(scheduleGroupKey);
          if (!group || group.type !== expectedGroupType) {
            throw checkoutError(`The ${product.productName} item needs a ${expectedGroupType.toLowerCase().replace("_", " ")} schedule.`);
          }
        }
        const groupRequiredSkills = requiredSkillIdsByGroup.get(scheduleGroupKey) || new Set();
        for (const skillId of variant?.skillIds || []) {
          groupRequiredSkills.add(String(skillId?._id || skillId));
        }
        requiredSkillIdsByGroup.set(scheduleGroupKey, groupRequiredSkills);
        const pricing = product.requiresSiteVisit
          ? null
          : pricingByVariantId.get(String(variant._id)) || null;

        let unitPrice = 0;
        let lineTax = 0;
        const pricePending = Boolean(product.requiresSiteVisit);
        if (!pricing && !pricePending) {
          throw checkoutError(`No active price is configured for ${product.productName}.`);
        }
        if (pricing) {
          unitPrice = money(pricing.price);
          const tax = pricing.taxId ? taxById.get(String(pricing.taxId)) || null : null;
          if (pricing.taxId && !tax) throw checkoutError(`Tax configuration for ${product.productName} is unavailable.`);
          const taxRate = Number(tax?.cgstRate || 0) + Number(tax?.sgstRate || 0);
          lineTax = money(unitPrice * quantity * taxRate / 100);
        }

        const lineSubtotal = money(unitPrice * quantity);
        orderItems.push({
          productId: product._id,
          ...(variant ? { variantId: variant._id } : {}),
          scheduleGroupKey,
          quantity,
          unitPrice,
          taxAmount: lineTax,
          totalAmount: money(lineSubtotal + lineTax),
          pricePending,
        });
      }
      if (hasStandaloneSiteVisitConflict(selectedProducts)) {
        throw checkoutError("Please book this product separately because it requires a site visit.");
      }

      if (groupsByKey.size !== new Set(orderItems.map((item) => item.scheduleGroupKey)).size) {
        throw checkoutError("Remove schedules that are not assigned to a cart item.");
      }

      const deliveryGroup = [...groupsByKey.values()].find((group) => group.type === "DELIVERY");
      const siteVisitGroup = [...groupsByKey.values()].find((group) => group.type === "SITE_VISIT");

      for (const group of groupsByKey.values()) {
        if (!group.technicianId) continue;
        const tech = technicianById.get(String(group.technicianId));
        if (!tech || tech.isActive === false) throw checkoutError("Selected technician was not found or is inactive.");
        if (tech.isAvailable === false) throw checkoutError(`${tech.name} is currently unavailable.`);
        const technicianSkills = new Set((tech.skillIds || []).map((skillId) => String(skillId?._id || skillId)));
        const requiredSkillIds = requiredSkillIdsByGroup.get(group.key) || new Set();
        if ([...requiredSkillIds].some((skillId) => !technicianSkills.has(skillId))) {
          const scheduleLabel = group.type === "SITE_VISIT" ? "site visit" : "delivery";
          throw checkoutError(`${tech.name} does not have all skills required for this ${scheduleLabel}.`);
        }
        group.technicianId = tech._id;
      }

      const ordersByType = groupOrderBuckets(groupsByKey, orderItems);

      const requestedDiscount = money(Number(req.body.discountAmount) || 0);
      const initialAmount = money(Number(req.body.amountReceived) || 0);
      const pricedCheckoutTotal = money(
        ordersByType.reduce((sum, bucket) => sum + bucket.subtotal + bucket.taxAmount, 0),
      );
      if (requestedDiscount < 0 || requestedDiscount > pricedCheckoutTotal) {
        throw checkoutError("Discount cannot exceed the priced order total.");
      }
      const checkoutTotal = money(pricedCheckoutTotal - requestedDiscount);
      if (!["UNPAID", "PARTIAL", "PAID"].includes(requestedPaymentStatus)) {
        throw checkoutError("Choose a valid payment timing.");
      }
      if (initialAmount < 0 || initialAmount > checkoutTotal) {
        throw checkoutError("Initial payment cannot exceed the priced order total.");
      }
      if (draftPaymentOnly && !isValidPartialPayment(initialAmount, checkoutTotal)) {
        throw checkoutError("Partial payment must be greater than zero and less than the total payable.");
      }
      if (!draftPaymentOnly && requestedPaymentStatus === "UNPAID" && initialAmount !== 0) {
        throw checkoutError("Pay later cannot include an initial payment.");
      }
      if (!draftPaymentOnly && requestedPaymentStatus === "PAID" && initialAmount !== checkoutTotal) {
        throw checkoutError("Pay now requires the full payable amount.");
      }
      if (!draftPaymentOnly && requestedPaymentStatus === "PARTIAL" && !isValidPartialPayment(initialAmount, checkoutTotal)) {
        throw checkoutError("Partial payment must be greater than zero and less than the total payable.");
      }

      const pricedBuckets = ordersByType.filter((bucket) => bucket.subtotal + bucket.taxAmount > 0);
      const discountByType = new Map();
      let remainingDiscount = requestedDiscount;
      pricedBuckets.forEach((bucket, index) => {
        const bucketTotal = bucket.subtotal + bucket.taxAmount;
        const discountForBucket = index === pricedBuckets.length - 1
          ? remainingDiscount
          : Math.min(remainingDiscount, money((requestedDiscount * bucketTotal) / pricedCheckoutTotal));
        discountByType.set(bucket.type, money(discountForBucket));
        remainingDiscount = money(remainingDiscount - discountForBucket);
      });

      const initialPaymentByType = allocateCheckoutPayment(ordersByType, initialAmount);
      for (const bucket of ordersByType) {
        const uniqueAssignedTechnicians = new Map(
          bucket.groups
            .filter((group) => group.technicianId)
            .map((group) => [String(group.technicianId), group.technicianId]),
        );
        const technicianId = uniqueAssignedTechnicians.size === 1
          ? [...uniqueAssignedTechnicians.values()][0]
          : null;
        const hasTechnicianAssignment = uniqueAssignedTechnicians.size > 0;
        const initialStatusCode = draftPaymentOnly
          ? "DRAFT"
          : bucket.type === "SITE_VISIT"
            ? "SITE_VISIT_PENDING"
            : hasTechnicianAssignment
              ? "ASSIGNED"
              : "PENDING";
        const initialStatusRecord = statusByCode.get(initialStatusCode);
        if (!initialStatusRecord) {
          throw checkoutError(`Order status "${initialStatusCode}" is not configured.`);
        }
        const initialStatus = initialStatusRecord.code;
        const orderNumber = await generateCounter("order", "ORD", { session });
        const now = new Date();
        const persistedGroups = draftPaymentOnly ? [] : bucket.groups.map((group) => {
          const groupStatus = group.type === "SITE_VISIT"
            ? "SITE_VISIT_PENDING"
            : group.technicianId
              ? "ASSIGNED"
              : "PENDING";
          return {
            ...group,
            status: groupStatus,
            statusHistory: [{
              status: groupStatus,
              changedAt: now,
              changedBy: req.user?.userId || null,
              note: group.technicianId ? "Order placed and technician assigned" : "Order placed",
            }],
          };
        });
        const subtotal = bucket.subtotal;
        const taxAmount = bucket.taxAmount;
        const discountAmount = discountByType.get(bucket.type) || 0;
        const totalAmount = draftPaymentOnly
          ? money(subtotal + taxAmount)
          : money(subtotal + taxAmount - discountAmount);
        const payableAmount = money(subtotal + taxAmount - discountAmount);
        const paidForOrder = initialPaymentByType.get(bucket.type) || 0;
        const [createdOrder] = await Order.create([{
          orderNumber,
          checkoutGroupId,
          ...(draftPaymentOnly ? { checkoutSubmissionId } : {}),
          customerId: customer._id,
          addressId: address._id,
          technicianId,
          items: bucket.items,
          fulfillmentGroups: persistedGroups,
          subtotal,
          taxAmount,
          discountAmount,
          totalAmount,
          preferredDeliveryDate: deliveryGroup?.date && bucket.type === "DELIVERY" ? deliveryGroup.date : null,
          preferredTimeSlotId: bucket.type === "DELIVERY" ? deliveryGroup?.timeSlotId : undefined,
          preferredStartTime: bucket.type === "DELIVERY" ? deliveryGroup?.startTime || null : null,
          preferredEndTime: bucket.type === "DELIVERY" ? deliveryGroup?.endTime || null : null,
          requiresSiteVisit: bucket.type === "SITE_VISIT",
          siteVisitDate: bucket.type === "SITE_VISIT" ? siteVisitGroup?.date || null : null,
          siteVisitTimeSlotId: bucket.type === "SITE_VISIT" ? siteVisitGroup?.timeSlotId : undefined,
          siteVisitStartTime: bucket.type === "SITE_VISIT" ? siteVisitGroup?.startTime || null : null,
          siteVisitEndTime: bucket.type === "SITE_VISIT" ? siteVisitGroup?.endTime || null : null,
          siteVisitStatus: bucket.type === "SITE_VISIT" ? "PENDING" : null,
          status: initialStatus,
          statusHistory: [{
            status: initialStatus,
            changedAt: now,
            changedBy: req.user?.userId || null,
            note: draftPaymentOnly
              ? "Partial payment submitted; scheduling pending"
              : hasTechnicianAssignment
                ? "Order placed and technician assigned"
                : "Order placed",
          }],
          paymentMethod: req.body.paymentMethod || null,
          paymentStatus: "PENDING",
          amountReceived: 0,
          paidAmount: 0,
          balanceAmount: Math.max(0, money(payableAmount - paidForOrder)),
          transactionRef: paidForOrder > 0 ? req.body.transactionRef || null : null,
          notes: req.body.notes || null,
          createdBy: req.user?.userId || null,
        }], { session });

        if (paidForOrder > 0) {
          const [initialPayment] = await Payment.create([{
            orderId: createdOrder._id,
            customerId: customer._id,
            paymentMethod: req.body.paymentMethod || "CASH",
            paymentType: paidForOrder >= totalAmount ? "FULL" : "PARTIAL",
            amount: money(paidForOrder),
            installmentNumber: 1,
            transactionReference: req.body.transactionRef || null,
            status: "PAID",
            paidAt: now,
            createdBy: req.user?.userId || null,
            paymentNumber: await generateCounter("payment", "PAY", { session }),
          }], { session });
          const paid = money(initialPayment.amount);
          createdOrder.paymentStatus = paid >= payableAmount ? "PAID" : "PENDING";
          createdOrder.amountReceived = paid;
          createdOrder.paidAmount = paid;
          createdOrder.balanceAmount = Math.max(0, money(payableAmount - paid));
          await createdOrder.save({ session });
        }
        createdOrders.push(createdOrder);
      }
    });

    return successResponse(
      res,
      {
        checkoutGroupId,
        orders: createdOrders.map((order) =>
          redactOrderForPermissions(order.toObject(), req),
        ),
      },
      draftPaymentOnly ? "Partial payment submitted" : "Orders created successfully",
      201,
    );
  } catch (error) {
    if (draftPaymentOnly && error.code === 11000) {
      const existingDraft = await Order.findOne({
        createdBy: req.user?.userId || null,
        checkoutSubmissionId,
      }).lean();
      if (existingDraft) {
        return successResponse(
          res,
          {
            checkoutGroupId: existingDraft.checkoutGroupId,
            orders: [redactOrderForPermissions(existingDraft, req)],
          },
          "Partial payment was already submitted",
        );
      }
    }
    const statusCode = error.statusCode || (["ValidationError", "CastError"].includes(error.name) ? 400 : 500);
    return errorResponse(res, error.message || "Unable to complete checkout.", statusCode);
  } finally {
    await session.endSession();
  }
};

const createOrderDraftPayment = (req, res) => createOrderCheckout(req, res, true);

const createOrder = async (req, res) => {
  try {
    const generatedCode = await generateCounter("order", "ORD");
    const item = await Order.create({
      ...req.body,
      orderNumber: generatedCode,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, redactOrderForPermissions(item.toObject(), req), "Order created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getOrders = async (req, res) => {
  try {
    if (req.query.view === "list" || req.query.view === "calendar") {
      return getOrderReadModel(req, res, req.query.view);
    }
    await ensureDefaultOrderStatuses();
    const definitions = await OrderStatus.find({ isActive: { $ne: false } })
      .sort({ displayOrder: 1, code: 1 })
      .lean();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;
    const customerId = String(req.query.customerId || "").trim();
    if (customerId && !mongoose.isValidObjectId(customerId)) {
      return errorResponse(res, "Invalid customer filter.", 400);
    }
    const filter = getOrderScopeFilter(req);
    if (customerId) filter.customerId = customerId;
    let orderQuery = Order.find(filter)
      .populate("customerId", "fullName mobile")
      .populate("items.productId", "productName productCode")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    if (req.isTechnician) orderQuery = orderQuery.populate("addressId");
    else if (hasPermission(req.role, "CUSTOMER_ADDRESSES", "canView")) {
      orderQuery = orderQuery.populate("addressId");
    }
    const items = await orderQuery.lean();
    const orderIds = items.map((item) => item._id);
    const canReadPayments = hasPermission(req.role, "PAYMENTS", "canView");
    const payments = canReadPayments
      ? await Payment.find({ orderId: { $in: orderIds } }).lean()
      : [];
    const paymentsByOrder = new Map();
    for (const payment of payments) {
      const key = String(payment.orderId);
      if (!paymentsByOrder.has(key)) paymentsByOrder.set(key, []);
      paymentsByOrder.get(key).push(payment);
    }
    const workflowItems = await Promise.all(items.map(async (item) => {
      const scopedItem = req.isTechnician
        ? scopeOrderToTechnician(item, req.technicianId)
        : item;
      const orderPayments = paymentsByOrder.get(String(item._id)) || [];
      const primaryGroup = req.isTechnician ? scopedItem.fulfillmentGroups[0] : null;
      const workflow = await getWorkflowSnapshot(scopedItem, {
        payments: orderPayments,
        permissions: req.role?.permissions,
        definitions,
        ...(primaryGroup
          ? {
              flow: primaryGroup.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER",
              group: primaryGroup,
            }
          : {}),
      });
      const fulfillmentGroups = (scopedItem.fulfillmentGroups || []).map((group) => ({
        ...group,
        workflow: workflow.fulfillmentGroups.find((entry) => entry.key === group.key && entry.type === group.type)?.workflow || null,
      }));
      const orderWorkflow = primaryGroup
        ? fulfillmentGroups.find((group) => group.key === primaryGroup.key)?.workflow || workflow
        : workflow;
      const result = {
        ...scopedItem,
        fulfillmentGroups,
        refundStatus: resolveRefundStatus(scopedItem),
        workflow: orderWorkflow,
        paymentDisplayStatus: orderWorkflow?.payment?.displayStatus || null,
      };
      return redactOrderForPermissions(result, req);
    }));
    return successResponse(res, workflowItems, "Orders fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

// Read-only projections for list/calendar screens. Full order reads below are
// intentionally preserved for tracking, payments, assignment, and site visits.
const getOrderReadModel = async (req, res, view) => {
  try {
    await ensureDefaultOrderStatuses();
    const definitions = await OrderStatus.find({ isActive: { $ne: false } })
      .sort({ displayOrder: 1, code: 1 })
      .lean();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;
    const filter = getOrderScopeFilter(req);
    const customerId = String(req.query.customerId || "").trim();
    if (customerId) {
      if (!mongoose.isValidObjectId(customerId)) return errorResponse(res, "Invalid customer filter.", 400);
      filter.customerId = customerId;
    }

    if (view === "calendar") {
      const from = req.query.from ? new Date(req.query.from) : null;
      const to = req.query.to ? new Date(req.query.to) : null;
      if (from && !Number.isNaN(from.getTime()) && to && !Number.isNaN(to.getTime())) {
        filter.$or = [
          { siteVisitDate: { $gte: from, $lt: to } },
          { installationDate: { $gte: from, $lt: to } },
          { preferredDeliveryDate: { $gte: from, $lt: to } },
          { "fulfillmentGroups.date": { $gte: from, $lt: to } },
        ];
      }
    }

    let orderQuery = Order.find(filter)
      .select("orderNumber customerId addressId items status refundStatus paymentStatus totalAmount subtotal taxAmount discountAmount amountReceived paidAmount balanceAmount createdAt preferredDeliveryDate preferredTimeSlotId preferredStartTime preferredEndTime siteVisitDate siteVisitTimeSlotId siteVisitStartTime siteVisitEndTime siteVisitStatus installationDate installationTimeSlotId installationStartTime installationEndTime requiresSiteVisit technicianId fulfillmentGroups workflowVersion")
      .populate("customerId", "fullName mobile email")
      .populate("items.productId", "productName productCode hsnSac")
      .populate({ path: "items.variantId", populate: [{ path: "variantCombination.attributeId", select: "attributeName" }, { path: "variantCombination.valueId", select: "value" }] })
      .populate("preferredTimeSlotId")
      .populate("siteVisitTimeSlotId")
      .populate("installationTimeSlotId")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    if (view === "calendar" && hasPermission(req.role, "CUSTOMER_ADDRESSES", "canView")) orderQuery = orderQuery.populate("addressId");

    const items = await orderQuery.lean();
    const rows = await Promise.all(items.map(async (item) => {
      const scopedItem = req.isTechnician ? scopeOrderToTechnician(item, req.technicianId) : item;
      const workflow = await getWorkflowSnapshot(scopedItem, { definitions, permissions: req.role?.permissions });
      return redactOrderForPermissions({ ...scopedItem, refundStatus: resolveRefundStatus(scopedItem), paymentDisplayStatus: workflow?.payment?.displayStatus || null, workflow, fulfillmentGroups: (scopedItem.fulfillmentGroups || []).map((group) => ({ ...group, workflow: workflow.fulfillmentGroups.find((entry) => entry.key === group.key && entry.type === group.type)?.workflow || null })) }, req);
    }));
    return successResponse(res, rows, `${view === "calendar" ? "Calendar" : "Order list"} fetched successfully`);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getOrderById = async (req, res) => {
  try {
    const item = await Order.findById(req.params.id)
      .populate("customerId", "fullName mobile email")
      .populate("addressId")
      .populate("technicianId", "name")
      .populate("fulfillmentGroups.technicianId", "name")
      .populate("items.productId", "productName productCode hsnSac imageUrl requiresSiteVisit")
      .populate("items.variantId", "skillIds")
      .lean();
    if (!item) return errorResponse(res, "Order not found", 404);
    if (req.isTechnician && !isAssignedToTechnician(item, req.technicianId)) {
      return errorResponse(res, "Order not found", 404);
    }
    const scopedItem = req.isTechnician
      ? scopeOrderToTechnician(item, req.technicianId)
      : item;
    const taxSnapshotOrder = await addTaxSnapshotToOrderItems(scopedItem);
    const canReadPayments = hasPermission(req.role, "PAYMENTS", "canView");
    const payments = canReadPayments
      ? await Payment.find({ orderId: item._id }).sort({ installmentNumber: 1, createdAt: 1 }).lean()
      : [];
    const reconciled = await reconcileOrderPaymentState(taxSnapshotOrder, payments);
    const primaryGroup = req.isTechnician ? scopedItem.fulfillmentGroups[0] : null;
    const workflow = await getWorkflowSnapshot(reconciled, {
      payments,
      permissions: req.role?.permissions,
      ...(primaryGroup
        ? {
            flow: primaryGroup.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER",
            group: primaryGroup,
          }
        : {}),
    });
    const fulfillmentGroups = (reconciled.fulfillmentGroups || []).map((group) => ({
      ...group,
      workflow: workflow.fulfillmentGroups.find((entry) => entry.key === group.key && entry.type === group.type)?.workflow || null,
    }));
    const primaryWorkflow = primaryGroup
      ? fulfillmentGroups.find((group) => group.key === primaryGroup.key)?.workflow || workflow
      : workflow;
    const result = redactOrderForPermissions(
      { ...reconciled, fulfillmentGroups, refundStatus: resolveRefundStatus(reconciled), payments, workflow: primaryWorkflow, paymentDisplayStatus: primaryWorkflow?.payment?.displayStatus || null },
      req,
    );
    return successResponse(res, result, "Order fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getOrderSummary = async (req, res) => {
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const todayStart = new Date(`${today}T00:00:00.000+05:30`);
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

    const [summary] = await Order.aggregate([
      {
        $match: {
          ...getOrderScopeFilter(req),
          isActive: { $ne: false },
        },
      },
      {
        $facet: {
          counts: [
            {
              $group: {
                _id: null,
                pendingOrders: {
                  $sum: {
                    $cond: [
                      { $not: [{ $in: [{ $toUpper: { $ifNull: ["$status", ""] } }, ["COMPLETED", "CANCELLED"]] }] },
                      1,
                      0,
                    ],
                  },
                },
                completedOrders: {
                  $sum: {
                    $cond: [
                      { $eq: [{ $toUpper: { $ifNull: ["$status", ""] } }, "COMPLETED"] },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          todayOrders: [
            { $match: { createdAt: { $gte: todayStart, $lt: todayEnd } } },
            { $sort: { createdAt: -1 } },
            {
              $project: {
                orderNumber: 1,
                customerId: 1,
                addressId: 1,
                status: 1,
                totalAmount: 1,
                discountAmount: 1,
                technicianId: 1,
                requiresSiteVisit: 1,
                siteVisitStatus: 1,
                siteVisitDate: 1,
                siteVisitTimeSlotId: 1,
                siteVisitStartTime: 1,
                siteVisitEndTime: 1,
                installationDate: 1,
                installationTimeSlotId: 1,
                installationStartTime: 1,
                installationEndTime: 1,
                preferredDeliveryDate: 1,
                preferredTimeSlotId: 1,
                preferredStartTime: 1,
                preferredEndTime: 1,
                fulfillmentGroups: 1,
                items: 1,
                createdAt: 1,
              },
            },
          ],
        },
      },
    ]);

    const counts = summary?.counts?.[0] || { pendingOrders: 0, completedOrders: 0 };
    const todayOrders = await Order.populate(summary?.todayOrders || [], [
      { path: "customerId", select: "fullName mobile" },
      { path: "technicianId", select: "name" },
      { path: "fulfillmentGroups.technicianId", select: "name" },
    ]);

    return successResponse(res, {
      kpis: {
        ordersToday: todayOrders.length,
        pendingOrders: counts.pendingOrders,
        completedOrders: counts.completedOrders,
      },
      todayOrders: todayOrders.map((order) => {
        const scopedOrder = req.isTechnician
          ? scopeOrderToTechnician(order, req.technicianId)
          : order;
        return redactOrderForPermissions(scopedOrder, req);
      }),
    }, "Order summary fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateOrder = async (req, res) => {
  try {
    const existing = await Order.findById(req.params.id);
    if (!existing) return errorResponse(res, "Order not found", 404);
    const expectedVersion = req.body?.expectedVersion ?? req.headers["if-match"];
    if (expectedVersion !== undefined && Number(expectedVersion) !== Number(existing.workflowVersion || 0)) {
      return errorResponse(res, "The order changed in another session. Refresh and try again.", 409);
    }
    if (req.body?.refundStatus !== undefined) {
      const requestFields = Object.keys(req.body || {}).filter(
        (field) => field !== "expectedVersion",
      );
      const requestedRefundStatus = String(req.body.refundStatus || "")
        .trim()
        .toUpperCase();
      if (requestFields.length !== 1 || requestFields[0] !== "refundStatus") {
        return errorResponse(res, "Refund status must be updated separately.", 400);
      }
      if (!["PENDING", "PROCESSED"].includes(requestedRefundStatus)) {
        return errorResponse(res, "Invalid refund status.", 400);
      }
      if (String(existing.status || "").toUpperCase() !== "CANCELLED") {
        return errorResponse(res, "Refunds can only be processed for cancelled orders.", 400);
      }
      const payments = await Payment.find({ orderId: existing._id }).lean();
      if (getOrderPaidAmount(existing, payments) <= 0) {
        return errorResponse(res, "A refund requires a recorded payment.", 400);
      }
      const currentRefundStatus = resolveRefundStatus(existing);
      if (requestedRefundStatus === currentRefundStatus) {
        return successResponse(
          res,
          redactOrderForPermissions(existing.toObject(), req),
          "Refund status is unchanged",
        );
      }
      if (currentRefundStatus !== "PENDING" || requestedRefundStatus !== "PROCESSED") {
        return errorResponse(res, "Only a pending refund can be processed.", 400);
      }
      const versionFilter = expectedVersion === undefined
        ? { _id: req.params.id }
        : Number(expectedVersion) === 0
          ? { _id: req.params.id, $or: [{ workflowVersion: 0 }, { workflowVersion: { $exists: false } }] }
          : { _id: req.params.id, workflowVersion: Number(expectedVersion) };
      const item = await Order.findOneAndUpdate(
        versionFilter,
        {
          $set: {
            refundStatus: requestedRefundStatus,
            updatedBy: req.user?.userId || null,
          },
          $inc: { workflowVersion: 1 },
        },
        { new: true, runValidators: true },
      );
      if (!item) return errorResponse(res, "The order changed in another session. Refresh and try again.", 409);
      return successResponse(
        res,
        redactOrderForPermissions(item.toObject(), req),
        "Refund status updated successfully",
      );
    }
    if (["COMPLETED", "CANCELLED"].includes(String(existing.status || "").toUpperCase())) {
      return errorResponse(res, "A completed or cancelled order cannot be changed.", 400);
    }
    if (
      String(existing.status || "").toUpperCase() === "PAYMENT_PENDING" ||
      String(existing.siteVisitStatus || "").toUpperCase() === "PAYMENT_PENDING" ||
      (existing.fulfillmentGroups || []).some(
        (group) => String(group.status || "").toUpperCase() === "PAYMENT_PENDING",
      )
    ) {
      await reconcileOrderPaymentState(existing);
    }
    const scheduleFields = ["date", "timeSlotId", "startTime", "endTime"];
    const hasScheduleUpdate = scheduleFields.some((field) => req.body[field] !== undefined);
    const protectedFields = [
      "totalAmount",
      "subtotal",
      "taxAmount",
      "discountAmount",
      "roundOffAmount",
      "paymentStatus",
      "paidAmount",
      "amountReceived",
      "balanceAmount",
      "siteVisitReport",
      "siteVisitStatus",
      "fulfillmentGroups",
      "items",
      "technicianId",
      "statusHistory",
    ];
    const requestFields = Object.keys(req.body || {});
    const protectedField = requestFields.find((field) =>
      protectedFields.some((protectedName) =>
        field === protectedName ||
        field.startsWith(`${protectedName}.`) ||
        field.startsWith(`${protectedName}[`),
      ) && !(
        field === "technicianId" &&
        hasScheduleUpdate &&
        String(existing.status || "").toUpperCase() === "DRAFT"
      ),
    );
    if (protectedField) {
      return errorResponse(res, `${protectedField} can only be changed through its dedicated workflow.`, 400);
    }
    if (requestFields.some((field) => field.startsWith("$"))) {
      return errorResponse(res, "Database update operators are not accepted.", 400);
    }

    const updatePayload = { ...req.body, updatedBy: req.user?.userId || null };
    delete updatePayload.expectedVersion;
    if (hasScheduleUpdate) {
      if (scheduleFields.some((field) => !req.body[field])) {
        return errorResponse(res, "A schedule requires a date, time slot, start time, and end time.", 400);
      }
      if (!mongoose.isValidObjectId(req.body.timeSlotId) || !dateKey(req.body.date)) {
        return errorResponse(res, "A valid schedule date and time slot are required.", 400);
      }

      const timeSlot = await TimeSlot.findOne({
        _id: req.body.timeSlotId,
        isActive: { $ne: false },
      }).lean();
      if (!timeSlot) return errorResponse(res, "The selected time slot is no longer available.", 400);
      if (!isValidOrderInterval(timeSlot, req.body.startTime, req.body.endTime)) {
        return errorResponse(res, "Order schedules must be 120-minute intervals within the configured time window.", 400);
      }

      const scheduleDate = new Date(`${dateKey(req.body.date)}T00:00:00.000Z`);
      await assertScheduleAvailable({
        date: scheduleDate,
        timeSlotId: timeSlot._id,
        startTime: req.body.startTime,
        endTime: req.body.endTime,
        excludedOrderId: existing._id,
      });

      let selectedTechnician = null;
      if (req.body.technicianId) {
        if (!mongoose.isValidObjectId(req.body.technicianId)) {
          return errorResponse(res, "A valid technician is required.", 400);
        }
        selectedTechnician = await Technician.findById(req.body.technicianId).lean();
        if (!selectedTechnician || selectedTechnician.isActive === false) {
          return errorResponse(res, "Selected technician was not found or is inactive.", 400);
        }
        if (selectedTechnician.isAvailable === false) {
          return errorResponse(res, `${selectedTechnician.name} is currently unavailable.`, 400);
        }
        const variantIds = (existing.items || [])
          .map((item) => item.variantId?._id || item.variantId)
          .filter(Boolean);
        const variants = variantIds.length
          ? await ProductVariant.find({ _id: { $in: variantIds } })
              .select("skillIds")
              .lean()
          : [];
        const requiredSkillIds = new Set(
          variants.flatMap((variant) =>
            (variant.skillIds || []).map((skillId) => String(skillId?._id || skillId)),
          ),
        );
        const technicianSkillIds = new Set(
          (selectedTechnician.skillIds || []).map((skillId) => String(skillId?._id || skillId)),
        );
        if ([...requiredSkillIds].some((skillId) => !technicianSkillIds.has(skillId))) {
          return errorResponse(res, `${selectedTechnician.name} does not have all skills required for this order.`, 400);
        }
        updatePayload.technicianId = selectedTechnician._id;
      }

      const scheduleType = getOrderScheduleType(existing);
      const fulfillmentGroups = (existing.fulfillmentGroups || [])
        .filter((group) => scheduleType !== "SITE_VISIT" || group.type !== "DELIVERY")
        .map((group) => (typeof group.toObject === "function" ? group.toObject() : { ...group }));
      const currentVisitStatus = [
        existing.siteVisitStatus,
        fulfillmentGroups.find((entry) => entry.type === "SITE_VISIT")?.status,
      ].find(
        (status) =>
          status &&
          !["PENDING", "SCHEDULED", "SITE_VISIT_PENDING"].includes(String(status).toUpperCase()),
      );
      const nextSiteVisitStatus = currentVisitStatus || "SCHEDULED";
      let group = fulfillmentGroups.find((entry) => entry.type === scheduleType);
      if (!group) {
        group = {
          key: existing.items?.find((item) => item.scheduleGroupKey)?.scheduleGroupKey || scheduleType,
          type: scheduleType,
          status: "SCHEDULED",
        };
        fulfillmentGroups.push(group);
      }
      Object.assign(group, {
        date: scheduleDate,
        timeSlotId: timeSlot._id,
        startTime: req.body.startTime,
        endTime: req.body.endTime,
        status: selectedTechnician ? "ASSIGNED" : "SCHEDULED",
      });
      if (selectedTechnician) {
        group.technicianId = selectedTechnician._id;
        group.statusHistory = [
          ...(group.statusHistory || []),
          {
            status: "ASSIGNED",
            changedAt: new Date(),
            changedBy: req.user?.userId || null,
            note: "Draft scheduled and technician assigned",
          },
        ];
      }

      updatePayload.fulfillmentGroups = fulfillmentGroups;
      if (scheduleType === "SITE_VISIT") {
        Object.assign(updatePayload, {
          siteVisitDate: scheduleDate,
          siteVisitTimeSlotId: timeSlot._id,
          siteVisitStartTime: req.body.startTime,
          siteVisitEndTime: req.body.endTime,
          siteVisitStatus: nextSiteVisitStatus,
        });
      } else {
        Object.assign(updatePayload, {
          preferredDeliveryDate: scheduleDate,
          preferredTimeSlotId: timeSlot._id,
          preferredStartTime: req.body.startTime,
          preferredEndTime: req.body.endTime,
          installationDate: scheduleDate,
          installationTimeSlotId: timeSlot._id,
          installationStartTime: req.body.startTime,
          installationEndTime: req.body.endTime,
        });
      }
      for (const field of scheduleFields) delete updatePayload[field];
      delete updatePayload.slotKey;
    }

    const rawRequestedStatus = String(
      req.body.status ||
      (String(existing.status || "").toUpperCase() === "DRAFT" && hasScheduleUpdate
        ? (req.body.technicianId ? "ASSIGNED" : "PENDING")
        : ""),
    ).trim().toUpperCase();
    const requestedStatus = rawRequestedStatus;
    const siteVisitGroup = (existing.fulfillmentGroups || []).find((group) => group.type === "SITE_VISIT");
    const currentWorkflowStatus = isSiteVisitOrder(existing)
      ? siteVisitGroup
        ? getFulfillmentStatus(existing, siteVisitGroup)
        : String(existing.siteVisitStatus || existing.status || "").toUpperCase()
      : String(existing.status || "").toUpperCase();
    if (requestedStatus && requestedStatus !== currentWorkflowStatus) {
      if (["COMPLETED", "CANCELLED"].includes(String(existing.status || "").toUpperCase())) {
        return errorResponse(res, "A completed or cancelled order cannot be moved to another status.", 400);
      }
      await ensureDefaultOrderStatuses();
      const payments = ["CANCELLED", "COMPLETED"].includes(requestedStatus)
        ? await Payment.find({ orderId: existing._id }).lean()
        : [];
      const [currentStatusDoc, targetStatusDoc] = await Promise.all([
        currentWorkflowStatus
          ? OrderStatus.findOne({ code: currentWorkflowStatus, isActive: { $ne: false } }).lean()
          : null,
        OrderStatus.findOne({ code: requestedStatus, isActive: { $ne: false } }).lean(),
      ]);
      if (!targetStatusDoc) {
        return errorResponse(res, `Invalid order status: ${requestedStatus}`, 400);
      }
      const sequentialError = currentStatusDoc
        ? getSequentialWorkflowError(
          currentStatusDoc,
          targetStatusDoc,
          isSiteVisitOrder(existing) ? "SITE_VISIT" : "ORDER",
        )
        : null;
      if (sequentialError) {
        return errorResponse(res, sequentialError, 400);
      }
      if (
        currentStatusDoc &&
        getAllowedTransitions(currentStatusDoc, isSiteVisitOrder(existing) ? "SITE_VISIT" : "ORDER").length > 0 &&
        !getAllowedTransitions(currentStatusDoc, isSiteVisitOrder(existing) ? "SITE_VISIT" : "ORDER").includes(requestedStatus)
      ) {
        return errorResponse(
          res,
          `Cannot transition order from ${currentWorkflowStatus} to ${requestedStatus}`,
          400
        );
      }

      const hasSiteVisitFlow = isSiteVisitOrder(existing);
      const quoteAmount = getApprovedSiteVisitQuote(existing);
      const hasAssignedTechnician = Boolean(
        updatePayload.technicianId ||
        existing.technicianId ||
        (updatePayload.fulfillmentGroups || existing.fulfillmentGroups || []).some((group) => group.technicianId),
      );
      if (
        hasSiteVisitFlow &&
        ["ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(requestedStatus) &&
        !quoteAmount
      ) {
        return errorResponse(res, "Save an approved site-visit quote before continuing the workflow.", 400);
      }
      if (requestedStatus === "ASSIGNED" && !hasAssignedTechnician) {
        return errorResponse(res, "Assign a technician before moving the order to Assigned.", 400);
      }
      if (["IN_PROGRESS", "COMPLETED"].includes(requestedStatus) && !hasAssignedTechnician) {
        return errorResponse(res, "Assign a technician before advancing the order.", 400);
      }
      updatePayload.status = requestedStatus;
      if (hasSiteVisitFlow) {
        updatePayload.siteVisitStatus = requestedStatus;
        const currentGroups = Array.isArray(updatePayload.fulfillmentGroups)
          ? updatePayload.fulfillmentGroups
          : existing.fulfillmentGroups || [];
        if (currentGroups.some((group) => group.type === "SITE_VISIT")) {
          const nextGroups = currentGroups.map((group) =>
            group.type === "SITE_VISIT"
              ? {
                ...(typeof group.toObject === "function" ? group.toObject() : group),
                status: requestedStatus,
                statusHistory: [
                  ...(group.statusHistory || []),
                  ...(requestedStatus !== currentWorkflowStatus
                    ? [{
                      status: requestedStatus,
                      changedAt: new Date(),
                      changedBy: req.user?.userId || null,
                      note: req.body.note || req.body.cancelReason || null,
                    }]
                    : []),
                ],
              }
              : (typeof group.toObject === "function" ? group.toObject() : group),
          );
          updatePayload.fulfillmentGroups = nextGroups;
        }
      }
      if (requestedStatus === "COMPLETED" && !existing.deliveredAt) {
        updatePayload.deliveredAt = new Date();
      }
      if (requestedStatus === "CANCELLED" && getOrderPaidAmount(existing, payments) > 0) {
        updatePayload.refundStatus = existing.refundStatus || "PENDING";
      }
      if (requestedStatus !== currentWorkflowStatus) {
        updatePayload.$push = {
          statusHistory: {
            status: requestedStatus,
            changedAt: new Date(),
            changedBy: req.user?.userId || null,
            note: req.body.note || req.body.cancelReason || null,
            reason: req.body.reason || req.body.cancelReason || req.body.note || null,
            source: req.body.source === "UI" ? "UI" : "API",
          },
        };
      }
    }

    const { $push, ...setFields } = updatePayload;
    const mongoUpdate = $push ? { $set: setFields, $push } : { $set: setFields };
    mongoUpdate.$inc = { workflowVersion: 1 };
    const versionFilter = expectedVersion === undefined
      ? { _id: req.params.id }
      : Number(expectedVersion) === 0
        ? { _id: req.params.id, $or: [{ workflowVersion: 0 }, { workflowVersion: { $exists: false } }] }
        : { _id: req.params.id, workflowVersion: Number(expectedVersion) };
    const item = await Order.findOneAndUpdate(versionFilter, mongoUpdate, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "The order changed in another session. Refresh and try again.", 409);
    return successResponse(res, redactOrderForPermissions(item.toObject(), req), "Order updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateSiteVisitQuote = async (req, res) => {
  try {
    await ensureDefaultOrderStatuses();
    const order = await Order.findById(req.params.id);
    if (!order) return errorResponse(res, "Order not found", 404);
    const expectedVersion = req.body?.expectedVersion ?? req.headers["if-match"];
    if (expectedVersion !== undefined && Number(expectedVersion) !== Number(order.workflowVersion || 0)) {
      return errorResponse(res, "The order changed in another session. Refresh and try again.", 409);
    }
    if (String(order.status || "").toUpperCase() === "CANCELLED") {
      return errorResponse(res, "A quote cannot be approved for a cancelled order.", 400);
    }
    const paymentRows = await Payment.find({ orderId: order._id }).select("amount").lean();
    const paidAmount = money(getOrderPaidAmount(order, paymentRows));
    if (paidAmount > 0 || String(order.paymentStatus || "").toUpperCase() === "PAID") {
      return errorResponse(res, "The site-visit quote cannot be approved or changed after a payment has been recorded.", 400);
    }
    if (String(order.status || "").toUpperCase() === "PAYMENT_PENDING") order.status = "QUOTED";
    if (String(order.siteVisitStatus || "").toUpperCase() === "PAYMENT_PENDING") {
      order.siteVisitStatus = "QUOTED";
    }
    for (const group of order.fulfillmentGroups || []) {
      if (group.type === "SITE_VISIT" && String(group.status || "").toUpperCase() === "PAYMENT_PENDING") {
        group.status = "QUOTED";
      }
    }
    const quotedAmount = Number(req.body?.quotedAmount);
    const discountAmount = Number(req.body?.discountAmount || 0);
    if (!Number.isFinite(discountAmount) || discountAmount < 0 || discountAmount > quotedAmount) {
      return errorResponse(res, "Discount must be between zero and the quotation amount.", 400);
    }
    const siteVisitItem = order.items?.[0];
    const siteVisitProduct = siteVisitItem?.productId
      ? await Product.findById(siteVisitItem.productId).select("taxId").lean()
      : null;
    const siteVisitTax = siteVisitProduct?.taxId
      ? await Tax.findOne({ _id: siteVisitProduct.taxId, isActive: { $ne: false } }).lean()
      : null;
    const siteVisitTaxRate = Number(siteVisitTax?.cgstRate || 0) + Number(siteVisitTax?.sgstRate || 0);
    order.taxAmount = money(quotedAmount * siteVisitTaxRate / 100);
    if (siteVisitItem) siteVisitItem.taxAmount = order.taxAmount;
    applySiteVisitQuote(order, quotedAmount);
    order.paidAmount = paidAmount;
    order.amountReceived = paidAmount;
    order.paymentStatus = "UNPAID";
    order.discountAmount = money(discountAmount);
    order.roundOffAmount = 0;
    order.siteVisitReport.notes = String(req.body?.remarks || "").trim() || order.siteVisitReport.notes || null;
    order.balanceAmount = getPayableTotal(order);
    order.updatedBy = req.user?.userId || null;
    order.workflowVersion = Number(order.workflowVersion || 0) + 1;
    const hasPersistedGroups = Array.isArray(order.fulfillmentGroups) && order.fulfillmentGroups.length > 0;
    await order.save({ validateBeforeSave: hasPersistedGroups });
    return successResponse(res, redactOrderForPermissions(order.toObject(), req), "Site-visit quote saved successfully");
  } catch (error) {
    return errorResponse(res, error.message, error.statusCode || 500);
  }
};

const updateFulfillmentGroup = async (req, res, existingOrder = null) => {
  try {
    const groupKey = req.params.groupKey || req.body.groupKey;
    const { technicianId } = req.body;
    const requestedStatus = req.body.status ? String(req.body.status).trim().toUpperCase() : null;
    if (!groupKey || (technicianId !== undefined && !mongoose.isValidObjectId(technicianId))) {
      return errorResponse(res, "A valid fulfillment group and technician are required.", 400);
    }
    if (technicianId === undefined && !requestedStatus) {
      return errorResponse(res, "Provide a technician assignment or fulfillment status.", 400);
    }

    await ensureDefaultOrderStatuses();
    // Express passes `next` as the third handler argument. Only reuse the
    // optional order when the caller supplied an actual Mongoose document.
    const order = existingOrder && typeof existingOrder.save === "function"
      ? existingOrder
      : await Order.findById(req.params.id);
    if (!order) return errorResponse(res, "Order not found", 404);
    const expectedVersion = req.body?.expectedVersion ?? req.headers["if-match"];
    if (expectedVersion !== undefined && Number(expectedVersion) !== Number(order.workflowVersion || 0)) {
      return errorResponse(res, "The order changed in another session. Refresh and try again.", 409);
    }
    if (["COMPLETED", "CANCELLED"].includes(String(order.status || "").toUpperCase())) {
      return errorResponse(res, "A completed or cancelled order cannot be changed.", 400);
    }
    if (
      String(order.status || "").toUpperCase() === "PAYMENT_PENDING" ||
      String(order.siteVisitStatus || "").toUpperCase() === "PAYMENT_PENDING" ||
      (order.fulfillmentGroups || []).some(
        (entry) => String(entry.status || "").toUpperCase() === "PAYMENT_PENDING",
      )
    ) {
      await reconcileOrderPaymentState(order);
    }
    const fulfillmentGroups = Array.isArray(order.fulfillmentGroups) ? order.fulfillmentGroups : [];
    const hadPersistedFulfillmentGroups = fulfillmentGroups.length > 0;
    let group = findFulfillmentGroup(fulfillmentGroups, groupKey, req.body.groupType);
    const requestedGroupType = normalizeGroupKey(req.body.groupType || groupKey);
    let isLegacySiteVisitGroup = false;
    if (!group && requestedGroupType === "SITE_VISIT") {
      group = createLegacySiteVisitGroup(order, requestedGroupType);
      if (!group) {
        isLegacySiteVisitGroup = true;
        group = {
          key: "SITE_VISIT",
          type: "SITE_VISIT",
          status: order.siteVisitStatus || order.status || "SITE_VISIT_PENDING",
          technicianId: order.technicianId || null,
          statusHistory: [],
        };
      }
    }
    if (!group) return errorResponse(res, "Fulfillment group was not found.", 404);
    if (
      req.isTechnician &&
      String(group.technicianId?._id || group.technicianId || "") !== String(req.technicianId || "")
    ) {
      return errorResponse(res, "Order not found", 404);
    }
    const groupScheduleKeys = new Set(
      [group.key, group.type, groupKey, req.body.groupType].map(normalizeGroupKey).filter(Boolean),
    );
    if (!group.key) group.key = group.type;

    const currentStatusCode = getFulfillmentStatus(order, group);
    const isSiteVisitFlow = group.type === "SITE_VISIT" || isSiteVisitOrder(order);
    const quoteAmount = getApprovedSiteVisitQuote(order);
    if (technicianId !== undefined) {
      if (["IN_PROGRESS", "COMPLETED"].includes(currentStatusCode)) {
        return errorResponse(res, "Technician assignment is locked after work has started.", 400);
      }
      if (isSiteVisitFlow && !quoteAmount) {
        return errorResponse(res, "Save an approved site-visit quote before assigning a technician.", 400);
      }
      if (!["PENDING", "SITE_VISIT_PENDING", "QUOTED", "ASSIGNED"].includes(currentStatusCode)) {
        return errorResponse(res, "Place or quote the order before assigning a technician.", 400);
      }
    }

    let technician = null;
    if (technicianId !== undefined) {
      technician = await Technician.findById(technicianId).lean();
      if (!technician || technician.isActive === false) {
        return errorResponse(res, "Technician was not found or is inactive", 400);
      }
      if (technician.isAvailable === false) {
        return errorResponse(res, `${technician.name} is currently unavailable and cannot be assigned`, 400);
      }

      const variantIds = (order.items || [])
        .filter(
          (item) =>
            (isLegacySiteVisitGroup ||
              groupScheduleKeys.has(normalizeGroupKey(item.scheduleGroupKey))) &&
            item.variantId,
        )
        .map((item) => item.variantId);
      const variants = variantIds.length
        ? await ProductVariant.find({ _id: { $in: variantIds } }).select("skillIds").lean()
        : [];
      const requiredSkills = new Set(
        variants.flatMap((variant) => (variant.skillIds || []).map((skillId) => String(skillId?._id || skillId))),
      );
      const technicianSkills = new Set(
        (technician.skillIds || []).map((skillId) => String(skillId?._id || skillId)),
      );
      if ([...requiredSkills].some((skillId) => !technicianSkills.has(skillId))) {
        const label = group.type === "SITE_VISIT" ? "site visit" : "delivery";
        return errorResponse(res, `${technician.name} does not have all skills required for this ${label}.`, 400);
      }
    }

    let nextStatusCode = requestedStatus || currentStatusCode;

    if (technician && !requestedStatus && currentStatusCode !== "ASSIGNED") {
      nextStatusCode = "ASSIGNED";
    }

    const [currentStatusRecord, targetStatusRecord] = await Promise.all([
      OrderStatus.findOne({ code: currentStatusCode, isActive: { $ne: false } }).lean(),
      OrderStatus.findOne({ code: nextStatusCode, isActive: { $ne: false } }).lean(),
    ]);
    if (!targetStatusRecord) return errorResponse(res, `Invalid fulfillment status: ${nextStatusCode}`, 400);
    if (nextStatusCode === "COMPLETED" && currentStatusCode !== "IN_PROGRESS") {
      return errorResponse(res, "The fulfillment must be In Progress before it can be completed.", 400);
    }
    if (currentStatusCode !== nextStatusCode) {
      const sequentialError = getSequentialWorkflowError(
        currentStatusRecord,
        targetStatusRecord,
        group.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER",
      );
      if (sequentialError) return errorResponse(res, sequentialError, 400);
    }
    if (
      currentStatusCode !== nextStatusCode &&
      currentStatusRecord &&
      (currentStatusRecord.isTerminal ||
        (getAllowedTransitions(currentStatusRecord, group.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER").length > 0 &&
          !getAllowedTransitions(currentStatusRecord, group.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER").includes(nextStatusCode)))
    ) {
      return errorResponse(res, `Cannot transition fulfillment from ${currentStatusCode} to ${nextStatusCode}.`, 400);
    }
    if (technician && currentStatusRecord?.isTerminal) {
      return errorResponse(res, "A technician cannot be assigned to a completed or cancelled fulfillment.", 400);
    }
    if (
      isSiteVisitFlow &&
      ["ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(nextStatusCode) &&
      !quoteAmount
    ) {
      return errorResponse(res, "Save an approved site-visit quote before continuing the workflow.", 400);
    }
    if (
      ["ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(nextStatusCode) &&
      !(technician?._id || group.technicianId)
    ) {
      return errorResponse(res, "Assign a technician before advancing this fulfillment status.", 400);
    }
    const now = new Date();
    if (!isLegacySiteVisitGroup) {
      if (technician) group.technicianId = technician._id;
      group.status = nextStatusCode;
      if (!Array.isArray(group.statusHistory)) group.statusHistory = [];
      if (currentStatusCode !== nextStatusCode) {
        group.statusHistory.push({
          status: nextStatusCode,
          changedAt: now,
          changedBy: req.user?.userId || null,
          note: req.body.note || (technician ? `Assigned to ${technician.name}` : null),
          reason: req.body.reason || req.body.note || null,
          source: req.body.source === "UI" ? "UI" : "API",
        });
      }
    }
    if (isLegacySiteVisitGroup && technician) {
      group.technicianId = technician._id;
      order.technicianId = technician._id;
    }
    if (group.type === "SITE_VISIT") order.siteVisitStatus = nextStatusCode;
    if (shouldMirrorFulfillmentStatus(group.type, fulfillmentGroups.length, isLegacySiteVisitGroup)) {
      const previousOrderStatus = String(order.status || "").toUpperCase();
      order.status = nextStatusCode;
      order.technicianId = group.technicianId || null;
      if (nextStatusCode === "COMPLETED" && group.type !== "SITE_VISIT") {
        order.deliveredAt = order.deliveredAt || now;
      }
      if (previousOrderStatus !== nextStatusCode) {
        if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
        order.statusHistory.push({
          status: nextStatusCode,
          changedAt: now,
          changedBy: req.user?.userId || null,
          note: req.body.note || (technician ? `Assigned to ${technician.name}` : null),
          reason: req.body.reason || req.body.note || null,
          source: req.body.source === "UI" ? "UI" : "API",
        });
      }
    } else if (currentStatusCode !== nextStatusCode) {
      const computedStatus = getOverallFulfillmentStatus(order);
      if (computedStatus === "COMPLETED") {
        order.deliveredAt = order.deliveredAt || now;
      }
      if (computedStatus !== order.status) {
        order.status = computedStatus;
        if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
        order.statusHistory.push({
          status: computedStatus,
          changedAt: now,
          changedBy: req.user?.userId || null,
          note: `Overall status updated after ${group.type.toLowerCase().replace("_", " ")} status changed.`,
          reason: req.body.reason || req.body.note || null,
          source: req.body.source === "UI" ? "UI" : "API",
        });
      }
    }
    order.updatedBy = req.user?.userId || null;
    order.workflowVersion = Number(order.workflowVersion || 0) + 1;
    // Older site-visit orders may not satisfy newer required fulfillment-group
    // fields. Save their status/technician changes without revalidating the
    // entire legacy document.
    await order.save({ validateBeforeSave: hadPersistedFulfillmentGroups });
    const updatedOrder = req.isTechnician
      ? scopeOrderToTechnician(order.toObject(), req.technicianId)
      : order.toObject();
    return successResponse(
      res,
      redactOrderForPermissions(updatedOrder, req),
      "Fulfillment group updated successfully",
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const assignTechnician = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return errorResponse(res, "Order not found", 404);
    if (String(order.status || "").toUpperCase() === "PAYMENT_PENDING") {
      await reconcileOrderPaymentState(order);
    }
    const fulfillmentGroups = Array.isArray(order.fulfillmentGroups) ? order.fulfillmentGroups : [];
    if (fulfillmentGroups.length > 1) {
      return errorResponse(res, "Specify a fulfillment group when assigning a technician to a multi-group order.", 400);
    }
    if (fulfillmentGroups.length === 1) {
      req.body.groupKey = fulfillmentGroups[0].key || fulfillmentGroups[0].type;
      return updateFulfillmentGroup(req, res, order);
    }

    const { technicianId } = req.body;
    if (!technicianId || !mongoose.isValidObjectId(technicianId)) {
      return errorResponse(res, "Valid technician is required", 400);
    }
    const technician = await Technician.findById(technicianId).lean();
    if (!technician || technician.isActive === false) {
      return errorResponse(res, "Technician was not found or is inactive", 400);
    }
    if (technician.isAvailable === false) {
      return errorResponse(res, `${technician.name} is currently unavailable and cannot be assigned`, 400);
    }
    await ensureDefaultOrderStatuses();
    const currentWorkflowStatus = String(
      isSiteVisitOrder(order) ? order.siteVisitStatus || order.status : order.status || "",
    ).toUpperCase();
    if (
      [order.status, order.siteVisitStatus]
        .some((status) => ["IN_PROGRESS", "COMPLETED"].includes(String(status || "").toUpperCase()))
    ) {
      return errorResponse(res, "Technician assignment is locked after work has started.", 400);
    }
    if (isSiteVisitOrder(order) && !getApprovedSiteVisitQuote(order)) {
      return errorResponse(res, "Save an approved site-visit quote before assigning a technician.", 400);
    }
    if (!["PENDING", "SITE_VISIT_PENDING", "QUOTED", "ASSIGNED"].includes(currentWorkflowStatus)) {
      return errorResponse(res, "Place or quote the order before assigning a technician.", 400);
    }
    const [currentStatus, assignedStatus] = await Promise.all([
      order.status
        ? OrderStatus.findOne({ code: order.status, isActive: { $ne: false } }).lean()
        : Promise.resolve(null),
      OrderStatus.findOne({ code: "ASSIGNED", isActive: { $ne: false } }).lean(),
    ]);
    const canTransitionToAssigned =
      assignedStatus &&
      order.status !== assignedStatus.code &&
      currentStatus &&
      !getSequentialWorkflowError(currentStatus, assignedStatus, "ORDER") &&
      (currentStatus.allowedTransitions || []).includes(assignedStatus.code);
    if (canTransitionToAssigned) {
      order.status = assignedStatus.code;
      if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
      order.statusHistory.push({
        status: assignedStatus.code,
        changedAt: new Date(),
        changedBy: req.user?.userId || null,
        note: `Assigned to ${technician.name}`,
        reason: req.body.reason || null,
        source: req.body.source === "UI" ? "UI" : "API",
      });
    }
    order.technicianId = technician._id;
    order.updatedBy = req.user?.userId || null;
    order.workflowVersion = Number(order.workflowVersion || 0) + 1;
    await order.save();
    return successResponse(res, order, "Technician assigned successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteOrder = async (req, res) => {
  try {
    const item = await Order.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "Order not found", 404);
    return successResponse(res, item, "Order deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = {
  createOrder,
  createOrderCheckout,
  createOrderDraftPayment,
  getOrders,
  getOrderById,
  updateOrder,
  updateSiteVisitQuote,
  assignTechnician,
  updateFulfillmentGroup,
  deleteOrder,
  getOrderSummary,
};

