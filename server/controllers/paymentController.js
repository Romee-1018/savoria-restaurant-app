const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const { paymentConfig } = require("../payments/config");
const jazzcash = require("../payments/jazzcash");
const easypaisa = require("../payments/easypaisa");
const { autoPostForm, mockGatewayPage, resultPage } = require("../payments/html");
const { pktTimestamp } = require("../payments/time");

const GATEWAYS = ["JazzCash", "Easypaisa"];

// 20 characters, letters/numbers only (JazzCash pp_TxnRefNo limit is 20)
const newTxnRef = () =>
  "T" + pktTimestamp().slice(2) + crypto.randomInt(0, 1e7).toString().padStart(7, "0");

// Only send the user back to the app, never to some other website
const safeAppReturnUrl = (value) => {
  if (!value || typeof value !== "string") return "";
  try {
    const url = new URL(value);
    const appSchemes = ["exp:", "exps:", "helloapp:"];
    const localWeb =
      ["http:", "https:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1"].includes(url.hostname);
    return appSchemes.includes(url.protocol) || localWeb ? value : "";
  } catch {
    return "";
  }
};

const withParams = (base, params) => {
  if (!base) return "";
  const query = new URLSearchParams(params).toString();
  return base + (base.includes("?") ? "&" : "?") + query;
};

const paymentSummary = (order) => ({
  orderId: order._id,
  paymentMethod: order.paymentMethod,
  paymentStatus: order.paymentStatus,
  amount: order.payment?.amount ?? order.totalAmount,
  mode: order.payment?.mode,
  responseCode: order.payment?.responseCode,
  responseMessage: order.payment?.responseMessage,
  paidAt: order.payment?.paidAt,
});

// Saves the result and shows the final page that returns to the app
const finishPayment = async (res, order, { paid, pending, code, message }) => {
  // Never turn a paid order back into failed (e.g. user presses back and retries)
  if (order.paymentStatus !== "Paid") {
    order.paymentStatus = paid ? "Paid" : pending ? "Pending" : "Failed";
    order.payment.responseCode = code;
    order.payment.responseMessage = message;
    if (paid) order.payment.paidAt = new Date();
    await order.save();
  }

  const backUrl = withParams(order.payment.appReturnUrl, {
    orderId: String(order._id),
    status: order.paymentStatus,
  });

  res
    .status(200)
    .type("html")
    .send(resultPage({ paid: order.paymentStatus === "Paid", message, backUrl }));
};

const sendError = (res, status, message) =>
  res.status(status).type("html").send(resultPage({ paid: false, message, backUrl: "" }));

// ---------------------------------------------------------------------------
// POST /api/payments/start   (customer, logged in)
// body: { orderId, method: "JazzCash" | "Easypaisa", returnUrl }
// Returns the URL the app opens in the in-app browser.
// ---------------------------------------------------------------------------
const startPayment = async (req, res) => {
  try {
    const { orderId, method, returnUrl } = req.body;

    if (!mongoose.isValidObjectId(orderId)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }
    if (!GATEWAYS.includes(method)) {
      return res.status(400).json({ message: "Payment method must be JazzCash or Easypaisa" });
    }

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: "Order not found" });

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Access denied" });
    }
    if (order.status === "Cancelled") {
      return res.status(400).json({ message: "This order was cancelled" });
    }
    if (order.paymentStatus === "Paid") {
      return res.status(400).json({ message: "This order is already paid" });
    }

    const config = paymentConfig();
    const mode = method === "JazzCash" ? config.jazzcash.mode : config.easypaisa.mode;

    order.paymentMethod = method;
    order.paymentStatus = "Pending";
    order.payment = {
      txnRef: newTxnRef(), // a new reference for every attempt
      mode,
      // The amount always comes from the database total, never from the app
      amount: order.totalAmount,
      appReturnUrl: safeAppReturnUrl(returnUrl),
    };
    await order.save();

    const gatewayPath = method === "JazzCash" ? "jazzcash" : "easypaisa";
    const checkoutUrl =
      mode === "mock"
        ? `${config.publicUrl}/api/payments/mock/${order.payment.txnRef}`
        : `${config.publicUrl}/api/payments/${gatewayPath}/checkout/${order.payment.txnRef}`;

    res.status(200).json({ checkoutUrl, ...paymentSummary(order) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not start payment" });
  }
};

// GET /api/payments/order/:orderId   (owner or manager)
const getPaymentStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ message: "Order not found" });

    const isOwner = order.user.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "manager") {
      return res.status(403).json({ message: "Access denied" });
    }

    res.status(200).json(paymentSummary(order));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not load payment status" });
  }
};

const findPendingOrder = async (txnRef, method) => {
  if (!txnRef || !/^[A-Za-z0-9]{1,20}$/.test(String(txnRef))) return null;
  return Order.findOne({ "payment.txnRef": String(txnRef), paymentMethod: method });
};

// ---------------------------------------------------------------------------
// JazzCash
// ---------------------------------------------------------------------------

// GET /api/payments/jazzcash/checkout/:txnRef  (opened by the phone's browser)
const jazzcashCheckout = async (req, res) => {
  const order = await findPendingOrder(req.params.txnRef, "JazzCash");
  if (!order) return sendError(res, 404, "Payment request not found.");
  if (order.paymentStatus === "Paid") return finishPayment(res, order, { paid: true, message: "Already paid." });

  const config = paymentConfig();
  const fields = jazzcash.buildCheckoutFields({
    config: config.jazzcash,
    order,
    returnUrl: `${config.publicUrl}/api/payments/jazzcash/return`,
  });

  res.type("html").send(autoPostForm(config.jazzcash.checkoutUrl, fields, "Opening JazzCash"));
};

// POST /api/payments/jazzcash/return  (JazzCash posts the result here)
const jazzcashReturn = async (req, res) => {
  try {
    const body = { ...req.query, ...req.body };
    const config = paymentConfig();

    if (!jazzcash.verifyResponse(body, config.jazzcash.integritySalt)) {
      return sendError(res, 400, "Invalid response signature from JazzCash.");
    }

    const order = await findPendingOrder(body.pp_TxnRefNo, "JazzCash");
    if (!order) return sendError(res, 404, "Order for this payment was not found.");

    // The amount JazzCash charged must match what we asked for
    const expectedPaisa = String(Math.round(order.payment.amount * 100));
    const amountOk = !body.pp_Amount || String(body.pp_Amount) === expectedPaisa;

    const code = String(body.pp_ResponseCode || "");
    await finishPayment(res, order, {
      paid: jazzcash.isSuccess(code) && amountOk,
      pending: jazzcash.isPending(code),
      code,
      message: amountOk
        ? body.pp_ResponseMessage || `JazzCash response code ${code}`
        : "Amount mismatch, payment not accepted.",
    });
  } catch (error) {
    console.error(error);
    sendError(res, 500, "Something went wrong while saving the payment.");
  }
};

// ---------------------------------------------------------------------------
// Easypaisa
// ---------------------------------------------------------------------------

// GET /api/payments/easypaisa/checkout/:txnRef
const easypaisaCheckout = async (req, res) => {
  const order = await findPendingOrder(req.params.txnRef, "Easypaisa");
  if (!order) return sendError(res, 404, "Payment request not found.");
  if (order.paymentStatus === "Paid") return finishPayment(res, order, { paid: true, message: "Already paid." });

  const config = paymentConfig();
  const fields = easypaisa.buildIndexFields({
    config: config.easypaisa,
    order,
    postBackURL: `${config.publicUrl}/api/payments/easypaisa/token`,
  });

  res.type("html").send(autoPostForm(config.easypaisa.indexUrl, fields, "Opening Easypaisa"));
};

// GET /api/payments/easypaisa/token?auth_token=...   (step 2)
const easypaisaToken = async (req, res) => {
  const body = { ...req.query, ...req.body };
  if (!body.auth_token) return sendError(res, 400, "Easypaisa did not send an auth token.");

  const config = paymentConfig();
  res.type("html").send(
    autoPostForm(
      config.easypaisa.confirmUrl,
      {
        auth_token: body.auth_token,
        postBackURL: `${config.publicUrl}/api/payments/easypaisa/return`,
      },
      "Confirming Easypaisa payment"
    )
  );
};

// GET /api/payments/easypaisa/return?status=0000&desc=...&orderRefNumber=...  (step 3)
const easypaisaReturn = async (req, res) => {
  try {
    const body = { ...req.query, ...req.body };
    const order = await findPendingOrder(body.orderRefNumber || body.orderRefNum, "Easypaisa");
    if (!order) return sendError(res, 404, "Order for this payment was not found.");

    const status = String(body.status || "");
    await finishPayment(res, order, {
      paid: easypaisa.isSuccess(status),
      code: status,
      message: body.desc || `Easypaisa status ${status}`,
    });
  } catch (error) {
    console.error(error);
    sendError(res, 500, "Something went wrong while saving the payment.");
  }
};

// ---------------------------------------------------------------------------
// Demo (mock) gateway, only used when credentials are missing or PAYMENT_MODE=mock
// ---------------------------------------------------------------------------
const findMockOrder = async (txnRef) => {
  if (!/^[A-Za-z0-9]{1,20}$/.test(String(txnRef))) return null;
  const order = await Order.findOne({ "payment.txnRef": String(txnRef) });
  return order && order.payment.mode === "mock" ? order : null;
};

// GET /api/payments/mock/:txnRef
const mockCheckout = async (req, res) => {
  const order = await findMockOrder(req.params.txnRef);
  if (!order) return sendError(res, 404, "Demo payment not found.");
  if (order.paymentStatus === "Paid") return finishPayment(res, order, { paid: true, message: "Already paid." });

  const { publicUrl } = paymentConfig();
  res.type("html").send(
    mockGatewayPage({
      gateway: order.paymentMethod,
      amount: order.payment.amount,
      txnRef: order.payment.txnRef,
      actionUrl: `${publicUrl}/api/payments/mock/${order.payment.txnRef}`,
    })
  );
};

// POST /api/payments/mock/:txnRef   body: result=success|failed
const mockComplete = async (req, res) => {
  const order = await findMockOrder(req.params.txnRef);
  if (!order) return sendError(res, 404, "Demo payment not found.");

  const paid = req.body?.result === "success";
  await finishPayment(res, order, {
    paid,
    code: paid ? "000" : "999",
    message: paid
      ? `Demo ${order.paymentMethod} payment approved.`
      : `Demo ${order.paymentMethod} payment cancelled by the customer.`,
  });
};

module.exports = {
  startPayment,
  getPaymentStatus,
  jazzcashCheckout,
  jazzcashReturn,
  easypaisaCheckout,
  easypaisaToken,
  easypaisaReturn,
  mockCheckout,
  mockComplete,
  safeAppReturnUrl,
};
