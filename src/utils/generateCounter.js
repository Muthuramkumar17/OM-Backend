const Counter = require("../models/counter.js");

const generateCounter = async (
  moduleName,
  prefix,
  options = {}
) => {
  const { initialSequenceValue, ...counterOptions } = options;
  const update = { $inc: { sequenceValue: 1 } };
  if (Number.isFinite(initialSequenceValue)) {
    update.$setOnInsert = { sequenceValue: Math.max(0, Number(initialSequenceValue)) };
  }
  const counter = await Counter.findOneAndUpdate(
    { module: moduleName },
    update,
    {
      returnDocument: "after",
      upsert: true,
      ...counterOptions,
    }
  );

  return `${prefix}-${counter.sequenceValue}`;
};

module.exports = generateCounter;
