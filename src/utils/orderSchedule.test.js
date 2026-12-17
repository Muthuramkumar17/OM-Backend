const test = require("node:test");
const assert = require("node:assert/strict");
const { collectBookedIntervals, getOrderScheduleType } = require("./orderSchedule.js");

test("rescheduling a quoted site-visit order stays on the site-visit group", () => {
  assert.equal(
    getOrderScheduleType({
      status: "QUOTED",
      requiresSiteVisit: true,
      siteVisitStatus: "QUOTED",
      fulfillmentGroups: [{ type: "SITE_VISIT", status: "QUOTED" }],
    }),
    "SITE_VISIT",
  );
});

test("regular orders continue to schedule delivery groups", () => {
  assert.equal(getOrderScheduleType({ status: "DRAFT", fulfillmentGroups: [] }), "DELIVERY");
});

test("availability checks can exclude the order being rescheduled", () => {
  const bookings = collectBookedIntervals(
    [
      {
        _id: "current-order",
        siteVisitDate: "2026-12-02T00:00:00.000Z",
        siteVisitTimeSlotId: "slot-1",
        siteVisitStartTime: "11:00",
        siteVisitEndTime: "13:00",
      },
      {
        _id: "other-order",
        preferredDeliveryDate: "2026-12-02T00:00:00.000Z",
        preferredTimeSlotId: "slot-2",
        preferredStartTime: "14:00",
        preferredEndTime: "16:00",
      },
    ],
    "2026-12-02",
    "current-order",
  );

  assert.equal(bookings.length, 1);
  assert.equal(bookings[0].startTime, "14:00");
});
