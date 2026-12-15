// JazzCash Hosted Checkout (Page Redirection), API version 1.1
// Flow: our server builds a signed form -> the phone's browser posts it to the
// JazzCash sandbox -> customer pays -> JazzCash posts the result to pp_ReturnURL.
const crypto = require("crypto");
const { pktTimestamp } = require("./time");

// pp_SecureHash = HMAC-SHA256( key = IntegritySalt,
//   message = IntegritySalt & value1 & value2 & ... )
// where the values are all non-empty pp_* / ppmpf_* fields, sorted by field
// name (A-Z), excluding pp_SecureHash itself. Result is upper-case hex.
const secureHash = (fields, integritySalt) => {
  const values = Object.keys(fields)
    .filter((key) => /^pp/i.test(key) && key !== "pp_SecureHash")
    .sort()
    .map((key) => fields[key])
    .filter((value) => value !== undefined && value !== null && String(value) !== "");

  const message = [integritySalt, ...values].join("&");
  return crypto
    .createHmac("sha256", integritySalt)
    .update(message, "utf8")
    .digest("hex")
    .toUpperCase();
};

// Builds the fields for the auto-submitted checkout form
const buildCheckoutFields = ({ config, order, returnUrl }) => {
  const now = new Date();
  const expiry = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const fields = {
    pp_Version: "1.1",
    pp_TxnType: "", // empty = customer chooses (Mobile Wallet / Card / Voucher)
    pp_Language: "EN",
    pp_MerchantID: config.merchantId,
    pp_SubMerchantID: "",
    pp_Password: config.password,
    pp_BankID: "",
    pp_ProductID: "",
    pp_TxnRefNo: order.payment.txnRef,
    // Amount in paisa: Rs. 1,250 -> "125000"
    pp_Amount: String(Math.round(order.payment.amount * 100)),
    pp_TxnCurrency: "PKR",
    pp_TxnDateTime: pktTimestamp(now),
    pp_BillReference: `bill${String(order._id).slice(-10)}`,
    pp_Description: "Savoria restaurant order",
    pp_TxnExpiryDateTime: pktTimestamp(expiry),
    pp_ReturnURL: returnUrl,
    ppmpf_1: String(order._id),
    ppmpf_2: "",
    ppmpf_3: "",
    ppmpf_4: "",
    ppmpf_5: "",
  };

  fields.pp_SecureHash = secureHash(fields, config.integritySalt);
  return fields;
};

// Checks the hash JazzCash sent back, so nobody can fake a "paid" response
const verifyResponse = (body, integritySalt) => {
  if (!body || !body.pp_SecureHash) return false;
  const expected = secureHash(body, integritySalt);
  const received = String(body.pp_SecureHash).toUpperCase();
  return (
    expected.length === received.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))
  );
};

// "000" means the transaction succeeded. "124" means the voucher/OTC order
// was created and is waiting to be paid at a shop.
const isSuccess = (code) => code === "000";
const isPending = (code) => code === "124";

module.exports = { secureHash, buildCheckoutFields, verifyResponse, isSuccess, isPending };
