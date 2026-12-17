const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getOrderPaidAmount,
  getSequentialWorkflowError,
  hasOutstandingOrderPayment,
} = require("./orderPaymentState.js");

test("workflow transitions follow fulfillment steps without payment stages", () => {
  const status = (code, flow, sequence) => ({
    code,
    trackingSteps: [{ flow, sequence }],
  });

  assert.equal(
    getSequentialWorkflowError(
      status("SITE_VISIT_PENDING", "SITE_VISIT", 1),
      status("QUOTED", "SITE_VISIT", 2),
      "SITE_VISIT",
    ),
    null,
  );
  assert.equal(
    getSequentialWorkflowError(
      status("QUOTED", "SITE_VISIT", 2),
      status("ASSIGNED", "SITE_VISIT", 3),
      "SITE_VISIT",
    ),
    null,
  );
  const inProgress = status("IN_PROGRESS", "ORDER", 2);
  const completed = status("COMPLETED", "ORDER", 3);
  assert.equal(getSequentialWorkflowError(inProgress, completed, "ORDER"), null);
  assert.equal(
    getSequentialWorkflowError(inProgress, { code: "PAYMENT_PENDING", trackingSteps: [] }, "ORDER"),
    "The order workflow is missing a configured status step.",
  );
  assert.equal(
    getSequentialWorkflowError(
      inProgress,
      status("CANCELLED", "ORDER", 4),
      "ORDER",
    ),
    null,
  );
  assert.equal(getSequentialWorkflowError({ code: "DRAFT" }, { code: "ASSIGNED" }, "ORDER"), null);
  assert.ok(getSequentialWorkflowError({ code: "DRAFT" }, { code: "IN_PROGRESS" }, "ORDER"));
  assert.ok(getSequentialWorkflowError({ code: "DRAFT" }, { code: "ASSIGNED" }, "SITE_VISIT"));
});

test("calculates outstanding payment independently from workflow status", () => {
  const unpaidOrder = { totalAmount: 1600, paidAmount: 0, status: "IN_PROGRESS" };
  const paidOrder = {
    totalAmount: 1000,
    discountAmount: 100,
    roundOffAmount: 0,
    paidAmount: 900,
    status: "COMPLETED",
  };

  assert.equal(hasOutstandingOrderPayment(unpaidOrder), true);
  assert.equal(getOrderPaidAmount(paidOrder, []), 900);
  assert.equal(hasOutstandingOrderPayment(paidOrder), false);
  assert.equal(hasOutstandingOrderPayment({ ...paidOrder, paidAmount: 899.99 }), true);
});
