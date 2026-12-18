const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const quoteError = (message) => Object.assign(new Error(message), { statusCode: 400 });
const getApprovedSiteVisitQuote = (order) => {
  const quote = Number(order?.siteVisitReport?.quotedAmount || 0);
  const orderTotal = Number(order?.totalAmount || 0);
  const taxAmount = Number(order?.taxAmount || 0);
  return quote > 0 && Math.abs(quote + taxAmount - orderTotal) <= 0.01 ? quote : 0;
};

const applySiteVisitQuote = (order, rawAmount) => {
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw quoteError("Enter a quote amount greater than zero.");
  }

  const groups = Array.isArray(order.fulfillmentGroups) ? order.fulfillmentGroups : [];
  const siteVisitGroup = groups.find((group) => group.type === "SITE_VISIT");
  const storedGroupStatus = String(siteVisitGroup?.status || "").trim().toUpperCase();
  const status = storedGroupStatus && storedGroupStatus !== "SCHEDULED"
    ? storedGroupStatus
    : String(order.siteVisitStatus || order.status || "").trim().toUpperCase();
  if (!["QUOTED", "ASSIGNED"].includes(status)) {
    throw quoteError("A quote can be entered after the site visit status is Quoted or Assigned.");
  }
  if (Number(order.paidAmount || order.amountReceived || 0) > 0) {
    throw quoteError("The quote cannot be changed after a payment has been recorded.");
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const isSiteVisitOrder =
    order.requiresSiteVisit ||
    Boolean(siteVisitGroup) ||
    items.some((item) => item.pricePending || item.scheduleGroupKey === "SITE_VISIT");
  if (!isSiteVisitOrder) {
    throw quoteError("A quote can only be entered for a site-visit order.");
  }
  if (items.length !== 1) {
    throw quoteError("A site-visit quote requires a single order item.");
  }

  const quotedAmount = money(amount);
  const item = items[0];
  const quantity = Number(item.quantity || 1);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw quoteError("The site-visit order has an invalid quantity.");
  }

  item.unitPrice = money(quotedAmount / quantity);
  const taxAmount = money(order.taxAmount || item.taxAmount || 0);
  item.taxAmount = taxAmount;
  item.totalAmount = money(quotedAmount + taxAmount);
  item.pricePending = false;
  order.subtotal = quotedAmount;
  order.taxAmount = taxAmount;
  order.totalAmount = money(quotedAmount + taxAmount);
  order.balanceAmount = money(Math.max(0, order.totalAmount - Number(order.paidAmount || 0)));
  order.siteVisitReport = {
    ...(order.siteVisitReport || {}),
    quotedAmount,
  };

  return order;
};

module.exports = { applySiteVisitQuote, getApprovedSiteVisitQuote };
