const generateVariantKey = (variantCombination = []) => {
  return variantCombination
    .map((item) => String(item.attributeId) + "-" + String(item.valueId))
    .sort()
    .join("|");
};

module.exports = generateVariantKey;
