const Order = require("../models/Order.js");
const Payment = require("../models/Payment.js");
const { hasPermission } = require("../middleware/checkRole.js");
const { getWorkflowSnapshot } = require("../services/orderWorkflow.service.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const { getSiteVisitFinancials, applySiteVisitFinancials } = require("../utils/siteVisitFinancials.js");

const getOrderWorkflow = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) return errorResponse(res, "Order not found", 404);
    if (
      req.isTechnician &&
      !(
        String(order.technicianId || "") === String(req.technicianId || "") ||
        order.fulfillmentGroups?.some(
          (group) => String(group.technicianId || "") === String(req.technicianId || ""),
        )
      )
    ) {
      return errorResponse(res, "Order not found", 404);
    }
    const financials = await getSiteVisitFinancials(order);
    const financialOrder = order.requiresSiteVisit && financials.quote > 0
      ? applySiteVisitFinancials(order, financials)
      : order;
    const scopedOrder = req.isTechnician
      ? {
          ...financialOrder,
          fulfillmentGroups: (order.fulfillmentGroups || []).filter(
            (group) => String(group.technicianId || "") === String(req.technicianId || ""),
          ),
          statusHistory: [],
        }
      : financialOrder;
    const primaryGroup = req.isTechnician ? scopedOrder.fulfillmentGroups[0] : null;
    const canReadPayments = hasPermission(req.role, "PAYMENTS", "canView");
    const payments = canReadPayments
      ? await Payment.find({ orderId: order._id }).lean()
      : [];
    const workflow = await getWorkflowSnapshot(scopedOrder, {
      payments,
      permissions: req.role?.permissions,
      ...(primaryGroup
        ? {
            flow: primaryGroup.type === "SITE_VISIT" ? "SITE_VISIT" : "ORDER",
            group: primaryGroup,
          }
        : {}),
    });
    const result = primaryGroup
      ? workflow.fulfillmentGroups.find((group) => group.key === primaryGroup.key)?.workflow || workflow
      : workflow;
    if (!canReadPayments) delete result.payment;
    if (!hasPermission(req.role, "QUOTATIONS", "canView") && result.siteVisitQuote) {
      delete result.siteVisitQuote.amount;
    }
    return successResponse(
      res,
      result,
      "Order workflow fetched successfully",
    );
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = { getOrderWorkflow };
