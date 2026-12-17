const isSiteVisitOrder = (order) => Boolean(
  order?.requiresSiteVisit ||
  order?.siteVisitStatus ||
  (order?.fulfillmentGroups || []).some((group) => group.type === "SITE_VISIT") ||
  (order?.items || []).some(
    (item) => item.requiresSiteVisit || item.scheduleGroupKey === "SITE_VISIT",
  )
);

const getOrderPaidAmount = (order, payments = []) => Math.max(
  Number(order?.paidAmount || 0),
  Number(order?.amountReceived || 0),
  payments.reduce((total, payment) => total + Number(payment.amount || 0), 0),
);

const getSequentialWorkflowError = (currentStatus, targetStatus, flow) => {
  const targetCode = typeof targetStatus === "string" ? targetStatus : targetStatus?.code;
  if (targetCode === "CANCELLED") return null;
  if (
    flow === "SITE_VISIT" &&
    (targetCode === "COMPLETED" ||
      (targetCode === "IN_PROGRESS" && currentStatus?.code === "QUOTED"))
  ) return null;
  const isNonStepperAction = (status) =>
    Boolean(status?.workflowAction) &&
    !(status?.trackingSteps || []).some((step) => step.flow === flow);
  if (flow === "SITE_VISIT" && (isNonStepperAction(currentStatus) || isNonStepperAction(targetStatus))) {
    return null;
  }
  if (currentStatus?.code === "DRAFT") {
    const firstStatuses = flow === "SITE_VISIT"
      ? ["PENDING", "SITE_VISIT_PENDING"]
      : ["PENDING", "ASSIGNED"];
    return firstStatuses.includes(targetCode)
      ? null
      : "Move the draft into the order workflow before advancing its status.";
  }
  const currentSequence = currentStatus?.trackingSteps?.find((step) => step.flow === flow)?.sequence;
  const targetSequence = targetStatus?.trackingSteps?.find((step) => step.flow === flow)?.sequence;
  if (!Number.isInteger(currentSequence) || !Number.isInteger(targetSequence)) {
    return `The ${flow.toLowerCase().replace("_", " ")} workflow is missing a configured status step.`;
  }
  if (targetSequence !== currentSequence + 1) {
    if (targetCode === "ASSIGNED") {
      return flow === "SITE_VISIT"
        ? "Complete the approved quote before assigning a technician."
        : "Place the order before assigning a technician.";
    }
    if (["IN_PROGRESS", "COMPLETED"].includes(targetCode)) {
      return "Assign a technician and complete the preceding fulfillment steps before advancing.";
    }
    return "Complete the current workflow step before moving to the next step.";
  }
  return null;
};

const hasOutstandingOrderPayment = (order, payments = []) => {
  const payableTotal = Math.max(
    0,
    Number(order?.totalAmount || 0) -
    Number(order?.discountAmount || 0) +
    Number(order?.roundOffAmount || 0),
  );
  return payableTotal > 0 && getOrderPaidAmount(order, payments) < payableTotal;
};

module.exports = {
  getOrderPaidAmount,
  getSequentialWorkflowError,
  hasOutstandingOrderPayment,
  isSiteVisitOrder,
};
