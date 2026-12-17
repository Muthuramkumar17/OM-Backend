const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createLegacySiteVisitGroup,
  findFulfillmentGroup,
  shouldMirrorFulfillmentStatus,
} = require("./fulfillmentGroupLookup.js");

test("finds fulfillment groups by key or type", () => {
  const group = { key: "SITE_VISIT", type: "SITE_VISIT" };

  assert.equal(findFulfillmentGroup([group], "SITE_VISIT", "SITE_VISIT"), group);
  assert.equal(findFulfillmentGroup([group], "legacy-key", "SITE_VISIT"), group);
});

test("matches the sole group by type and rejects ambiguous or mismatched groups", () => {
  const siteVisit = { key: "visit", type: "SITE_VISIT" };
  const delivery = { key: "delivery", type: "DELIVERY" };
  const secondSiteVisit = { key: "visit-2", type: "SITE_VISIT" };
  const legacy = { key: "legacy" };

  assert.equal(findFulfillmentGroup([siteVisit], "legacy-key", "SITE_VISIT"), siteVisit);
  assert.equal(findFulfillmentGroup([legacy], "legacy-key", "SITE_VISIT"), legacy);
  assert.equal(findFulfillmentGroup([delivery], "legacy-key", "SITE_VISIT"), null);
  assert.equal(findFulfillmentGroup([siteVisit, delivery], "legacy-key", "SITE_VISIT"), siteVisit);
  assert.equal(findFulfillmentGroup([siteVisit, secondSiteVisit], "legacy-key", "SITE_VISIT"), null);
});

test("rebuilds a missing legacy site-visit group from its saved schedule", () => {
  const order = {
    requiresSiteVisit: true,
    siteVisitDate: new Date("2026-12-02T00:00:00.000Z"),
    siteVisitTimeSlotId: "slot-id",
    siteVisitStartTime: "11:00",
    siteVisitEndTime: "13:00",
    siteVisitStatus: "SCHEDULED",
    fulfillmentGroups: [],
  };

  const group = createLegacySiteVisitGroup(order, "SITE_VISIT");

  assert.equal(group.type, "SITE_VISIT");
  assert.equal(group.date, order.siteVisitDate);
  assert.equal(group.timeSlotId, "slot-id");
  assert.equal(order.fulfillmentGroups.length, 1);
});

test("mirrors site-visit status to the order even when other groups exist", () => {
  assert.equal(shouldMirrorFulfillmentStatus("SITE_VISIT", 2), true);
  assert.equal(shouldMirrorFulfillmentStatus("DELIVERY", 2), false);
  assert.equal(shouldMirrorFulfillmentStatus("DELIVERY", 0, true), true);
});
