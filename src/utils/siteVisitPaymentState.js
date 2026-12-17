const money = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const getSiteVisitPaymentStatus = ({ paidAmount, totalAmount, currentStatus }) => {
  const paid = money(paidAmount);
  const total = money(totalAmount);
  const current = String(currentStatus || "").toUpperCase();
  if (total <= 0) return current && current !== "PENDING" ? current : "UNPAID";
  if (paid >= total) return "PAID";
  if (paid > 0) return "PENDING";
  return current && current !== "PENDING" ? current : "UNPAID";
};

module.exports = { getSiteVisitPaymentStatus };
