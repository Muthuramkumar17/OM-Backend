const PERMISSION_MODULES = [
  "DASHBOARD",
  "MASTERS",
  "CUSTOMERS",
  "CUSTOMER_ADDRESSES",
  "PRODUCTS",
  "PRODUCT_ATTRIBUTES",
  "PRODUCT_VARIANTS",
  "PRICING",
  "ORDERS",
  "QUOTATIONS",
  "VISITS",
  "SITE_VISITS",
  "INSTALLATIONS",
  "TECHNICIANS",
  "TECHNICIAN_ALLOCATION",
  "SCHEDULING",
  "CALENDAR",
  "PAYMENTS",
  "REFUNDS",
  "INVOICES",
  "SUBSCRIPTIONS",
  "REPORTS",
  "USERS",
  "ROLES",
  "PERMISSIONS",
  "AUDIT_LOGS",
  "SETTINGS",
];

const capability = (
  canView = false,
  canCreate = false,
  canUpdate = false,
  canDelete = false,
) => ({ canView, canCreate, canUpdate, canDelete });

const permissionsFor = (grants) =>
  Object.fromEntries(
    PERMISSION_MODULES.map((module) => [
      module,
      capability(...(grants[module] || [])),
    ]),
  );

const allPermissions = permissionsFor(
  Object.fromEntries(
    PERMISSION_MODULES.map((module) => [module, [true, true, true, true]]),
  ),
);

const operationalPermissions = permissionsFor({
  DASHBOARD: [true],
  MASTERS: [true],
  CUSTOMERS: [true],
  CUSTOMER_ADDRESSES: [true],
  PRODUCTS: [true],
  PRODUCT_ATTRIBUTES: [true],
  PRODUCT_VARIANTS: [true],
  PRICING: [true],
  ORDERS: [true, true, true],
  QUOTATIONS: [true, false, true],
  VISITS: [true, false, true],
  SITE_VISITS: [true, false, true],
  INSTALLATIONS: [true, false, true],
  TECHNICIANS: [true],
  TECHNICIAN_ALLOCATION: [true, true, true],
  SCHEDULING: [true],
  CALENDAR: [true],
  PAYMENTS: [true, true, true],
  INVOICES: [true],
});

const technicianPermissions = permissionsFor({
  DASHBOARD: [true],
  ORDERS: [true],
  VISITS: [true, false, true],
  SITE_VISITS: [true, false, true],
  INSTALLATIONS: [true, false, true],
  SCHEDULING: [true],
  CALENDAR: [true],
});

module.exports = {
  locationCatalog: [
    {
      stateName: "Tamil Nadu",
      districts: [
        {
          districtName: "Chennai",
          cities: [{ cityName: "Chennai", pincode: "600001" }],
        },
        {
          districtName: "Madurai",
          cities: [{ cityName: "Madurai", pincode: "625001" }],
        },
      ],
    },
    {
      stateName: "Karnataka",
      districts: [
        {
          districtName: "Bengaluru Urban",
          cities: [{ cityName: "Bengaluru", pincode: "560001" }],
        },
        {
          districtName: "Dakshina Kannada",
          cities: [{ cityName: "Mangaluru", pincode: "575001" }],
        },
      ],
    },
  ],
  roles: [
    {
      roleName: "Admin",
      description: "System Administrator",
      canView: true,
      canCreate: true,
      canUpdate: true,
      canDelete: true,
      permissions: allPermissions,
    },
    {
      roleName: "Manager",
      description: "Operations Manager",
      canView: true,
      canCreate: true,
      canUpdate: true,
      canDelete: false,
      permissions: operationalPermissions,
    },
    {
      roleName: "Technician",
      description: "Field Technician",
      canView: true,
      canCreate: false,
      canUpdate: true,
      canDelete: false,
      permissions: technicianPermissions,
    },
  ],

  testUsers: [
    {
      name: "Admin",
      email: "admin@gmail.com",
      roleName: "Admin",
      passwordEnv: "SEED_ADMIN_PASSWORD",
    },
    {
      name: "Manager",
      email: "manager@gmail.com",
      roleName: "Manager",
      passwordEnv: "SEED_MANAGER_PASSWORD",
    },
    {
      name: "Technician Test User",
      email: "technician@gmail.com",
      roleName: "Technician",
      passwordEnv: "SEED_TECHNICIAN_PASSWORD",
    },
  ],

  paymentMethods: [
    {
      methodName: "Cash",
      description: "Cash Payment",
      displayOrder: 1,
    },
    {
      methodName: "UPI",
      description: "UPI Payment",
      displayOrder: 2,
    },
    {
      methodName: "Bank Transfer",
      description: "Bank Transfer",
      displayOrder: 3,
    },
    {
      methodName: "Credit Card",
      description: "Credit Card",
      displayOrder: 4,
    },
    {
      methodName: "Debit Card",
      description: "Debit Card",
      displayOrder: 5,
    },
  ],

  timeSlots: [
    {
      name: "08:00 AM - 06:00 PM",
      startTime: "08:00",
      endTime: "18:00",
    },
  ],

  skills: [
    {
      skillName: "Installation",
      description: "Product Installation",
      displayOrder: 1,
    },
    {
      skillName: "Cleaning",
      description: "Cleaning Services",
      displayOrder: 2,
    },
    {
      skillName: "Site Visit",
      description: "On-Site Assessment And Measurement",
      displayOrder: 3,
    },
  ],

  taxes: [
    {
      state: "Karnataka",
      city: "Bengaluru",
      cgstRate: 9,
      sgstRate: 9,
      displayOrder: 1,
    },
  ],

  invoiceConfiguration: {
    companyName: "Meenakousalya Private Limited",
    companyAddress: {
      line1: "Ground Floor, Bearing Door No.514, K. R. Garden 8th Block, Koramangala",
      line2: "Gadag Betageri, Bengaluru",
    },
    gstin: "29AASCM1112C1ZP",
    pan: "",
    cinNumber: "",
    stateName: "Karnataka",
    stateCode: "29",
    logo: "",
    companyPhone: "9743859865",
    alternatePhone: "",
    email: "",
    website: "",
    bankName: "",
    accountHolderName: "",
    accountNumber: "",
    ifscCode: "",
    branch: "",
    upiId: "",
    signature: "",
    signatureImage: "",
    authorizedSignatoryName: "",
    authorizedSignatoryDesignation: "",
    declarationText: "We Declare That This Invoice Shows The Actual Price Of The Goods Described And That All Particulars Are True And Correct.",
    termsAndConditions: "",
    footerText: "This Is A Computer Generated Invoice",
    invoicePrefix: "INV",
    invoiceStartNumber: 591,
    invoiceNumberLength: 3,
    bankDetails: {
      bankName: "",
      accountHolderName: "",
      accountNumber: "",
      ifscCode: "",
      branch: "",
      upiId: "",
    },
    contactInformation: null,
    invoiceSettings: null,
    displaySettings: {
      showHSN: true,
      showTaxBreakup: true,
      showBankDetails: true,
      showSignature: true,
      showDeclaration: true,
      showTermsAndConditions: true,
      showAmountInWords: true,
    },
    isActive: true,
  },

  products: [
    {
      productName: "Hanger",
      description: "Hanger Installation",
      hsnSac: "39269061",
      displayOrder: 1,
    },
    {
      productName: "Shoe Rack",
      description: "Shoe Rack Installation",
      hsnSac: "94035090",
      displayOrder: 2,
    },
    {
      productName: "Mosquito Net",
      description: "Mosquito Net Installation",
      hsnSac: "63049270",
      displayOrder: 3,
      requiresSiteVisit: true,
    },
  ],

  productAttributes: [
    {
      productName: "Hanger",
      attributeName: "Grade",
      displayOrder: 1,
      isRequired: true,
      values: ["304 SS", "202 SS"],
    },
    {
      productName: "Hanger",
      attributeName: "Size",
      displayOrder: 2,
      isRequired: true,
      values: ["8 Ft", "7 Ft", "6 Ft", "5 Ft", "4 Ft"],
    },
    {
      productName: "Hanger",
      attributeName: "Line Count",
      displayOrder: 3,
      isRequired: true,
      values: ["6 Lines", "3 Lines"],
    },
    {
      productName: "Shoe Rack",
      attributeName: "Shelf Count",
      displayOrder: 1,
      isRequired: true,
      values: ["5 Shelves", "4 Shelves", "3 Shelves"],
    },
    {
      productName: "Shoe Rack",
      attributeName: "Colour",
      displayOrder: 2,
      isRequired: true,
      values: ["Ivory", "Brown"],
    },
  ],

  productVariantPricing: [
    {
      productName: "Hanger",
      durationMinutes: 60,
      basePrice: 1000,
      inactiveCombinations: ["202 SS|4 Ft|3 Lines"],
      valuePriceAdjustments: {
        Grade: {
          "304 SS": 300,
          "202 SS": 0,
        },
        Size: {
          "8 Ft": 400,
          "7 Ft": 300,
          "6 Ft": 200,
          "5 Ft": 100,
          "4 Ft": 0,
        },
        "Line Count": {
          "6 Lines": 200,
          "3 Lines": 0,
        },
      },
    },
    {
      productName: "Shoe Rack",
      durationMinutes: 60,
      basePrice: 1500,
      inactiveCombinations: ["3 Shelves|Ivory"],
      valuePriceAdjustments: {
        "Shelf Count": {
          "5 Shelves": 600,
          "4 Shelves": 300,
          "3 Shelves": 0,
        },
        Colour: {
          Ivory: 0,
          Brown: 100,
        },
      },
    },
  ],
};
