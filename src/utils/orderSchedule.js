const ORDER_DURATION_MINUTES = 120;

const parseTimeToMinutes = (timeStr = "") => {
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (minutes > 59 || hours > 24 || (hours === 24 && minutes !== 0)) return null;
  if (meridiem && hours > 12) return null;
  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;
  if (hours === 24) return 24 * 60;
  if (hours > 23) return null;
  return hours * 60 + minutes;
};

const formatTime = (minutes) => {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
};

const splitTimeSlot = (slot, duration = ORDER_DURATION_MINUTES) => {
  const start = parseTimeToMinutes(slot.startTime);
  const end = parseTimeToMinutes(slot.endTime);
  if (start === null || end === null || end <= start || duration <= 0) return [];

  const result = [];
  for (let intervalStart = start; intervalStart + duration <= end; intervalStart += duration) {
    const startTime = formatTime(intervalStart);
    const endTime = formatTime(intervalStart + duration);
    result.push({
      ...slot,
      timeSlotId: String(slot._id),
      slotKey: `${slot._id}:${startTime}`,
      name: `${startTime} - ${endTime}`,
      startTime,
      endTime,
      slotDurationMinutes: duration,
      requiredDurationMinutes: duration,
    });
  }
  return result;
};

const isValidOrderInterval = (slot, startTime, endTime) => {
  const configuredStart = parseTimeToMinutes(slot?.startTime);
  const configuredEnd = parseTimeToMinutes(slot?.endTime);
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);

  return (
    configuredStart !== null &&
    configuredEnd !== null &&
    start !== null &&
    end !== null &&
    end - start === ORDER_DURATION_MINUTES &&
    start >= configuredStart &&
    end <= configuredEnd
  );
};

const dateKey = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

const getOrderScheduleType = (order) =>
  order?.requiresSiteVisit ||
  order?.siteVisitStatus ||
  (order?.fulfillmentGroups || []).some((group) => group.type === "SITE_VISIT")
    ? "SITE_VISIT"
    : "DELIVERY";

const collectBookedIntervals = (orders, targetDate, excludedOrderId = null) => {
  const bookings = [];
  const addBooking = (date, timeSlotId, startTime, endTime, seen) => {
    if (dateKey(date) !== targetDate || !timeSlotId) return;
    const booking = {
      timeSlotId: String(timeSlotId),
      startTime: startTime || null,
      endTime: endTime || null,
    };
    const key = `${booking.timeSlotId}:${booking.startTime || ""}:${booking.endTime || ""}`;
    if (!seen.has(key)) {
      seen.add(key);
      bookings.push(booking);
    }
  };

  for (const order of orders || []) {
    if (excludedOrderId && String(order._id) === String(excludedOrderId)) continue;
    const seen = new Set();
    addBooking(order.preferredDeliveryDate, order.preferredTimeSlotId, order.preferredStartTime, order.preferredEndTime, seen);
    addBooking(order.siteVisitDate, order.siteVisitTimeSlotId, order.siteVisitStartTime, order.siteVisitEndTime, seen);
    addBooking(order.installationDate, order.installationTimeSlotId, order.installationStartTime, order.installationEndTime, seen);
    for (const group of order.fulfillmentGroups || []) {
      addBooking(group.date, group.timeSlotId, group.startTime, group.endTime, seen);
    }
  }

  return bookings;
};

const getConflictingBookings = (bookings, timeSlotId, startTime, endTime) => {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === null || end === null) return [];

  return bookings.filter((booking) => {
    const bookedStart = parseTimeToMinutes(booking.startTime);
    const bookedEnd = parseTimeToMinutes(booking.endTime);
    if (bookedStart !== null && bookedEnd !== null) {
      return start < bookedEnd && end > bookedStart;
    }
    return booking.timeSlotId === String(timeSlotId);
  });
};

module.exports = {
  ORDER_DURATION_MINUTES,
  collectBookedIntervals,
  dateKey,
  formatTime,
  getOrderScheduleType,
  getConflictingBookings,
  isValidOrderInterval,
  parseTimeToMinutes,
  splitTimeSlot,
};
