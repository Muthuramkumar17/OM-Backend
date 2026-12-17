const test = require("node:test");
const assert = require("node:assert/strict");
const { getSiteVisitPaymentStatus } = require("./siteVisitPaymentState.js");

test("payment reconciliation calculates site-visit payment status", () => {
  assert.equal(getSiteVisitPaymentStatus({ paidAmount: 1000, totalAmount: 1000 }), "PAID");
  assert.equal(getSiteVisitPaymentStatus({ paidAmount: 999.995, totalAmount: 1000 }), "PAID");
  assert.equal(getSiteVisitPaymentStatus({ paidAmount: 250, totalAmount: 1000 }), "PENDING");
  assert.equal(
    getSiteVisitPaymentStatus({ paidAmount: 0, totalAmount: 1000, currentStatus: "NOT_REQUIRED" }),
    "NOT_REQUIRED",
  );
  assert.equal(getSiteVisitPaymentStatus({ paidAmount: 0, totalAmount: 1000 }), "UNPAID");
  assert.equal(getSiteVisitPaymentStatus({ paidAmount: 0, totalAmount: 0 }), "UNPAID");
});
