const Product = require("../models/Product.js");
const Tax = require("../models/Tax.js");

const money = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const getSiteVisitFinancials = async (order) => {
  const quote = Number(order?.siteVisitReport?.quotedAmount || 0);
  const item = order?.items?.[0];
  if (!order?.requiresSiteVisit || quote <= 0 || !item?.productId) {
    return { quote, cgstRate: 0, sgstRate: 0, taxAmount: Number(order?.taxAmount || 0), totalAmount: Number(order?.totalAmount || 0) };
  }

  const product = await Product.findById(item.productId).select("taxId").lean();
  const tax = product?.taxId
    ? await Tax.findOne({ _id: product.taxId, isActive: { $ne: false } }).lean()
    : null;
  const cgstRate = Number(tax?.cgstRate || 0);
  const sgstRate = Number(tax?.sgstRate || 0);
  const taxAmount = money(quote * (cgstRate + sgstRate) / 100);
  return { quote, cgstRate, sgstRate, taxAmount, totalAmount: money(quote + taxAmount) };
};

const applySiteVisitFinancials = (order, financials) => ({
  ...order,
  subtotal: financials.quote,
  taxAmount: financials.taxAmount,
  totalAmount: financials.totalAmount,
  items: (order.items || []).map((item, index) => index === 0
    ? {
      ...item,
      taxAmount: financials.taxAmount,
      totalAmount: financials.totalAmount,
      cgstRate: financials.cgstRate,
      sgstRate: financials.sgstRate,
      cgstAmount: money(financials.quote * financials.cgstRate / 100),
      sgstAmount: money(financials.quote * financials.sgstRate / 100),
    }
    : item),
});

module.exports = { getSiteVisitFinancials, applySiteVisitFinancials };
