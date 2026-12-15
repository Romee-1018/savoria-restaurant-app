// Run: npm run test:payments   (no MongoDB needed, uses an in-memory fake Order model)
const path = require("path");
const SERVER = path.join(__dirname, "..");
const crypto = require("crypto");
const mongoose = require(path.join(SERVER, "node_modules/mongoose"));

// ---- fake Order model ----
const store = new Map();
class FakeOrder {
  constructor(d) { Object.assign(this, d); }
  async save() { store.set(String(this._id), this); return this; }
  static async findById(id) { return store.get(String(id)) || null; }
  static async findOne(q) {
    for (const o of store.values()) {
      if (o.payment?.txnRef === q["payment.txnRef"] && (!q.paymentMethod || o.paymentMethod === q.paymentMethod)) return o;
    }
    return null;
  }
}
require.cache[require.resolve(path.join(SERVER, "models/Order.js"))] = { exports: FakeOrder, loaded: true, id: "x" };

const userId = new mongoose.Types.ObjectId();
const authPath = require.resolve(path.join(SERVER, "middleware/auth.js"));
require.cache[authPath] = { loaded: true, id: authPath, exports: {
  protect: (req, res, next) => { req.user = { _id: userId, role: "customer" }; next(); },
  managerOnly: (req, res, next) => next(),
}};

process.env.PUBLIC_SERVER_URL = "http://127.0.0.1:5099";
const express = require(path.join(SERVER, "node_modules/express"));
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use("/api/payments", require(path.join(SERVER, "routes/paymentRoutes.js")));

const jc = require(path.join(SERVER, "payments/jazzcash.js"));
const ep = require(path.join(SERVER, "payments/easypaisa.js"));

const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exitCode = 1; } else console.log("ok -", m); };

const newOrder = (total) => {
  const o = new FakeOrder({ _id: new mongoose.Types.ObjectId(), user: userId, totalAmount: total, status: "Pending",
    paymentMethod: "Cash", paymentStatus: "Unpaid", payment: {} });
  store.set(String(o._id), o); return o;
};
const post = (url, body, form) => fetch("http://127.0.0.1:5099" + url, { method: "POST",
  headers: { "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" },
  body: form ? new URLSearchParams(body).toString() : JSON.stringify(body) });

const server = app.listen(5099, async () => {
  try {
    // ---------- unit: JazzCash hash matches reference implementation (jazzcash-checkout npm) ----------
    const salt = "abc123xyz";
    const f = { pp_Version: "1.1", pp_Amount: "100000", pp_TxnRefNo: "T1", pp_MerchantID: "MC1", pp_Password: "p", pp_TxnType: "", ppmpf_1: "x" };
    const ref = crypto.createHmac("sha256", salt).update([salt, "100000", "MC1", "p", "T1", "1.1", "x"].join("&")).digest("hex").toUpperCase();
    assert(jc.secureHash(f, salt) === ref, "JazzCash secure hash = HMAC-SHA256 over sorted non-empty values");
    assert(jc.verifyResponse({ ...f, pp_SecureHash: ref }, salt), "verifyResponse accepts valid hash");
    assert(!jc.verifyResponse({ ...f, pp_Amount: "1", pp_SecureHash: ref }, salt), "verifyResponse rejects tampered amount");

    // ---------- unit: Easypaisa AES-128-ECB round trip ----------
    const key = "0123456789ABCDEF";
    const enc = ep.hashRequest({ storeId: "1", amount: "10.0", orderRefNum: "T1", empty: "" }, key);
    const d = crypto.createDecipheriv("aes-128-ecb", Buffer.from(key), null);
    const plain = Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString();
    assert(plain === "amount=10.0&orderRefNum=T1&storeId=1", "Easypaisa merchantHashedReq decrypts to sorted query");

    // ---------- flow: mock mode (no creds) ----------
    let o = newOrder(1250);
    let r = await post("/api/payments/start", { orderId: String(o._id), method: "JazzCash", returnUrl: "exp://192.168.1.7:8081/--/payment-result" });
    let j = await r.json();
    assert(r.status === 200 && j.checkoutUrl.includes("/api/payments/mock/"), "start (no creds) returns mock checkout url");
    assert(j.paymentStatus === "Pending" && o.payment.txnRef.length === 20, "order marked Pending with 20-char txnRef");
    let page = await (await fetch(j.checkoutUrl)).text();
    assert(page.includes("DEMO MODE") && page.includes("1,250"), "mock page shows amount");
    r = await post(`/api/payments/mock/${o.payment.txnRef}`, { result: "success" }, true);
    page = await r.text();
    assert(o.paymentStatus === "Paid" && page.includes("exp://192.168.1.7:8081/--/payment-result?orderId="), "mock success -> Paid and redirects to app");
    r = await post("/api/payments/start", { orderId: String(o._id), method: "JazzCash" });
    assert(r.status === 400, "cannot pay an already paid order");

    // evil return url is dropped
    o = newOrder(500);
    await post("/api/payments/start", { orderId: String(o._id), method: "Easypaisa", returnUrl: "https://evil.com/x" });
    assert(o.payment.appReturnUrl === "", "non-app return URL rejected");
    await post(`/api/payments/mock/${o.payment.txnRef}`, { result: "failed" }, true);
    assert(o.paymentStatus === "Failed", "mock cancel -> Failed");

    // ---------- flow: JazzCash sandbox mode ----------
    process.env.JAZZCASH_MERCHANT_ID = "MC12345"; process.env.JAZZCASH_PASSWORD = "pw"; process.env.JAZZCASH_INTEGRITY_SALT = salt;
    o = newOrder(999.5);
    j = await (await post("/api/payments/start", { orderId: String(o._id), method: "JazzCash", returnUrl: "helloapp://payment-result" })).json();
    assert(j.checkoutUrl.includes("/jazzcash/checkout/"), "with creds -> real JazzCash checkout url");
    page = await (await fetch(j.checkoutUrl)).text();
    const fields = Object.fromEntries([...page.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
    assert(page.includes('action="https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/"'), "form posts to JazzCash sandbox");
    assert(fields.pp_Amount === "99950" && fields.pp_ReturnURL.endsWith("/api/payments/jazzcash/return"), "amount in paisa + return URL");
    assert(/^\d{14}$/.test(fields.pp_TxnDateTime), "pp_TxnDateTime yyyyMMddHHmmss");
    assert(jc.verifyResponse(fields, salt), "request hash valid");

    // fake response without valid hash
    r = await post("/api/payments/jazzcash/return", { pp_TxnRefNo: o.payment.txnRef, pp_ResponseCode: "000", pp_SecureHash: "BAD" }, true);
    assert(r.status === 400 && o.paymentStatus === "Pending", "forged JazzCash response rejected");
    // valid signed response
    const resp = { pp_TxnRefNo: o.payment.txnRef, pp_Amount: "99950", pp_ResponseCode: "000", pp_ResponseMessage: "Thank you for Using JazzCash, your transaction was successful.", pp_MerchantID: "MC12345", pp_TxnCurrency: "PKR" };
    resp.pp_SecureHash = jc.secureHash(resp, salt);
    r = await post("/api/payments/jazzcash/return", resp, true);
    page = await r.text();
    assert(o.paymentStatus === "Paid" && page.includes("helloapp://payment-result?orderId="), "signed JazzCash success -> Paid");

    // ---------- flow: Easypaisa sandbox mode ----------
    process.env.EASYPAISA_STORE_ID = "12345"; process.env.EASYPAISA_HASH_KEY = key;
    o = newOrder(700);
    j = await (await post("/api/payments/start", { orderId: String(o._id), method: "Easypaisa" })).json();
    page = await (await fetch(j.checkoutUrl)).text();
    assert(page.includes("easypaystg.easypaisa.com.pk/easypay/Index.jsf") && page.includes('name="merchantHashedReq"'), "Easypaisa step 1 form");
    page = await (await fetch("http://127.0.0.1:5099/api/payments/easypaisa/token?auth_token=abc")).text();
    assert(page.includes("Confirm.jsf") && page.includes('value="abc"'), "Easypaisa step 2 posts auth_token to Confirm.jsf");
    await fetch(`http://127.0.0.1:5099/api/payments/easypaisa/return?status=0000&desc=OK&orderRefNumber=${o.payment.txnRef}`);
    assert(o.paymentStatus === "Paid", "Easypaisa status 0000 -> Paid");

    j = await (await fetch(`http://127.0.0.1:5099/api/payments/order/${o._id}`)).json();
    assert(j.paymentStatus === "Paid" && j.paymentMethod === "Easypaisa", "status endpoint");
  } catch (e) { console.error(e); process.exitCode = 1; }
  server.close();
});
