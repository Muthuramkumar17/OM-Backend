const test = require("node:test");
const assert = require("node:assert/strict");
const {
  groupOrderBuckets,
  allocateCheckoutPayment,
  isValidPartialPayment,
  hasStandaloneSiteVisitConflict,
} = require("./checkoutOrderGroups.js");

test("groups checkout items into separate site-visit and delivery orders", () => {
  const groups = new Map([
    ["SITE_VISIT", { key: "SITE_VISIT", type: "SITE_VISIT" }],
    ["DELIVERY", { key: "DELIVERY", type: "DELIVERY" }],
  ]);
  const buckets = groupOrderBuckets(groups, [
    { scheduleGroupKey: "SITE_VISIT", quantity: 1, unitPrice: 0, taxAmount: 0, pricePending: true },
    { scheduleGroupKey: "DELIVERY", quantity: 2, unitPrice: 500, taxAmount: 90 },
  ]);

  assert.equal(buckets.length, 2);
  assert.equal(buckets.find((bucket) => bucket.type === "SITE_VISIT").items.length, 1);
  assert.equal(buckets.find((bucket) => bucket.type === "SITE_VISIT").subtotal, 0);
  assert.equal(buckets.find((bucket) => bucket.type === "DELIVERY").subtotal, 1000);
  assert.equal(buckets.find((bucket) => bucket.type === "DELIVERY").taxAmount, 90);
});

test("allocates initial payment to priced orders, not quote-pending site visits", () => {
  const buckets = [
    { type: "SITE_VISIT", subtotal: 0, taxAmount: 0 },
    { type: "DELIVERY", subtotal: 1000, taxAmount: 90 },
  ];

  const allocations = allocateCheckoutPayment(buckets, 250);

  assert.equal(allocations.get("SITE_VISIT"), 0);
  assert.equal(allocations.get("DELIVERY"), 250);
});

test("validates partial payments as positive amounts below the payable total", () => {
  assert.equal(isValidPartialPayment(1000, 1888), true);
  assert.equal(isValidPartialPayment(0, 1888), false);
  assert.equal(isValidPartialPayment(1888, 1888), false);
  assert.equal(isValidPartialPayment(1900, 1888), false);
  assert.equal(isValidPartialPayment("invalid", 1888), false);
});

test("requires site-visit products to be ordered alone while allowing regular multi-product orders", () => {
  assert.equal(hasStandaloneSiteVisitConflict([{ requiresSiteVisit: true }]), false);
  assert.equal(
    hasStandaloneSiteVisitConflict([{ requiresSiteVisit: true }, { requiresSiteVisit: false }]),
    true,
  );
  assert.equal(
    hasStandaloneSiteVisitConflict([{ requiresSiteVisit: false }, { requiresSiteVisit: false }]),
    false,
  );
});

