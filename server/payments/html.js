// Small HTML pages that the phone's browser opens during payment.

const escape = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const layout = (title, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escape(title)}</title>
<style>
  body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; background:#F8F6F2; color:#222;
         margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; }
  .card { background:#fff; border:1px solid #E4E0DA; border-radius:20px; padding:28px; max-width:380px;
          width:calc(100% - 40px); text-align:center; }
  .brand { font-size:12px; font-weight:800; letter-spacing:4px; color:#777; }
  h1 { font-size:22px; margin:10px 0; }
  p { color:#555; line-height:1.5; font-size:14px; }
  .amount { font-size:28px; font-weight:900; margin:12px 0; }
  button, .btn { display:block; width:100%; border:0; border-radius:14px; padding:15px; margin-top:12px;
          font-size:15px; font-weight:800; cursor:pointer; text-decoration:none; box-sizing:border-box; }
  .primary { background:#222; color:#fff; }
  .danger { background:#fff; color:#B3261E; border:1px solid #E4E0DA; }
  .badge { display:inline-block; background:#FFF4CC; color:#7A5B00; border-radius:999px;
           padding:4px 10px; font-size:11px; font-weight:800; }
</style>
</head>
<body><div class="card"><div class="brand">SAVORIA</div>${body}</div></body>
</html>`;

// A form that submits itself, used to POST signed fields to the gateway
const autoPostForm = (action, fields, label) =>
  layout(
    label,
    `<h1>${escape(label)}</h1>
     <p>Please wait, redirecting to the payment page...</p>
     <form id="pay" method="POST" action="${escape(action)}">
       ${Object.entries(fields)
         .map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}" />`)
         .join("\n       ")}
       <noscript><button class="primary" type="submit">Continue</button></noscript>
     </form>
     <script>document.getElementById("pay").submit();</script>`
  );

// Demo page used when no sandbox credentials are set (PAYMENT_MODE=mock)
const mockGatewayPage = ({ gateway, amount, txnRef, actionUrl }) =>
  layout(
    `${gateway} (demo)`,
    `<span class="badge">DEMO MODE - NO REAL MONEY</span>
     <h1>${escape(gateway)} Checkout</h1>
     <p>Order ref: ${escape(txnRef)}</p>
     <div class="amount">Rs. ${escape(Number(amount).toLocaleString())}</div>
     <p>Sandbox credentials are not set in server/.env, so this simulated page is shown instead of the real ${escape(gateway)} sandbox.</p>
     <form method="POST" action="${escape(actionUrl)}">
       <button class="primary" name="result" value="success">Pay now (simulate success)</button>
       <button class="danger" name="result" value="failed">Cancel (simulate failure)</button>
     </form>`
  );

// Final page. It sends the user back into the app automatically.
const resultPage = ({ paid, message, backUrl }) =>
  layout(
    paid ? "Payment successful" : "Payment not completed",
    `<h1>${paid ? "✅ Payment successful" : "❌ Payment not completed"}</h1>
     <p>${escape(message)}</p>
     ${
       backUrl
         ? `<a class="btn primary" href="${escape(backUrl)}">Return to the app</a>
            <script>setTimeout(function(){ window.location.href = ${JSON.stringify(backUrl).replace(/</g, "\\u003c")}; }, 1200);</script>`
         : `<p>You can close this page and go back to the app.</p>`
     }`
  );

module.exports = { autoPostForm, mockGatewayPage, resultPage, escape };
