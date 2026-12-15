// All payment settings come from server/.env (never hard-code real credentials).
// If a gateway's credentials are missing, that gateway runs in "mock" (demo)
// mode so the full flow can still be shown in class.

const env = (name, fallback = "") => (process.env[name] || fallback).trim();

const paymentConfig = () => {
  const forcedMock = env("PAYMENT_MODE").toLowerCase() === "mock";

  const jazzcash = {
    merchantId: env("JAZZCASH_MERCHANT_ID"),
    password: env("JAZZCASH_PASSWORD"),
    integritySalt: env("JAZZCASH_INTEGRITY_SALT"),
    // Sandbox Page Redirection (Hosted Checkout) endpoint
    checkoutUrl: env(
      "JAZZCASH_CHECKOUT_URL",
      "https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/"
    ),
  };
  jazzcash.mode =
    forcedMock || !jazzcash.merchantId || !jazzcash.password || !jazzcash.integritySalt
      ? "mock"
      : "sandbox";

  const easypaisa = {
    storeId: env("EASYPAISA_STORE_ID"),
    hashKey: env("EASYPAISA_HASH_KEY"),
    // Optional: e.g. MA_PAYMENT_METHOD (mobile account), OTC_PAYMENT_METHOD, CC_PAYMENT_METHOD.
    // Leave empty to let the customer choose on the Easypaisa page.
    paymentMethod: env("EASYPAISA_PAYMENT_METHOD"),
    // Staging (sandbox) hosted checkout endpoints
    indexUrl: env(
      "EASYPAISA_INDEX_URL",
      "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf"
    ),
    confirmUrl: env(
      "EASYPAISA_CONFIRM_URL",
      "https://easypaystg.easypaisa.com.pk/easypay/Confirm.jsf"
    ),
  };
  easypaisa.mode =
    forcedMock || !easypaisa.storeId || !easypaisa.hashKey ? "mock" : "sandbox";

  return {
    // Address of THIS server that the phone's browser can open,
    // e.g. http://192.168.1.7:5000 (same IP as BASE_URL in src/api/client.js).
    // On Render / Vercel the platform sets RENDER_EXTERNAL_URL / VERCEL_PROJECT_PRODUCTION_URL automatically.
    publicUrl: (
      env("PUBLIC_SERVER_URL") ||
      env("RENDER_EXTERNAL_URL") ||
      (env("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${env("VERCEL_PROJECT_PRODUCTION_URL")}` : "") ||
      `http://localhost:${env("PORT", "5000")}`
    ).replace(/\/+$/, ""),
    jazzcash,
    easypaisa,
  };
};

module.exports = { paymentConfig };
