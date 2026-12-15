// Online payment helper (Quiz 4: JazzCash / Easypaisa sandbox).
//
// 1. Ask our server to start a payment for an order.
// 2. Open the checkout page the server returns in the in-app browser.
// 3. The gateway sends the browser back to our server, which saves the
//    result and redirects to this app (payment-result screen).
// 4. Ask the server for the final payment status (the server is the only
//    source of truth, the app never decides "paid" by itself).
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { request } from "@/api/client";

export type OnlinePaymentMethod = "JazzCash" | "Easypaisa";
export type PaymentMethod = "Cash" | OnlinePaymentMethod;
export type PaymentStatus = "Unpaid" | "Pending" | "Paid" | "Failed";

export type PaymentInfo = {
  orderId: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amount: number;
  mode?: "sandbox" | "mock";
  responseCode?: string;
  responseMessage?: string;
};

export function getPaymentStatus(orderId: string): Promise<PaymentInfo> {
  return request(`/api/payments/order/${orderId}`);
}

export async function payOrderOnline(
  orderId: string,
  method: OnlinePaymentMethod
): Promise<PaymentInfo> {
  // Deep link back into the app, e.g. exp://192.168.1.7:8081/--/payment-result
  // in Expo Go, or helloapp://payment-result in a build.
  const returnUrl = Linking.createURL("payment-result");

  const start: PaymentInfo & { checkoutUrl: string } = await request(
    "/api/payments/start",
    { method: "POST", body: { orderId, method, returnUrl } }
  );

  // Resolves when the browser comes back to returnUrl, or the user closes it
  await WebBrowser.openAuthSessionAsync(start.checkoutUrl, returnUrl);

  return getPaymentStatus(orderId);
}
