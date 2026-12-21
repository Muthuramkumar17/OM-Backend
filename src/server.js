require("dotenv").config({ quiet: true });

const mongoose = require("mongoose");
const app = require("./app.js");
const connectDB = require("./config/db.js");
const {
  ensureDefaultOrderStatuses,
} = require("./controllers/orderStatus.controller.js");
const {
  migrateLegacyLocationCatalog,
} = require("./controllers/state.controller.js");

const PORT = process.env.PORT || 5000;

// Start Server
const startServer = async () => {
  try {
    await connectDB();
    await migrateLegacyLocationCatalog();
    await ensureDefaultOrderStatuses();

    const server = app.listen(PORT, () => {
      console.log(`🚀 Server Listening on Port ${PORT}`);
    });

    // Gracefully Shut Down Server
    const shutdown = async (signal) => {
      server.close(async () => {
        await mongoose.connection.close();
        process.exit(0);
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error(`❌ Server Startup Failed: ${error.message}`);
    process.exit(1);
  }
};

startServer();
