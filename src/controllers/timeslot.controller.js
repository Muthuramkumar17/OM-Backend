const TimeSlot = require("../models/TimeSlot.js");
const Order = require("../models/Order.js");
const ProductVariant = require("../models/ProductVariant.js");
const { successResponse, errorResponse } = require("../utils/response.js");
const {
  collectBookedIntervals,
  getConflictingBookings,
  parseTimeToMinutes,
  splitTimeSlot,
} = require("../utils/orderSchedule.js");

const getIstNow = () => {
  const now = new Date();
  const istString = now.toLocaleString("en-CA", { timeZone: "Asia/Kolkata", hour12: false });
  const [datePart, timePart = "00:00"] = istString.split(", ");
  const [h, m] = timePart.split(":").map(Number);
  return { date: datePart, minutes: (h || 0) * 60 + (m || 0) };
};

const getAvailableTimeSlots = async (req, res) => {
  try {
    const { date, variantId, duration, excludeOrderId } = req.query;
    const slots = await TimeSlot.find({ isActive: { $ne: false } }).sort({ shift: 1, startTime: 1 }).lean();
    const requestedDuration = Number(duration);
    const hasExplicitDuration = Number.isFinite(requestedDuration) && requestedDuration > 0;
    let requiredDuration = hasExplicitDuration ? requestedDuration : 0;
    if (!requiredDuration && variantId) {
      const variant = await ProductVariant.findById(variantId).select("durationMinutes bufferMinutes").lean();
      if (variant?.durationMinutes) {
        requiredDuration = Number(variant.durationMinutes) + Number(variant.bufferMinutes || 0);
      }
    }
    let bookings = [];
    if (date && Number.isFinite(new Date(date).getTime())) {
      const startOfDay = new Date(`${date}T00:00:00.000Z`);
      const endOfDay = new Date(`${date}T23:59:59.999Z`);
      const orders = await Order.find({
        status: { $ne: "CANCELLED" },
        $or: [
          { preferredDeliveryDate: { $gte: startOfDay, $lte: endOfDay } },
          { siteVisitDate: { $gte: startOfDay, $lte: endOfDay } },
          { installationDate: { $gte: startOfDay, $lte: endOfDay } },
          { "fulfillmentGroups.date": { $gte: startOfDay, $lte: endOfDay } },
        ],
      })
        .select("preferredDeliveryDate preferredTimeSlotId preferredStartTime preferredEndTime siteVisitDate siteVisitTimeSlotId siteVisitStartTime siteVisitEndTime installationDate installationTimeSlotId installationStartTime installationEndTime fulfillmentGroups")
        .lean();
      bookings = collectBookedIntervals(orders, String(date).slice(0, 10), excludeOrderId);
    }

    const istNow = getIstNow();
    const isToday = Boolean(date && date === istNow.date);
    const isPastDate = Boolean(date && String(date).slice(0, 10) < istNow.date);
    const enriched = slots.flatMap((slot) => {
      const slotStart = parseTimeToMinutes(slot.startTime);
      const slotEnd = parseTimeToMinutes(slot.endTime);
      const slotDuration =
        slotStart === null || slotEnd === null
          ? 0
          : slotEnd >= slotStart
            ? slotEnd - slotStart
            : (24 * 60 - slotStart) + slotEnd;
      const intervals = hasExplicitDuration
        ? splitTimeSlot(slot, requestedDuration)
        : [{
            ...slot,
            timeSlotId: String(slot._id),
            slotKey: `${slot._id}:${slot.startTime}`,
            slotDurationMinutes: slotDuration,
            requiredDurationMinutes: requiredDuration,
          }];

      return intervals.map((interval) => {
        const startMins = parseTimeToMinutes(interval.startTime);
        const isPastToday = isToday && startMins !== null && startMins <= istNow.minutes;
        const conflicts = hasExplicitDuration
          ? getConflictingBookings(bookings, interval.timeSlotId, interval.startTime, interval.endTime)
          : [];
        let reason = null;
        if (isPastDate) reason = "Date has passed";
        else if (isPastToday) reason = "Slot time has passed for today";
        else if (requiredDuration > 0 && interval.slotDurationMinutes < requiredDuration) {
          reason = `Requires ${requiredDuration} mins (slot is only ${interval.slotDurationMinutes} mins)`;
        }
        else if (conflicts.length) reason = "This time slot is already booked";

        return {
          ...interval,
          shift: slot.shift || "General",
          bookedCount: hasExplicitDuration
            ? conflicts.length
            : bookings.filter((booking) => booking.timeSlotId === interval.timeSlotId).length,
          available: !reason,
          unavailableReason: reason,
        };
      });
    });

    return successResponse(res, enriched, "Available time slots fetched successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const createTimeSlot = async (req, res) => {
  try {
    const item = await TimeSlot.create({
      ...req.body,
      createdBy: req.user?.userId || null,
    });
    return successResponse(res, item, "TimeSlot created successfully", 201);
  } catch (error) { return errorResponse(res, error.message); }
};

const getTimeSlots = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const items = (await TimeSlot.find().sort({ shift: 1, startTime: 1, createdAt: -1 }).limit(limit).lean())
      .map((item) => ({ ...item, shift: item.shift || "General" }));
    return successResponse(res, items, "TimeSlots fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const getTimeSlotById = async (req, res) => {
  try {
    const item = await TimeSlot.findById(req.params.id).lean();
    if (!item) return errorResponse(res, "TimeSlot not found", 404);
    return successResponse(res, item, "TimeSlot fetched successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const updateTimeSlot = async (req, res) => {
  try {
    const item = await TimeSlot.findByIdAndUpdate(req.params.id, { ...req.body, updatedBy: req.user?.userId || null }, { new: true, runValidators: true });
    if (!item) return errorResponse(res, "TimeSlot not found", 404);
    return successResponse(res, item, "TimeSlot updated successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

const deleteTimeSlot = async (req, res) => {
  try {
    const item = await TimeSlot.findByIdAndUpdate(req.params.id, { isActive: false, updatedBy: req.user?.userId || null }, { new: true });
    if (!item) return errorResponse(res, "TimeSlot not found", 404);
    return successResponse(res, item, "TimeSlot deleted successfully");
  } catch (error) { return errorResponse(res, error.message); }
};

module.exports = { createTimeSlot, getTimeSlots, getAvailableTimeSlots, getTimeSlotById, updateTimeSlot, deleteTimeSlot };

