// Easypaisa (Easypay) Hosted Checkout, staging (sandbox) environment
// Flow (two steps):
//  1. Browser posts storeId, amount, orderRefNum, postBackURL and
//     merchantHashedReq to Index.jsf. Customer chooses how to pay.
//  2. Easypay redirects to our postBackURL with ?auth_token=...
//     We post auth_token + a second postBackURL to Confirm.jsf.
//  3. Easypay redirects to the second postBackURL with
//     ?status=0000&desc=...&orderRefNumber=...
const crypto = require("crypto");

// merchantHashedReq = Base64( AES-128-ECB( "key1=value1&key2=value2...",
//   key = Hash Key from the Easypaisa merchant portal ) )
// Keys are sorted A-Z and empty values are left out.
const hashRequest = (fields, hashKey) => {
  const plain = Object.keys(fields)
    .filter((key) => fields[key] !== undefined && String(fields[key]) !== "")
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("&");

  const cipher = crypto.createCipheriv("aes-128-ecb", Buffer.from(hashKey, "utf8"), null);
  return Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]).toString("base64");
};

const buildIndexFields = ({ config, order, postBackURL }) => {
  const signed = {
    amount: Number(order.payment.amount).toFixed(1), // e.g. "1250.0"
    autoRedirect: "1",
    orderRefNum: order.payment.txnRef,
    paymentMethod: config.paymentMethod,
    postBackURL,
    storeId: config.storeId,
  };

  return {
    ...signed,
    merchantHashedReq: hashRequest(signed, config.hashKey),
  };
};

// "0000" is the success status Easypay sends on the final redirect
const isSuccess = (status) => status === "0000";

module.exports = { hashRequest, buildIndexFields, isSuccess };
