const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    items: [
      {
        menuItem: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "MenuItem",
          required: true,
        },
        name: {
          type: String,
          required: true,
        },
        quantity: {
          type: Number,
          required: true,
          min: 1,
        },
        price: {
          type: Number,
          required: true,
          min: 0,
        },
      },
    ],

    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    status: {
      type: String,
      enum: ["Pending", "Preparing", "Ready", "Served", "Cancelled"],
      default: "Pending",
    },

    // ---- Payment (Quiz 4: JazzCash / Easypaisa sandbox) ----
    paymentMethod: {
      type: String,
      enum: ["Cash", "JazzCash", "Easypaisa"],
      default: "Cash",
    },

    paymentStatus: {
      type: String,
      enum: ["Unpaid", "Pending", "Paid", "Failed"],
      default: "Unpaid",
    },

    payment: {
      // Our reference sent to the gateway (JazzCash pp_TxnRefNo / Easypaisa orderRefNum)
      txnRef: { type: String, index: true },
      // "sandbox" or "mock" (demo without real credentials)
      mode: String,
      // Amount charged in PKR (always taken from totalAmount on the server)
      amount: Number,
      // Code and message the gateway sent back
      responseCode: String,
      responseMessage: String,
      // Where to send the user back inside the app after payment
      appReturnUrl: String,
      paidAt: Date,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Order", orderSchema);