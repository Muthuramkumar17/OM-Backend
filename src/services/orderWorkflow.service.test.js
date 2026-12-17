const test = require("node:test");
const assert = require("node:assert/strict");
const { getWorkflowSnapshot } = require("./orderWorkflow.service.js");

const definitions = [
  {
    code: "PENDING",
    label: "Pending",
    workflowGroup: "PENDING",
    isTerminal: false,
    isInitial: true,
    allowedTransitions: ["ASSIGNED", "CANCELLED"],
    trackingSteps: [{ flow: "ORDER", sequence: 0, label: "Placed" }],
  },
  {
    code: "ASSIGNED",
    label: "Assigned",
    workflowGroup: "IN_PROGRESS",
    icon: "technician",
    isTerminal: false,
    allowedTransitions: ["COMPLETED", "CANCELLED"],
    trackingSteps: [{ flow: "ORDER", sequence: 1, label: "Technician assigned" }],
  },
  {
    code: "COMPLETED",
    label: "Completed",
    workflowGroup: "COMPLETED",
    isTerminal: true,
    allowedTransitions: [],
    trackingSteps: [{ flow: "ORDER", sequence: 2, label: "Completed" }],
  },
  {
    code: "CANCELLED",
    label: "Cancelled",
    workflowGroup: "CANCELLED",
    isTerminal: true,
    isCancellation: true,
    allowedTransitions: [],
    trackingSteps: [{ flow: "ORDER", sequence: 3, label: "Cancelled" }],
  },
];

const siteVisitDefinitions = [
  {
    code: "SITE_VISIT_PENDING",
    label: "Site Visit",
    isInitial: true,
    isTerminal: false,
    allowedTransitions: ["QUOTED", "ASSIGNED", "CANCELLED"],
    trackingSteps: [{ flow: "SITE_VISIT", sequence: 1 }],
  },
  {
    code: "QUOTED",
    label: "Quoted",
    isTerminal: false,
    allowedTransitions: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
    allowedTransitionsByFlow: {
      SITE_VISIT: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
    },
    trackingSteps: [{ flow: "SITE_VISIT", sequence: 2 }],
  },
  {
    code: "ASSIGNED",
    label: "Assigned",
    isTerminal: false,
    workflowAction: "ASSIGN_TECHNICIAN",
    allowedTransitions: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
    trackingSteps: [{ flow: "SITE_VISIT", sequence: 3 }],
  },
  {
    code: "IN_PROGRESS",
    label: "In Progress",
    isTerminal: false,
    workflowAction: "START_VISIT",
    allowedTransitions: ["COMPLETED", "CANCELLED"],
    trackingSteps: [{ flow: "SITE_VISIT", sequence: 4 }],
  },
  {
    code: "COMPLETED",
    label: "Completed",
    isTerminal: true,
    allowedTransitions: [],
    trackingSteps: [{ flow: "SITE_VISIT", sequence: 5 }],
  },
  {
    code: "CANCELLED",
    label: "Cancelled",
    isTerminal: true,
    isCancellation: true,
    allowedTransitions: [],
    trackingSteps: [{ flow: "SITE_VISIT", sequence: 6 }],
  },
];

test("workflow snapshot supplies authoritative progress, dates, and allowed actions", async () => {
  const workflow = await getWorkflowSnapshot({
    status: "ASSIGNED",
    totalAmount: 100,
    paymentStatus: "PAID",
    paidAmount: 100,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    statusHistory: [{ status: "ASSIGNED", changedAt: new Date("2026-01-02T00:00:00.000Z") }],
  }, { definitions, canWrite: true, payments: [] });

  assert.equal(workflow.currentStatus, "ASSIGNED");
  assert.equal(workflow.currentStep.code, "ASSIGNED");
  assert.ok(Math.abs(workflow.progressPercent - 100 / 3) < 1e-10);
  assert.deepEqual(workflow.completedSteps, ["PENDING"]);
  assert.deepEqual(workflow.pendingSteps, ["COMPLETED", "CANCELLED"]);
  assert.equal(workflow.steps[0].date.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(workflow.steps[1].date.toISOString(), "2026-01-02T00:00:00.000Z");
  assert.equal(workflow.allowedActions.canCancel, true);
  assert.equal(workflow.allowedActions.cancelStatus, "CANCELLED");
  assert.equal(workflow.allowedActions.canUpdateStatus, true);
});

test("site-visit workflow blocks assignment and payment actions until a quote is approved", async () => {
  for (const status of ["QUOTED", "ASSIGNED"]) {
    const workflow = await getWorkflowSnapshot({
      requiresSiteVisit: true,
      status,
      siteVisitStatus: status,
      totalAmount: 1250,
      paymentStatus: "UNPAID",
      items: [{ requiresSiteVisit: true, quantity: 1, pricePending: true }],
    }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

    assert.equal(workflow.allowedActions.canManageQuote, true);
    assert.equal(workflow.allowedActions.canUpdateStatus, false);
    assert.equal(workflow.allowedActions.canAssignTechnician, false);
    assert.equal(workflow.allowedActions.canStartVisit, false);
    assert.equal(workflow.allowedActions.canPay, false);
    assert.equal(workflow.allowedActions.canManagePayment, false);
    assert.equal(workflow.allowedActions.canConfirmSchedule, false);
    assert.equal(workflow.allowedActions.canScheduleSiteVisit, false);
    assert.equal(workflow.allowedActions.canVisitSite, false);
    assert.equal(workflow.allowedNextSteps.some((step) => step.code === "ASSIGNED"), false);
    assert.equal(workflow.allowedNextSteps.some((step) => step.code === "IN_PROGRESS"), false);
  }
});

test("site-visit workflow exposes only the sequential next status", async () => {
  const workflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "SITE_VISIT_PENDING",
    siteVisitStatus: "SITE_VISIT_PENDING",
    totalAmount: 1250,
    paymentStatus: "UNPAID",
    items: [{ requiresSiteVisit: true, quantity: 1, pricePending: true }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

  assert.deepEqual(workflow.allowedNextSteps.map((step) => step.code), ["QUOTED", "CANCELLED"]);
});

test("site-visit Confirm Order uses Quoted and advances the stepper", async () => {
  const actionDefinitions = [
    {
      code: "SITE_VISIT_PENDING",
      label: "Site Visit",
      isInitial: true,
      isTerminal: false,
      allowedTransitionsByFlow: {
        SITE_VISIT: ["QUOTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "ON_HOLD", "CANCELLED"],
      },
      trackingSteps: [{ flow: "SITE_VISIT", sequence: 1 }],
    },
    {
      code: "QUOTED",
      label: "Quoted",
      flowLabels: { SITE_VISIT: "Confirm Order" },
      allowedTransitionsByFlow: {
        SITE_VISIT: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "ON_HOLD", "CANCELLED"],
      },
      trackingSteps: [{ flow: "SITE_VISIT", sequence: 2, label: "Quote Shared" }],
    },
    {
      code: "ASSIGNED",
      label: "Assigned",
      workflowAction: "ASSIGN_TECHNICIAN",
      trackingSteps: [{ flow: "SITE_VISIT", sequence: 2 }],
    },
    {
      code: "IN_PROGRESS",
      label: "In Progress",
      workflowAction: "START_VISIT",
      trackingSteps: [{ flow: "SITE_VISIT", sequence: 3 }],
    },
    {
      code: "COMPLETED",
      label: "Completed",
      isTerminal: true,
      workflowGroup: "COMPLETED",
      workflowAction: "COMPLETE_VISIT",
      trackingSteps: [{ flow: "SITE_VISIT", sequence: 4 }],
    },
    {
      code: "ON_HOLD",
      label: "On Hold",
      workflowAction: "HOLD_ORDER",
      flowLabels: { SITE_VISIT: "On Hold" },
      allowedTransitionsByFlow: {
        SITE_VISIT: ["QUOTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      },
    },
    {
      code: "CANCELLED",
      label: "Cancelled",
      isTerminal: true,
      isCancellation: true,
      workflowAction: "CANCEL",
      flowLabels: { SITE_VISIT: "Not Required" },
    },
  ];
  const workflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "SITE_VISIT_PENDING",
    siteVisitStatus: "SITE_VISIT_PENDING",
    items: [{ requiresSiteVisit: true, quantity: 1 }],
  }, { definitions: actionDefinitions, flow: "SITE_VISIT" });

  assert.deepEqual(
    workflow.allowedNextSteps
      .filter((step) => step.selectorVisible !== false)
      .map(({ code, label }) => ({ code, label })),
    [
      { code: "QUOTED", label: "Confirm Order" },
      { code: "ON_HOLD", label: "On Hold" },
      { code: "CANCELLED", label: "Not Required" },
    ],
  );
  const confirmedWorkflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "QUOTED",
    siteVisitStatus: "QUOTED",
    items: [{ requiresSiteVisit: true, quantity: 1 }],
  }, { definitions: actionDefinitions, flow: "SITE_VISIT" });
  assert.equal(confirmedWorkflow.currentStep.code, "QUOTED");
  assert.equal(
    confirmedWorkflow.steps.find((step) => step.code === "QUOTED").isCurrent,
    true,
  );
  assert.equal(
    workflow.allowedNextSteps.find((step) => step.action === "COMPLETE_VISIT")?.code,
    "COMPLETED",
  );
  assert.equal(
    workflow.allowedNextSteps.find((step) => step.action === "COMPLETE_VISIT")?.selectorVisible,
    false,
  );
});

test("approved site-visit quote unlocks technician assignment", async () => {
  const workflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "QUOTED",
    siteVisitStatus: "QUOTED",
    totalAmount: 1250,
    paymentStatus: "UNPAID",
    siteVisitReport: { quotedAmount: 1250 },
    items: [{ requiresSiteVisit: true, quantity: 1, pricePending: false }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

  assert.equal(workflow.allowedActions.canManageQuote, false);
  assert.equal(workflow.allowedActions.canAssignTechnician, true);
  assert.equal(workflow.allowedNextSteps[0].code, "ASSIGNED");
});

test("approved site-visit quote exposes execution statuses without quote-only options", async () => {
  const workflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "QUOTED",
    siteVisitStatus: "QUOTED",
    totalAmount: 1250,
    paymentStatus: "UNPAID",
    siteVisitReport: { quotedAmount: 1250 },
    items: [{ requiresSiteVisit: true, quantity: 1, pricePending: false }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

  assert.deepEqual(
    workflow.allowedNextSteps
      .filter((step) => step.selectorVisible !== false)
      .map(({ code, label }) => ({ code, label })),
    [
      { code: "IN_PROGRESS", label: "In Progress" },
      { code: "COMPLETED", label: "Completed" },
      { code: "CANCELLED", label: "Cancelled" },
    ],
  );
});

test("in-progress site-visit workflow treats the assigned technician as locked", async () => {
  const workflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "IN_PROGRESS",
    totalAmount: 1250,
    paymentStatus: "UNPAID",
    siteVisitReport: { quotedAmount: 1250 },
    fulfillmentGroups: [{
      key: "SITE_VISIT",
      type: "SITE_VISIT",
      status: "IN_PROGRESS",
      technicianId: "tech-1",
    }],
    items: [{ requiresSiteVisit: true, quantity: 1, pricePending: false }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

  assert.equal(workflow.currentStatus, "IN_PROGRESS");
  assert.equal(workflow.isTechnicianAssigned, true);
  assert.equal(workflow.allowedActions.canAssignTechnician, false);
  assert.equal(workflow.isTechnicianAssignmentStage, false);
});

test("terminal workflow paths exclude the mutually exclusive outcome", async () => {
  const completed = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "COMPLETED",
    siteVisitStatus: "COMPLETED",
    totalAmount: 1250,
    paidAmount: 1250,
    paymentStatus: "PAID",
    siteVisitReport: { quotedAmount: 1250 },
    fulfillmentGroups: [{ key: "SITE_VISIT", type: "SITE_VISIT", status: "COMPLETED" }],
    items: [{ requiresSiteVisit: true, quantity: 1 }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });
  const cancelled = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "CANCELLED",
    siteVisitStatus: "CANCELLED",
    totalAmount: 1250,
    paidAmount: 1250,
    paymentStatus: "PAID",
    siteVisitReport: { quotedAmount: 1250 },
    fulfillmentGroups: [{ key: "SITE_VISIT", type: "SITE_VISIT", status: "CANCELLED" }],
    items: [{ requiresSiteVisit: true, quantity: 1 }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

  assert.equal(completed.steps.some((step) => step.code === "CANCELLED"), false);
  assert.equal(completed.steps.at(-1).code, "COMPLETED");
  assert.equal(cancelled.steps.some((step) => step.code === "COMPLETED"), false);
  assert.equal(cancelled.steps.at(-1).code, "CANCELLED");
});

test("unpaid completed orders retain payment follow-up without showing cancellation", async () => {
  const workflow = await getWorkflowSnapshot({
    requiresSiteVisit: true,
    status: "COMPLETED",
    siteVisitStatus: "COMPLETED",
    totalAmount: 1250,
    paidAmount: 0,
    paymentStatus: "UNPAID",
    siteVisitReport: { quotedAmount: 1250 },
    fulfillmentGroups: [{ key: "SITE_VISIT", type: "SITE_VISIT", status: "COMPLETED" }],
    items: [{ requiresSiteVisit: true, quantity: 1 }],
  }, { definitions: siteVisitDefinitions, canWrite: true, payments: [], flow: "SITE_VISIT" });

  assert.equal(workflow.steps.some((step) => step.code === "CANCELLED"), false);
  assert.equal(workflow.steps.some((step) => step.code === "COMPLETED"), true);
  assert.equal(workflow.steps.at(-1).code, "PAYMENT_PENDING");
  assert.equal(workflow.allowedActions.canPay, true);
  assert.equal(workflow.allowedActions.canManagePayment, true);
});

test("terminal status suppresses mutation actions and stays explicit in the snapshot", async () => {
  const workflow = await getWorkflowSnapshot({
    status: "COMPLETED",
    totalAmount: 100,
    paymentStatus: "PAID",
    paidAmount: 100,
  }, { definitions, canWrite: true, payments: [] });

  assert.equal(workflow.isTerminal, true);
  assert.equal(workflow.isCancelled, false);
  assert.equal(workflow.allowedActions.canCancel, false);
  assert.equal(workflow.allowedActions.canUpdateStatus, false);
  assert.equal(workflow.steps[2].isCurrent, true);
});

test("read-only actors receive the same workflow data without mutation permissions", async () => {
  const workflow = await getWorkflowSnapshot({
    status: "PENDING",
    totalAmount: 100,
    paymentStatus: "UNPAID",
  }, { definitions, canWrite: false, payments: [] });

  assert.equal(workflow.allowedActions.canCancel, false);
  assert.equal(workflow.allowedActions.canAssignTechnician, false);
  assert.equal(workflow.allowedActions.canPay, false);
  assert.equal(workflow.steps[0].isCurrent, true);
});
