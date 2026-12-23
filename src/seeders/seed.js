require("dotenv").config();

const mongoose = require("mongoose");
const { formatTextPlugin } = require("../utils/response.js");

mongoose.plugin(formatTextPlugin);

const connectDB = require("../config/db.js");

const Role = require("../models/Role.js");
const User = require("../models/User.js");
const PaymentMethod = require("../models/PaymentMethod.js");
const TimeSlot = require("../models/TimeSlot.js");
const Skill = require("../models/Skill.js");
const Tax = require("../models/Tax.js");
const State = require("../models/State.js");
const District = require("../models/District.js");
const City = require("../models/City.js");
const Product = require("../models/Product.js");
const ProductAttribute = require("../models/ProductAttribute.js");
const ProductAttributeValue = require("../models/ProductAttributeValue.js");
const ProductVariant = require("../models/ProductVariant.js");
const ProductPricing = require("../models/ProductPricing.js");
const InvoiceConfiguration = require("../models/InvoiceConfiguration.js");

const generateCounter = require("../utils/generateCounter.js");
const generateVariantKey = require("../utils/generateVariantKey.js");

const seedData = require("./seedData.js");

const upsertSeedItem = (Model, filter, data) =>
  Model.findOneAndUpdate(
    filter,
    { $set: data },
    {
      upsert: true,
      returnDocument: "after",
      runValidators: true,
    }
  );

const seedLocationCatalog = async () => {
  const desiredStates = seedData.locationCatalog.map(
    (state) => state.stateName,
  );
  const desiredDistricts = seedData.locationCatalog.flatMap((state) =>
    state.districts.map((district) => district.districtName),
  );
  const desiredCities = seedData.locationCatalog.flatMap((state) =>
    state.districts.flatMap((district) =>
      district.cities.map((city) => city.cityName),
    ),
  );

  for (const stateData of seedData.locationCatalog) {
    const state = await upsertSeedItem(
      State,
      { stateName: stateData.stateName },
      { stateName: stateData.stateName, isActive: true },
    );
    for (const districtData of stateData.districts) {
      const district = await upsertSeedItem(
        District,
        {
          stateId: state._id,
          districtName: districtData.districtName,
        },
        {
          stateId: state._id,
          districtName: districtData.districtName,
          isActive: true,
        },
      );
      for (const cityData of districtData.cities) {
        await City.findOneAndUpdate(
          { districtId: district._id, cityName: cityData.cityName },
          {
            $setOnInsert: {
              districtId: district._id,
              stateId: state._id,
              cityName: cityData.cityName,
              createdBy: null,
            },
            $set: {
              isActive: true,
              pincode: cityData.pincode,
            },
          },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
          },
        );
      }
    }
  }

  await State.updateMany(
    { createdBy: null, stateName: { $nin: desiredStates } },
    { $set: { isActive: false } },
  );
  await District.updateMany(
    { createdBy: null, districtName: { $nin: desiredDistricts } },
    { $set: { isActive: false } },
  );
  await City.updateMany(
    { createdBy: null, cityName: { $nin: desiredCities } },
    { $set: { isActive: false } },
  );
  console.log("Location catalog seeded");
};

const seedTestUsers = async () => {
  if (process.env.NODE_ENV === "production") {
    console.log("Skipping test users in production");
    return;
  }

  const missingPasswordEnvs = seedData.testUsers
    .map((testUser) => testUser.passwordEnv)
    .filter((envName) => !process.env[envName]);
  if (missingPasswordEnvs.length > 0) {
    throw new Error(
      `Missing required test user password environment variables: ${missingPasswordEnvs.join(", ")}`
    );
  }

  for (const testUser of seedData.testUsers) {
    const role = await Role.findOne({ roleName: testUser.roleName });
    if (!role) {
      throw new Error(
        `Role "${testUser.roleName}" not found while seeding test users`
      );
    }

    let user = await User.findOne({ email: testUser.email });
    if (!user) {
      user = new User({ email: testUser.email });
    }

    user.name = testUser.name;
    user.roleId = role._id;
    user.isActive = true;
    user.password = process.env[testUser.passwordEnv];
    await user.save();
  }

  console.log("Test users seeded");
};

const seed = async () => {
  try {
    await connectDB();

    console.log("Seeding started...");

    for (const roleData of seedData.roles) {
      await Role.findOneAndUpdate(
        { roleName: roleData.roleName },
        roleData,
        {
          upsert: true,
          returnDocument: "after",
        }
      );
    }
    console.log("Roles seeded");

    await seedTestUsers();

    await seedLocationCatalog();

    for (const paymentMethod of seedData.paymentMethods) {
      await upsertSeedItem(
        PaymentMethod,
        { methodName: paymentMethod.methodName },
        paymentMethod
      );
    }
    console.log("Payment methods seeded");

    for (const timeSlot of seedData.timeSlots) {
      await upsertSeedItem(
        TimeSlot,
        { name: timeSlot.name },
        timeSlot
      );
    }
    console.log("Time slots seeded");

    for (const skill of seedData.skills) {
      await upsertSeedItem(
        Skill,
        { skillName: skill.skillName },
        skill
      );
    }
    console.log("Skills seeded");

    let karnatakaTax = null;
    for (const tax of seedData.taxes) {
      const seededTax = await upsertSeedItem(
        Tax,
        { state: tax.state, city: tax.city },
        tax
      );
      if (tax.state === "Karnataka") karnatakaTax = seededTax;
    }
    console.log("Taxes seeded");
    if (!karnatakaTax) {
      throw new Error("Karnataka tax configuration not found while seeding product variants");
    }

    await upsertSeedItem(
      InvoiceConfiguration,
      { isActive: true },
      seedData.invoiceConfiguration,
    );
    console.log("Invoice configuration seeded");

    for (const productData of seedData.products) {
      const existingProduct = await Product.findOne({
        productName: productData.productName,
      });

      if (existingProduct) {
        await Product.updateOne(
          { _id: existingProduct._id },
          { $set: { ...productData, taxId: karnatakaTax._id } },
          { runValidators: true }
        );
      } else {
        await Product.create({
          ...productData,
          taxId: karnatakaTax._id,
          productCode: await generateCounter("product", "PROD"),
        });
      }
    }
    console.log("Products seeded");

    for (const productData of seedData.products.filter(
      (item) => item.requiresSiteVisit
    )) {
      const product = await Product.findOne({
        productName: productData.productName,
      });
      if (!product) {
        throw new Error(
          `Product "${productData.productName}" not found while disabling its default variant`
        );
      }

      const defaultVariant = await ProductVariant.findOne({
        productId: product._id,
        variantKey: `DEFAULT-${product._id}`,
        isActive: { $ne: false },
      });
      if (defaultVariant) {
        await ProductPricing.updateMany(
          {
            productVariantId: defaultVariant._id,
            isActive: { $ne: false },
          },
          { $set: { isActive: false } }
        );
        await ProductVariant.updateOne(
          { _id: defaultVariant._id },
          { $set: { isActive: false } }
        );
      }
    }

    for (const attributeData of seedData.productAttributes) {
      const product = await Product.findOne({
        productName: attributeData.productName,
      });

      if (!product) {
        throw new Error(
          `Product "${attributeData.productName}" not found while seeding attributes`
        );
      }

      const attribute = await upsertSeedItem(
        ProductAttribute,
        {
          productId: product._id,
          attributeName: attributeData.attributeName,
        },
        {
          productId: product._id,
          attributeName: attributeData.attributeName,
          displayOrder: attributeData.displayOrder,
          isRequired: attributeData.isRequired,
        }
      );

      for (const [index, value] of attributeData.values.entries()) {
        await upsertSeedItem(
          ProductAttributeValue,
          {
            attributeId: attribute._id,
            value,
          },
          {
            attributeId: attribute._id,
            value,
            displayOrder: index + 1,
          }
        );
      }
    }
    console.log("Product attributes and values seeded");

    const installationSkill = await Skill.findOne({
      skillName: "Installation",
      isActive: true,
    });
    if (!installationSkill) {
      throw new Error('Active "Installation" skill not found while seeding variants');
    }

    for (const pricingData of seedData.productVariantPricing) {
      const product = await Product.findOne({
        productName: pricingData.productName,
      });

      if (!product) {
        throw new Error(
          `Product "${pricingData.productName}" not found while seeding variants`
        );
      }

      const configuredAttributeData = seedData.productAttributes.filter(
        (attributeData) =>
          attributeData.productName === pricingData.productName
      );
      const attributes = [];
      for (const attributeData of configuredAttributeData) {
        const attribute = await ProductAttribute.findOne({
          productId: product._id,
          attributeName: attributeData.attributeName,
          isActive: true,
        });

        if (!attribute) {
          throw new Error(
            `Active attribute "${attributeData.attributeName}" not found while seeding variants`
          );
        }

        const values = await ProductAttributeValue.find({
          attributeId: attribute._id,
          value: { $in: attributeData.values },
          isActive: true,
        });
        if (values.length !== attributeData.values.length) {
          throw new Error(
            `Active values for "${attributeData.attributeName}" do not match the seed data`
          );
        }

        attributes.push({ attribute, values });
      }

      const attributeNamesById = new Map(
        attributes.map(({ attribute }) => [
          String(attribute._id),
          attribute.attributeName,
        ])
      );
      const valueNamesById = new Map();
      let combinations = [[]];

      for (const { attribute, values } of attributes) {
        for (const value of values) {
          valueNamesById.set(String(value._id), value.value);
        }

        combinations = combinations.flatMap((combination) =>
          values.map((value) => [
            ...combination,
            {
              attributeId: attribute._id,
              valueId: value._id,
            },
          ])
        );
      }

      for (const variantCombination of combinations) {
        const combinationValues = variantCombination
          .map((item) => valueNamesById.get(String(item.valueId)))
          .join("|");
        const isInactive = pricingData.inactiveCombinations?.includes(combinationValues) || false;
        const variantPrice = variantCombination.reduce(
          (total, item) => {
            const attributeName = attributeNamesById.get(
              String(item.attributeId)
            );
            const valueName = valueNamesById.get(String(item.valueId));
            const adjustment =
              pricingData.valuePriceAdjustments[attributeName]?.[valueName];

            if (!Number.isFinite(adjustment)) {
              throw new Error(
                `No sample price adjustment configured for "${attributeName}: ${valueName}"`
              );
            }

            return total + adjustment;
          },
          pricingData.basePrice
        );
        const generatedVariantKey =
          generateVariantKey(variantCombination);
        const variantKey = generatedVariantKey;

        const variant = await ProductVariant.findOneAndUpdate(
          { variantKey },
          {
            $set: {
              productId: product._id,
              variantCombination,
              skillIds: [installationSkill._id],
              durationMinutes: pricingData.durationMinutes,
              isActive: true,
            },
            $setOnInsert: { variantKey },
          },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
          }
        );

        if (!variant) {
          throw new Error(
            `Failed to seed variant "${variantKey}" for "${product.productName}"`
          );
        }

        await ProductPricing.updateMany(
          {
            productVariantId: variant._id,
            taxId: null,
          },
          {
            $set: {
              taxId: karnatakaTax._id,
              price: variantPrice,
              isActive: !isInactive,
            },
          }
        );

        await upsertSeedItem(
          ProductPricing,
          {
            productVariantId: variant._id,
            taxId: karnatakaTax._id,
          },
          {
            productVariantId: variant._id,
            taxId: karnatakaTax._id,
            price: variantPrice,
            isActive: !isInactive,
          }
        );
      }
    }
    console.log("Product variants and sample prices seeded");

    console.log("Seeding completed successfully");

    process.exit(0);
  } catch (error) {
    console.error("Seeder error:", error.message);
    process.exit(1);
  }
};

seed();
