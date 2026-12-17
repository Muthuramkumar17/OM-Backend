const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const groupOrderBuckets = (groupsByKey, orderItems) => {
  const bucketsByType = new Map();
  for (const group of groupsByKey.values()) {
    let bucket = bucketsByType.get(group.type);
    if (!bucket) {
      bucket = { type: group.type, groups: [], items: [], subtotal: 0, taxAmount: 0 };
      bucketsByType.set(group.type, bucket);
    }
    bucket.groups.push(group);
  }

  for (const item of orderItems) {
    const group = groupsByKey.get(item.scheduleGroupKey);
    const bucket = bucketsByType.get(group.type);
    bucket.items.push(item);
    bucket.subtotal = money(bucket.subtotal + money(item.unitPrice * item.quantity));
    bucket.taxAmount = money(bucket.taxAmount + item.taxAmount);
  }

  return [...bucketsByType.values()];
};

const allocateCheckoutPayment = (buckets, amount) => {
  let remaining = money(amount);
  const allocations = new Map();
  const prioritizedBuckets = [...buckets].sort((a, b) => {
    if (a.type === "DELIVERY") return -1;
    if (b.type === "DELIVERY") return 1;
    return 0;
  });

  for (const bucket of prioritizedBuckets) {
    const total = money(bucket.subtotal + bucket.taxAmount);
    const paid = money(Math.min(remaining, total));
    allocations.set(bucket.type, paid);
    remaining = money(remaining - paid);
  }

  return allocations;
};

const isValidPartialPayment = (amount, payableTotal) => {
  const received = Number(amount);
  const total = Number(payableTotal);
  return (
    Number.isFinite(received) &&
    Number.isFinite(total) &&
    money(received) > 0 &&
    money(received) < money(total)
  );
};

const hasStandaloneSiteVisitConflict = (products) =>
  products.length > 1 && products.some((product) => product?.requiresSiteVisit);

module.exports = {
  groupOrderBuckets,
  allocateCheckoutPayment,
  isValidPartialPayment,
  hasStandaloneSiteVisitConflict,
};
