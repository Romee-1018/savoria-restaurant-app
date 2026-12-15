// Full reset: deletes users, menu items and tables, then re-inserts the demo data.
const mongoose = require("mongoose");
require("dotenv").config();

const User = require("./models/User");
const MenuItem = require("./models/MenuItem");
const Table = require("./models/Table");
const { insertDemoData } = require("./seedData");

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected");
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

const seedData = async () => {
  try {
    await connectDB();

    // Clear existing data
    await User.deleteMany();
    await MenuItem.deleteMany();
    await Table.deleteMany();

    console.log("Old data cleared");

    const counts = await insertDemoData();
    console.log(`${counts.users} users inserted`);
    console.log(`${counts.menuItems} menu items inserted`);
    console.log(`${counts.tables} tables inserted`);

    console.log("Seed completed successfully");

    await mongoose.connection.close();
    console.log("MongoDB connection closed");

    process.exit(0);
  } catch (error) {
    console.error("Seed error:", error);

    await mongoose.connection.close();

    process.exit(1);
  }
};

seedData();