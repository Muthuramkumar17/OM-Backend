const OrderStatus = require("../models/OrderStatus.js");
const { successResponse, errorResponse } = require("../utils/response.js");

const SITE_VISIT_ACTION_TRANSITIONS = [
  "ASSIGNED",
  "IN_PROGRESS",
  "COMPLETED",
  "ON_HOLD",
  "CANCELLED",
];
const SITE_VISIT_CONFIRM_TRANSITIONS = [
  "QUOTED",
  ...SITE_VISIT_ACTION_TRANSITIONS,
];
// Once a site-visit quote is approved, the order moves into the normal
// execution workflow. Keep technician assignment available as a separate
// action, but do not offer the quote-only hold option at that point.
const SITE_VISIT_QUOTE_TRANSITIONS = [
  "ASSIGNED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];
const SITE_VISIT_TRANSITIONS_BY_STATUS = {
  SITE_VISIT_PENDING: SITE_VISIT_CONFIRM_TRANSITIONS,
  QUOTED: SITE_VISIT_QUOTE_TRANSITIONS,
  ASSIGNED: SITE_VISIT_ACTION_TRANSITIONS,
  IN_PROGRESS: SITE_VISIT_ACTION_TRANSITIONS,
  CONFIRMED: SITE_VISIT_ACTION_TRANSITIONS,
  ON_HOLD: SITE_VISIT_CONFIRM_TRANSITIONS,
};

const DEFAULT_ORDER_STATUSES = [
  {
    code: "DRAFT",
    label: "Draft",
    stageIndex: 0,
    allowedTransitions: ["PENDING", "SITE_VISIT_PENDING", "ASSIGNED", "CANCELLED"],
    isInitial: true,
    isTerminal: false,
    workflowGroup: "PENDING",
    tone: "neutral",
    displayOrder: 1,
    icon: "document",
    trackingSteps: [],
  },
  {
    code: "PENDING",
    label: "Pending",
    stageIndex: 0,
    allowedTransitions: ["SITE_VISIT_PENDING", "ASSIGNED", "IN_PROGRESS", "CANCELLED"],
    isInitial: true,
    isTerminal: false,
    workflowGroup: "PENDING",
    tone: "neutral",
    displayOrder: 2,
    icon: "receipt",
    trackingSteps: [
      { flow: "ORDER", sequence: 0, label: "Order Placed", shortLabel: "Placed" },
      { flow: "SITE_VISIT", sequence: 0, label: "Order Placed", shortLabel: "Placed" },
    ],
  },
  {
    code: "SITE_VISIT_PENDING",
    label: "Site Visit",
    stageIndex: 1,
    allowedTransitions: ["QUOTED", "ASSIGNED", "CANCELLED"],
    allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_CONFIRM_TRANSITIONS },
    isInitial: true,
    isTerminal: false,
    workflowGroup: "PENDING",
    tone: "siteVisit",
    displayOrder: 3,
    icon: "location",
    trackingSteps: [
      { flow: "SITE_VISIT", sequence: 1, label: "Site Visit Scheduled", shortLabel: "Visit Scheduled" },
    ],
  },
  {
    code: "QUOTED",
    label: "Quoted",
    stageIndex: 1,
    allowedTransitions: ["ASSIGNED", "CANCELLED"],
    allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_QUOTE_TRANSITIONS },
    isInitial: false,
    isTerminal: false,
    workflowGroup: "PENDING",
    tone: "quote",
    flowLabels: { SITE_VISIT: "Confirm Order" },
    displayOrder: 4,
    icon: "quote",
    trackingSteps: [
      { flow: "SITE_VISIT", sequence: 2, label: "Quote Shared", shortLabel: "Quote" },
    ],
  },
  {
    code: "PAYMENT_PENDING",
    label: "Payment Pending",
    stageIndex: 2,
    allowedTransitions: ["CANCELLED"],
    isActive: true,
    isInitial: false,
    isTerminal: false,
    workflowGroup: "PENDING",
    tone: "neutral",
    displayOrder: 5,
    icon: "pending",
    trackingSteps: [],
  },
  {
    code: "ASSIGNED",
    label: "Assigned",
    stageIndex: 1,
    allowedTransitions: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
    allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_ACTION_TRANSITIONS },
    isInitial: false,
    isTerminal: false,
    workflowGroup: "IN_PROGRESS",
    tone: "assigned",
    workflowAction: "ASSIGN_TECHNICIAN",
    displayOrder: 5,
    icon: "technician",
    trackingSteps: [
      { flow: "ORDER", sequence: 2, label: "Technician Assigned", shortLabel: "Technician" },
      { flow: "SITE_VISIT", sequence: 4, label: "Technician Assigned", shortLabel: "Technician" },
    ],
  },
  {
    code: "IN_PROGRESS",
    label: "In Progress",
    stageIndex: 2,
    allowedTransitions: ["COMPLETED", "CANCELLED"],
    allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_ACTION_TRANSITIONS },
    isInitial: false,
    isTerminal: false,
    workflowGroup: "IN_PROGRESS",
    tone: "inProgress",
    workflowAction: "START_VISIT",
    displayOrder: 6,
    icon: "progress",
    trackingSteps: [
      { flow: "ORDER", sequence: 3, label: "In Progress" },
      { flow: "SITE_VISIT", sequence: 5, label: "In Progress" },
    ],
  },
  {
    code: "COMPLETED",
    label: "Completed",
    stageIndex: 3,
    allowedTransitions: [],
    isInitial: false,
    isTerminal: true,
    workflowGroup: "COMPLETED",
    tone: "completed",
    workflowAction: "COMPLETE_VISIT",
    displayOrder: 7,
    icon: "completed",
    flowLabels: { SITE_VISIT: "Completed" },
    trackingSteps: [
      { flow: "ORDER", sequence: 4, label: "Completed" },
      { flow: "SITE_VISIT", sequence: 6, label: "Completed" },
    ],
  },
  {
    code: "CANCELLED",
    label: "Cancelled",
    stageIndex: 3,
    allowedTransitions: [],
    isInitial: false,
    isTerminal: true,
    workflowGroup: "CANCELLED",
    tone: "cancelled",
    workflowAction: "CANCEL",
    isCancellation: true,
    displayOrder: 8,
    icon: "cancelled",
    flowLabels: { SITE_VISIT: "Not Required" },
    trackingSteps: [
      { flow: "ORDER", sequence: 5, label: "Cancelled" },
      { flow: "SITE_VISIT", sequence: 7, label: "Cancelled" },
    ],
  },
  {
    code: "CONFIRMED",
    label: "Confirmed",
    stageIndex: 2,
    allowedTransitions: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "ON_HOLD", "CANCELLED"],
    isInitial: false,
    isTerminal: false,
    workflowGroup: "IN_PROGRESS",
    tone: "assigned",
    workflowAction: "CONFIRM_ORDER",
    flowLabels: { SITE_VISIT: "Confirm Order" },
    allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_ACTION_TRANSITIONS },
    displayOrder: 6,
    icon: "verified",
    trackingSteps: [],
  },
  {
    code: "ON_HOLD",
    label: "On Hold",
    stageIndex: 2,
    allowedTransitions: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CONFIRMED", "CANCELLED"],
    isInitial: false,
    isTerminal: false,
    workflowGroup: "PENDING",
    tone: "neutral",
    workflowAction: "HOLD_ORDER",
    flowLabels: { SITE_VISIT: "On Hold" },
    allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_ACTION_TRANSITIONS },
    displayOrder: 6,
    icon: "pending",
    trackingSteps: [],
  },
];

let ensureDefaultOrderStatusesPromise = null;

const ensureDefaultOrderStatuses = async () => {
  if (!ensureDefaultOrderStatusesPromise) {
    ensureDefaultOrderStatusesPromise = (async () => {
  await OrderStatus.bulkWrite(
    DEFAULT_ORDER_STATUSES.map((status) => ({
      updateOne: {
        filter: { code: status.code },
        update: { $setOnInsert: status },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  for (const field of ["stageIndex", "allowedTransitions", "allowedTransitionsByFlow", "isInitial", "isTerminal", "workflowGroup", "tone", "workflowAction", "displayOrder", "flowLabels"]) {
    await OrderStatus.bulkWrite(
      DEFAULT_ORDER_STATUSES.map((status) => ({
        updateOne: {
          filter: { code: status.code, [field]: { $exists: false } },
          update: { $set: { [field]: status[field] } },
        },
      })),
      { ordered: false },
    );
  }

  const statusesWithTracking = DEFAULT_ORDER_STATUSES.filter((status) => status.trackingSteps.length);
  await OrderStatus.bulkWrite(
    statusesWithTracking.map((status) => ({
      updateOne: {
        filter: {
          code: status.code,
          $or: [{ trackingSteps: { $exists: false } }, { trackingSteps: { $size: 0 } }],
        },
        update: { $set: { trackingSteps: status.trackingSteps } },
      },
    })),
    { ordered: false },
  );
  await OrderStatus.updateOne(
    { code: "PAYMENT_PENDING" },
    {
      $set: { isActive: true, allowedTransitions: [] },
      $pull: { trackingSteps: { flow: { $in: ["ORDER", "SITE_VISIT"] } } },
    },
  );
  await OrderStatus.updateOne(
    { code: "QUOTED" },
    {
      $set: {
        flowLabels: { SITE_VISIT: "Confirm Order" },
        allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_QUOTE_TRANSITIONS },
      },
    },
  );
  await OrderStatus.updateOne(
    { code: "CONFIRMED" },
    {
      $set: {
        isActive: true,
        label: "Confirmed",
        stageIndex: 2,
        allowedTransitions: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "ON_HOLD", "CANCELLED"],
        isInitial: false,
        isTerminal: false,
        workflowGroup: "IN_PROGRESS",
        tone: "assigned",
        workflowAction: "CONFIRM_ORDER",
        flowLabels: { SITE_VISIT: "Confirm Order" },
        displayOrder: 6,
        icon: "verified",
        trackingSteps: [],
        allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_ACTION_TRANSITIONS },
      },
    },
  );
  await OrderStatus.updateOne(
    { code: "ON_HOLD" },
    {
      $set: {
        isActive: true,
        label: "On Hold",
        stageIndex: 2,
        allowedTransitions: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CONFIRMED", "CANCELLED"],
        isInitial: false,
        isTerminal: false,
        workflowGroup: "PENDING",
        tone: "neutral",
        workflowAction: "HOLD_ORDER",
        flowLabels: { SITE_VISIT: "On Hold" },
        displayOrder: 6,
        icon: "pending",
        trackingSteps: [],
        allowedTransitionsByFlow: { SITE_VISIT: SITE_VISIT_ACTION_TRANSITIONS },
      },
      $setOnInsert: { code: "ON_HOLD" },
    },
    { upsert: true },
  );
  await OrderStatus.bulkWrite(
    Object.entries(SITE_VISIT_TRANSITIONS_BY_STATUS).map(([code, transitions]) => ({
      updateOne: {
        filter: { code },
        update: { $set: { "allowedTransitionsByFlow.SITE_VISIT": transitions } },
      },
    })),
    { ordered: false },
  );
  await OrderStatus.updateOne(
    { code: "QUOTED" },
    { $pull: { allowedTransitions: "PAYMENT_PENDING" } },
  );
  const workflowSequences = [
    { code: "ASSIGNED", flow: "ORDER", sequence: 1 },
    { code: "IN_PROGRESS", flow: "ORDER", sequence: 2 },
    { code: "COMPLETED", flow: "ORDER", sequence: 3 },
    { code: "CANCELLED", flow: "ORDER", sequence: 4 },
    { code: "ASSIGNED", flow: "SITE_VISIT", sequence: 3 },
    { code: "IN_PROGRESS", flow: "SITE_VISIT", sequence: 4 },
    { code: "COMPLETED", flow: "SITE_VISIT", sequence: 5 },
    { code: "CANCELLED", flow: "SITE_VISIT", sequence: 6 },
  ];
  await OrderStatus.bulkWrite(
    workflowSequences.map(({ code, flow, sequence }) => ({
      updateOne: {
        filter: { code, trackingSteps: { $elemMatch: { flow } } },
        update: { $set: { "trackingSteps.$[step].sequence": sequence } },
        arrayFilters: [{ "step.flow": flow }],
      },
    })),
    { ordered: false },
  );
  await OrderStatus.bulkWrite(
    DEFAULT_ORDER_STATUSES.map((status) => ({
      updateOne: {
        filter: { code: status.code, icon: { $exists: false } },
        update: { $set: { icon: status.icon } },
      },
    })),
    { ordered: false },
  );
  await OrderStatus.updateOne(
    { code: "CANCELLED", isCancellation: { $ne: true } },
    { $set: { isCancellation: true } },
  );

    })();
  }
  return ensureDefaultOrderStatusesPromise;
};

const getOrderStatuses = async (req, res) => {
  try {
    const filter = req.query.includeInactive === "true" ? {} : { isActive: { $ne: false } };
    const items = (await OrderStatus.find(filter).sort({ displayOrder: 1, code: 1 }).lean()).map((item) =>
      item.code === "COMPLETED"
        ? { ...item, label: "Completed", flowLabels: { ...item.flowLabels, SITE_VISIT: "Completed" } }
        : item,
    );
    return successResponse(res, items, "Order statuses fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const createOrderStatus = async (req, res) => {
  try {
    const item = await OrderStatus.create(req.body);
    return successResponse(res, item, "Order status created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const item = await OrderStatus.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "Order status not found", 404);
    return successResponse(res, item, "Order status updated successfully");
  } catch (error) {
    return errorResponse(res, error.message, 400);
  }
};

module.exports = {
  ensureDefaultOrderStatuses,
  getOrderStatuses,
  createOrderStatus,
  updateOrderStatus,
};
