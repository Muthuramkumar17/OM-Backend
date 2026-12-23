const Counter = require("../models/counter.js");

const generateCounter = async (
  moduleName,
  prefix,
  options = {}
) => {
  const { initialSequenceValue, ...counterOptions } = options;
  // `$inc` and `$setOnInsert` cannot target the same field in MongoDB. Use an
  // update pipeline for configured starting values so the first generated
  // number is atomic and does not fail with a sequenceValue path conflict.
  const update = Number.isFinite(initialSequenceValue)
    ? [{
        $set: {
          sequenceValue: {
            $add: [
              { $ifNull: ["$sequenceValue", Math.max(0, Number(initialSequenceValue))] },
              1,
            ],
          },
        },
      }]
    : { $inc: { sequenceValue: 1 } };
  const counter = await Counter.findOneAndUpdate(
    { module: moduleName },
    update,
    {
      returnDocument: "after",
      upsert: true,
      ...(Array.isArray(update) ? { updatePipeline: true } : {}),
      ...counterOptions,
    }
  );

  return `${prefix}-${counter.sequenceValue}`;
};

module.exports = generateCounter;
