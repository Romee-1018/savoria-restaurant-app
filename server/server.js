const express = require("express");
const cors = require("cors");
require("dotenv").config();

const connectDB = require("./config/db");
const menuRoutes = require("./routes/menuRoutes");
const authRoutes = require("./routes/authRoutes");
const orderRoutes = require("./routes/orderRoutes");
const reservationRoutes = require("./routes/reservationRoutes");
const tableRoutes = require("./routes/tableRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const app = express();

app.use(cors());
app.use(express.json());
// JazzCash / Easypaisa send their results as HTML form posts
app.use(express.urlencoded({ extended: false }));

// Health check (works even when the database is down)
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    time: new Date().toISOString(),
  });
});

// AUTO_SEED=true: fill a brand-new, empty database with the demo data (runs once).
// Never deletes or duplicates anything if data already exists.
let seedPromise = null;
const seedOnce = () => {
  if ((process.env.AUTO_SEED || "").trim().toLowerCase() !== "true") return null;
  if (!seedPromise) {
    seedPromise = require("./seedData")
      .autoSeedIfEmpty()
      .catch((error) => {
        console.error("AUTO_SEED failed:", error.message);
        seedPromise = null;
      });
  }
  return seedPromise;
};

// Make sure the (cached) database connection is ready before any API route.
app.use(async (req, res, next) => {
  try {
    await connectDB();
    await seedOnce();
    next();
  } catch (error) {
    next(error);
  }
});

// Menu API
app.use("/api/menu", menuRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/tables", tableRoutes);
app.use("/api/payments", paymentRoutes);


// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  // For database problems show only the error type/code (never the message or connection string)
  if (/Mongo/.test(err.name || "")) {
    return res.status(500).json({ error: "Database error", type: err.name, code: err.code || null });
  }
  res.status(500).json({ error: "Server error" });
});

const PORT = process.env.PORT || 5000;

// Locally (npm start / npm run dev) we connect, seed if needed, then listen.
// On Vercel the platform calls the exported app for each request instead.
if (!process.env.VERCEL) {
  connectDB().then(async () => {
    await seedOnce();
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  });
}

module.exports = app;