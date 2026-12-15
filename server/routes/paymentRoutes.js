const express = require("express");
const {
  startPayment,
  getPaymentStatus,
  jazzcashCheckout,
  jazzcashReturn,
  easypaisaCheckout,
  easypaisaToken,
  easypaisaReturn,
  mockCheckout,
  mockComplete,
} = require("../controllers/paymentController");
const { protect } = require("../middleware/auth");

const router = express.Router();

// Called by the app (needs the login token)
router.post("/start", protect, startPayment);
router.get("/order/:orderId", protect, getPaymentStatus);

// Opened by the phone's browser / called by the gateways (no login token)
router.get("/jazzcash/checkout/:txnRef", jazzcashCheckout);
router.all("/jazzcash/return", jazzcashReturn);

router.get("/easypaisa/checkout/:txnRef", easypaisaCheckout);
router.all("/easypaisa/token", easypaisaToken);
router.all("/easypaisa/return", easypaisaReturn);

router.get("/mock/:txnRef", mockCheckout);
router.post("/mock/:txnRef", mockComplete);

module.exports = router;
