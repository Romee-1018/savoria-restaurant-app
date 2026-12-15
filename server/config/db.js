const mongoose = require("mongoose");

// One cached connection: on Vercel every request may reuse a warm function,
// so we connect once and share the same (or the pending) connection.
let connectionPromise = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
      .then((m) => {
        console.log("MongoDB connected");
        return m.connection;
      })
      .catch((error) => {
        connectionPromise = null; // allow a retry on the next request
        throw error;
      });
  }

  try {
    return await connectionPromise;
  } catch (error) {
    console.error(error);
    if (process.env.VERCEL) throw error; // serverless: report the error, never exit
    process.exit(1);
  }
};

module.exports = connectDB;