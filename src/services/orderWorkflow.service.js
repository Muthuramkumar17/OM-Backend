const OrderStatus = require("../models/OrderStatus.js");
const {
  getOrderPaidAmount,
  getSequentialWorkflowError,
  hasOutstandingOrderPayment,
  isSiteVisitOrder,
} = require("../utils/orderPaymentState.js");
const { getApprovedSiteVisitQuote } = require("../utils/siteVisitQuote.js");
const {
  ensureDefaultOrderStatuses,
} = require("../controllers/orderStatus.controller.js");

const money = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const getFlowTransitions = (definition, flow) => {
  const configured = definition?.allowedTransitionsByFlow instanceof Map
    ? definition.allowedTransitionsByFlow.get(flow)
    : definition?.allowedTransitionsByFlow?.[flow];
  return Array.isArray(configured) ? configured : definition?.allowedTransitions || [];
};

const getFlowLabel = (definition, flow) =>
  definition?.flowLabels?.[flow] || definition?.label || definition?.code;

const hasModulePermission = (permissions, module, action) => {
  const modulePermission =
    permissions instanceof Map
      ? permissions.get(module)
      : permissions?.[module];

  return modulePermission?.[action] === true;
};

const resolveWorkflowStatus = (order, flow, group) => {
  const resolvedGroup =
    group ||
    order.fulfillmentGroups?.find(
      (item) =>
        item.type === (flow === "SITE_VISIT" ? "SITE_VISIT" : "DELIVERY"),
    );

  const storedStatus = String(resolvedGroup?.status || "").toUpperCase();
  const orderStatus = String(
    flow === "SITE_VISIT" ? order.siteVisitStatus || order.status : order.status,
  ).toUpperCase();

  // Cancellation is an order-level terminal outcome. A stale fulfillment-group
  // status (for example ASSIGNED) must not mask it in workflow projections.
  if (["CANCELLED", "CANCELED"].includes(orderStatus)) {
    return { group: resolvedGroup, status: "CANCELLED" };
  }

  const status =
    storedStatus && storedStatus !== "SCHEDULED"
      ? storedStatus
      : flow === "SITE_VISIT"
        ? order.siteVisitStatus || order.status
        : order.status;

  return { group: resolvedGroup, status: String(status || "").toUpperCase() };
};

const latestHistoryDate = (history, code) =>
  history
    .filter((entry) => String(entry.status || "").toUpperCase() === code)
    .reduce((latest, entry) => {
      const changedAt = entry.changedAt ? new Date(entry.changedAt) : null;
      return changedAt && (!latest || changedAt > latest) ? changedAt : latest;
    }, null);

// Build Order Workflow
const buildWorkflow = (order, definitions, options = {}) => {
  const flow =
    options.flow || (isSiteVisitOrder(order) ? "SITE_VISIT" : "ORDER");

  const { group, status: currentStatus } = resolveWorkflowStatus(
    order,
    flow,
    options.group,
  );

  const currentDefinition = definitions.find(
    (definition) => definition.code === currentStatus,
  );

  const persistedDefinition = definitions.find(
    (definition) =>
      definition.code === String(order.status || "").toUpperCase(),
  );

  const outcomeDefinition = currentDefinition || persistedDefinition;
  const isCancelled = Boolean(outcomeDefinition?.isCancellation);

  const isCompleted =
    !isCancelled &&
    Boolean(
      outcomeDefinition?.code === "COMPLETED" ||
      outcomeDefinition?.workflowGroup === "COMPLETED",
    );

  const isTerminal = Boolean(
    currentDefinition?.isTerminal || persistedDefinition?.isTerminal,
  );

  const currentFlowStep =
    currentDefinition?.trackingSteps?.find((step) => step.flow === flow) ||
    null;

  const payments = options.payments || [];
  const paidAmount = money(getOrderPaidAmount(order, payments));

  const payableTotal = Math.max(
    0,
    money(
      Number(order.totalAmount || 0) -
        Number(order.discountAmount || 0) +
        Number(order.roundOffAmount || 0),
    ),
  );

  const paymentPending = hasOutstandingOrderPayment(order, payments);

  const displayStatusCode =
    paymentPending && currentStatus === "COMPLETED"
      ? "PAYMENT_PENDING"
      : currentStatus;

  const displayStatusDefinition = definitions.find(
    (definition) => definition.code === displayStatusCode,
  );

  const steps = definitions
    .flatMap((definition) =>
      (definition.trackingSteps || [])
        .filter((step) => step.flow === flow)
        .map((step) => ({
          code: definition.code,
          label: step.label || definition.label || definition.code,
          shortLabel:
            step.shortLabel ||
            step.label ||
            definition.label ||
            definition.code,
          icon: definition.icon || null,
          sequence: step.sequence,
          isTerminal: Boolean(definition.isTerminal),
          isCancellation: Boolean(definition.isCancellation),
          workflowGroup: definition.workflowGroup || null,
          displayOrder: Number(definition.displayOrder || 0),
        })),
    )
    .filter((step) => {
      if (isCompleted && step.isCancellation) return false;

      if (
        isCancelled &&
        !step.isCancellation &&
        (step.isTerminal ||
          step.code === "COMPLETED" ||
          step.workflowGroup === "COMPLETED")
      ) {
        return false;
      }

      return true;
    })
    .sort(
      (left, right) =>
        left.sequence - right.sequence ||
        left.displayOrder - right.displayOrder,
    );

  if (paymentPending && currentStatus === "COMPLETED") {
    steps.push({
      code: displayStatusCode,
      label: displayStatusDefinition?.label || displayStatusCode,
      shortLabel: displayStatusDefinition?.label || displayStatusCode,
      icon: displayStatusDefinition?.icon || null,
      sequence: (steps[steps.length - 1]?.sequence ?? 0) + 1,
      isTerminal: Boolean(displayStatusDefinition?.isTerminal),
      isCancellation: Boolean(displayStatusDefinition?.isCancellation),
    });
  }

  const history = [
    ...(order.statusHistory || []),
    ...(group?.statusHistory || []),
  ]
    .slice()
    .sort(
      (left, right) =>
        new Date(left.changedAt || 0) - new Date(right.changedAt || 0),
    );

  const auditHistory = history
    .map((entry, index) => ({
      ...entry,
      previousStatus: index ? history[index - 1].status : null,
    }))
    .reverse();

  const effectiveStatus = displayStatusCode;
  const currentStepIndex = steps.findIndex(
    (step) => step.code === effectiveStatus,
  );

  const currentStep = currentStepIndex >= 0 ? steps[currentStepIndex] : null;
  const currentSequence =
    currentStep?.sequence ?? currentFlowStep?.sequence ?? -1;
  const currentStatusDate = latestHistoryDate(history, currentStatus);

  const reachedSteps = [];
  const completedSteps = [];
  const pendingSteps = [];

  const datedSteps = steps.map((step, index) => {
    const stepDate =
      latestHistoryDate(history, step.code) ||
      (step.sequence === 0 ? order.createdAt : null) ||
      (flow === "SITE_VISIT" && step.sequence === 1
        ? group?.date || order.siteVisitDate
        : null) ||
      (step.code === effectiveStatus
        ? order.deliveredAt || group?.completedAt || order.createdAt
        : null) ||
      (currentStep && step.sequence < currentSequence
        ? currentStatusDate || order.updatedAt || order.createdAt
        : null);

    const isCurrent = index === currentStepIndex;
    const hasReachedHistory = history.some(
      (entry) => String(entry.status || "").toUpperCase() === step.code,
    );
    const isCompleted =
      currentStepIndex >= 0 &&
      index < currentStepIndex &&
      (hasReachedHistory || step.sequence === 0);

    if (isCurrent || isCompleted) reachedSteps.push(step.code);
    if (isCompleted) completedSteps.push(step.code);
    if (!isCurrent && !isCompleted) pendingSteps.push(step.code);

    return {
      code: step.code,
      label: step.label,
      shortLabel: step.shortLabel,
      icon: step.icon,
      sequence: step.sequence,
      date: stepDate || null,
      isCurrent,
      isCompleted,
      isPending: !isCurrent && !isCompleted,
      isTerminal: step.isTerminal,
      isCancellation: step.isCancellation,
    };
  });

  const transitionCodes = isTerminal
    ? []
    : getFlowTransitions(currentDefinition, flow);

  const transitionDefinitions = definitions.filter((definition) =>
    transitionCodes.includes(definition.code),
  );

  const legacyCanWrite = options.canWrite !== false;

  const can = (module, action) =>
    options.permissions
      ? hasModulePermission(options.permissions, module, action)
      : legacyCanWrite;

  const canUpdateOrder = can("ORDERS", "canUpdate");
  const canUpdateWorkflow = can(
    flow === "SITE_VISIT" ? "SITE_VISITS" : "INSTALLATIONS",
    "canUpdate",
  );
  const canManageTechnicianAllocation = can(
    "TECHNICIAN_ALLOCATION",
    "canUpdate",
  );

  const canViewTechnicians = can("TECHNICIANS", "canView");
  const canCreatePayment = can("PAYMENTS", "canCreate");
  const canUpdatePayment = can("PAYMENTS", "canUpdate");
  const canUpdateRefund = can("REFUNDS", "canUpdate");
  const canUpdateQuote = can("QUOTATIONS", "canUpdate");
  const canUpdateSchedule = can("SCHEDULING", "canUpdate");
  const canWrite = canUpdateOrder;

  const balanceDue = Math.max(0, payableTotal - paidAmount);
  const approvedQuote = getApprovedSiteVisitQuote(order);
  const quoteRequired = flow === "SITE_VISIT" && !approvedQuote;

  const quoteBlocksWorkflow =
    quoteRequired && ["QUOTED", "ASSIGNED"].includes(currentStatus);

  const allowedNextSteps = transitionDefinitions
    .filter(
      (definition) =>
        !(flow === "SITE_VISIT" && definition.workflowAction === "ASSIGN_TECHNICIAN" && quoteRequired) &&
        !(flow === "SITE_VISIT" &&
          currentStatus === "SITE_VISIT_PENDING" &&
          definition.workflowAction === "START_VISIT") &&
        (definition.isCancellation || !quoteBlocksWorkflow) &&
        !getSequentialWorkflowError(currentDefinition, definition, flow),
    )
    .map((definition) => ({
      code: definition.code,
      // "Not Required" is the site-visit cancellation label used before a
      // quote exists. After Quote, expose the actual workflow status label.
      label:
        flow === "SITE_VISIT" &&
        currentStatus !== "SITE_VISIT_PENDING" &&
        definition.isCancellation
          ? definition.label || definition.code
          : getFlowLabel(definition, flow),
      sequence:
        definition.trackingSteps?.find((step) => step.flow === flow)
          ?.sequence ?? null,
      icon: definition.icon || null,
      action: definition.workflowAction || null,
      selectorVisible: !(
        flow === "SITE_VISIT" &&
        definition.workflowAction === "ASSIGN_TECHNICIAN"
      ) && !(
        flow === "SITE_VISIT" &&
        currentStatus === "SITE_VISIT_PENDING" &&
        ["START_VISIT", "COMPLETE_VISIT"].includes(definition.workflowAction)
      ),
    }));

  const hasTechnician = Boolean(group?.technicianId || order.technicianId);

  const canAssignTechnician =
    canManageTechnicianAllocation &&
    canViewTechnicians &&
    !isTerminal &&
    (currentDefinition?.workflowAction === "ASSIGN_TECHNICIAN" ||
      transitionDefinitions.some(
        (definition) =>
          definition.workflowAction === "ASSIGN_TECHNICIAN" &&
          definition.trackingSteps?.some(
            (step) =>
              step.flow === flow && step.sequence === currentSequence + 1,
          ),
      )) &&
    (flow !== "SITE_VISIT" || Boolean(approvedQuote));

  const canStartVisit =
    canUpdateWorkflow &&
    !isTerminal &&
    !quoteRequired &&
    transitionDefinitions.some(
      (definition) =>
        definition.workflowAction === "START_VISIT" &&
        definition.trackingSteps?.some(
          (step) => step.flow === flow && step.sequence === currentSequence + 1,
        ),
    );

  const canCompleteVisit =
    canUpdateWorkflow &&
    !isTerminal &&
    !paymentPending &&
    !quoteRequired &&
    transitionDefinitions.some(
      (definition) =>
        definition.workflowAction === "COMPLETE_VISIT" &&
        definition.trackingSteps?.some(
          (step) => step.flow === flow && step.sequence === currentSequence + 1,
        ),
    );

  const canScheduleSiteVisit =
    canUpdateSchedule &&
    canUpdateOrder &&
    !isTerminal &&
    flow === "SITE_VISIT" &&
    Boolean(currentDefinition?.isInitial) &&
    !group?.date;

  const canInstall =
    canUpdateWorkflow &&
    !isTerminal &&
    flow === "SITE_VISIT" &&
    Boolean(approvedQuote) &&
    hasTechnician &&
    (canStartVisit || canCompleteVisit);

  const canRefund =
    canUpdateRefund &&
    isCancelled &&
    paidAmount > 0 &&
    String(order.refundStatus || "").toUpperCase() !== "PROCESSED";

  const savedRefundStatus = String(order.refundStatus || "").toUpperCase();
  const refundStatus =
    savedRefundStatus || (isCancelled && paidAmount > 0 ? "PENDING" : "");

  const displayPaymentStatus =
    isCancelled && refundStatus === "PROCESSED"
      ? "REFUNDED"
      : isCancelled && refundStatus === "PENDING"
        ? "REFUND PENDING"
        : String(order.paymentStatus || "UNPAID").toUpperCase() === "PARTIAL"
          ? "PARTIALLY PAID"
          : String(order.paymentStatus || "UNPAID").toUpperCase();

  const canConfirmSchedule =
    canUpdateOrder &&
    !isTerminal &&
    (flow !== "SITE_VISIT" ||
      currentDefinition?.isInitial ||
      Boolean(approvedQuote)) &&
    Boolean(currentDefinition?.isInitial || currentStatus === "QUOTED");

  const actionReasons = {
    assignTechnician:
      flow === "SITE_VISIT" && !approvedQuote
        ? "Save the approved site-visit quote before assigning a technician."
        : canAssignTechnician
          ? ""
          : "Technician assignment is not available at this workflow step.",
  };

  const allowedActions = {
    canEdit: canWrite && !isTerminal,
    canCancel:
      canUpdateOrder &&
      !isTerminal &&
      transitionDefinitions.some((definition) => definition.isCancellation),
    cancelStatus:
      transitionDefinitions.find((definition) => definition.isCancellation)
        ?.code || null,
    canPay:
      canCreatePayment &&
      !isCancelled &&
      paymentPending &&
      balanceDue > 0 &&
      !quoteRequired &&
      (!isTerminal || currentStatus === "COMPLETED"),
    canManagePayment:
      canUpdatePayment &&
      !isCancelled &&
      paymentPending &&
      balanceDue > 0 &&
      !quoteRequired &&
      (!isTerminal || currentStatus === "COMPLETED"),
    canAssignTechnician,
    canStartVisit,
    canCompleteVisit,
    canScheduleSiteVisit,
    canVisitSite:
      canUpdateWorkflow &&
      flow === "SITE_VISIT" &&
      currentStatus === "SITE_VISIT_PENDING" &&
      Boolean(group?.date) &&
      !isTerminal,
    canInstall,
    canManageQuote:
      canUpdateQuote &&
      flow === "SITE_VISIT" &&
      ["QUOTED", "ASSIGNED"].includes(currentStatus) &&
      !approvedQuote &&
      paidAmount === 0,
    canConfirmSchedule,
    canRefund,
    canReschedule:
      canUpdateWorkflow &&
      !isTerminal &&
      !quoteBlocksWorkflow &&
      allowedNextSteps.length > 0,
    canUpdateStatus:
      canUpdateOrder &&
      !isTerminal &&
      !quoteBlocksWorkflow &&
      allowedNextSteps.length > 0,
    canComplete: canCompleteVisit,
    actionReasons,
  };

  const datedCurrentStep =
    currentStepIndex >= 0 ? datedSteps[currentStepIndex] : null;

  const currentStepPayload = datedCurrentStep
    ? {
        code: datedCurrentStep.code,
        sequence: datedCurrentStep.sequence,
        label: datedCurrentStep.label,
        date: datedCurrentStep.date,
      }
    : currentFlowStep
      ? {
          code: currentStatus,
          sequence: currentFlowStep.sequence,
          label:
            currentFlowStep.label || currentDefinition?.label || currentStatus,
          date: currentStatusDate,
        }
      : null;

  const progressIndex = currentStepIndex;

  const progressPercent =
    datedSteps.length > 1 && progressIndex >= 0
      ? (progressIndex / (datedSteps.length - 1)) * 100
      : 0;

  return {
    source: "backend",
    flow,
    currentStatus,
    workflowGroup:
      displayStatusDefinition?.workflowGroup ||
      currentDefinition?.workflowGroup ||
      null,
    isInstallationStage: flow === "SITE_VISIT" && currentSequence >= 2,
    isTechnicianAssignmentStage: canAssignTechnician && !hasTechnician,
    isTechnicianAssigned: hasTechnician,
    currentStep: currentStepPayload,
    steps: datedSteps,
    completedSteps,
    reachedSteps,
    pendingSteps,
    progressPercent,
    isTerminal,
    isCancelled,
    allowedNextSteps,
    allowedActions,
    payment: {
      status: order.paymentStatus || "UNPAID",
      paidAmount,
      payableTotal,
      balanceDue,
      pending: paymentPending,
      isSettled: !paymentPending,
      displayStatus: displayPaymentStatus,
      refundStatus,
      refundStatusLabel:
        refundStatus === "PROCESSED"
          ? "Refunded"
          : refundStatus
            ? "Refund Pending"
            : "",
      hasRefund: isCancelled && Boolean(refundStatus),
      isRefunded: refundStatus === "PROCESSED",
      allowedRefundStatuses: canRefund
        ? [
            { code: "PENDING", label: "Refund Pending" },
            { code: "PROCESSED", label: "Refunded" },
          ]
        : [],
    },
    siteVisitQuote: {
      amount: Number(order.siteVisitReport?.quotedAmount || 0),
      approved: Boolean(approvedQuote),
      pending: flow === "SITE_VISIT" && !approvedQuote,
    },
    schedule: {
      isScheduled: Boolean(
        group?.date ||
        order.siteVisitDate ||
        order.preferredDeliveryDate ||
        order.installationDate,
      ),
      date:
        group?.date ||
        order.siteVisitDate ||
        order.preferredDeliveryDate ||
        order.installationDate ||
        null,
      startTime:
        group?.startTime ||
        order.siteVisitStartTime ||
        order.preferredStartTime ||
        order.installationStartTime ||
        null,
      endTime:
        group?.endTime ||
        order.siteVisitEndTime ||
        order.preferredEndTime ||
        order.installationEndTime ||
        null,
      actionLabel: currentDefinition?.isInitial ? "Schedule Draft" : "Confirm",
    },
    displayStatus: displayStatusDefinition
      ? {
          code: displayStatusDefinition.code,
          label: displayStatusDefinition.label,
          icon: displayStatusDefinition.icon,
          tone: displayStatusDefinition.tone,
        }
      : {
          code: displayStatusCode,
          label: displayStatusCode,
          icon: null,
          tone: "neutral",
        },
    version: Number(order.workflowVersion || 0),
    diagnostics: [
      ...(!currentDefinition
        ? [
            {
              code: "UNKNOWN_STATUS",
              message: `Status ${currentStatus || "(empty)"} is not configured.`,
            },
          ]
        : []),
      ...(currentStatus === "COMPLETED" && paymentPending
        ? [
            {
              code: "UNPAID_COMPLETED",
              message: "Completed order has an outstanding payment.",
            },
          ]
        : []),
      ...(order.fulfillmentGroups?.some(
        (item) => item.status === "COMPLETED",
      ) && currentStatus !== "COMPLETED"
        ? [
            {
              code: "FULFILLMENT_MISMATCH",
              message: "A fulfillment group is completed before the order.",
            },
          ]
        : []),
    ],
    history: auditHistory,
  };
};

// Get Order Workflow Snapshot
const getWorkflowSnapshot = async (order, options = {}) => {
  let definitions = options.definitions;

  if (!definitions) {
    await ensureDefaultOrderStatuses();

    definitions = await OrderStatus.find({ isActive: { $ne: false } })
      .sort({ displayOrder: 1, code: 1 })
      .lean();
  }

  const workflow = buildWorkflow(order, definitions, options);

  if (options.includeFulfillmentGroups === false) return workflow;

  return {
    ...workflow,
    fulfillmentGroups: (order.fulfillmentGroups || []).map((group) => ({
      key: group.key,
      type: group.type,
      workflow: buildWorkflow(order, definitions, {
        ...options,
        flow: group.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER",
        group,
      }),
    })),
  };
};

module.exports = { getWorkflowSnapshot };
