# Quiz 4 — JazzCash / Easypaisa Sandbox Payment Integration

The Savoria app can now take **online payments at checkout** using the
**JazzCash sandbox** (Hosted Checkout / Page Redirection v1.1) and the
**Easypaisa (Easypay) staging sandbox** (Hosted Checkout). Cash is still available.

If sandbox credentials are not filled in yet, the server automatically uses a
**demo (mock) checkout page**, so the full flow can be shown in class without credentials.

> Payoneer was not used: it is a payout service for freelancers and businesses, not a
> local checkout gateway for Pakistani customers, and its checkout API needs an approved business account.

---

## 1. How it works

```text
App (Order Summary)                Our Express server                       Gateway sandbox
-------------------                ------------------                       ---------------
1. Place order  ───────────────▶  POST /api/orders  (total from DB prices)
2. Pay          ───────────────▶  POST /api/payments/start
                                   - new 20-char txnRef, status "Pending"
                ◀───────────────   checkoutUrl
3. In-app browser opens checkoutUrl
                                   GET /api/payments/jazzcash/checkout/:ref
                                   - builds signed form (pp_SecureHash) ───▶ JazzCash payment page
                                                                             customer pays (test wallet/card)
                                   POST /api/payments/jazzcash/return  ◀──── JazzCash posts the result
                                   - verifies pp_SecureHash + amount
                                   - saves Paid / Failed
4. Browser is redirected back to the app (payment-result deep link)
5. App asks GET /api/payments/order/:id  →  shows "Payment Successful" / "Not completed"
```

Easypaisa works the same way but has two steps:
`Index.jsf` (customer pays) → our `/easypaisa/token` receives `auth_token` → we post it to
`Confirm.jsf` → Easypaisa redirects to our `/easypaisa/return?status=0000&orderRefNumber=...`.

### Security points
- The **amount always comes from the database** (`order.totalAmount`), never from the app.
- Merchant ID, password, integrity salt and hash key stay **only on the server** (`server/.env`).
- JazzCash responses are accepted only if **`pp_SecureHash` is valid** (HMAC-SHA256 with the
  integrity salt) and the **amount matches**. A forged "paid" response is rejected (tested).
- After payment the browser is only redirected back to the app (`exp://`, `helloapp://`, or
  `localhost`), never to another website.
- A paid order cannot be paid again or turned back to "Failed".
- Limitation (sandbox only): Easypaisa's final redirect is not signed. For production you
  should also confirm the transaction with Easypaisa's *Inquire Transaction* API.

---

## 2. Files added / changed

| File | What it does |
|---|---|
| `server/payments/jazzcash.js` | Builds the JazzCash form fields and `pp_SecureHash`, verifies responses |
| `server/payments/easypaisa.js` | Builds Easypaisa fields and `merchantHashedReq` (AES-128-ECB + Base64) |
| `server/payments/config.js` | Reads credentials from `.env`; picks `sandbox` or `mock` mode |
| `server/payments/html.js` | Auto-submit form page, demo gateway page, result page |
| `server/payments/time.js` | Pakistan time in `yyyyMMddHHmmss` |
| `server/controllers/paymentController.js` | All payment endpoints |
| `server/routes/paymentRoutes.js` | `/api/payments/...` routes |
| `server/models/Order.js` | New fields: `paymentMethod`, `paymentStatus`, `payment{...}` |
| `server/server.js` | Mounts `/api/payments`, accepts form posts (`express.urlencoded`) |
| `server/tests/payment-flow.test.js` | 22 checks for hashing and the full flow (`npm run test:payments`) |
| `src/api/payments.ts` | App helper: start payment, open in-app browser, read result |
| `src/app/order-summary.tsx` | Payment method selector: Cash / JazzCash / Easypaisa |
| `src/app/order-tracking.tsx` | Payment status badge + "Pay with JazzCash/Easypaisa" retry buttons |
| `src/app/payment-result.tsx` | Deep-link screen the gateway returns to |
| `src/app/incoming-orders.tsx` | Manager sees payment method and status of each order |

### New API endpoints

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/payments/start` | Logged in (owner) | Body `{ orderId, method: "JazzCash"\|"Easypaisa", returnUrl }` → `{ checkoutUrl, paymentStatus, amount, mode }` |
| GET | `/api/payments/order/:orderId` | Owner or manager | Current payment status of an order |
| GET | `/api/payments/jazzcash/checkout/:txnRef` | Browser | Auto-posts the signed form to JazzCash sandbox |
| POST | `/api/payments/jazzcash/return` | JazzCash | Result callback (`pp_ReturnURL`) |
| GET | `/api/payments/easypaisa/checkout/:txnRef` | Browser | Auto-posts to Easypaisa `Index.jsf` |
| GET/POST | `/api/payments/easypaisa/token` | Easypaisa | Step 2, receives `auth_token`, posts to `Confirm.jsf` |
| GET/POST | `/api/payments/easypaisa/return` | Easypaisa | Final result (`status=0000` = success) |
| GET/POST | `/api/payments/mock/:txnRef` | Browser | Demo checkout page (only in mock mode) |

---

## 3. Setup

### 3.1 Install and configure the server

```bash
cd server
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Open `server/.env` and fill in the new values (the old `MONGO_URI` and `JWT_SECRET` stay as they were):

```text
PUBLIC_SERVER_URL=http://192.168.1.7:5000    # your laptop IPv4, same as BASE_URL in src/api/client.js
PAYMENT_MODE=                                # leave empty; write "mock" to force demo mode

JAZZCASH_MERCHANT_ID=MC.....
JAZZCASH_PASSWORD=........
JAZZCASH_INTEGRITY_SALT=........

EASYPAISA_STORE_ID=.....
EASYPAISA_HASH_KEY=................          # 16 characters
EASYPAISA_PAYMENT_METHOD=                    # optional, e.g. MA_PAYMENT_METHOD
```

`PUBLIC_SERVER_URL` must be an address **the phone's browser can open**. The gateway sends the
browser back to this address, so the laptop's Wi-Fi IP works (no ngrok needed) as long as the
phone is on the same Wi-Fi.

Run `npm run dev` as before. No new npm packages are needed (only Node's built-in `crypto`).

### 3.2 Get JazzCash sandbox credentials (free, about 10 minutes)

1. Open **https://sandbox.jazzcash.com.pk** and click **Sign Up** (Merchant Sandbox).
2. Verify your email and log in.
3. Open the merchant's **Integration / Merchant Details** section. Copy:
   - **Merchant ID** → `JAZZCASH_MERCHANT_ID`
   - **Password** → `JAZZCASH_PASSWORD`
   - **Integrity Salt** (hash key) → `JAZZCASH_INTEGRITY_SALT`
4. If the portal has a **Return URL** field, set it to
   `http://<laptop-ip>:5000/api/payments/jazzcash/return`.
5. Choose **Page Redirection / Hosted Checkout** (version 1.1) as the integration type.
6. Test payment details (mobile wallet number, MPIN/OTP, test cards) are listed in the
   sandbox portal's test data / documentation section. Use those on the JazzCash page.

### 3.3 Get Easypaisa sandbox credentials

Easypaisa does not have self-signup for the sandbox. Request a **test (staging) merchant
account for Easypay Hosted Checkout** from Easypaisa merchant support / your account manager.
They send a **Store ID** and a **Hash Key**. Put them in `EASYPAISA_STORE_ID` and
`EASYPAISA_HASH_KEY`. Until then Easypaisa runs in **demo mode** automatically.

### 3.4 Run the app

```bash
npm install
npx expo start
```

`expo-web-browser` and `expo-linking` were already in the project, so it still runs in **Expo Go**.

---

## 4. How to test (demo for the teacher)

1. Start the server and the app. Log in as the customer `ali@example.com / customer123`.
2. Add items to the cart → **Order Summary**.
3. Under **Payment Method** choose **JazzCash** (or Easypaisa) → **Place Order & Pay with JazzCash**.
4. The in-app browser opens:
   - **Sandbox mode** (credentials filled): the real JazzCash sandbox page. Pay with the test wallet/card.
   - **Demo mode** (no credentials): the yellow "DEMO MODE" page. Tap **Pay now** or **Cancel**.
5. You return to the app automatically. An alert shows **Payment Successful** or **Payment Not Completed**.
6. **Order Tracking** shows the payment badge (Paid / Failed / Pending). If not paid, use
   **Pay with JazzCash / Pay with Easypaisa** to try again.
7. Log in as the manager (`manager@restaurant.com / manager123`) → **Incoming Orders** shows
   `Payment: JazzCash · Paid`.
8. In MongoDB Atlas, the order document now has `paymentMethod`, `paymentStatus` and `payment`
   (`txnRef`, `amount`, `responseCode`, `responseMessage`, `paidAt`).

### Automated check (no database needed)

```bash
cd server
npm run test:payments
```

Expected: 22 lines starting with `ok -`, including
`forged JazzCash response rejected` and `signed JazzCash success -> Paid`.

### Postman checks

1. Log in as the customer and copy the token.
2. `POST /api/orders` with items → copy `_id`.
3. `POST /api/payments/start` with `{ "orderId": "<id>", "method": "JazzCash" }` → returns `checkoutUrl`.
4. Open `checkoutUrl` in a browser and pay.
5. `GET /api/payments/order/<id>` → `"paymentStatus": "Paid"`.

### Screenshots to take for submission
Payment method selector · JazzCash sandbox (or demo) page · success alert ·
tracking screen with **Paid** · manager Incoming Orders with payment status ·
Atlas order document with payment fields · `npm run test:payments` output.

---

## 5. Troubleshooting

| Problem | Fix |
|---|---|
| Browser shows "site can't be reached" | `PUBLIC_SERVER_URL` must be the laptop IP (not `localhost`) and the phone must be on the same Wi-Fi. Allow port 5000 in Windows Firewall. |
| JazzCash says invalid hash / "Sorry! Your transaction was not successful" | Check the three JazzCash values in `.env` have no extra spaces. Restart the server after editing `.env`. |
| JazzCash response code `110` / `199` / other | Read `pp_ResponseMessage` on the tracking screen. Use the sandbox test wallet/card from the portal. |
| Easypaisa "Invalid Request" | Hash Key must be exactly the 16-character key from Easypaisa; Store ID must match. |
| Always shows demo page | Credentials are empty or `PAYMENT_MODE=mock`. Fill `.env` and restart. |
| App does not come back after paying | Tap **Return to the app** on the result page, or close the browser; the app then reads the status from the server. |

## Online deploy (Render + MongoDB Atlas) and APK

- Backend on Render: root directory `server`, build `npm install`, start `npm start` (see `render.yaml` in the project root).
- Env vars on Render: `MONGO_URI` (Atlas `mongodb+srv://...`), `JWT_SECRET` (long random), `PUBLIC_SERVER_URL=https://<render-url>`, `PAYMENT_MODE=mock`. `PORT` is set by Render.
- Seed Atlas once from the laptop: put the Atlas `MONGO_URI` in `server\.env` temporarily and run `npm run seed`.
- APK: set `EXPO_PUBLIC_API_URL` in `eas.json` (preview profile) to the Render URL, then `npx eas-cli build -p android --profile preview`.
