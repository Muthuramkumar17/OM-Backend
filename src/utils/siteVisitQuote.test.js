const test = require("node:test");
const assert = require("node:assert/strict");
const { applySiteVisitQuote, getApprovedSiteVisitQuote } = require("./siteVisitQuote.js");

test("saves a quoted amount and prices the pending site-visit item", () => {
  const order = {
    requiresSiteVisit: true,
    status: "QUOTED",
    siteVisitReport: { notes: "Measured" },
    items: [{ quantity: 1, unitPrice: 0, taxAmount: 0, totalAmount: 0, pricePending: true }],
    paidAmount: 0,
  };

  applySiteVisitQuote(order, "1250.50");

  assert.equal(order.siteVisitReport.quotedAmount, 1250.5);
  assert.equal(order.items[0].unitPrice, 1250.5);
  assert.equal(order.items[0].pricePending, false);
  assert.equal(order.totalAmount, 1250.5);
  assert.equal(order.balanceAmount, 1250.5);
});

test("rejects invalid quote amounts and quotes before the quote workflow stage", () => {
  const order = {
    requiresSiteVisit: true,
    status: "SITE_VISIT_PENDING",
    items: [{ quantity: 1, pricePending: true }],
  };

  assert.throws(() => applySiteVisitQuote(order, 0), /greater than zero/);
  assert.throws(() => applySiteVisitQuote(order, 1000), /status is Quoted or Assigned/);
});

test("allows a missing quote to be recovered on an assigned site-visit order", () => {
  const order = {
    requiresSiteVisit: true,
    status: "ASSIGNED",
    items: [{ quantity: 1, pricePending: true }],
    paidAmount: 0,
  };

  applySiteVisitQuote(order, 1250);

  assert.equal(order.siteVisitReport.quotedAmount, 1250);
  assert.equal(getApprovedSiteVisitQuote(order), 1250);
});

test("accepts a quote when the site-visit group is Quoted and rejects multi-item orders", () => {
  const order = {
    requiresSiteVisit: true,
    status: "PENDING",
    fulfillmentGroups: [{ type: "SITE_VISIT", status: "QUOTED" }],
    items: [{ quantity: 1, pricePending: true }],
  };

  assert.doesNotThrow(() => applySiteVisitQuote(order, 1250));
  order.items.push({ quantity: 1, pricePending: false });
  assert.throws(() => applySiteVisitQuote(order, 1500), /single order item/);
});

test("rejects quote changes after payment has been recorded", () => {
  const order = {
    requiresSiteVisit: true,
    status: "QUOTED",
    paidAmount: 100,
    items: [{ quantity: 1, pricePending: true }],
  };

  assert.throws(() => applySiteVisitQuote(order, 1250), /after a payment has been recorded/);
});

test("treats a quote as approved only when it matches the order total", () => {
  const order = {
    totalAmount: 1250,
    siteVisitReport: { quotedAmount: 1250 },
  };
  assert.equal(getApprovedSiteVisitQuote(order), 1250);
  assert.equal(getApprovedSiteVisitQuote({ ...order, totalAmount: 1200 }), 0);
  assert.equal(getApprovedSiteVisitQuote({ ...order, siteVisitReport: { quotedAmount: 0 } }), 0);
});
