const normalizeGroupKey = (value) => String(value || "").trim().toUpperCase();

const findFulfillmentGroup = (groups, groupKey, groupType) => {
  if (!Array.isArray(groups) || !groups.length) return null;

  const requestedKey = normalizeGroupKey(groupKey);
  const requestedType = normalizeGroupKey(groupType) || requestedKey;
  const exactGroup = groups.find(
    (group) =>
      normalizeGroupKey(group.key) === requestedKey ||
      normalizeGroupKey(group._id) === requestedKey,
  );
  if (exactGroup) return exactGroup;

  const typedGroups = groups.filter(
    (group) => normalizeGroupKey(group.type) === requestedType,
  );
  if (typedGroups.length === 1) return typedGroups[0];
  const soleGroup = groups.length === 1 ? groups[0] : null;
  const soleKey = normalizeGroupKey(soleGroup?.key);
  return soleGroup &&
    !normalizeGroupKey(soleGroup.type) &&
    !["DELIVERY", "SITE_VISIT"].includes(soleKey)
    ? soleGroup
    : null;
};

const createLegacySiteVisitGroup = (order, requestedGroupType) => {
  if (
    normalizeGroupKey(requestedGroupType) !== "SITE_VISIT" ||
    !order?.requiresSiteVisit ||
    !order.siteVisitDate ||
    !order.siteVisitTimeSlotId
  ) {
    return null;
  }

  order.fulfillmentGroups = Array.isArray(order.fulfillmentGroups) ? order.fulfillmentGroups : [];
  order.fulfillmentGroups.push({
    key: "SITE_VISIT",
    type: "SITE_VISIT",
    date: order.siteVisitDate,
    timeSlotId: order.siteVisitTimeSlotId,
    startTime: order.siteVisitStartTime,
    endTime: order.siteVisitEndTime,
    status: order.siteVisitStatus || "SCHEDULED",
  });
  return order.fulfillmentGroups[order.fulfillmentGroups.length - 1];
};

const shouldMirrorFulfillmentStatus = (groupType, groupCount, isLegacySiteVisitGroup = false) =>
  isLegacySiteVisitGroup ||
  groupCount === 1 ||
  normalizeGroupKey(groupType) === "SITE_VISIT";

module.exports = {
  createLegacySiteVisitGroup,
  findFulfillmentGroup,
  shouldMirrorFulfillmentStatus,
};
